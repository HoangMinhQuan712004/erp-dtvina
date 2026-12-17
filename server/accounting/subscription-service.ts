import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { addDays, addToDate } from './date-math.js';
import { AccountingError } from './errors.js';
import { todayOf } from './invoice-build.js';
import { PROCESS_SUBSCRIPTION } from './process-subscription.js';
import { dateText, flag, text } from './records.js';
import {
  cycleData,
  cycleOf,
  invoicePostingDate,
  isTrialling,
  monthlyRate,
  prorataFactor,
  subscriptionStatus,
  triggerDate,
  updatePeriod,
  type Cycle,
  type GenerateAt,
  type PeriodState,
  type StatusFacts,
  type SubscriptionStatus,
} from './subscription.js';

/**
 * The work of a subscription that needs the database: `process`, `generate_invoices_till_date`, `create_invoice`, `cancel_subscription`,
 * `restart_subscription`, `force_fetch_subscription_updates` and `process_all` of ERPNext's `subscription.py`, and the status refresh
 * its invoices call (`refresh_subscription_status`). The dates and the status are pure functions in subscription.ts.
 *
 * Two processes never bill one subscription at the same time: before it works on a subscription a process takes a lease by one atomic
 * update (`processToken`, `processClaimedAt`; the database counts the rows it changed), and a lease older than {@link LEASE_MS} is
 * taken over. The invoice is made by `DocumentService` as the subscription's owner, in its own transaction, so nothing holds a row
 * lock while it is made. The guard against a second invoice for one period is `is_current_invoice_generated` (the invoice's
 * `fromDate`), the same as ERPNext's.
 */

export const LEASE_MS = 10 * 60_000;
export const SWEEP_BATCH = 500;

type Row = Record<string, unknown>;

export interface SubscriptionServiceDeps {
  readonly database: DatabaseManager;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly logger?: { warn: (bindings: object, message: string) => void };
  readonly today?: () => string;
  readonly now?: () => Date;
}

export const subscriptionServiceToken: ServiceToken<SubscriptionService> =
  createServiceToken('erp2.accounting.subscription');

export interface ProcessResult {
  readonly processed: number;
  readonly invoicesMade: number;
  readonly failed: number;
  readonly busy: number;
}

/** A subscription in memory, as ERPNext's document is while `process` runs; `save` writes back what changed. */
interface Sub extends PeriodState {
  readonly id: string;
  readonly row: Row;
  readonly partyType: 'customer' | 'supplier';
  readonly party: string;
  readonly plans: readonly { plan: string; qty: number }[];
  readonly cycle: Cycle | null;
  status: SubscriptionStatus;
  cancelationDate: string | null;
  currentInvoiceStart: string | null;
  currentInvoiceEnd: string | null;
  nextBillingPeriodStart: string;
  nextBillingPeriodEnd: string;
  generateNewInvoicesPastDueDate: boolean;
  cancelAtPeriodEnd: boolean;
  daysUntilDue: number;
  invoiceCount: number;
}

const INVOICE_OF = {
  customer: { type: 'salesInvoice', table: 'salesInvoices', party: 'customer' },
  supplier: {
    type: 'purchaseInvoice',
    table: 'purchaseInvoices',
    party: 'supplier',
  },
} as const;

export class SubscriptionService {
  private invoicesMade = 0;
  constructor(private readonly deps: SubscriptionServiceDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }
  private today(): string {
    return (this.deps.today ?? (() => todayOf()))();
  }
  private now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  // -------------------------------------------------------------------------------------------------------------------
  // The job

  /**
   * `process_all` as a Process Subscription runs it (`process_all_subscription`, process_subscription.py:31-45): the subscriptions that
   * are not cancelled, or the one named, in batches, one at a time, each under its own lease. Nothing is logged: the document is the
   * record of the run, and a subscription that failed is logged by the logger (ERPNext's error log).
   */
  async processAll(
    today = this.today(),
    subscription: string | null = null,
  ): Promise<ProcessResult> {
    const total = { processed: 0, invoicesMade: 0, failed: 0, busy: 0 };
    let after = '';
    for (;;) {
      let query = this.connection.query
        .selectFrom('subscriptions')
        .select(['id'])
        .where('subscriptionStatus', '!=', 'cancelled')
        .where('id', '>', after);
      if (subscription !== null) query = query.where('id', '=', subscription);
      const batch = await query
        .orderBy('id')
        .limit(SWEEP_BATCH)
        .execute<Row>();
      if (!batch.length) break;
      for (const row of batch) {
        after = String(row.id);
        try {
          const outcome = await this.processOne(after, null, today);
          if (outcome === 'busy') total.busy += 1;
          else {
            total.processed += 1;
            total.invoicesMade += outcome.invoicesMade;
          }
        } catch (error) {
          total.failed += 1;
          this.deps.logger?.warn(
            { subscription: after, error: (error as Error).message },
            'subscription failed',
          );
        }
      }
    }
    return total;
  }

  /**
   * `create_subscription_process` (process_subscription.py:51-57; hooks.py:570, `daily_long`): makes a Process Subscription dated today
   * and approves it, which runs every subscription (`on_submit`). It is made in the name of the person who last saved the company
   * settings; with no such person (a fresh database) the subscriptions are processed directly, so the day is not lost.
   */
  async createDailyProcess(today = this.today()): Promise<void> {
    const owner = text(
      (
        await this.connection.query
          .selectFrom('companies')
          .select(['updatedById'])
          .executeTakeFirst<Record<string, unknown>>()
      )?.updatedById,
    );
    const caller = owner ? this.deps.callerFor(owner) : undefined;
    if (!caller) {
      await this.processAll(today);
      return;
    }
    const documents = this.deps.documents();
    const made = await documents.create(caller, PROCESS_SUBSCRIPTION, {
      values: { postingDate: today },
    });
    await documents.transition(caller, PROCESS_SUBSCRIPTION, String(made.id), 'submit');
  }

  /**
   * One subscription, under its lease. A new subscription (no invoice yet) is first brought up to date by
   * `generate_invoices_till_date` (ERPNext's `after_insert`, run on the save by {@link afterInsert}; this catches one whose save-time
   * run failed or found it busy).
   */
  async processOne(
    id: string,
    posting: string | null,
    today = this.today(),
  ): Promise<{ invoicesMade: number } | 'busy'> {
    return this.leased(id, async () => {
      const before = this.invoicesMade;
      const sub = await this.load(id);
      if (!sub) return { invoicesMade: 0 };
      if (sub.invoiceCount === 0 && sub.startDate <= today)
        await this.generateInvoicesTillDate(sub, today);
      if (sub.status !== 'cancelled' || posting) await this.process(sub, posting, today);
      return { invoicesMade: this.invoicesMade - before };
    });
  }

  /**
   * `after_insert` (subscription.py:113): a new subscription whose start date is today or past is billed up to today at once,
   * `generate_invoices_till_date` and nothing else. One that is busy is left to the sweep.
   */
  async afterInsert(id: string, today = this.today()): Promise<void> {
    await this.leased(id, async () => {
      const sub = await this.load(id);
      if (sub && sub.startDate <= today) await this.generateInvoicesTillDate(sub, today);
    });
  }

  /** Takes the lease with one atomic update, runs `work`, gives the lease back. */
  private async leased<T>(
    id: string,
    work: () => Promise<T>,
  ): Promise<T | 'busy'> {
    const knex = await this.connection.client<Knex>();
    const token = randomUUID();
    const at = this.now();
    const stale = new Date(at.getTime() - LEASE_MS);
    const taken = await knex('subscriptions')
      .where({ id })
      .where(function () {
        this.whereNull('process_token').orWhere('process_claimed_at', '<', stale);
      })
      .update({ process_token: token, process_claimed_at: at });
    if (taken !== 1) return 'busy';
    try {
      return await work();
    } finally {
      await knex('subscriptions')
        .where({ id, process_token: token })
        .update({ process_token: null, process_claimed_at: null });
    }
  }

  /** A person's action (cancel, restart, force fetch) must not run beside the job: the lease, or an error. */
  private async exclusive<T>(id: string, work: () => Promise<T>): Promise<T> {
    const outcome = await this.leased(id, work);
    if (outcome === 'busy')
      throw new AccountingError(
        'ACCOUNTING_SUB_BUSY',
        'The subscription is being processed. Try again in a moment.',
      );
    return outcome;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // `process`

  /** `generate_invoices_till_date`. */
  private async generateInvoicesTillDate(sub: Sub, today: string): Promise<void> {
    while (this.trigger(sub) <= today) {
      const start = sub.nextBillingPeriodStart;
      await this.process(sub, this.trigger(sub), today);
      if (sub.status === 'cancelled' || sub.nextBillingPeriodStart === start)
        break;
      if (!sub.generateNewInvoicesPastDueDate) break;
    }
  }

  private trigger(sub: Sub): string {
    return triggerDate(sub, sub.nextBillingPeriodStart, sub.nextBillingPeriodEnd);
  }

  /** `process(posting_date)`; `posting` null is `getdate(None)`, today. */
  private async process(
    sub: Sub,
    posting: string | null,
    today: string,
  ): Promise<void> {
    const effective = posting ?? today;
    if (
      !(await this.isCurrentInvoiceGenerated(
        sub,
        sub.nextBillingPeriodStart,
        sub.nextBillingPeriodEnd,
      )) &&
      (await this.canGenerateNewInvoice(sub, effective))
    ) {
      await this.createInvoice(sub, {
        posting,
        today,
        from: null,
        to: null,
      });
      if (sub.endDate) {
        const next = addDays(sub.nextBillingPeriodEnd, 1);
        if (next > sub.endDate) {
          if (sub.cancelAtPeriodEnd) await this.cancelNow(sub, today);
          else await this.setStatus(sub, effective, today);
          await this.save(sub);
          return;
        }
      }
      this.updatePeriod(sub, addDays(sub.nextBillingPeriodEnd, 1), today);
    } else if (posting && posting > sub.nextBillingPeriodEnd) {
      if (!(sub.endDate && sub.nextBillingPeriodEnd >= sub.endDate))
        this.updatePeriod(sub, null, today);
    }
    if (
      sub.cancelAtPeriodEnd &&
      (effective >= sub.nextBillingPeriodEnd ||
        (sub.endDate && effective >= sub.endDate))
    )
      await this.cancelNow(sub, today);
    await this.setStatus(sub, effective, today);
    await this.save(sub);
  }

  private updatePeriod(sub: Sub, date: string | null, today: string): void {
    const period = updatePeriod(sub, date, sub.cycle, today);
    sub.nextBillingPeriodStart = period.start;
    sub.nextBillingPeriodEnd = period.end;
  }

  /** `can_generate_new_invoice`. */
  private async canGenerateNewInvoice(sub: Sub, posting: string): Promise<boolean> {
    if (sub.cancelationDate) return false;
    if (
      !sub.generateNewInvoicesPastDueDate &&
      (await this.facts(this.connection, sub)).hasOutstanding
    )
      return false;
    if (posting < this.trigger(sub)) return false;
    // At most one billing cycle past the period end, so a long gap does not bill cycle after cycle in one call.
    const data = cycleData(sub.cycle);
    const upper = data
      ? addToDate(sub.nextBillingPeriodEnd, data)
      : sub.nextBillingPeriodEnd;
    return posting <= upper;
  }

  /** `is_current_invoice_generated`. */
  private async isCurrentInvoiceGenerated(
    sub: Sub,
    start: string,
    end: string,
  ): Promise<boolean> {
    if (sub.endDate && start > sub.endDate) return true;
    const invoice = await this.latestInvoice(this.connection, sub);
    if (!invoice) return false;
    const from = dateText(invoice.fromDate);
    if (from) return from === start;
    const posted = dateText(invoice.postingDate);
    return !!posted && start <= posted && posted <= end;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // The invoice

  /** `create_invoice`: the invoice of the period (or of `from` to `to`), made as the subscription's owner and submitted if asked. */
  private async createInvoice(
    sub: Sub,
    options: {
      posting: string | null;
      today: string;
      from: string | null;
      to: string | null;
    },
  ): Promise<string> {
    const kind = INVOICE_OF[sub.partyType];
    const owner = text(sub.row.ownerId);
    const caller = owner ? this.deps.callerFor(owner) : undefined;
    if (!caller)
      throw new Error('The owner of the subscription can no longer make invoices.');
    const settings = await this.settings();
    const connection = this.connection;
    const planRows = await connection.query
      .selectFrom('subscriptionPlans')
      .selectAll()
      .where('id', 'in', sub.plans.map((plan) => plan.plan))
      .execute<Row>();
    const planById = new Map(planRows.map((row) => [String(row.id), row]));
    const first = planById.get(sub.plans[0].plan);
    // `get_prorata_factor` (subscription.py:995): `nowdate()` less the period start, over the period's days; prepaid = 1. It is not cut
    // at the period end, so billing a period that is already over (a catch-up) gives a factor above 1, as ERPNext does.
    const factor = settings.prorate
      ? prorataFactor(
          sub.nextBillingPeriodEnd,
          sub.nextBillingPeriodStart,
          sub.generateInvoiceAt !== 'endOfPeriod',
          options.today,
        )
      : 1;
    const items: { values: Row }[] = [];
    for (const line of sub.plans) {
      const plan = planById.get(line.plan)!;
      // The rate field keeps nine decimals; a prorated rate is cut to that.
      const rate = Math.round((await this.planRate(plan, sub, factor, settings.prorate)) * 1e9) / 1e9;
      items.push({
        values: {
          itemCode: plan.item,
          qty: line.qty,
          rate,
          ...(text(plan.costCenter) ? { costCenter: plan.costCenter } : {}),
        },
      });
    }
    // `_invoice_posting_date`: the period's start, or its end; the cancelation's invoice is dated the same way (not the cancel day).
    const posting = invoicePostingDate(
      sub,
      sub.nextBillingPeriodStart,
      sub.nextBillingPeriodEnd,
      options.posting,
    );
    const values: Row = {
      [kind.party]: sub.party,
      postingDate: posting,
      currency: first?.currency,
      subscription: sub.id,
      fromDate: options.from ?? sub.nextBillingPeriodStart,
      toDate: options.to ?? sub.nextBillingPeriodEnd,
    };
    const costCenter = text(sub.row.costCenter);
    if (costCenter) values.costCenter = costCenter;
    const template = text(
      sub.partyType === 'customer'
        ? sub.row.salesTaxTemplate
        : sub.row.purchaseTaxTemplate,
    );
    if (template) values.taxesAndCharges = template;
    // `_apply_discounts`: a trial is billed at a 100 % discount; otherwise the subscription's own discount.
    if (isTrialling(sub, options.today))
      values.additionalDiscountPercentage = 100;
    else {
      const percent = Number(sub.row.additionalDiscountPercentage ?? 0);
      const amount = Number(sub.row.additionalDiscountAmount ?? 0);
      if (percent) values.additionalDiscountPercentage = percent;
      if (amount) values.discountAmount = amount;
      if (percent || amount)
        values.applyDiscountOn =
          text(sub.row.applyAdditionalDiscount) ?? 'grandTotal';
    }
    const lines: Record<string, { values: Row }[]> = { items };
    if (sub.daysUntilDue)
      lines.paymentSchedule = [
        {
          values: {
            dueDate: addDays(posting, sub.daysUntilDue),
            invoicePortion: 100,
          },
        },
      ];
    const documents = this.deps.documents();
    const record = await documents.create(caller, kind.type, {
      values,
      lines,
    });
    if (flag(sub.row.submitInvoice))
      await documents.transition(caller, kind.type, String(record.id), 'submit');
    this.invoicesMade += 1;
    sub.invoiceCount += 1;
    return String(record.id);
  }

  /** `get_plan_rate`. */
  private async planRate(
    plan: Row,
    sub: Sub,
    factor: number,
    prorate: boolean,
  ): Promise<number> {
    const cost = Number(plan.cost ?? 0);
    switch (String(plan.priceDetermination)) {
      case 'fixedRate':
        return cost * factor;
      case 'basedOnPriceList': {
        const price = await this.connection.query
          .selectFrom('priceListLines')
          .select(['price'])
          .where('documentId', '=', String(plan.priceList))
          .where('item', '=', String(plan.item))
          .where('uom', '=', await this.stockUnitOf(String(plan.item)))
          .executeTakeFirst<Row>();
        return price ? Number(price.price) * factor : 0;
      }
      default:
        return monthlyRate(
          cost,
          sub.nextBillingPeriodStart,
          sub.nextBillingPeriodEnd,
          prorate,
        );
    }
  }

  /** The stock unit of an item: the price a plan reads is the price of it. */
  private async stockUnitOf(item: string): Promise<string> {
    const row = await this.connection.query
      .selectFrom('items')
      .select('uom')
      .where('id', '=', item)
      .executeTakeFirst<Row>();
    return typeof row?.uom === 'string' ? row.uom : '';
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Cancel, restart, force fetch

  /** `cancel_subscription`, under the lease. */
  async cancel(id: string, today = this.today()): Promise<void> {
    await this.exclusive(id, async () => {
      const sub = await this.mustLoad(id);
      await this.cancelNow(sub, today);
    });
  }

  private async cancelNow(sub: Sub, today: string): Promise<void> {
    if (sub.status === 'cancelled')
      throw new AccountingError(
        'ACCOUNTING_SUB_ALREADY_CANCELLED',
        'subscription is already cancelled.',
      );
    const generate =
      sub.status === 'active' && sub.generateInvoiceAt !== 'beginningOfPeriod';
    sub.status = 'cancelled';
    sub.cancelationDate = today;
    await this.save(sub);
    if (generate && today >= sub.nextBillingPeriodStart) {
      // The part of the period up to the cancelation: `generate_invoice(next_billing_period_start, cancelation_date)`, dated as any
      // other invoice of the period (subscription.py:826-840).
      await this.createInvoice(sub, {
        posting: null,
        today,
        from: sub.nextBillingPeriodStart,
        to: today,
      });
      await this.save(sub);
    }
  }

  /** `restart_subscription`. */
  async restart(
    id: string,
    postingDate: string | null,
    today = this.today(),
  ): Promise<void> {
    await this.exclusive(id, async () => {
      const sub = await this.mustLoad(id);
      if (sub.status !== 'cancelled')
        throw new AccountingError(
          'ACCOUNTING_SUB_NOT_CANCELLED',
          'You cannot restart a Subscription that is not cancelled.',
        );
      sub.status = 'active';
      sub.cancelationDate = null;
      this.updatePeriod(sub, postingDate ?? today, today);
      await this.save(sub);
    });
  }

  /** `force_fetch_subscription_updates`. */
  async forceFetch(id: string, today = this.today()): Promise<void> {
    await this.exclusive(id, async () => {
      const sub = await this.mustLoad(id);
      if (today < sub.nextBillingPeriodStart)
        throw new AccountingError(
          'ACCOUNTING_SUB_FUTURE',
          'Subscription for Future dates cannot be processed.',
        );
      const posting =
        sub.generateInvoiceAt === 'beginningOfPeriod'
          ? sub.nextBillingPeriodStart
          : sub.generateInvoiceAt === 'endOfPeriod'
            ? sub.nextBillingPeriodEnd
            : addDays(sub.nextBillingPeriodStart, -sub.numberOfDays);
      await this.process(sub, posting, today);
    });
  }

  // -------------------------------------------------------------------------------------------------------------------
  // The status

  private async setStatus(sub: Sub, posting: string, today: string): Promise<void> {
    const facts = await this.facts(this.connection, sub, today);
    const current = await this.latestInvoice(this.connection, sub);
    sub.currentInvoiceStart = dateText(current?.fromDate) ?? null;
    sub.currentInvoiceEnd = dateText(current?.toDate) ?? null;
    const outcome = subscriptionStatus(facts, posting, today);
    sub.status = outcome.status;
    if (outcome.cancelationDate !== undefined)
      sub.cancelationDate = outcome.cancelationDate;
  }

  /**
   * `refresh_subscription_status`, called when an invoice of the subscription is submitted, cancelled, paid or let go of: the status
   * and the current invoice dates are read again, in the invoice's own transaction. Nothing else is written.
   */
  async refreshStatus(
    tx: DatabaseConnection,
    id: string,
    today = this.today(),
  ): Promise<void> {
    const row = await tx.query
      .selectFrom('subscriptions')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!row || row.subscriptionStatus === 'cancelled') return;
    const partyType = String(row.partyType) as 'customer' | 'supplier';
    const probe = { id, partyType, endDate: dateText(row.endDate), status: String(row.subscriptionStatus) as SubscriptionStatus, trialPeriodEnd: dateText(row.trialPeriodEnd) } as never as Sub;
    const facts = await this.facts(tx, probe, today);
    const current = await this.latestInvoice(tx, probe);
    const outcome = subscriptionStatus(facts, today, today);
    const set: Row = {
      subscriptionStatus: outcome.status,
      currentInvoiceStart: dateText(current?.fromDate) ?? null,
      currentInvoiceEnd: dateText(current?.toDate) ?? null,
    };
    if (outcome.cancelationDate !== undefined)
      set.cancelationDate = outcome.cancelationDate;
    await tx.query.updateTable('subscriptions').set(set).where('id', '=', id).execute();
  }

  private async latestInvoice(
    tx: DatabaseConnection,
    sub: Pick<Sub, 'id' | 'partyType'>,
  ): Promise<Row | undefined> {
    return tx.query
      .selectFrom(INVOICE_OF[sub.partyType].table)
      .selectAll()
      .where('subscription', '=', sub.id)
      .where('status', '!=', 'cancelled')
      .where('isReturn', '=', false)
      .orderBy('toDate', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
  }

  /** What `set_subscription_status` asks of the invoices. */
  private async facts(
    tx: DatabaseConnection,
    sub: Pick<Sub, 'id' | 'partyType' | 'endDate' | 'status' | 'trialPeriodEnd'>,
    today = this.today(),
  ): Promise<StatusFacts> {
    const table = INVOICE_OF[sub.partyType].table;
    const unpaid = await tx.query
      .selectFrom(table)
      .select(['id', 'outstandingAmount'])
      .where('subscription', '=', sub.id)
      .where('status', '=', 'approved')
      .where('isReturn', '=', false)
      .where('paymentStatus', '!=', 'paid')
      .execute<Row>();
    let fullyRefunded = unpaid.length > 0;
    if (fullyRefunded)
      for (const invoice of unpaid) {
        const notes = await tx.query
          .selectFrom(table)
          .select(['grandTotal'])
          .where('returnAgainst', '=', String(invoice.id))
          .where('status', '=', 'approved')
          .execute<Row>();
        const credited = notes.reduce((sum, note) => sum + Number(note.grandTotal), 0);
        if (!(Math.abs(credited) >= Number(invoice.outstandingAmount))) {
          fullyRefunded = false;
          break;
        }
      }
    const current = await this.latestInvoice(tx, sub);
    const settings = await this.settings(tx);
    return {
      status: sub.status,
      endDate: sub.endDate,
      trialling: isTrialling(
        { trialPeriodEnd: sub.trialPeriodEnd } as PeriodState,
        today,
      ),
      hasOutstanding: unpaid.length > 0,
      fullyRefunded,
      current: current
        ? {
            dueDate: dateText(current.dueDate),
            paid: current.paymentStatus === 'paid',
          }
        : null,
      graceDays: settings.gracePeriod,
      cancelAfterGrace: settings.cancelAfterGrace,
    };
  }

  /** `Subscription Settings`: the grace period, whether to cancel after it, whether to prorate. */
  private async settings(
    tx: DatabaseConnection = this.connection,
  ): Promise<{ gracePeriod: number; cancelAfterGrace: boolean; prorate: boolean }> {
    const row = await tx.query
      .selectFrom('accountSettings')
      .select([
        'subscriptionGracePeriod',
        'subscriptionCancelAfterGrace',
        'subscriptionProrate',
      ])
      .where('id', '=', 'main')
      .executeTakeFirst<Row>();
    return {
      gracePeriod: Number(row?.subscriptionGracePeriod ?? 1),
      cancelAfterGrace: flag(row?.subscriptionCancelAfterGrace),
      prorate: row ? flag(row.subscriptionProrate) : true,
    };
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Load and save

  private async mustLoad(id: string): Promise<Sub> {
    const sub = await this.load(id);
    if (!sub)
      throw new AccountingError(
        'ACCOUNTING_SUB_PARTY',
        'The subscription does not exist.',
      );
    return sub;
  }

  private async load(id: string): Promise<Sub | undefined> {
    const row = await this.connection.query
      .selectFrom('subscriptions')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!row) return undefined;
    const lines = await this.connection.query
      .selectFrom('subscriptionPlanDetails')
      .select(['plan', 'qty'])
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    const plans = lines.length
      ? await this.connection.query
          .selectFrom('subscriptionPlans')
          .select(['billingInterval', 'billingIntervalCount'])
          .where('id', 'in', lines.map((line) => String(line.plan)))
          .execute<Row>()
      : [];
    const partyType = String(row.partyType) as 'customer' | 'supplier';
    const count = await this.connection.query
      .selectFrom(INVOICE_OF[partyType].table)
      .select(['id'])
      .where('subscription', '=', id)
      .limit(1)
      .execute<Row>();
    return {
      id,
      row,
      partyType,
      party: String(row.party),
      plans: lines.map((line) => ({ plan: String(line.plan), qty: Number(line.qty) })),
      cycle: cycleOf(plans as never),
      status: String(row.subscriptionStatus) as SubscriptionStatus,
      cancelationDate: dateText(row.cancelationDate) ?? null,
      currentInvoiceStart: dateText(row.currentInvoiceStart) ?? null,
      currentInvoiceEnd: dateText(row.currentInvoiceEnd) ?? null,
      startDate: dateText(row.startDate) ?? '',
      endDate: dateText(row.endDate) ?? null,
      trialPeriodStart: dateText(row.trialPeriodStart) ?? null,
      trialPeriodEnd: dateText(row.trialPeriodEnd) ?? null,
      nextBillingPeriodStart: dateText(row.nextBillingPeriodStart) ?? '',
      nextBillingPeriodEnd: dateText(row.nextBillingPeriodEnd) ?? '',
      followCalendarMonths: flag(row.followCalendarMonths),
      generateInvoiceAt: String(row.generateInvoiceAt) as GenerateAt,
      numberOfDays: Number(row.numberOfDays ?? 0),
      generateNewInvoicesPastDueDate: flag(row.generateNewInvoicesPastDueDate),
      cancelAtPeriodEnd: flag(row.cancelAtPeriodEnd),
      daysUntilDue: Number(row.daysUntilDue ?? 0),
      invoiceCount: count.length,
    };
  }

  /** `save`: only the cells the work changes, and only when one did. */
  private async save(sub: Sub): Promise<void> {
    const changes: Row = {};
    const compare = (name: string, value: unknown, stored: unknown) => {
      if ((value ?? null) !== (stored ?? null)) changes[name] = value ?? null;
    };
    compare('subscriptionStatus', sub.status, sub.row.subscriptionStatus);
    compare('cancelationDate', sub.cancelationDate, dateText(sub.row.cancelationDate));
    compare('currentInvoiceStart', sub.currentInvoiceStart, dateText(sub.row.currentInvoiceStart));
    compare('currentInvoiceEnd', sub.currentInvoiceEnd, dateText(sub.row.currentInvoiceEnd));
    compare('nextBillingPeriodStart', sub.nextBillingPeriodStart, dateText(sub.row.nextBillingPeriodStart));
    compare('nextBillingPeriodEnd', sub.nextBillingPeriodEnd, dateText(sub.row.nextBillingPeriodEnd));
    if (!Object.keys(changes).length) return;
    await this.connection.query
      .updateTable('subscriptions')
      .set({ ...changes, updatedAt: this.now() })
      .where('id', '=', sub.id)
      .execute();
    Object.assign(sub.row, changes);
  }
}
