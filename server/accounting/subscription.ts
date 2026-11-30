import type { DatabaseConnection } from '@nocobase/db';

import { catalog, choice, field, link } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import {
  addDays,
  addMonths,
  addToDate,
  dateDiff,
  firstDayOfMonth,
  lastDayOfMonth,
  relativeParts,
} from './date-math.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { dateText, flag, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';
import { companyToday } from './company-today.js';

/**
 * Subscription (ERPNext `accounts/doctype/subscription`, `subscription_plan`, `subscription_settings`; docs/design/accounting-fields/
 * gd2-nhac-no-lap-lai-bao-cao.md 5; tables in `database/main/migrations/202611292100_accounting_subscription.ts`).
 *
 * This file is the part with no database clock: the two catalogs, their save rules, and the date and status arithmetic as pure
 * functions, ported from `subscription.py` line for line (the daily job and the invoice are in subscription-service.ts). `today` is
 * always passed in: ERPNext reads `nowdate()` and `getdate(None)` (which is today) in many places, and the tests need to fix it.
 */

export const SUBSCRIPTION_PLAN = 'subscriptionPlan';
export const SUBSCRIPTION_PLAN_COLLECTION = 'subscriptionPlans';
export const SUBSCRIPTION = 'subscription';
export const SUBSCRIPTION_COLLECTION = 'subscriptions';
export const SUBSCRIPTION_PLANS = 'plans';
export const SUBSCRIPTION_PARTY_TYPES = ['customer', 'supplier'] as const;
export const BILLING_INTERVALS = ['day', 'week', 'month', 'year'] as const;
export const PRICE_DETERMINATIONS = [
  'fixedRate',
  'basedOnPriceList',
  'monthlyRate',
] as const;
export const SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'gracePeriod',
  'cancelled',
  'unpaid',
  'completed',
  'refunded',
] as const;
/** `GENERATE_AT_END`, `GENERATE_AT_BEGINNING`, `GENERATE_AT_DAYS_BEFORE`. */
export const GENERATE_INVOICE_AT = [
  'endOfPeriod',
  'beginningOfPeriod',
  'daysBefore',
] as const;
export type GenerateAt = (typeof GENERATE_INVOICE_AT)[number];
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

type Row = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------------------------------
// The catalogs

const P = 'accounting.subscriptionPlan';
const S = 'accounting.subscription';

const choose = (
  base: string,
  name: string,
  values: readonly string[],
  extra: { default?: string; required?: boolean } = {},
): DocumentFieldDefinition => ({
  ...choice(name, values, extra),
  title: `${base}.fields.${name}`,
  options: values.map((value) => ({
    value,
    title: `${base}.options.${name}.${value}`,
  })),
});
const own = (
  base: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `${base}.fields.${name}`,
});
const linked = (
  base: string,
  catalogKey: string,
  name: string,
  options: Parameters<typeof link>[1] = {},
): DocumentFieldDefinition => ({
  ...link(catalogKey, { key: name, ...options }),
  title: `${base}.fields.${name}`,
});

const planDeclared = catalog(
  SUBSCRIPTION_PLAN,
  SUBSCRIPTION_PLAN_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'SPL',
  {
    currency: own(P, 'currency', {
      type: 'string',
      maxLength: 8,
      required: true,
      filterable: true,
    }),
    item: linked(P, 'item', 'item', { required: true, late: true }),
    priceDetermination: choose(P, 'priceDetermination', PRICE_DETERMINATIONS),
    cost: own(P, 'cost', { type: 'decimal', min: 0, digits: [21, 9] }),
    // The price list is registered after the plan's own catalog group, like the item's default price list.
    priceList: linked(P, 'priceList', 'priceList', { late: true }),
    billingInterval: choose(P, 'billingInterval', BILLING_INTERVALS, {
      default: 'month',
    }),
    billingIntervalCount: own(P, 'billingIntervalCount', {
      type: 'integer',
      required: true,
      min: 1,
    }),
    costCenter: linked(P, 'costCenter', 'costCenter', {
      pickWhere: { isGroup: false },
    }),
  },
  [],
);
export const SUBSCRIPTION_PLAN_DECLARED: DocumentType =
  defineDocumentType(planDeclared);

const subscriptionDeclared = catalog(
  SUBSCRIPTION,
  SUBSCRIPTION_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'ACC-SUB-',
  {
    partyType: choose(S, 'partyType', SUBSCRIPTION_PARTY_TYPES, {
      default: 'customer',
    }),
    party: own(S, 'party', {
      type: 'string',
      maxLength: 64,
      required: true,
      filterable: true,
      dynamicLink: { typeField: 'partyType', targets: SUBSCRIPTION_PARTY_TYPES },
    }),
    startDate: own(S, 'startDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    endDate: own(S, 'endDate', { type: 'date', filterable: true }),
    trialPeriodStart: own(S, 'trialPeriodStart', { type: 'date' }),
    trialPeriodEnd: own(S, 'trialPeriodEnd', { type: 'date' }),
    subscriptionStatus: choose(S, 'subscriptionStatus', SUBSCRIPTION_STATUSES, {
      default: 'active',
      required: false,
    }),
    cancelationDate: own(S, 'cancelationDate', { type: 'date' }),
    cancelAtPeriodEnd: own(S, 'cancelAtPeriodEnd', {
      type: 'boolean',
      default: false,
    }),
    currentInvoiceStart: own(S, 'currentInvoiceStart', { type: 'date' }),
    currentInvoiceEnd: own(S, 'currentInvoiceEnd', { type: 'date' }),
    nextBillingPeriodStart: own(S, 'nextBillingPeriodStart', {
      type: 'date',
      filterable: true,
    }),
    nextBillingPeriodEnd: own(S, 'nextBillingPeriodEnd', { type: 'date' }),
    daysUntilDue: own(S, 'daysUntilDue', { type: 'integer', min: 0 }),
    generateInvoiceAt: choose(S, 'generateInvoiceAt', GENERATE_INVOICE_AT, {
      default: 'endOfPeriod',
    }),
    numberOfDays: own(S, 'numberOfDays', { type: 'integer', min: 0 }),
    generateNewInvoicesPastDueDate: own(S, 'generateNewInvoicesPastDueDate', {
      type: 'boolean',
      default: false,
    }),
    submitInvoice: own(S, 'submitInvoice', { type: 'boolean', default: true }),
    followCalendarMonths: own(S, 'followCalendarMonths', {
      type: 'boolean',
      default: false,
    }),
    costCenter: linked(S, 'costCenter', 'costCenter', {
      pickWhere: { isGroup: false },
    }),
    salesTaxTemplate: linked(S, 'salesTaxesAndChargesTemplate', 'salesTaxTemplate'),
    purchaseTaxTemplate: linked(
      S,
      'purchaseTaxesAndChargesTemplate',
      'purchaseTaxTemplate',
    ),
    applyAdditionalDiscount: choose(
      S,
      'applyAdditionalDiscount',
      ['grandTotal', 'netTotal'],
      { required: false },
    ),
    additionalDiscountPercentage: own(S, 'additionalDiscountPercentage', {
      type: 'decimal',
      min: 0,
      digits: [21, 9],
    }),
    additionalDiscountAmount: own(S, 'additionalDiscountAmount', {
      type: 'decimal',
      min: 0,
      digits: [21, 9],
    }),
  },
  [
    {
      key: SUBSCRIPTION_PLANS,
      collection: 'subscriptionPlanDetails',
      title: `${S}.lines.plans`,
      fields: {
        plan: linked(S, SUBSCRIPTION_PLAN, 'plan', { required: true }),
        qty: own(S, 'qty', {
          type: 'integer',
          required: true,
          min: 1,
        }),
      },
    },
  ],
);
/** `name` is the code (`ACC-SUB-00001`), so a client need not send one. */
export const SUBSCRIPTION_DECLARED: DocumentType = defineDocumentType({
  ...subscriptionDeclared,
  fields: {
    ...subscriptionDeclared.fields,
    name: field('name', { type: 'string', searchable: true, filterable: true }),
  },
});

// ---------------------------------------------------------------------------------------------------------------------
// Dates: `update_subscription_period` and what it calls

export interface Cycle {
  readonly interval: BillingInterval;
  readonly count: number;
}

/** `get_billing_cycle_data`: the arguments of `add_to_date` that make one billing period (ending the day before the next). */
export function cycleData(
  cycle: Cycle | null,
): { days?: number; months?: number; years?: number } | null {
  if (!cycle) return null;
  switch (cycle.interval) {
    case 'day':
      return { days: cycle.count - 1 };
    case 'week':
      return { days: cycle.count * 7 - 1 };
    case 'month':
      return { months: cycle.count, days: -1 };
    case 'year':
      return { years: cycle.count, days: -1 };
  }
}

export interface PeriodState {
  readonly startDate: string;
  readonly endDate: string | null;
  readonly trialPeriodStart: string | null;
  readonly trialPeriodEnd: string | null;
  readonly nextBillingPeriodStart: string | null;
  readonly nextBillingPeriodEnd: string | null;
  readonly followCalendarMonths: boolean;
  readonly generateInvoiceAt: GenerateAt;
  readonly numberOfDays: number;
}

/** `is_trialling`: there is a trial end, and today has not passed it. */
export const isTrialling = (state: PeriodState, today: string): boolean =>
  !!state.trialPeriodEnd && !(today > state.trialPeriodEnd);

/** `get_current_invoice_start`. */
export function currentInvoiceStart(
  state: PeriodState,
  date: string | null,
  today: string,
): string {
  if (state.trialPeriodEnd && state.trialPeriodEnd > state.startDate)
    return addDays(state.trialPeriodEnd, 1);
  if (date) return date;
  if (state.trialPeriodStart && isTrialling(state, today))
    return state.trialPeriodStart;
  return today;
}

/** `get_current_invoice_end`. */
export function currentInvoiceEnd(
  state: PeriodState,
  date: string,
  cycle: Cycle | null,
  today: string,
): string {
  if (isTrialling(state, today) && date < state.trialPeriodEnd!)
    return state.trialPeriodEnd!;
  const data = cycleData(cycle);
  let end: string;
  if (data) {
    if (state.startDate < date) {
      end = addToDate(state.startDate, data);
      // For cases where the trial period is for an entire billing interval (`getdate(None)` is today).
      if ((state.nextBillingPeriodEnd ?? today) < date)
        end = addToDate(date, data);
    } else end = addToDate(date, data);
  } else end = lastDayOfMonth(date);
  if (state.followCalendarMonths)
    end = lastDayOfMonth(addMonths(date, (cycle?.count ?? 1) - 1));
  if (state.endDate && end > state.endDate) end = state.endDate;
  return end;
}

/** `update_subscription_period(date)`: the period to bill next, as `[start, end]`. */
export function updatePeriod(
  state: PeriodState,
  date: string | null,
  cycle: Cycle | null,
  today: string,
): { start: string; end: string } {
  const start = currentInvoiceStart(state, date, today);
  return { start, end: currentInvoiceEnd({ ...state, nextBillingPeriodStart: start }, start, cycle, today) };
}

/** `_invoice_date_for_period` / `_next_invoice_trigger_date`: the day the invoice of a period becomes due to be made. */
export function triggerDate(
  state: PeriodState,
  start: string,
  end: string,
): string {
  if (state.generateInvoiceAt === 'beginningOfPeriod') return start;
  if (state.generateInvoiceAt === 'daysBefore')
    return addDays(start, -state.numberOfDays);
  return end;
}

/** `_invoice_posting_date`. */
export function invoicePostingDate(
  state: PeriodState,
  start: string,
  end: string,
  postingDate: string | null,
): string {
  if (state.generateInvoiceAt === 'beginningOfPeriod') return start;
  if (state.generateInvoiceAt === 'daysBefore') return postingDate ?? start;
  return end;
}

/** `get_prorata_factor(period_end, period_start, is_prepaid)`: the share of the period that has gone by (`nowdate()` is `today`). */
export function prorataFactor(
  end: string,
  start: string,
  prepaid: boolean,
  today: string,
): number {
  if (prepaid) return 1;
  return (dateDiff(today, start) + 1) / (dateDiff(end, start) + 1);
}

/** `get_prorate_factor(start_date, end_date)` of the Monthly Rate. */
export function monthlyProrateFactor(start: string, end: string): number {
  const skip = dateDiff(start, firstDayOfMonth(start));
  const startMonth = Number(lastDayOfMonth(start).slice(8));
  const left = dateDiff(lastDayOfMonth(end), end);
  const endMonth = Number(lastDayOfMonth(end).slice(8));
  return skip / startMonth + left / endMonth;
}

/** `get_plan_rate` for the Monthly Rate: the months from `start` to `end` times the cost, less the part not used when prorating. */
export function monthlyRate(
  cost: number,
  start: string,
  end: string,
  prorate: boolean,
): number {
  const delta = relativeParts(end, start);
  const months = delta.years * 12 + delta.months + 1;
  let total = cost * months;
  if (prorate) total -= cost * monthlyProrateFactor(start, end);
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------
// The status: `set_subscription_status`

export interface StatusFacts {
  readonly status: SubscriptionStatus;
  readonly endDate: string | null;
  readonly trialling: boolean;
  /** Submitted, not-return invoices that are not paid. */
  readonly hasOutstanding: boolean;
  readonly fullyRefunded: boolean;
  /** The latest invoice that is not cancelled and not a return. */
  readonly current: { readonly dueDate: string | null; readonly paid: boolean } | null;
  readonly graceDays: number;
  readonly cancelAfterGrace: boolean;
}

/**
 * `set_subscription_status(posting_date)`. `posting` is the day the job runs for; `today` is what ERPNext reads as `getdate(None)`
 * in `current_invoice_is_past_due` and `is_past_grace_period`. A cancelled subscription is left as it is.
 */
export function subscriptionStatus(
  facts: StatusFacts,
  posting: string,
  today: string,
): { status: SubscriptionStatus; cancelationDate: string | null | undefined } {
  if (facts.status === 'cancelled')
    return { status: 'cancelled', cancelationDate: undefined };
  const current = facts.current;
  const pastDue =
    !!current && !current.paid && !!current.dueDate && today > current.dueDate;
  const pastGrace =
    pastDue && today > addDays(current.dueDate, facts.graceDays);
  if (facts.trialling) return { status: 'trialing', cancelationDate: undefined };
  if (facts.fullyRefunded && facts.hasOutstanding)
    return { status: 'refunded', cancelationDate: undefined };
  if (!facts.hasOutstanding && facts.endDate && posting > facts.endDate)
    return { status: 'completed', cancelationDate: undefined };
  if (pastGrace) {
    const status: SubscriptionStatus = facts.cancelAfterGrace
      ? 'cancelled'
      : 'unpaid';
    return {
      status,
      cancelationDate: status === 'cancelled' ? posting : null,
    };
  }
  if (pastDue) return { status: 'gracePeriod', cancelationDate: undefined };
  if (!facts.hasOutstanding)
    return { status: 'active', cancelationDate: undefined };
  return { status: facts.status, cancelationDate: undefined };
}

// ---------------------------------------------------------------------------------------------------------------------
// The save rules

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
): never => {
  throw new AccountingError(reason, message, fieldName);
};

/** `validate` of the plan: the interval count is at least 1; a price list plan has a list; a fixed or monthly plan, a cost. */
export function subscriptionPlanRules(): DocumentRules {
  return {
    lines: async (_context, change) => {
      const before = change.before ?? {};
      const merged: Row = { ...before, ...change.values };
      if (Number(merged.billingIntervalCount ?? 1) < 1)
        refuse(
          'ACCOUNTING_SUBPLAN_INTERVAL_COUNT',
          'Billing Interval Count cannot be less than 1',
          'billingIntervalCount',
        );
      const kind = text(merged.priceDetermination);
      if (
        (kind === 'basedOnPriceList' && !text(merged.priceList)) ||
        (kind !== 'basedOnPriceList' && Number(merged.cost ?? 0) < 0)
      )
        refuse(
          'ACCOUNTING_SUBPLAN_PRICE',
          'A price list plan needs a price list, and the cost cannot be negative.',
          kind === 'basedOnPriceList' ? 'priceList' : 'cost',
        );
    },
  };
}

/** The cells only the job and the invoices write. A client's own values for them are put back. */
const DERIVED = [
  'subscriptionStatus',
  'cancelationDate',
  'currentInvoiceStart',
  'currentInvoiceEnd',
  'nextBillingPeriodStart',
  'nextBillingPeriodEnd',
] as const;

export const cycleOf = (
  plans: readonly { billingInterval: unknown; billingIntervalCount: unknown }[],
): Cycle | null => {
  const first = plans[0];
  return first
    ? {
        interval: String(first.billingInterval) as BillingInterval,
        count: Number(first.billingIntervalCount),
      }
    : null;
};

/** The plans the rows name, with what the period needs of them. */
export async function readPlans(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Row[]> {
  if (!ids.length) return [];
  return tx.query
    .selectFrom(SUBSCRIPTION_PLAN_COLLECTION)
    .selectAll()
    .where('id', 'in', [...ids])
    .execute<Row>();
}

export interface SubscriptionRulesDeps {
  readonly today?: () => string;
  /** `after_insert`: called once the new subscription is committed; makes the invoices due up to today. */
  readonly afterInsert?: (id: string) => Promise<void>;
}

/**
 * `validate` of the subscription, in the order ERPNext runs it (trial period, plans' billing cycle, end date, calendar months, the
 * party's currency), and `before_insert` (`update_subscription_period(start_date)`), and `set_subscription_status` on a new record.
 * What the person may not set (the status, the invoice and billing dates) is put back to what it was.
 */
export function subscriptionRules(
  deps: SubscriptionRulesDeps & {
    readonly companyCurrency: (tx: DatabaseConnection) => Promise<string>;
  },
): DocumentRules {
  return {
    afterCreate: async ({ tx }, { id }) => {
      // `after_insert` (subscription.py:113): the first invoice is made on the save, not by the next sweep. It makes documents of its own
      // through the document service, so it waits for this save to commit; a failure is left to the daily sweep (which tries again).
      if (deps.afterInsert) {
        const run = deps.afterInsert;
        tx.afterCommit(async () => {
          await run(id).catch(() => undefined);
        });
      }
    },
    lines: async (context, change) => {
      const { tx } = context;
      const before: Row = change.before ?? {};
      const values = change.values;
      for (const key of DERIVED)
        if (key in values) values[key] = change.id ? before[key] ?? null : null;
      const merged: Row = { ...before, ...values };
      const today = (deps.today ?? (() => companyToday()))();
      const start = dateText(merged.startDate);
      const end = dateText(merged.endDate);
      const trialStart = dateText(merged.trialPeriodStart);
      const trialEnd = dateText(merged.trialPeriodEnd);
      if (!start) return;
      // validate_trial_period.
      if (trialStart && trialEnd && trialEnd < trialStart)
        refuse(
          'ACCOUNTING_SUB_TRIAL_ORDER',
          'Trial Period End Date Cannot be before Trial Period Start Date',
          'trialPeriodEnd',
        );
      if (trialStart && !trialEnd)
        refuse(
          'ACCOUNTING_SUB_TRIAL_END_REQUIRED',
          'Both Trial Period Start Date and Trial Period End Date must be set',
          'trialPeriodEnd',
        );
      if (trialStart && trialStart > start)
        refuse(
          'ACCOUNTING_SUB_TRIAL_AFTER_START',
          'Trial Period Start date cannot be after Subscription Start Date',
          'trialPeriodStart',
        );
      // The plans: those sent, else those stored.
      const rows =
        change.lines?.[SUBSCRIPTION_PLANS] ??
        (change.id
          ? await tx.query
              .selectFrom('subscriptionPlanDetails')
              .selectAll()
              .where('documentId', '=', change.id)
              .orderBy('sort')
              .execute<Row>()
          : []);
      if (!rows.length)
        refuse('ACCOUNTING_SUB_PLANS', 'Add at least one plan.', 'lines.plans');
      const ids = rows.map((row) => String(row.plan));
      if (new Set(ids).size !== ids.length)
        refuse(
          'ACCOUNTING_SUB_PLAN_REPEATED',
          'A plan is listed twice.',
          'lines.plans',
        );
      const plans = await readPlans(tx, ids);
      // validate_plans_billing_cycle: one distinct (interval, count).
      const cycles = new Set(
        plans.map((plan) => `${String(plan.billingInterval)}:${String(plan.billingIntervalCount)}`),
      );
      if (cycles.size > 1)
        refuse(
          'ACCOUNTING_SUB_BILLING_CYCLE',
          'You can only have Plans with the same billing cycle in a Subscription',
          'lines.plans',
        );
      const cycle = cycleOf(plans as never);
      // validate_end_date.
      const data = cycleData(cycle);
      if (data && end && end <= addToDate(start, data))
        refuse(
          'ACCOUNTING_SUB_END_DATE',
          `Subscription End Date must be after ${addToDate(start, data)} as per the subscription plan`,
          'endDate',
        );
      // validate_to_follow_calendar_months.
      if (flag(merged.followCalendarMonths)) {
        if (!end)
          refuse(
            'ACCOUNTING_SUB_CALENDAR_END',
            'Subscription End Date is mandatory to follow calendar months',
            'endDate',
          );
        if (cycle?.interval !== 'month')
          refuse(
            'ACCOUNTING_SUB_CALENDAR_MONTH',
            'Billing Interval in Subscription Plan must be Month to follow calendar months',
            'followCalendarMonths',
          );
      }
      if (
        text(merged.generateInvoiceAt) === 'daysBefore' &&
        Number(merged.numberOfDays ?? 0) < 0
      )
        refuse(
          'ACCOUNTING_SUB_DAYS',
          'Days before the period cannot be negative.',
          'numberOfDays',
        );
      // The party exists, and its billing currency (the company's: a customer or supplier has no currency of its own here) is the plans'.
      const partyType = text(merged.partyType) ?? 'customer';
      const party = await tx.query
        .selectFrom(partyType === 'supplier' ? 'suppliers' : 'customers')
        .select(['id'])
        .where('id', '=', String(merged.party))
        .executeTakeFirst<Row>();
      if (!party)
        refuse(
          'ACCOUNTING_SUB_PARTY',
          'The party must be a customer or a supplier that exists.',
          'party',
        );
      // `validate_party_billing_currency` (subscription.py:380): the plans are in the party's billing currency, else the company's. A party
      // has no currency of its own here (B17 deviation), so the billing currency is the one currency the plans share; the invoice takes
      // the first plan's (`_set_invoice_currency`), and the rate of its day.
      const billing = (plans[0]?.currency as string | undefined) ?? (await deps.companyCurrency(tx));
      const foreign = plans.filter((plan) => plan.currency !== billing);
      if (foreign.length)
        refuse(
          'ACCOUNTING_SUB_CURRENCY',
          `Below Subscription Plans are of different currency to the party default billing currency/Company currency: ${billing}`,
          'lines.plans',
        );
      if (!change.id) {
        // before_insert: the first period to bill.
        const state: PeriodState = {
          startDate: start,
          endDate: end,
          trialPeriodStart: trialStart,
          trialPeriodEnd: trialEnd,
          nextBillingPeriodStart: null,
          nextBillingPeriodEnd: null,
          followCalendarMonths: flag(merged.followCalendarMonths),
          generateInvoiceAt: (text(merged.generateInvoiceAt) ?? 'endOfPeriod') as GenerateAt,
          numberOfDays: Number(merged.numberOfDays ?? 0),
        };
        const period = updatePeriod(state, start, cycle, today);
        values.nextBillingPeriodStart = period.start;
        values.nextBillingPeriodEnd = period.end;
        // `validate` on a new record: `set_subscription_status` (no invoice yet).
        values.subscriptionStatus =
          trialEnd && !(today > trialEnd) ? 'trialing' : 'active';
      } else if (
        (change.lines?.[SUBSCRIPTION_PLANS] || values.startDate !== undefined) &&
        (await hasInvoices(tx, String(merged.partyType), change.id)) &&
        (values.startDate !== undefined
          ? dateText(values.startDate) !== dateText(before.startDate)
          : true)
      ) {
        // The plans and the start date fix the periods already billed: a subscription with invoices keeps them.
        const stored = await tx.query
          .selectFrom('subscriptionPlanDetails')
          .select(['plan', 'qty'])
          .where('documentId', '=', change.id)
          .execute<Row>();
        const changed =
          values.startDate !== undefined ||
          JSON.stringify(
            [...stored].map((row) => [row.plan, Number(row.qty)]).sort(),
          ) !==
            JSON.stringify(
              rows.map((row) => [row.plan, Number(row.qty)]).sort(),
            );
        if (changed)
          refuse(
            'ACCOUNTING_SUB_LOCKED',
            'A subscription with invoices cannot change its plans or its start date.',
            'lines.plans',
          );
      }
    },
  };
}

/** Whether the subscription has made an invoice (not cancelled). */
export async function hasInvoices(
  tx: DatabaseConnection,
  partyType: string,
  id: string,
): Promise<boolean> {
  const found = await tx.query
    .selectFrom(partyType === 'supplier' ? 'purchaseInvoices' : 'salesInvoices')
    .select(['id'])
    .where('subscription', '=', id)
    .where('status', '!=', 'cancelled')
    .limit(1)
    .execute<Row>();
  return found.length > 0;
}
