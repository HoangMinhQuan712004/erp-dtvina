import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import { creditKey } from '../sales/credit-override.js';
import type { JsonObject } from '@nocobase/lifecycle';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import {
  docKey,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { POSTING_INPUT, type PostingGate } from '../process/posting.js';
import { lockEntries } from '../process/progress.js';
import { readCompany } from './company.js';
import { roundOffDimensions } from './dimensions.js';
import { assertNotDeferredInvoice } from './deferred-invoice-rules.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import {
  anyGl,
  balancesOf,
  delinkAdvanceOf,
  delinkPleOf,
  insertAdvance,
  liveAdvanceOf,
  type AdvanceRow,
  glRow,
  ADVANCE_TABLE,
  GL_TABLE,
  insertGl,
  insertPle,
  liveGlOf,
  livePleOf,
  markGlCancelled,
  newId,
  outstandingSums,
  PLE_TABLE,
  releaseOpenItems,
  writeOutstanding,
  type GlRow,
  type OutstandingKey,
  type PleRow,
} from './ledger-sql.js';
import {
  balanceAllowance,
  numberOf,
  precisionOf,
  roundTo,
  roundWith,
  type Round,
} from './posting-math.js';
import {
  NO_GUARDS,
  type DocumentAccountingDefinition,
  type GuardContext,
  type LedgerLine,
  type PartyType,
  type PostingCompany,
  type PostingGuards,
  type PostingIssue,
  type PostingLine,
  type PostingPlan,
  type PostingSettings,
  type PostingWarning,
} from './posting-types.js';
import { noticeStep } from '../documents/step-notices.js';
import { exemptedRolesHeld } from './period.js';
import { asString, dateText, flag, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * The path every posting takes to the ledger: `make_gl_entries` and `make_reverse_gl_entries` of ERPNext
 * (accounts/general_ledger.py), `create_payment_ledger_entry` and `update_voucher_outstanding` (accounts/utils.py), in the
 * order of docs/design/accounting.md 3.5 and 3.6, inside the transaction of the step that approves or cancels the voucher.
 *
 * Every check runs before the first line is written (the voucher's own lines are pure data until step 10), so a refusal needs no
 * undoing. The same code answers the preview of a draft: `collect` gathers the refusals instead of throwing the first.
 */

const CACHE_MS = 30_000;
const RECEIVABLE = 'receivable';
const PAYABLE = 'payable';
const PARTY_TABLES: Readonly<Record<PartyType, string>> = {
  customer: 'customers',
  supplier: 'suppliers',
};

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** An account as the path reads it. */
interface AccountInfo {
  readonly id: string;
  readonly number: string | null;
  readonly name: string;
  readonly isGroup: boolean;
  readonly active: boolean;
  readonly reportType: string | null;
  readonly accountType: string | null;
  readonly accountCurrency: string | null;
  readonly freezeAccount: string | null;
  readonly balanceMustBe: string | null;
}

interface Named {
  readonly id: string;
  readonly name: string;
  readonly isGroup: boolean;
  readonly active: boolean;
  readonly isFrozen: boolean;
}

/** A line the preview shows: the ledger line with the account named. */
export interface PreviewLine extends LedgerLine {
  readonly accountNumber: string | null;
  readonly accountName: string | null;
}

export interface PostingPreview {
  readonly lines: readonly PreviewLine[];
  readonly issues: readonly PostingIssue[];
  /** What a posting would say and let through (a budget set to `Warn`). */
  readonly warnings: readonly PostingWarning[];
  readonly totalDebit: number;
  readonly totalCredit: number;
  readonly postingDate: string | null;
}

export interface PostingRequest {
  readonly type: string;
  readonly id: string;
  readonly actorId: string | null;
  readonly plan?: PostingPlan | undefined;
}

export interface PostingOutcome {
  readonly status: 'posted' | 'pending' | 'empty' | 'reversed' | 'unposted';
  readonly entries: number;
  readonly paymentLedger: number;
}

export interface PostingDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  /** Whether the person holds the role: the people who may write to frozen accounts. */
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
  /** Makes the fiscal year of a day that has none, when the installation does that itself (Kế toán off). */
  readonly openYear?: (
    connection: DatabaseConnection,
    day: string,
  ) => Promise<void>;
  /**
   * Kế toán is off: an account that must stay on one side is not checked, because what would fill the cash and the bank
   * (capital, receipts) is never entered then, and the refusal would name an account to someone who may see none.
   */
  readonly booksOff?: (connection: DatabaseConnection) => Promise<boolean>;
}

/** Splits `'2026-11-28'`-like date text; a `Date` goes through the company's calendar day. */
const dayOf = (value: unknown): string | null => dateText(value);

/** What a type that posts by its own path does at a step (see `PostingService.useStepHandler`). */
export type PostingStepHandler = (
  tx: DatabaseConnection,
  step: Parameters<PostingGate['afterStep']>[1],
  plan: PostingPlan | undefined,
) => Promise<void>;

/** A voucher of this type was cancelled in this transaction (see `PostingService.useCancelListener`). */
export type PostingCancelListener = (
  tx: DatabaseConnection,
  voucher: {
    readonly type: string;
    readonly id: string;
    /** The person who took the step (none for the system). */
    readonly actorId?: string | null;
  },
) => Promise<void>;

export class PostingService implements PostingGate {
  private guards: PostingGuards = NO_GUARDS;
  private cached:
    | { at: number; company: PostingCompany; settings: PostingSettings }
    | undefined;
  private readonly tables = new Map<string, string>();
  /** The types that reach the ledger by a path of their own (the period closing voucher, B10), see {@link useStepHandler}. */
  private readonly stepHandlers = new Map<string, PostingStepHandler>();
  /** What else wants to know that a posted voucher was cancelled (a bank transaction lets the voucher go, B15). */
  private readonly cancelListeners = new Set<PostingCancelListener>();
  /** What else wants to know that a voucher was posted (B17: a payment's exchange gain or loss is booked once it is). */
  private readonly postListeners = new Set<PostingCancelListener>();
  /** The clock of "today" for a reversal in an immutable ledger; the tests set it. */
  now: () => Date = () => new Date();

  constructor(private readonly deps: PostingDeps) {
    // The one service of the application, for the hooks that run outside a request (`postingInUse`).
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- registration of the singleton
    activePosting = this;
  }

  /** Installs the checks of B8 and the later phases; returns the way back. */
  useGuards(guards: PostingGuards): () => void {
    const previous = this.guards;
    this.guards = guards;
    return () => {
      if (this.guards === guards) this.guards = previous;
    };
  }

  /**
   * A type that posts by its own path takes the step instead of the ten steps of docs/design/accounting.md 3.5: the period closing
   * voucher writes its entries from a job over the days of its period (period-closing.ts). The handler runs where `afterStep`
   * runs, in the step's transaction. Returns the way back.
   */
  useStepHandler(type: string, handler: PostingStepHandler): () => void {
    this.stepHandlers.set(type, handler);
    return () => {
      if (this.stepHandlers.get(type) === handler)
        this.stepHandlers.delete(type);
    };
  }

  /**
   * Runs `listener` in the transaction of every cancel step of a voucher that posts to the ledger, after its entries are reversed
   * (ERPNext's `on_cancel` hooks of other apps: `remove_from_bank_transaction`). Returns the way back.
   */
  useCancelListener(listener: PostingCancelListener): () => void {
    this.cancelListeners.add(listener);
    return () => {
      this.cancelListeners.delete(listener);
    };
  }

  /**
   * Runs `listener` in the transaction of every approval step that posted a voucher to the ledger (`on_submit` hooks of other apps:
   * ERPNext's `make_exchange_gain_loss_journal` of a payment entry). Returns the way back.
   */
  usePostListener(listener: PostingCancelListener): () => void {
    this.postListeners.add(listener);
    return () => {
      this.postListeners.delete(listener);
    };
  }

  /** The company and settings were saved: read them again (the cache of 30 s, as numbering forgets its patterns). */
  forget(): void {
    this.cached = undefined;
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private accountingOf(type: DocumentType): DocumentAccountingDefinition {
    if (!type.accounting)
      throw new Error(`The document type ${type.key} declares no accounting.`);
    return type.accounting;
  }

  /** The declarations the path reads: the company and Accounts Settings, kept 30 s. */
  async declarations(
    connection: DatabaseConnection,
  ): Promise<{ company: PostingCompany; settings: PostingSettings }> {
    const cached = this.cached;
    if (cached && Date.now() - cached.at < CACHE_MS) return cached;
    const [company, settings] = [
      await readCompany(connection),
      await readSettings(connection),
    ];
    const next = {
      at: Date.now(),
      company: {
        defaultCurrency: company.defaultCurrency,
        roundOffAccount: company.roundOffAccount,
        roundOffForOpening: company.roundOffForOpening,
        roundOffCostCenter: company.roundOffCostCenter,
        costCenter: company.costCenter,
        defaultExpenseAccount: company.defaultExpenseAccount,
        roleAllowedForFrozenEntries: company.roleAllowedForFrozenEntries,
        exceptionBudgetApproverRole: company.exceptionBudgetApproverRole,
        accountsFrozenTillDate: company.accountsFrozenTillDate,
      },
      settings: {
        mergeSimilarAccountHeads: settings.mergeSimilarAccountHeads,
        enableImmutableLedger: settings.enableImmutableLedger,
        previewMode: settings.previewMode,
        generalLedgerRemarksLength: settings.generalLedgerRemarksLength,
        receivablePayableRemarksLength: settings.receivablePayableRemarksLength,
        roundingMethod: settings.roundingMethod,
        creditController: settings.creditController,
        enableOverdueBillingThreshold: settings.enableOverdueBillingThreshold,
        roleAllowedToBypassOverdueBilling:
          settings.roleAllowedToBypassOverdueBilling,
      },
    };
    this.cached = next;
    return next;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The gate

  async prepare(input: {
    readonly type: string;
    readonly userId: string;
  }): Promise<Record<string, unknown> | undefined> {
    const type = this.deps.registry.get(input.type);
    if (!type?.accounting && !this.stepHandlers.has(input.type))
      return undefined;
    const { company, settings } = await this.declarations(this.connection);
    const holds = async (role: string | null): Promise<boolean> =>
      role ? this.deps.holdsRole(input.userId, role) : false;
    const plan: PostingPlan = {
      company,
      settings,
      bypassFrozen: await holds(company.roleAllowedForFrozenEntries),
      bypassCredit: await holds(creditKey(settings.creditController)),
      bypassOverdue: await holds(settings.roleAllowedToBypassOverdueBilling),
      bypassBudget: await holds(company.exceptionBudgetApproverRole),
      exemptedRoles: await exemptedRolesHeld(this.connection, (role) =>
        holds(role),
      ),
    };
    return { [POSTING_INPUT]: plan as unknown as JsonObject };
  }

  async afterStep(
    tx: DatabaseConnection,
    step: Parameters<PostingGate['afterStep']>[1],
  ): Promise<void> {
    const own = this.stepHandlers.get(step.type);
    if (own) {
      await own(tx, step, planOf(step.input[POSTING_INPUT]));
      return;
    }
    const type = this.deps.registry.get(step.type);
    if (!type?.accounting) return;
    const plan = planOf(step.input[POSTING_INPUT]);
    const request: PostingRequest = {
      type: step.type,
      id: step.id,
      actorId: step.system ? null : step.actorId,
      plan,
    };
    // Gửi duyệt that approves at once, or the approval engine's Duyệt: the document is Đã duyệt (docs/design/accounting.md
    // 3.4). The automatic `revert` of an execution part also ends at Đã duyệt, and posts nothing.
    if (
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve')
    ) {
      await this.post(tx, request);
      await type.accounting.afterStep?.(tx, {
        id: step.id,
        cancelling: false,
        actorId: request.actorId,
        plan,
      });
      for (const listener of this.postListeners)
        await listener(tx, {
          type: step.type,
          id: step.id,
          actorId: request.actorId,
        });
    } else if (step.to === 'cancelled' && step.transition === 'cancel') {
      await this.reverse(tx, request);
      await type.accounting.afterStep?.(tx, {
        id: step.id,
        cancelling: true,
        actorId: request.actorId,
        plan,
      });
      for (const listener of this.cancelListeners)
        await listener(tx, {
          type: step.type,
          id: step.id,
          actorId: request.actorId,
        });
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Posting

  /** Posts a voucher that is Đã duyệt: the ten steps of docs/design/accounting.md 3.5. */
  async post(
    tx: DatabaseConnection,
    request: PostingRequest,
    options: { readonly force?: boolean; readonly fromRepost?: boolean } = {},
  ): Promise<PostingOutcome> {
    const type = this.deps.registry.get(request.type);
    if (!type) throw new Error(`Unknown document type ${request.type}.`);
    const def = this.accountingOf(type);
    const record = await this.readRecord(tx, type, request.id);
    const status = text(record.postingStatus);
    // Posted once: a repeated call (a retried job, a second step) writes nothing.
    if (status === 'posted' || status === 'reversed')
      return { status: 'unposted', entries: 0, paymentLedger: 0 };
    const lineRows = await this.readLines(tx, type, request.id);
    if (!options.force && def.deferred?.(record, countsOf(lineRows)) === true) {
      await this.setStatus(tx, type, request.id, 'pending');
      return { status: 'pending', entries: 0, paymentLedger: 0 };
    }
    const prepared = await this.prepareEntries(tx, {
      type,
      def,
      record,
      lineRows,
      voucherId: request.id,
      actorId: request.actorId,
      plan: request.plan,
      collect: false,
      fromRepost: options.fromRepost === true,
    });
    if (!prepared.lines.length && !prepared.ple.length) {
      await this.setStatus(tx, type, request.id, 'posted');
      return { status: 'empty', entries: 0, paymentLedger: 0 };
    }
    // Step 10: the lock on the vouchers this one pays, in key order, before the first row is written.
    const touched = outstandingKeys(this.deps.registry, prepared.ple);
    await lockEntries(
      tx,
      touched.map((key) => docKey(key.type, key.id)),
    );
    const createdAt = this.now();
    await insertPle(
      tx,
      prepared.ple.map((row) => ({ ...row, created_at: createdAt })),
    );
    await insertAdvance(
      tx,
      prepared.advance.map((row) => ({ ...row, created_at: createdAt })),
    );
    await insertGl(
      tx,
      prepared.lines.map((line, index) =>
        glRow({
          line,
          postingDate: prepared.postingDate,
          fiscalYear: prepared.fiscalYear,
          voucherType: type.key,
          voucherNo: request.id,
          voucherNumber: line.voucherNumber ?? text(record.number),
          voucherSubtype: prepared.subtype,
          isCancelled: false,
          sort: index,
          createdAt,
        }),
      ),
    );
    await this.recomputeOutstanding(tx, touched);
    await this.setStatus(tx, type, request.id, 'posted');
    this.tellWarnings(prepared.warnings);
    return {
      status: 'posted',
      entries: prepared.lines.length,
      paymentLedger: prepared.ple.length,
    };
  }

  /**
   * What the posting said and let through (a budget set to `Warn`, or one a person with the exception role went over) goes to the
   * person who pressed the step, in the answer of the step, and is not kept (ERPNext's `msgprint`, budget_controller.py:299,377).
   * A background posting has nobody to tell.
   */
  private tellWarnings(warnings: readonly PostingWarning[]): void {
    for (const warning of warnings)
      noticeStep({ kind: warning.kind, data: warning.data });
  }

  /** The background job of a deferred voucher: posts it now, as one transaction (accounting.md 3.4). */
  async postPending(
    tx: DatabaseConnection,
    request: PostingRequest,
  ): Promise<PostingOutcome> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    // Two processes may run the job of one voucher (a retry, a second worker): the voucher's registry row is locked, so the
    // second reads "posted" after the first commits and writes nothing.
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (
      text(record.postingStatus) !== 'pending' ||
      record.status !== 'approved'
    )
      return { status: 'unposted', entries: 0, paymentLedger: 0 };
    return this.post(tx, request, { force: true });
  }

  /**
   * `reconcile_against_document` and `repost_advance_payment_ledger` (utils.py:630, :1177): the payment ledger rows and the advance
   * ledger rows of a posted voucher are deleted and made again from what the voucher now says, the general ledger untouched. A
   * payment entry that was allocated to an invoice afterwards (or let go of one) calls this, and B7b's reconciliation tool will.
   * The vouchers the old rows and the new ones point at are read back, in key order, as a posting does. Nothing is checked here
   * but what `build` checks: the general ledger did not change, so no period or freezing date is in the way.
   */
  async rebuildPaymentLedger(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      /** Repost Payment Ledger (`repost_payment_ledger`): the old rows are deleted, not delinked (a ledger that may be changed). */
      readonly purge?: boolean;
    },
  ): Promise<{ readonly paymentLedger: number }> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    const def = type.accounting;
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (text(record.postingStatus) !== 'posted') return { paymentLedger: 0 };
    const postingDate = dayOf(record[def.postingDate]);
    if (!postingDate) return { paymentLedger: 0 };
    const { company, settings } = await this.declarations(tx);
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const built = await def.build({
      connection: tx,
      type: type.key,
      record,
      lines: await this.readLines(tx, type, request.id),
      company,
      settings,
    });
    const defaults = {
      party: def.party?.(record) ?? null,
      dueDate: def.dueDate ? dayOf(record[def.dueDate]) : null,
      isOpening: def.isOpening ? flag(record[def.isOpening]) : false,
      remarks: def.remarks ? text(record[def.remarks]) : null,
    };
    const currencies = await this.accountCurrencies(tx, built);
    let lines = built.map((line, index) =>
      normalize(
        line,
        index + 1,
        company,
        settings,
        defaults,
        precision,
        round,
        currencies,
      ),
    );
    const exempt = def.skipBalanceCheck?.(record) === true;
    if (def.mergeWhenEnabled === true && settings.mergeSimilarAccountHeads)
      lines = mergeSimilar(lines, precision, exempt, round);
    lines = lines.map(toggleNegative);
    const accounts = await this.readAccounts(
      tx,
      lines.map((line) => line.account),
    );
    const ledger = {
      round,
      type: type.key,
      id: request.id,
      postingDate,
      remarksLength: settings.receivablePayableRemarksLength,
    };
    const ple = this.paymentLedgerRows(lines, accounts, ledger);
    const advance = this.advanceLedgerRows(lines, accounts, ledger);
    const oldPle = await livePleOf(tx, type.key, request.id);
    const touched = outstandingKeys(this.deps.registry, [...oldPle, ...ple]);
    await lockEntries(
      tx,
      touched.map((key) => docKey(key.type, key.id)),
    );
    const createdAt = this.now();
    if (request.purge === true && !settings.enableImmutableLedger) {
      const knex = await tx.client<Knex>();
      await releaseOpenItems(tx, oldPle);
      await knex(PLE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .delete();
      await knex(ADVANCE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .delete();
    } else {
      await delinkPleOf(tx, type.key, request.id);
      await delinkAdvanceOf(tx, type.key, request.id);
    }
    await insertPle(
      tx,
      ple.map((row) => ({ ...row, created_at: createdAt })),
    );
    await insertAdvance(
      tx,
      advance.map((row) => ({ ...row, created_at: createdAt })),
    );
    await this.recomputeOutstanding(tx, touched);
    return { paymentLedger: ple.length };
  }

  /**
   * `make_advance_gl_entries` (payment_entry.py:1525): a payment booked in the party's advance account (`book_advance_payments_in_
   * separate_party_account`) that is allocated to an invoice afterwards moves the allocated amount, in the general ledger, from the
   * advance account to the invoice's receivable or payable account, on the day the reconciliation takes effect. The builder marks the
   * two lines of each reference `transfer` and names the reference row in `voucherDetailNo`; the ones the ledger does not hold yet are
   * written here, with their payment ledger rows, and the vouchers they pay are read back. Nothing else of the voucher changes.
   */
  async postAdvanceTransfers(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ): Promise<{ readonly entries: number }> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    const def = type.accounting;
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (text(record.postingStatus) !== 'posted') return { entries: 0 };
    const voucherDate = dayOf(record[def.postingDate]);
    if (!voucherDate) return { entries: 0 };
    const { company, settings } = request.plan ?? (await this.declarations(tx));
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const built = await def.build({
      connection: tx,
      type: type.key,
      record,
      lines: await this.readLines(tx, type, request.id),
      company,
      settings,
    });
    const defaults = {
      party: def.party?.(record) ?? null,
      dueDate: def.dueDate ? dayOf(record[def.dueDate]) : null,
      isOpening: def.isOpening ? flag(record[def.isOpening]) : false,
      remarks: def.remarks ? text(record[def.remarks]) : null,
    };
    const currencies = await this.accountCurrencies(tx, built);
    const lines = built
      .map((line, index) =>
        normalize(
          line,
          index + 1,
          company,
          settings,
          defaults,
          precision,
          round,
          currencies,
        ),
      )
      .map(toggleNegative);
    const live = await liveGlOf(tx, type.key, request.id, true);
    const written = new Set(
      live.map((row) => text(row.voucher_detail_no)).filter(Boolean),
    );
    const fresh = lines.filter(
      (line) =>
        line.transfer &&
        line.voucherDetailNo &&
        !written.has(line.voucherDetailNo),
    );
    if (!fresh.length) return { entries: 0 };
    const context: GuardContext = {
      connection: tx,
      type: type.key,
      voucherId: request.id,
      record,
      cancelling: false,
      actorId: request.actorId ?? null,
      bypassFrozen: request.plan?.bypassFrozen ?? false,
      exemptedRoles: request.plan?.exemptedRoles ?? [],
      company,
      settings,
    };
    const years = new Map<string, string>();
    for (const day of new Set(
      fresh.map((line) => line.postingDate ?? voucherDate),
    )) {
      await this.guards.validateFrozenDate(context, day);
      const year = await this.fiscalYearOf(tx, day);
      if (!year)
        throw new AccountingError(
          'ACCOUNTING_GL_NO_FISCAL_YEAR',
          `No fiscal year contains ${day}.`,
        );
      years.set(day, year);
    }
    const accounts = await this.readAccounts(
      tx,
      fresh.map((line) => line.account),
    );
    const ple = this.paymentLedgerRows(fresh, accounts, {
      round,
      type: type.key,
      id: request.id,
      postingDate: voucherDate,
      remarksLength: settings.receivablePayableRemarksLength,
    });
    const touched = outstandingKeys(this.deps.registry, ple);
    await lockEntries(
      tx,
      touched.map((key) => docKey(key.type, key.id)),
    );
    const createdAt = this.now();
    await insertPle(
      tx,
      ple.map((row) => ({ ...row, created_at: createdAt })),
    );
    const base =
      live.reduce((max, row) => Math.max(max, numberOf(row.sort)), -1) + 1;
    await insertGl(
      tx,
      fresh.map((line, index) => {
        const day = line.postingDate ?? voucherDate;
        return glRow({
          line,
          postingDate: day,
          fiscalYear: years.get(day) ?? null,
          voucherType: type.key,
          voucherNo: request.id,
          voucherNumber: line.voucherNumber ?? text(record.number),
          voucherSubtype:
            typeof def.subtype === 'function'
              ? (def.subtype(record) ?? null)
              : def.subtype
                ? text(record[def.subtype])
                : null,
          isCancelled: false,
          sort: base + index,
          createdAt,
        });
      }),
    );
    await this.recomputeOutstanding(tx, touched);
    return { entries: fresh.length };
  }

  /**
   * The other half (`make_advance_gl_entries(cancel=1)`, a partial cancel): the lines that moved the advance to one reference are
   * reversed, and the payment ledger rows of the reference let go, when the reference is taken away again.
   */
  async reverseAdvanceTransfers(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      readonly detailNos: readonly string[];
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ): Promise<{ readonly entries: number }> {
    if (!request.detailNos.length) return { entries: 0 };
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    const { company, settings } = request.plan ?? (await this.declarations(tx));
    const live = (await liveGlOf(tx, type.key, request.id, true)).filter(
      (row) => request.detailNos.includes(String(row.voucher_detail_no)),
    );
    const knex = await tx.client<Knex>();
    const oldPle = (await livePleOf(tx, type.key, request.id)).filter((row) =>
      request.detailNos.includes(String(row.voucher_detail_no)),
    );
    if (!live.length && !oldPle.length) return { entries: 0 };
    const immutable = settings.enableImmutableLedger;
    const today = this.today();
    const context: GuardContext = {
      connection: tx,
      type: type.key,
      voucherId: request.id,
      record,
      cancelling: true,
      actorId: request.actorId ?? null,
      bypassFrozen: request.plan?.bypassFrozen ?? false,
      exemptedRoles: request.plan?.exemptedRoles ?? [],
      company,
      settings,
    };
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const dates = new Set(
      live.map((row) =>
        immutable ? today : (dayOf(row.posting_date) ?? today),
      ),
    );
    for (const day of dates) await this.guards.validateFrozenDate(context, day);
    const createdAt = this.now();
    const touched = outstandingKeys(this.deps.registry, oldPle);
    await lockEntries(
      tx,
      touched.map((key) => docKey(key.type, key.id)),
    );
    if (!immutable) {
      await knex(GL_TABLE)
        .whereIn(
          'id',
          live.map((row) => String(row.id)),
        )
        .update({ is_cancelled: true });
      await releaseOpenItems(tx, oldPle);
      await knex(PLE_TABLE)
        .whereIn(
          'id',
          oldPle.map((row) => String(row.id)),
        )
        .update({ delinked: true });
    }
    const number = text(record.number) ?? request.id;
    const base =
      live.reduce((max, row) => Math.max(max, numberOf(row.sort)), -1) + 1;
    const fiscalYear = immutable ? await this.fiscalYearOf(tx, today) : null;
    await insertPle(
      tx,
      oldPle.map((row) => ({
        ...row,
        id: newId(),
        posting_date: immutable ? today : row.posting_date,
        amount: -numberOf(row.amount),
        amount_in_account_currency: -numberOf(row.amount_in_account_currency),
        delinked: !immutable,
        created_at: createdAt,
      })),
    );
    await insertGl(
      tx,
      live
        .map((row) => reversed(row))
        .filter(
          (row) =>
            round(numberOf(row.debit), precision) !== 0 ||
            round(numberOf(row.credit), precision) !== 0,
        )
        .map((row, index) => ({
          ...row,
          id: newId(),
          remarks: `On cancellation of ${number}`,
          is_cancelled: !immutable,
          posting_date: immutable ? today : row.posting_date,
          fiscal_year: immutable ? fiscalYear : row.fiscal_year,
          sort: base + index,
          created_at: createdAt,
        })),
    );
    await this.recomputeOutstanding(tx, touched);
    return { entries: live.length };
  }

  /**
   * B19: the entries a deferral run writes straight to the ledger (`book_deferred_income_or_expense`, direct mode;
   * gd3-ngan-sach-phan-bo.md 3.3, decision 7). They are written under the invoice they belong to (`voucher_type` the invoice,
   * `voucher_detail_no` the row) and name the run in `against_voucher`, so cancelling the run finds them and cancelling the invoice
   * reverses them with the rest of its entries. They go through the same checks as any posting (budget, closed period, frozen date,
   * disabled accounts, dimensions, balance), on `bookingDate`, which the caller has already moved past a frozen date.
   */
  async postDeferredEntries(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      readonly bookingDate: string;
      readonly lines: readonly PostingLine[];
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ): Promise<{ readonly entries: number }> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (text(record.postingStatus) !== 'posted' || record.status !== 'approved')
      return { entries: 0 };
    const prepared = await this.prepareEntries(tx, {
      type,
      def: { postingDate: '__bookingDate', build: () => request.lines },
      record: { ...record, __bookingDate: request.bookingDate },
      lineRows: {},
      voucherId: request.id,
      actorId: request.actorId ?? null,
      plan: request.plan,
      collect: false,
    });
    if (!prepared.lines.length && !prepared.ple.length) return { entries: 0 };
    const live = await liveGlOf(tx, type.key, request.id, true);
    const base =
      live.reduce((max, row) => Math.max(max, numberOf(row.sort)), -1) + 1;
    const createdAt = this.now();
    await insertGl(
      tx,
      prepared.lines.map((line, index) =>
        glRow({
          line,
          postingDate: prepared.postingDate,
          fiscalYear: prepared.fiscalYear,
          voucherType: type.key,
          voucherNo: request.id,
          voucherNumber: line.voucherNumber ?? text(record.number),
          voucherSubtype: null,
          isCancelled: false,
          sort: base + index,
          createdAt,
        }),
      ),
    );
    // A line on a party account also moves what is owed (a supplier's adjustment of goods returned).
    if (prepared.ple.length) {
      const touched = outstandingKeys(this.deps.registry, prepared.ple);
      await lockEntries(
        tx,
        touched.map((key) => docKey(key.type, key.id)),
      );
      await insertPle(
        tx,
        prepared.ple.map((row) => ({ ...row, created_at: createdAt })),
      );
      await this.recomputeOutstanding(tx, touched);
    }
    return { entries: prepared.lines.length };
  }

  /**
   * B19: Process Deferred Accounting `on_cancel` (process_deferred_accounting.py): the entries the run wrote (`against_voucher` the
   * run) are reversed, in the voucher each was written under. Journal entries a run made are not touched (ERPNext leaves them).
   */
  async reverseDeferredEntries(
    tx: DatabaseConnection,
    request: {
      readonly processType: string;
      readonly processId: string;
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ): Promise<{ readonly entries: number }> {
    const knex = await tx.client<Knex>();
    const written = (await knex(GL_TABLE)
      .select('voucher_type', 'voucher_no')
      .where({
        against_voucher_type: request.processType,
        against_voucher: request.processId,
        is_cancelled: false,
      })
      .groupBy('voucher_type', 'voucher_no')
      .orderBy('voucher_no')) as { voucher_type: string; voucher_no: string }[];
    if (!written.length) return { entries: 0 };
    await lockEntries(
      tx,
      written.map((row) => docKey(row.voucher_type, row.voucher_no)),
    );
    const { company, settings } = request.plan ?? (await this.declarations(tx));
    const immutable = settings.enableImmutableLedger;
    const today = this.today();
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const createdAt = this.now();
    let entries = 0;
    for (const voucher of written) {
      const type = this.deps.registry.get(voucher.voucher_type);
      const record = type
        ? await this.readRecord(tx, type, voucher.voucher_no)
        : {};
      const live = (
        await liveGlOf(tx, voucher.voucher_type, voucher.voucher_no, true)
      ).filter(
        (row) =>
          row.against_voucher_type === request.processType &&
          row.against_voucher === request.processId,
      );
      if (!live.length) continue;
      const context: GuardContext = {
        connection: tx,
        type: voucher.voucher_type,
        voucherId: voucher.voucher_no,
        record,
        cancelling: true,
        actorId: request.actorId ?? null,
        bypassFrozen: request.plan?.bypassFrozen ?? false,
        exemptedRoles: request.plan?.exemptedRoles ?? [],
        company,
        settings,
      };
      for (const day of new Set(
        live.map((row) =>
          immutable ? today : (dayOf(row.posting_date) ?? today),
        ),
      ))
        await this.guards.validateFrozenDate(context, day);
      if (!immutable)
        await knex(GL_TABLE)
          .whereIn(
            'id',
            live.map((row) => String(row.id)),
          )
          .update({ is_cancelled: true });
      const base =
        Math.max(
          -1,
          ...(
            (await knex(GL_TABLE).max('sort as top').where({
              voucher_type: voucher.voucher_type,
              voucher_no: voucher.voucher_no,
            })) as { top: unknown }[]
          ).map((row) => numberOf(row.top)),
        ) + 1;
      const fiscalYear = immutable ? await this.fiscalYearOf(tx, today) : null;
      const number = text(record.number) ?? voucher.voucher_no;
      const rows = live
        .map((row) => reversed(row))
        .filter(
          (row) =>
            round(numberOf(row.debit), precision) !== 0 ||
            round(numberOf(row.credit), precision) !== 0,
        )
        .map((row, index) => ({
          ...row,
          id: newId(),
          remarks: `On cancellation of ${number}`,
          is_cancelled: !immutable,
          posting_date: immutable ? today : row.posting_date,
          fiscal_year: immutable ? fiscalYear : row.fiscal_year,
          sort: base + index,
          created_at: createdAt,
        }));
      await insertGl(tx, rows);
      entries += rows.length;
    }
    return { entries };
  }

  /**
   * `Repost Accounting Ledger` for one voucher (accounts/doctype/repost_accounting_ledger, called by `repost_accounting_entries`
   * after an edit of an approved voucher, accounts_controller.py:1596): the entries the voucher made are written again from what
   * it now says. A ledger that may be changed has its entries and its payment ledger rows deleted and made again (the vouchers
   * they pointed at are read back); an immutable ledger (`enableImmutableLedger`) reverses them and writes new ones. The
   * posting date, the freezing date and every check of a posting apply to the new entries, so a voucher in a closed period is
   * refused, and the whole edit with it.
   */
  async repost(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      readonly actorId?: string | null;
    },
  ): Promise<PostingOutcome> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (text(record.postingStatus) !== 'posted' || record.status !== 'approved')
      return { status: 'unposted', entries: 0, paymentLedger: 0 };
    await assertNotDeferredInvoice(tx, type.key, request.id);
    const { settings } = await this.declarations(tx);
    if (settings.enableImmutableLedger) {
      await this.reverse(tx, {
        type: type.key,
        id: request.id,
        actorId: request.actorId ?? null,
      });
    } else {
      const oldPle = await livePleOf(tx, type.key, request.id);
      const touched = outstandingKeys(this.deps.registry, oldPle);
      await lockEntries(
        tx,
        touched.map((key) => docKey(key.type, key.id)),
      );
      const knex = await tx.client<Knex>();
      await knex(GL_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .where('is_cancelled', false)
        .delete();
      await releaseOpenItems(tx, oldPle);
      await knex(PLE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .where('delinked', false)
        .delete();
      await knex(ADVANCE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .where('delinked', false)
        .delete();
      await this.recomputeOutstanding(tx, touched);
    }
    await this.setStatus(tx, type, request.id, 'pending');
    return this.post(
      tx,
      { type: type.key, id: request.id, actorId: request.actorId ?? null },
      { force: true, fromRepost: true },
    );
  }

  /**
   * One voucher of a Repost Accounting Ledger (`repost_accounting_ledger.py` `repost`): with `deleteCancelledEntries` every
   * ledger row the voucher ever made (live or cancelled) is deleted and the voucher is posted again; without it the live rows are
   * reversed (`make_gl_entries_on_cancel(from_repost=True)`) and posted again. The
   * posting date, freezing date, closed periods and every check of a posting apply to the new entries.
   */
  async repostVoucher(
    tx: DatabaseConnection,
    request: {
      readonly type: string;
      readonly id: string;
      readonly actorId?: string | null;
      readonly deleteCancelledEntries: boolean;
    },
  ): Promise<PostingOutcome> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    await lockEntries(tx, [docKey(type.key, request.id)]);
    const record = await this.readRecord(tx, type, request.id);
    if (text(record.postingStatus) !== 'posted' || record.status !== 'approved')
      return { status: 'unposted', entries: 0, paymentLedger: 0 };
    await assertNotDeferredInvoice(tx, type.key, request.id);
    if (request.deleteCancelledEntries) {
      // A refusal of the new posting (closed period, freezing date) rolls this whole transaction back, the deletion with it.
      const oldPle = await livePleOf(tx, type.key, request.id);
      const touched = outstandingKeys(this.deps.registry, oldPle);
      await lockEntries(
        tx,
        touched.map((key) => docKey(key.type, key.id)),
      );
      const knex = await tx.client<Knex>();
      await knex(GL_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .delete();
      await releaseOpenItems(tx, oldPle);
      await knex(PLE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .delete();
      await knex(ADVANCE_TABLE)
        .where({ voucher_type: type.key, voucher_no: request.id })
        .delete();
      await this.recomputeOutstanding(tx, touched);
    } else {
      await this.reverse(tx, {
        type: type.key,
        id: request.id,
        actorId: request.actorId ?? null,
      });
    }
    await this.setStatus(tx, type, request.id, 'pending');
    return this.post(
      tx,
      { type: type.key, id: request.id, actorId: request.actorId ?? null },
      { force: true, fromRepost: true },
    );
  }

  /** The registry of document types the service reads (the after-approval checks use it). */
  registryOf(): DocumentRegistry {
    return this.deps.registry;
  }

  /** The preview of a draft (or any voucher): the lines the path would write and the reasons it would refuse. Writes nothing. */
  async preview(
    connection: DatabaseConnection,
    request: PostingRequest,
  ): Promise<PostingPreview> {
    const type = this.deps.registry.get(request.type);
    if (!type?.accounting)
      throw new Error(`The document type ${request.type} posts nothing.`);
    const record = await this.readRecord(connection, type, request.id);
    const prepared = await this.prepareEntries(connection, {
      type,
      def: type.accounting,
      record,
      lineRows: await this.readLines(connection, type, request.id),
      voucherId: request.id,
      actorId: request.actorId,
      plan: request.plan,
      collect: true,
    });
    return {
      lines: prepared.lines.map((line) => {
        const account = prepared.accounts.get(line.account);
        return {
          ...line,
          accountNumber: account?.number ?? null,
          accountName: account?.name ?? null,
        };
      }),
      issues: prepared.issues,
      warnings: prepared.warnings,
      totalDebit: prepared.round(
        prepared.lines.reduce((sum, line) => sum + line.debit, 0),
        precisionOf(prepared.currency),
      ),
      totalCredit: prepared.round(
        prepared.lines.reduce((sum, line) => sum + line.credit, 0),
        precisionOf(prepared.currency),
      ),
      postingDate: prepared.postingDate || null,
    };
  }

  /** `make_reverse_gl_entries` (general_ledger.py:647): docs/design/accounting.md 3.6. */
  async reverse(
    tx: DatabaseConnection,
    request: PostingRequest,
  ): Promise<PostingOutcome> {
    const type = this.deps.registry.get(request.type);
    if (!type) throw new Error(`Unknown document type ${request.type}.`);
    const def = this.accountingOf(type);
    const record = await this.readRecord(tx, type, request.id);
    const status = text(record.postingStatus);
    if (status === 'pending') {
      // Never posted: nothing to reverse.
      await this.setStatus(tx, type, request.id, 'reversed');
      return { status: 'reversed', entries: 0, paymentLedger: 0 };
    }
    if (status !== 'posted')
      return { status: 'unposted', entries: 0, paymentLedger: 0 };
    const { company, settings } = request.plan ?? (await this.declarations(tx));
    const bypassFrozen = request.plan?.bypassFrozen ?? false;
    const immutable = settings.enableImmutableLedger;
    // 1. The live lines, locked.
    const old = await liveGlOf(tx, type.key, request.id, true);
    const oldPle = await livePleOf(tx, type.key, request.id);
    const oldAdvance = await liveAdvanceOf(tx, type.key, request.id);
    const today = this.today();
    const context: GuardContext = {
      connection: tx,
      type: type.key,
      voucherId: request.id,
      record,
      cancelling: true,
      actorId: request.actorId,
      bypassFrozen,
      exemptedRoles: request.plan?.exemptedRoles ?? [],
      company,
      settings,
    };
    const issues: PostingIssue[] = [];
    const run = collector(issues, false);
    // 3. The period, the freezing date and the closing voucher, on the date of the entries (the day of the cancellation in an
    // immutable ledger, which writes the reversal on that day).
    // A voucher may have entries in the payment ledger alone (goods on their way).
    const first = old[0] ?? oldPle[0];
    const originalDate = first ? (dayOf(first.posting_date) ?? today) : today;
    const when = immutable ? today : originalDate;
    const opening = old.some((row) => flag(row.is_opening));
    await run(() =>
      this.guards.validateAccountingPeriod(context, originalDate),
    );
    await run(() => this.guards.validateFrozenDate(context, when));
    await run(() => this.guards.validatePeriodClosing(context, when, opening));
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const fiscalYear = immutable ? await this.fiscalYearOf(tx, when) : null;
    if (immutable && !fiscalYear)
      throw new AccountingError(
        'ACCOUNTING_GL_NO_FISCAL_YEAR',
        `No fiscal year contains ${when}.`,
      );
    // The balance an account must keep (`validate_balance_type`): what is left once the voucher's entries are gone.
    const accounts = await this.readAccounts(
      tx,
      old.map((row) => String(row.account)),
    );
    const delta = new Map<string, number>();
    for (const row of old)
      delta.set(
        String(row.account),
        (delta.get(String(row.account)) ?? 0) -
          (numberOf(row.debit) - numberOf(row.credit)),
      );
    await this.checkBalanceTypes(
      tx,
      accounts,
      delta,
      precision,
      false,
      issues,
      round,
    );
    const failure = issues[0];
    if (failure)
      throw new AccountingError(
        failure.reason as never,
        failure.message,
        undefined,
        failure.metadata,
      );
    const createdAt = this.now();
    const number = text(record.number) ?? request.id;
    if (!immutable) await markGlCancelled(tx, type.key, request.id);
    const reversal = old
      .map((row) => reversed(row))
      .filter(
        (row) =>
          round(numberOf(row.debit), precision) !== 0 ||
          round(numberOf(row.credit), precision) !== 0 ||
          numberOf(row.debit_in_account_currency) !== 0 ||
          numberOf(row.credit_in_account_currency) !== 0,
      )
      .map((row, index) => ({
        ...row,
        id: newId(),
        remarks: `On cancellation of ${number}`,
        is_cancelled: !immutable,
        posting_date: when,
        fiscal_year: immutable ? fiscalYear : row.fiscal_year,
        sort: index,
        created_at: createdAt,
      }));
    // Step 2 of the reversal, before the ledger rows: the payment ledger, so the outstanding sums see both together.
    const touched = outstandingKeys(this.deps.registry, oldPle);
    await lockEntries(
      tx,
      touched.map((key) => docKey(key.type, key.id)),
    );
    if (!immutable) {
      await delinkPleOf(tx, type.key, request.id);
      await delinkAdvanceOf(tx, type.key, request.id);
    }
    await insertAdvance(
      tx,
      oldAdvance.map((row) => ({
        ...row,
        id: newId(),
        amount: -numberOf(row.amount),
        event: 'cancel',
        delinked: !immutable,
        created_at: createdAt,
      })),
    );
    await insertPle(
      tx,
      oldPle.map((row) => ({
        ...row,
        id: newId(),
        posting_date: when,
        amount: -numberOf(row.amount),
        amount_in_account_currency: -numberOf(row.amount_in_account_currency),
        delinked: !immutable,
        created_at: createdAt,
      })),
    );
    await insertGl(tx, reversal);
    await this.recomputeOutstanding(tx, touched);
    await this.setStatus(tx, type, request.id, 'reversed');
    void def;
    return {
      status: 'reversed',
      entries: reversal.length,
      paymentLedger: oldPle.length,
    };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The ten steps

  private async prepareEntries(
    connection: DatabaseConnection,
    input: {
      readonly type: DocumentType;
      readonly def: DocumentAccountingDefinition;
      readonly record: Readonly<Record<string, unknown>>;
      readonly lineRows: Readonly<Record<string, Record<string, unknown>[]>>;
      readonly voucherId: string;
      readonly actorId: string | null;
      readonly plan: PostingPlan | undefined;
      readonly collect: boolean;
      readonly fromRepost?: boolean;
    },
  ): Promise<{
    lines: LedgerLine[];
    ple: PleRow[];
    advance: AdvanceRow[];
    issues: PostingIssue[];
    warnings: PostingWarning[];
    postingDate: string;
    fiscalYear: string | null;
    subtype: string | null;
    accounts: Map<string, AccountInfo>;
    currency: string;
    round: Round;
  }> {
    const { type, def, record, voucherId } = input;
    const issues: PostingIssue[] = [];
    const warnings: PostingWarning[] = [];
    const run = collector(issues, input.collect);
    const { company, settings } =
      input.plan ?? (await this.declarations(connection));
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const empty = (postingDate: string) => ({
      lines: [] as LedgerLine[],
      ple: [] as PleRow[],
      advance: [] as AdvanceRow[],
      issues,
      warnings,
      postingDate,
      fiscalYear: null,
      subtype: null,
      accounts: new Map<string, AccountInfo>(),
      currency: company.defaultCurrency,
      round,
    });
    const postingDate = dayOf(record[def.postingDate]);
    if (!postingDate) {
      await run(() => {
        throw new AccountingError(
          'ACCOUNTING_GL_POSTING_DATE',
          `The posting date (${def.postingDate}) is not set.`,
          def.postingDate,
        );
      });
      return empty('');
    }
    const context: GuardContext = {
      connection,
      type: type.key,
      voucherId,
      record,
      cancelling: false,
      actorId: input.actorId,
      bypassFrozen: input.plan?.bypassFrozen ?? false,
      exemptedRoles: input.plan?.exemptedRoles ?? [],
      postingDate,
      fromRepost: input.fromRepost === true,
      bypassBudget: input.plan?.bypassBudget ?? false,
      warn: (warning) => warnings.push(warning),
      company,
      settings,
    };
    // A builder that refuses (no receivable account, a tax line without its account…) is one more issue of the preview: the
    // lines it made before refusing are lost, the reason is shown instead of a 400 that hides the screen.
    let built: Awaited<ReturnType<typeof def.build>> = [];
    await run(async () => {
      built = await def.build({
        connection,
        type: type.key,
        record,
        lines: input.lineRows,
        company,
        settings,
      });
    });
    const defaults = {
      party: def.party?.(record) ?? null,
      dueDate: def.dueDate ? dayOf(record[def.dueDate]) : null,
      isOpening: def.isOpening ? flag(record[def.isOpening]) : false,
      remarks: def.remarks ? text(record[def.remarks]) : null,
    };
    const subtype =
      typeof def.subtype === 'function'
        ? (def.subtype(record) ?? null)
        : def.subtype
          ? text(record[def.subtype])
          : null;
    const currencies = await this.accountCurrencies(connection, built);
    let lines = built.map((line, index) =>
      normalize(
        line,
        index + 1,
        company,
        settings,
        defaults,
        precision,
        round,
        currencies,
      ),
    );
    // Lines of the payment ledger alone take no part in what follows: budget, allocation, balance, the general ledger.
    const aside = lines
      .filter((line) => line.only === 'subledger')
      .map(toggleNegative);
    lines = lines.filter((line) => line.only !== 'subledger');
    // 1. Budget (phase 3). 2. Offsetting entries of the dimensions (phase 2). 3. The closed period.
    await run(() => this.guards.validateBudget(context, lines));
    lines = await this.guards.addDimensionOffsetEntries(context, lines);
    await run(() => this.guards.validateAccountingPeriod(context, postingDate));
    // 4. Disabled accounts (`validate_disabled_accounts`).
    const accounts = await this.readAccounts(
      connection,
      [...lines, ...aside].map((line) => line.account),
    );
    await run(() => {
      for (const line of lines) {
        const account = accounts.get(line.account);
        if (account && !account.active)
          throw new AccountingError(
            'ACCOUNTING_GL_ACCOUNT_DISABLED',
            `Account ${label(account)} is disabled; there are no accounting entries against disabled accounts.`,
            undefined,
            { account: line.account, line: line.sourceLine },
          );
      }
    });
    // 5. Split by the cost centre allocation (phase 2), merge when asked and allowed, negative amounts to the other side.
    lines = await this.guards.distributeByCostCenterAllocation(context, lines);
    const exempt = def.skipBalanceCheck?.(record) === true;
    if (def.mergeWhenEnabled === true && settings.mergeSimilarAccountHeads)
      lines = mergeSimilar(lines, precision, exempt, round);
    lines = lines.map(toggleNegative);
    // The path refuses a voucher that makes exactly one line (`Incorrect number of General Ledger Entries`).
    if (lines.filter((line) => line.only !== 'subledger').length === 1)
      await run(() => {
        throw new AccountingError(
          'ACCOUNTING_GL_SINGLE_ENTRY',
          'The voucher makes one ledger entry; there must be at least two.',
        );
      });
    // 6. The payment ledger, from the receivable and payable lines.
    const ledger = {
      round,
      type: type.key,
      id: voucherId,
      postingDate,
      remarksLength: settings.receivablePayableRemarksLength,
    };
    const ple = this.paymentLedgerRows([...lines, ...aside], accounts, ledger);
    const advance = this.advanceLedgerRows(
      [...lines, ...aside],
      accounts,
      ledger,
    );
    // 7. Round off and check the balance.
    const hasOpening = lines.some((line) => line.isOpening);
    const roundOffAccounts = await this.roundOff(
      connection,
      lines,
      {
        precision,
        allowance: balanceAllowance(def.balanceAllowance ?? 'half', precision),
        exempt,
        company,
        record,
        hasOpening,
        accounts,
        round,
      },
      run,
    );
    for (const [id, account] of roundOffAccounts) accounts.set(id, account);
    // 8. The freezing date, the closing voucher.
    await run(() => this.guards.validateFrozenDate(context, postingDate));
    await run(() =>
      this.guards.validatePeriodClosing(context, postingDate, hasOpening),
    );
    // 9. Every line.
    const fiscalYear = await this.fiscalYearOf(connection, postingDate);
    if (!fiscalYear)
      await run(() => {
        throw new AccountingError(
          'ACCOUNTING_GL_NO_FISCAL_YEAR',
          `No fiscal year contains ${postingDate}.`,
          def.postingDate,
        );
      });
    await this.checkLines(
      connection,
      { lines, accounts, company, exempt, bypassFrozen: context.bypassFrozen },
      run,
    );
    await run(() => this.guards.validateRequiredDimensions(context, lines));
    const delta = new Map<string, number>();
    for (const line of lines)
      delta.set(
        line.account,
        (delta.get(line.account) ?? 0) + line.debit - line.credit,
      );
    await this.checkBalanceTypes(
      connection,
      accounts,
      delta,
      precision,
      true,
      issues,
      round,
      input.collect,
    );
    // `against` of every line, after the last one was added.
    setAgainst(lines, precision, round);
    if (issues.length && !input.collect) {
      const first = issues[0];
      throw new AccountingError(
        first.reason as never,
        first.message,
        undefined,
        first.metadata,
      );
    }
    return {
      lines,
      ple,
      advance,
      issues,
      warnings,
      postingDate,
      fiscalYear,
      subtype,
      accounts,
      currency: company.defaultCurrency,
      round,
    };
  }

  /** `get_payment_ledger_entries` (utils.py:2059): one row for each line on a receivable or payable account. */
  /**
   * `get_advance_ledger_entry` (utils.py:2144): a line that names an order (`advance_voucher_*`) also makes a row of the advance
   * ledger, of the amount of its payment ledger row; `submit` when it points at its own voucher (a prepayment), `adjustment`
   * when the voucher is allocated to another one.
   */
  private advanceLedgerRows(
    lines: readonly LedgerLine[],
    accounts: ReadonlyMap<string, AccountInfo>,
    voucher: {
      readonly type: string;
      readonly id: string;
      readonly round: Round;
    },
  ): AdvanceRow[] {
    const rows: AdvanceRow[] = [];
    for (const line of lines) {
      if (!line.advanceVoucherNo || line.only === 'gl') continue;
      const kind = accounts.get(line.account)?.accountType;
      if (kind !== RECEIVABLE && kind !== PAYABLE) continue;
      const sign = kind === RECEIVABLE ? 1 : -1;
      const againstType = line.againstVoucherType ?? voucher.type;
      const againstNo = line.againstVoucher ?? voucher.id;
      rows.push({
        id: newId(),
        voucher_type: voucher.type,
        voucher_no: voucher.id,
        against_voucher_type: line.advanceVoucherType,
        against_voucher_no: line.advanceVoucherNo,
        amount: voucher.round(
          sign * (line.debitInAccountCurrency - line.creditInAccountCurrency),
          9,
        ),
        currency: line.accountCurrency,
        event:
          againstType === voucher.type && againstNo === voucher.id
            ? 'submit'
            : 'adjustment',
        delinked: false,
      });
    }
    return rows;
  }

  private paymentLedgerRows(
    lines: readonly LedgerLine[],
    accounts: ReadonlyMap<string, AccountInfo>,
    voucher: {
      readonly type: string;
      readonly id: string;
      readonly postingDate: string;
      readonly remarksLength: number;
      readonly round: Round;
    },
  ): PleRow[] {
    const rows: PleRow[] = [];
    for (const line of lines) {
      const kind = accounts.get(line.account)?.accountType;
      if (kind !== RECEIVABLE && kind !== PAYABLE) continue;
      if (line.only === 'gl') continue;
      const sign = kind === RECEIVABLE ? 1 : -1;
      const remarks =
        voucher.remarksLength > 0 && line.remarks
          ? line.remarks.slice(0, voucher.remarksLength)
          : line.remarks;
      const row: PleRow = {
        id: newId(),
        posting_date: line.postingDate ?? voucher.postingDate,
        account_type: kind,
        account: line.account,
        party_type: line.partyType,
        party: line.party,
        voucher_type: voucher.type,
        voucher_no: voucher.id,
        against_voucher_type: line.againstVoucherType ?? voucher.type,
        against_voucher_no: line.againstVoucher ?? voucher.id,
        amount: voucher.round(sign * (line.debit - line.credit), 9),
        account_currency: line.accountCurrency,
        amount_in_account_currency: voucher.round(
          sign * (line.debitInAccountCurrency - line.creditInAccountCurrency),
          9,
        ),
        delinked: false,
        cost_center: line.costCenter,
        project: line.project,
        due_date: line.dueDate,
        finance_book: line.financeBook,
        remarks,
        voucher_detail_no: line.voucherDetailNo,
        outside_gl: line.only === 'subledger',
      };
      for (const [column, value] of Object.entries(line.dimensions))
        row[column] = value ?? null;
      rows.push(row);
    }
    return rows;
  }

  /**
   * `process_debit_credit_difference` and `make_round_off_gle` (general_ledger.py:429 and :510): a difference up to the
   * allowance is written to the company's round-off account; a larger one refuses the voucher. Returns the round-off account
   * it added, for the checks that follow.
   */
  private async roundOff(
    connection: DatabaseConnection,
    lines: LedgerLine[],
    input: {
      readonly precision: number;
      readonly allowance: number;
      readonly exempt: boolean;
      readonly company: PostingCompany;
      readonly record: Readonly<Record<string, unknown>>;
      readonly hasOpening: boolean;
      readonly accounts: ReadonlyMap<string, AccountInfo>;
      readonly round: Round;
    },
    run: Collector,
  ): Promise<Map<string, AccountInfo>> {
    const added = new Map<string, AccountInfo>();
    if (!lines.length) return added;
    const { precision, allowance, exempt, round } = input;
    const unit = 1 / 10 ** precision;
    const difference = () => {
      for (const line of lines) {
        line.debit = round(line.debit, precision);
        line.credit = round(line.credit, precision);
      }
      return round(
        lines.reduce((sum, line) => sum + line.debit - line.credit, 0),
        precision,
      );
    };
    const refuse = (diff: number) => {
      throw new AccountingError(
        'ACCOUNTING_GL_UNBALANCED',
        `Debit and Credit are not equal. The difference is ${diff}.`,
        undefined,
        { difference: diff },
      );
    };
    let diff = difference();
    if (Math.abs(diff) > allowance) {
      if (!exempt) await run(() => refuse(diff));
    } else if (Math.abs(diff) >= unit) {
      await run(async () => {
        const made = await this.makeRoundOff(connection, lines, diff, input);
        if (made) added.set(made.id, made);
      });
    }
    diff = difference();
    if (Math.abs(diff) > allowance && !exempt) await run(() => refuse(diff));
    return added;
  }

  private async makeRoundOff(
    connection: DatabaseConnection,
    lines: LedgerLine[],
    difference: number,
    input: {
      readonly precision: number;
      readonly company: PostingCompany;
      readonly record: Readonly<Record<string, unknown>>;
      readonly hasOpening: boolean;
      readonly round: Round;
    },
  ): Promise<AccountInfo | undefined> {
    const { company, precision, round } = input;
    const unit = 1 / 10 ** precision;
    const account = input.hasOpening
      ? company.roundOffForOpening
      : (company.roundOffAccount ?? company.defaultExpenseAccount);
    if (!account)
      throw new AccountingError(
        'ACCOUNTING_GL_ROUND_OFF_ACCOUNT',
        input.hasOpening
          ? "Set 'Round Off for Opening' in the company."
          : "Set 'Round Off Account' in the company.",
      );
    // Give first preference to the voucher's own cost centre (`get_round_off_account_and_cost_center`).
    const own = text(input.record.costCenter);
    const costCenter = own ?? company.roundOffCostCenter;
    if (!costCenter)
      throw new AccountingError(
        'ACCOUNTING_GL_ROUND_OFF_ACCOUNT',
        "Set 'Round Off Cost Center' in the company.",
      );
    let rest = difference;
    let existing: LedgerLine | undefined;
    for (const line of lines)
      if (line.account === account) {
        existing = line;
        rest -= line.debit - line.credit;
      }
    rest = round(rest, precision);
    if (existing && Math.abs(rest) < unit) {
      lines.splice(lines.indexOf(existing), 1);
      return undefined;
    }
    const base = lines[0];
    const amount = Math.abs(rest);
    const row: LedgerLine =
      existing ??
      normalize(
        { account, remarks: base.remarks },
        0,
        company,
        { generalLedgerRemarksLength: 0 } as PostingSettings,
        { party: null, dueDate: null, isOpening: false, remarks: null },
        precision,
        round,
      );
    Object.assign(row, {
      account,
      debit: rest < 0 ? amount : 0,
      credit: rest > 0 ? amount : 0,
      debitInAccountCurrency: rest < 0 ? amount : 0,
      creditInAccountCurrency: rest > 0 ? amount : 0,
      debitInTransactionCurrency: rest < 0 ? amount : 0,
      creditInTransactionCurrency: rest > 0 ? amount : 0,
      costCenter,
      partyType: null,
      party: null,
      isOpening: input.hasOpening,
      againstVoucherType: null,
      againstVoucher: null,
      roundOff: true,
    });
    if (!existing) lines.push(row);
    const read = await this.readAccounts(connection, [account]);
    // `update_accounting_dimensions`: a line made here takes the voucher's dimensions, or the company's defaults.
    if (!existing)
      row.dimensions = await roundOffDimensions(
        connection,
        input.record,
        read.get(account)?.reportType ?? null,
      );
    return read.get(account);
  }

  /** `GLEntry.validate` and `on_update` for every line (gl_entry.py:84 and :98), the ones with data to check. */
  private async checkLines(
    connection: DatabaseConnection,
    input: {
      readonly lines: readonly LedgerLine[];
      readonly accounts: ReadonlyMap<string, AccountInfo>;
      readonly company: PostingCompany;
      readonly exempt: boolean;
      readonly bypassFrozen: boolean;
    },
    run: Collector,
  ): Promise<void> {
    const { lines, accounts, company } = input;
    const costCenters = await this.readNamed(
      connection,
      'cost_centers',
      lines.flatMap((line) => (line.costCenter ? [line.costCenter] : [])),
    );
    const parties = new Map<PartyType, Map<string, Named>>();
    for (const type of ['customer', 'supplier'] as const)
      parties.set(
        type,
        await this.readNamed(
          connection,
          PARTY_TABLES[type],
          lines.flatMap((line) =>
            line.partyType === type && line.party ? [line.party] : [],
          ),
          true,
        ),
      );
    for (const line of lines) {
      const at = line.sourceLine;
      const account = accounts.get(line.account);
      const refuse = (
        reason: AccountingErrorReason,
        message: string,
        metadata?: Record<string, unknown>,
      ) =>
        run(() => {
          throw new AccountingError(reason, message, undefined, {
            ...metadata,
            account: line.account,
            line: at,
          });
        }, at);
      if (!account) {
        await refuse(
          'ACCOUNTING_GL_ACCOUNT_NOT_FOUND',
          `Account ${line.account} does not exist.`,
        );
        continue;
      }
      const who = label(account);
      // check_mandatory: an amount; a party on a receivable or payable account.
      if (
        !input.exempt &&
        roundTo(line.debit, 9) === 0 &&
        roundTo(line.credit, 9) === 0
      )
        await refuse(
          'ACCOUNTING_GL_ZERO_AMOUNT',
          `Either a debit or a credit amount is required for ${who}.`,
        );
      const partyAccount =
        account.accountType === RECEIVABLE || account.accountType === PAYABLE;
      if (partyAccount && !(line.partyType && line.party))
        await refuse(
          'ACCOUNTING_GL_PARTY_REQUIRED',
          `A ${account.accountType === RECEIVABLE ? 'customer' : 'supplier'} is required against the account ${who}.`,
        );
      // pl_must_have_cost_center and validate_cost_center.
      if (account.reportType === 'profitAndLoss' && !line.costCenter)
        await refuse(
          'ACCOUNTING_GL_COST_CENTER_REQUIRED',
          `A cost center is required for the profit and loss account ${who}.`,
        );
      if (line.costCenter) {
        const center = costCenters.get(line.costCenter);
        if (!center)
          await refuse(
            'ACCOUNTING_GL_COST_CENTER_NOT_FOUND',
            `Cost center ${line.costCenter} does not exist.`,
          );
        else if (center.isGroup)
          await refuse(
            'ACCOUNTING_GL_COST_CENTER_GROUP',
            `Cost center ${center.name} is a group; group cost centers cannot be used in transactions.`,
          );
      }
      // check_pl_account: no profit and loss account in an opening entry.
      if (line.isOpening && account.reportType === 'profitAndLoss')
        await refuse(
          'ACCOUNTING_GL_OPENING_PL',
          `The profit and loss account ${who} is not allowed in an opening entry.`,
        );
      // validate_party: the party is there, on, not frozen; only receivable and payable accounts take one.
      if (line.partyType && line.party) {
        // validate_account_party_type (party.py:950): an account with no type, or an equity one, takes a party too; the advance
        // account of "book advance payments in a separate party account" is such an account.
        if (
          account.accountType &&
          !partyAccount &&
          account.accountType !== 'equity'
        )
          await refuse(
            'ACCOUNTING_GL_PARTY_ACCOUNT_TYPE',
            `A party can only be set on a receivable or payable account; ${who} is neither.`,
          );
        const party = parties.get(line.partyType)?.get(line.party);
        if (!party)
          await refuse(
            'ACCOUNTING_GL_PARTY_NOT_FOUND',
            `${line.partyType} ${line.party} does not exist.`,
          );
        else if (!party.active)
          await refuse(
            'ACCOUNTING_GL_PARTY_DISABLED',
            `${line.partyType} ${party.name} is disabled.`,
          );
        else if (party.isFrozen && !input.bypassFrozen)
          await refuse(
            'ACCOUNTING_GL_PARTY_FROZEN',
            `${line.partyType} ${party.name} is frozen.`,
          );
      }
      // validate_currency: the line is in the account's currency (the company's when the account names none).
      const expected = account.accountCurrency ?? company.defaultCurrency;
      if (
        line.accountCurrency !== expected &&
        !(
          expected === company.defaultCurrency &&
          (await this.carriesOwnCurrency(connection, line, account.accountType))
        )
      )
        await refuse(
          'ACCOUNTING_GL_CURRENCY',
          `An accounting entry for ${who} can only be made in ${expected}.`,
          { currency: expected },
        );
      // validate_account_details and validate_frozen_account.
      if (account.isGroup)
        await refuse(
          'ACCOUNTING_GL_ACCOUNT_GROUP',
          `Account ${who} is a group account; group accounts cannot be used in transactions.`,
        );
      if (account.freezeAccount === 'yes' && !input.bypassFrozen)
        await refuse(
          'ACCOUNTING_GL_ACCOUNT_FROZEN',
          `Account ${who} is frozen.`,
        );
    }
  }

  /** `validate_balance_type` (gl_entry.py:334): an account that must stay on one side keeps its balance there. */
  private async checkBalanceTypes(
    connection: DatabaseConnection,
    accounts: ReadonlyMap<string, AccountInfo>,
    delta: ReadonlyMap<string, number>,
    precision: number,
    posting: boolean,
    issues: PostingIssue[],
    round: Round,
    collect = false,
  ): Promise<void> {
    const watched = [...delta.keys()].filter(
      (id) => accounts.get(id)?.balanceMustBe,
    );
    if (!watched.length || (await this.deps.booksOff?.(connection))) return;
    const balances = await balancesOf(connection, watched);
    for (const id of watched.sort()) {
      const account = accounts.get(id)!;
      const after = round(
        (balances.get(id) ?? 0) + (delta.get(id) ?? 0),
        precision,
      );
      const wrong =
        (account.balanceMustBe === 'debit' && after < 0) ||
        (account.balanceMustBe === 'credit' && after > 0);
      if (!wrong) continue;
      const issue: PostingIssue = {
        reason: 'ACCOUNTING_GL_BALANCE_MUST_BE',
        message: `The balance of ${label(account)} must always be ${account.balanceMustBe}.`,
        metadata: { account: id },
      };
      issues.push(issue);
      if (!posting || !collect) break;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Reads and writes around the path

  private async readRecord(
    connection: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<Record<string, unknown>> {
    const row = await connection.query
      .selectFrom(type.collection)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) throw new Error(`${type.key} ${id} does not exist.`);
    return row;
  }

  private async readLines(
    connection: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<Record<string, Record<string, unknown>[]>> {
    const lines: Record<string, Record<string, unknown>[]> = {};
    for (const line of type.lines)
      lines[line.key] = await connection.query
        .selectFrom(line.collection)
        .selectAll()
        .where('documentId', '=', id)
        .orderBy('sort')
        .orderBy('id')
        .execute<Record<string, unknown>>();
    return lines;
  }

  private async setStatus(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
    status: 'pending' | 'posted' | 'reversed',
  ): Promise<void> {
    await tx.query
      .updateTable(type.collection)
      .set({ postingStatus: status })
      .where('id', '=', id)
      .execute();
  }

  /**
   * Money in another currency on an account kept in the company's (docs/design/ngoai-te.md, decisions 1 and 5): the line of a
   * party on a receivable or payable account carries the debt's currency, a bank line the currency of the company's bank
   * account it names. The accounts and their balances in the company's currency are what they were.
   */
  private async carriesOwnCurrency(
    connection: DatabaseConnection,
    line: LedgerLine,
    accountType: string | null,
  ): Promise<boolean> {
    if (accountType === RECEIVABLE || accountType === PAYABLE)
      return Boolean(line.partyType && line.party);
    if (accountType !== 'bank' || !line.bankAccount) return false;
    const bank = await connection.query
      .selectFrom('bankAccounts')
      .select(['currency'])
      .where('id', '=', line.bankAccount)
      .executeTakeFirst<{ currency: string | null }>();
    return bank?.currency === line.accountCurrency;
  }

  /** The currency of each account a builder names (`account_currency`), for `normalize` to fill the in-account amounts. */
  private async accountCurrencies(
    connection: DatabaseConnection,
    built: readonly PostingLine[],
  ): Promise<ReadonlyMap<string, string | null>> {
    const read = await this.readAccounts(
      connection,
      built.map((line) => line.account),
    );
    return new Map([...read].map(([id, info]) => [id, info.accountCurrency]));
  }

  private async readAccounts(
    connection: DatabaseConnection,
    ids: readonly string[],
  ): Promise<Map<string, AccountInfo>> {
    const found = new Map<string, AccountInfo>();
    const unique = [...new Set(ids)];
    if (!unique.length) return found;
    const knex = await connection.client<Knex>();
    const rows = (await knex('accounts')
      .select(
        'id',
        'account_number',
        'name',
        'is_group',
        'active',
        'report_type',
        'account_type',
        'account_currency',
        'freeze_account',
        'balance_must_be',
      )
      .whereIn('id', unique)) as Record<string, unknown>[];
    for (const row of rows)
      found.set(String(row.id), {
        id: String(row.id),
        number: text(row.account_number),
        name: asString(row.name),
        isGroup: flag(row.is_group),
        active: flag(row.active),
        reportType: text(row.report_type),
        accountType: text(row.account_type),
        accountCurrency: text(row.account_currency),
        freezeAccount: text(row.freeze_account),
        balanceMustBe: text(row.balance_must_be),
      });
    return found;
  }

  private async readNamed(
    connection: DatabaseConnection,
    table: string,
    ids: readonly string[],
    party = false,
  ): Promise<Map<string, Named>> {
    const found = new Map<string, Named>();
    const unique = [...new Set(ids)];
    if (!unique.length) return found;
    const knex = await connection.client<Knex>();
    const rows = (await knex(table)
      .select('id', 'name', 'active', ...(party ? ['is_frozen'] : ['is_group']))
      .whereIn('id', unique)) as Record<string, unknown>[];
    for (const row of rows)
      found.set(String(row.id), {
        id: String(row.id),
        name: asString(row.name),
        active: flag(row.active),
        isGroup: !party && flag(row.is_group),
        isFrozen: party && flag(row.is_frozen),
      });
    return found;
  }

  /** The fiscal year that holds a day: the id, or `null` when none does. */
  private async fiscalYearOf(
    connection: DatabaseConnection,
    day: string,
  ): Promise<string | null> {
    const knex = await connection.client<Knex>();
    const find = async () =>
      (await knex('fiscal_years')
        .select('id')
        .where('year_start_date', '<=', day)
        .where('year_end_date', '>=', day)
        .orderBy('year_start_date', 'desc')
        .first()) as { id?: string } | undefined;
    let row = await find();
    if (!row && this.deps.openYear) {
      await this.deps.openYear(connection, day);
      row = await find();
    }
    return row?.id ?? null;
  }

  /** `update_voucher_outstanding` (utils.py:2210): the outstanding amount of each voucher the entries touched, read back. */
  private async recomputeOutstanding(
    tx: DatabaseConnection,
    keys: readonly OutstandingKey[],
  ): Promise<void> {
    if (!keys.length) return;
    const sums = await outstandingSums(tx, keys);
    const byType = new Map<string, string[]>();
    for (const key of keys)
      byType.set(key.type, [...(byType.get(key.type) ?? []), key.id]);
    for (const [typeKey, ids] of byType) {
      const type = this.deps.registry.get(typeKey);
      const def = type?.accounting;
      if (!type || !def?.outstandingColumn) continue;
      const records = def.partyAccount
        ? new Map(
            (
              await tx.query
                .selectFrom(type.collection)
                .selectAll()
                .where('id', 'in', ids)
                .execute<Record<string, unknown>>()
            ).map((row) => [String(row.id), row]),
          )
        : undefined;
      const company = await this.declarations(tx);
      const precision = precisionOf(company.company.defaultCurrency);
      const round = roundWith(company.settings.roundingMethod);
      const amounts = new Map<string, number>();
      for (const id of ids) {
        const accounts = sums.get(`${typeKey}:${id}`);
        const account = def.partyAccount?.(records?.get(id) ?? {});
        const total = accounts
          ? account
            ? (accounts.get(account) ?? 0)
            : [...accounts.values()].reduce((sum, value) => sum + value, 0)
          : 0;
        // What is owed is in the debt's currency, so it keeps that currency's decimals.
        const owedIn =
          text(records?.get(id)?.partyAccountCurrency) ??
          text(records?.get(id)?.currency);
        amounts.set(id, round(total, owedIn ? precisionOf(owedIn) : precision));
      }
      await writeOutstanding(
        tx,
        await this.tableOf(tx, type.collection),
        def.outstandingColumn,
        amounts,
      );
      await def.afterOutstanding?.(tx, ids);
    }
  }

  private async tableOf(
    connection: DatabaseConnection,
    collection: string,
  ): Promise<string> {
    const known = this.tables.get(collection);
    if (known) return known;
    const physical = (await connection.collections.getPhysical(collection))
      ?.tableName;
    const name = physical ?? snake(collection);
    this.tables.set(collection, name);
    return name;
  }

  /** Today in the company's time zone, `YYYY-MM-DD`. */
  private today(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: NUMBERING_TIME_ZONE,
    }).format(this.now());
  }

  /** Whether the ledger has entries that match; used by the probe of the account rules. */
  hasEntries(
    connection: DatabaseConnection,
    filter: Parameters<typeof anyGl>[1],
  ): Promise<boolean> {
    return anyGl(connection, filter);
  }
}

// -----------------------------------------------------------------------------------------------------------------
// Pure helpers

type Collector = (fn: () => unknown, line?: number) => Promise<void>;

/**
 * Runs one check. A refusal (`AccountingError`) is thrown when posting and recorded when previewing, so the preview shows
 * every reason a voucher would be refused for, not the first.
 */
function collector(issues: PostingIssue[], collect: boolean): Collector {
  return async (fn, line) => {
    try {
      await fn();
    } catch (error) {
      if (!(error instanceof AccountingError) || !collect) throw error;
      issues.push({
        reason: error.reason,
        message: error.message,
        ...(line !== undefined ? { line } : {}),
        ...(error.metadata ? { metadata: error.metadata } : {}),
      });
    }
  };
}

const label = (account: { number: string | null; name: string }): string =>
  account.number ? `${account.number} ${account.name}` : account.name;

const countsOf = (
  rows: Readonly<Record<string, readonly unknown[]>>,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(rows).map(([key, list]) => [key, list.length]),
  );

/** A plan that came through a step's input, or nothing when it is missing or not the shape. */
function planOf(value: unknown): PostingPlan | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const plan = value as Partial<PostingPlan>;
  return plan.company && plan.settings && typeof plan.bypassFrozen === 'boolean'
    ? (plan as PostingPlan)
    : undefined;
}

/** The vouchers (of the types that carry an outstanding amount) the payment ledger rows point at, in key order. */
function outstandingKeys(
  registry: DocumentRegistry,
  rows: readonly PleRow[],
): OutstandingKey[] {
  const seen = new Map<string, OutstandingKey>();
  for (const row of rows) {
    const type = text(row.against_voucher_type) ?? '';
    const id = text(row.against_voucher_no) ?? '';
    if (!registry.get(type)?.accounting?.outstandingColumn) continue;
    seen.set(docKey(type, id), { type, id });
  }
  return [...seen.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, key]) => key);
}

/** A builder's line as the path carries it (`get_gl_dict`): amounts rounded, the pairs filled, the voucher's defaults applied. */
function normalize(
  line: PostingLine,
  sourceLine: number,
  company: PostingCompany,
  settings: PostingSettings,
  defaults: {
    readonly party: { readonly type: PartyType; readonly id: string } | null;
    readonly dueDate: string | null;
    readonly isOpening: boolean;
    readonly remarks: string | null;
  },
  precision: number,
  round: Round,
  currencies?: ReadonlyMap<string, string | null>,
): LedgerLine {
  const debit = round(line.debit ?? 0, precision);
  const credit = round(line.credit ?? 0, precision);
  // `set_balance_in_account_currency` (general_ledger.py): the line is in its account's currency (the company's when the account names
  // none). In the company's currency the in-account amounts are the base ones; in another, the builder's own, else the base amount
  // over the rate of the voucher (`transaction_exchange_rate`), which needs the voucher in that same currency.
  // An account declared in another currency wins; on one kept in the company's currency a party or bank line may carry its
  // own (`validate_currency` below refuses it anywhere else).
  const declared = currencies?.get(line.account);
  const accountCurrency =
    declared && declared !== company.defaultCurrency
      ? declared
      : (line.accountCurrency ?? declared ?? company.defaultCurrency);
  const transactionCurrency =
    line.transactionCurrency ?? company.defaultCurrency;
  const rate = line.transactionExchangeRate ?? 1;
  const inAccount = (given: number | undefined, base: number): number => {
    if (accountCurrency === company.defaultCurrency) return base;
    if (given !== undefined) return round(given, precisionOf(accountCurrency));
    if (transactionCurrency === accountCurrency && rate > 0)
      return round(base / rate, precisionOf(accountCurrency));
    return round(base, precisionOf(accountCurrency));
  };
  const remarks = line.remarks ?? defaults.remarks;
  const length = settings.generalLedgerRemarksLength;
  return {
    account: line.account,
    debit,
    credit,
    accountCurrency,
    bankAccount: line.bankAccount ?? null,
    debitInAccountCurrency: inAccount(line.debitInAccountCurrency, debit),
    creditInAccountCurrency: inAccount(line.creditInAccountCurrency, credit),
    transactionCurrency,
    transactionExchangeRate: rate,
    debitInTransactionCurrency: round(
      line.debitInTransactionCurrency ?? debit,
      precisionOf(transactionCurrency),
    ),
    creditInTransactionCurrency: round(
      line.creditInTransactionCurrency ?? credit,
      precisionOf(transactionCurrency),
    ),
    partyType: line.partyType ?? null,
    party: line.party ?? null,
    costCenter: line.costCenter ?? null,
    project: line.project ?? null,
    dimensions: { ...(line.dimensions ?? {}) },
    against: null,
    againstVoucherType: line.againstVoucherType ?? null,
    againstVoucher: line.againstVoucher ?? null,
    voucherDetailNo: line.voucherDetailNo ?? null,
    remarks:
      remarks && length > 0 ? remarks.slice(0, length) : (remarks ?? null),
    isOpening: line.isOpening ?? defaults.isOpening,
    isAdvance: line.isAdvance ?? false,
    dueDate: line.dueDate ?? defaults.dueDate,
    financeBook: line.financeBook ?? null,
    voucherNumber: line.voucherNumber ?? null,
    advanceVoucherType: line.advanceVoucherType ?? null,
    advanceVoucherNo: line.advanceVoucherNo ?? null,
    postNetValue: line.postNetValue ?? false,
    skipMerge: line.skipMerge ?? false,
    postingDate: line.postingDate ?? null,
    transfer: line.transfer ?? false,
    only: line.only ?? null,
    ...(sourceLine ? { sourceLine } : {}),
  };
}

/** `merge_similar_entries` (general_ledger.py:257): lines with the same key are added; a line left at zero is dropped. */
function mergeSimilar(
  lines: readonly LedgerLine[],
  precision: number,
  keepZero: boolean,
  round: Round,
): LedgerLine[] {
  const merged: LedgerLine[] = [];
  const keys = new Map<string, LedgerLine>();
  const keyOf = (line: LedgerLine) =>
    JSON.stringify([
      line.only,
      line.account,
      line.accountCurrency,
      line.bankAccount,
      line.costCenter,
      line.party,
      line.partyType,
      line.voucherDetailNo,
      line.voucherNumber,
      line.postingDate,
      line.againstVoucher,
      line.againstVoucherType,
      line.project,
      line.financeBook,
      line.advanceVoucherType,
      line.advanceVoucherNo,
      ...Object.entries(line.dimensions)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, value]) => `${name}=${value ?? ''}`),
    ]);
  for (const line of lines) {
    if (line.skipMerge) {
      merged.push(line);
      continue;
    }
    const key = keyOf(line);
    const same = keys.get(key);
    if (same) {
      same.debit += line.debit;
      same.credit += line.credit;
      same.debitInAccountCurrency += line.debitInAccountCurrency;
      same.creditInAccountCurrency += line.creditInAccountCurrency;
      same.debitInTransactionCurrency += line.debitInTransactionCurrency;
      same.creditInTransactionCurrency += line.creditInTransactionCurrency;
    } else {
      keys.set(key, line);
      merged.push(line);
    }
  }
  return merged.filter(
    (line) =>
      keepZero ||
      round(line.debit, precision) !== 0 ||
      round(line.credit, precision) !== 0,
  );
}

/** `toggle_debit_credit_if_negative` (general_ledger.py:347), for the three pairs of amounts. */
function toggleNegative(line: LedgerLine): LedgerLine {
  const pairs = [
    ['debit', 'credit'],
    ['debitInAccountCurrency', 'creditInAccountCurrency'],
    ['debitInTransactionCurrency', 'creditInTransactionCurrency'],
  ] as const;
  for (const [debitKey, creditKey] of pairs) {
    let debit = line[debitKey];
    let credit = line[creditKey];
    if (debit < 0 && credit < 0 && debit === credit) {
      debit = -debit;
      credit = -credit;
    }
    if (debit < 0) {
      credit -= debit;
      debit = 0;
    }
    if (credit < 0) {
      debit -= credit;
      credit = 0;
    }
    if (line.postNetValue && debit && credit) {
      if (debit > credit) {
        debit -= credit;
        credit = 0;
      } else {
        credit -= debit;
        debit = 0;
      }
    }
    line[debitKey] = debit;
    line[creditKey] = credit;
  }
  return line;
}

/** `update_against_account` (gl_entry.py:443): each side names the parties or accounts of the other. */
function setAgainst(
  lines: LedgerLine[],
  precision: number,
  round: Round,
): void {
  const debited: string[] = [];
  const credited: string[] = [];
  const name = (line: LedgerLine) => line.party ?? line.account;
  for (const line of lines) {
    if (round(line.debit, precision) > 0) debited.push(name(line));
    if (round(line.credit, precision) > 0) credited.push(name(line));
  }
  for (const line of lines) {
    let against: string | null = null;
    if (round(line.debit, precision) > 0)
      against = [...new Set(credited)].join(', ');
    if (round(line.credit, precision) > 0)
      against = [...new Set(debited)].join(', ');
    line.against = against;
  }
}

/** A stored entry turned round: Nợ and Có swapped in the three pairs (`make_reverse_gl_entries`, general_ledger.py:647). */
function reversed(row: GlRow): GlRow {
  const copy: GlRow = { ...row };
  for (const [debit, credit] of [
    ['debit', 'credit'],
    ['debit_in_account_currency', 'credit_in_account_currency'],
    ['debit_in_transaction_currency', 'credit_in_transaction_currency'],
    ['debit_in_reporting_currency', 'credit_in_reporting_currency'],
  ] as const) {
    copy[debit] = row[credit];
    copy[credit] = row[debit];
  }
  return copy;
}

/** The posting service the application runs, for the types that ask for their entries to be written again after an edit. */
let activePosting: PostingService | undefined;
export const postingInUse = (): PostingService => {
  if (!activePosting) throw new Error('The posting service is not running.');
  return activePosting;
};

export const postingServiceToken: ServiceToken<PostingService> =
  createServiceToken<PostingService>('erp2.postingService');

export { GL_TABLE, PLE_TABLE };
