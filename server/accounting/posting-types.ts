import type { DatabaseConnection } from '@nocobase/db';

import type { CompanyView } from './company.js';
import type { SettingsView } from './settings.js';

/** The part of the company the posting path reads; it travels as JSON in a step's input (`$posting`). */
export type PostingCompany = Pick<
  CompanyView,
  | 'defaultCurrency'
  | 'roundOffAccount'
  | 'roundOffForOpening'
  | 'roundOffCostCenter'
  | 'costCenter'
  | 'defaultExpenseAccount'
  | 'roleAllowedForFrozenEntries'
  | 'exceptionBudgetApproverRole'
  | 'accountsFrozenTillDate'
>;
/** The part of Accounts Settings the posting path reads. */
export type PostingSettings = Pick<
  SettingsView,
  | 'mergeSimilarAccountHeads'
  | 'enableImmutableLedger'
  | 'previewMode'
  | 'generalLedgerRemarksLength'
  | 'receivablePayableRemarksLength'
  | 'roundingMethod'
  | 'creditController'
  | 'enableOverdueBillingThreshold'
  | 'roleAllowedToBypassOverdueBilling'
>;

/** What `PostingGate.prepare` reads before the step's transaction. */
export interface PostingPlan {
  readonly company: PostingCompany;
  readonly settings: PostingSettings;
  /**
   * The person holds the role of the company's `role_allowed_for_frozen_entries`: they may write to frozen accounts and
   * parties and to entries dated on or before `accountsFrozenTillDate`. Holding the role is the only way: an administrator
   * with no such role is refused (gl_validator.py `check_freezing_date`).
   */
  readonly bypassFrozen: boolean;
  /** The person holds the role of Accounts Settings `credit_controller`: the credit limit of a customer does not stop them. */
  readonly bypassCredit?: boolean;
  /** The person holds `role_allowed_to_bypass_overdue_billing`: the overdue limit of a customer does not stop them. */
  readonly bypassOverdue?: boolean;
  /** The person holds the company's `exception_budget_approver_role`: a budget set to `Stop` only warns them (B18). */
  readonly bypassBudget?: boolean;
  /**
   * The roles the person holds among the `exemptedRole` of the accounting periods (B10): in a period closed to the type, a person
   * who holds that period's role still posts (`validate_accounting_period`).
   */
  readonly exemptedRoles?: readonly string[];
}

/**
 * What a document type declares to be posted to the ledger, and what the posting path hands the hooks of B8 and the later
 * phases (docs/design/accounting.md 3.3 to 3.6; `.agents/rules/accounting.md`, "Ghi sổ"). Type-only: the registry imports
 * it, so nothing here may import the registry at run time.
 */

/** The party types the ledger knows: the key of the catalog the party is a record of. */
export type PartyType = 'customer' | 'supplier';

/**
 * The values of the accounting dimensions of a line, by the `fieldname` of the dimension (the column it adds to the ledger and to
 * every voucher table; `dimension-schema.ts`). A dimension a line has no value for is absent or `null`.
 */
export type DimensionValues = Readonly<Record<string, string | null>>;

/**
 * One line a builder returns, in ERPNext's words (`get_gl_dict`, accounts/general_ledger.py). Amounts are in the company
 * currency; the account-currency and transaction-currency pairs default to them (stage 1 has one currency).
 */
export interface PostingLine {
  readonly account: string;
  readonly debit?: number;
  readonly credit?: number;
  readonly debitInAccountCurrency?: number;
  readonly creditInAccountCurrency?: number;
  readonly debitInTransactionCurrency?: number;
  readonly creditInTransactionCurrency?: number;
  /** The currency of the voucher the line belongs to (the company's when absent) and the rate of that currency to the company's. */
  readonly transactionCurrency?: string;
  readonly transactionExchangeRate?: number;
  /**
   * The currency of a line on an account kept in the company's currency that stands for money in another: a receivable or
   * payable line with a party carries the debt's, a bank line with `bankAccount` the deposit's. An account declared in
   * another currency wins over it.
   */
  readonly accountCurrency?: string;
  readonly bankAccount?: string | null;
  readonly partyType?: PartyType | null;
  readonly party?: string | null;
  readonly costCenter?: string | null;
  readonly project?: string | null;
  /** The dimensions' values by `fieldname`. */
  readonly dimensions?: DimensionValues;
  /** The document this line pays; the voucher itself when absent. */
  readonly againstVoucherType?: string | null;
  readonly againstVoucher?: string | null;
  readonly voucherDetailNo?: string | null;
  readonly remarks?: string | null;
  readonly isOpening?: boolean;
  readonly isAdvance?: boolean;
  readonly dueDate?: string | null;
  readonly financeBook?: string | null;
  /**
   * The number this line shows in the books when it is not the voucher's: money paid at once on a document that is no
   * payment entry carries the number of its payment slip (phiếu chi), which the cash book records.
   */
  readonly voucherNumber?: string | null;
  /** The sales or purchase order a prepayment is made for (kept for the advance ledger of B7; not stored here). */
  readonly advanceVoucherType?: string | null;
  readonly advanceVoucherNo?: string | null;
  /** Show the net of a debit and a credit on one line (`post_net_value`). */
  readonly postNetValue?: boolean;
  /** Never merge this line, even when merging is on (`_skip_merge`). */
  readonly skipMerge?: boolean;
  /** The day of this line when it is not the voucher's (an advance moved to an invoice on the day the reconciliation takes effect). */
  readonly postingDate?: string | null;
  /** One of the two lines that move an advance from its own account to the invoice: written when the reference is reconciled. */
  readonly transfer?: boolean;
  /**
   * The line is for one book only (dot-2-hoa-don-va-tra-tien.md 2): `gl` stays out of the payment ledger, `subledger` out of
   * the general ledger and of its balance. A debt and its account differ while goods are on their way.
   */
  readonly only?: LedgerSide;
}

export type LedgerSide = 'gl' | 'subledger';

/** What a builder reads. Reads go through `connection`, which is the step's transaction. */
export interface PostingBuildContext {
  readonly connection: DatabaseConnection;
  readonly type: string;
  /** The saved document: its columns as stored. */
  readonly record: Readonly<Record<string, unknown>>;
  /** Each line table of the type by its `key`, in order. */
  readonly lines: Readonly<Record<string, readonly Record<string, unknown>[]>>;
  readonly company: PostingCompany;
  readonly settings: PostingSettings;
}

/**
 * The `accounting` part of a document type's declaration. A type that declares it posts to the ledger when it is
 * approved and reverses when it is cancelled; its table has the column `postingStatus` (`string(16)`, nullable) the
 * gate keeps, and, to carry the outstanding amount, the column `outstandingColumn` names.
 */
export interface DocumentAccountingDefinition {
  /** The `date` field the entries are dated by (ERPNext `posting_date`). */
  readonly postingDate: string;
  /** The Nợ and Có lines of the saved document, in the order of ERPNext's controller (docs/design/accounting.md 4). */
  readonly build: (
    context: PostingBuildContext,
  ) => Promise<readonly PostingLine[]> | readonly PostingLine[];
  /**
   * The party of the document, put on every line on a receivable or payable account that names none. The "đối tượng và
   * tài khoản công nợ" of accounting.md 3.3.
   */
  readonly party?: (
    record: Readonly<Record<string, unknown>>,
  ) => { readonly type: PartyType; readonly id: string } | null | undefined;
  /** The document's own receivable or payable account (`debit_to`, `credit_to`); scopes its outstanding amount. */
  readonly partyAccount?: (
    record: Readonly<Record<string, unknown>>,
  ) => string | null | undefined;
  /** `Voucher Subtype`: the Journal Entry type, the Payment Entry type, "Credit Note"; a field name or a function. */
  readonly subtype?:
    | string
    | ((
        record: Readonly<Record<string, unknown>>,
      ) => string | null | undefined);
  /** Field names (a `date`, a `boolean`, a `text`/`string`) copied onto every line. */
  readonly dueDate?: string;
  readonly isOpening?: string;
  readonly remarks?: string;
  /**
   * Merge lines of the same account, party, cost centre... when Accounts Settings turn `mergeSimilarAccountHeads` on
   * (ERPNext: payment entries and journal entries only; invoices never merge, sales_invoice.py:1154).
   */
  readonly mergeWhenEnabled?: boolean;
  /**
   * The largest difference between Nợ and Có the path rounds away: `fiveUnits` (five of the smallest unit) for journal
   * and payment entries, `half` (0.5) for the rest (general_ledger.py `get_debit_credit_allowance`).
   */
  readonly balanceAllowance?: 'half' | 'fiveUnits';
  /** A document exempt from the balance check (the journal entry "Exchange Gain Or Loss"). */
  readonly skipBalanceCheck?: (
    record: Readonly<Record<string, unknown>>,
  ) => boolean;
  /**
   * The column holding the outstanding amount (`outstanding_amount`), rewritten from the payment ledger every time an
   * entry touches the document (accounts/utils.py `update_voucher_outstanding`). Absent: the type has none.
   */
  readonly outstandingColumn?: string;
  /**
   * Post in the background instead of in the step (a journal entry over 100 lines, a large opening-invoice run, a period
   * closing voucher: accounting.md 3.4). The step then leaves `postingStatus = 'pending'`; a job calls
   * `PostingService.postPending`.
   */
  readonly deferred?: (
    record: Readonly<Record<string, unknown>>,
    lineCounts: Readonly<Record<string, number>>,
  ) => boolean;
  /**
   * Called after the outstanding amount of vouchers of this type was rewritten from the payment ledger (a posting or a
   * cancellation of this voucher or of another that pays it), inside the same transaction, with their ids. An invoice reads its
   * new amount to refresh its status and its payment schedule (accounts/utils.py `update_voucher_outstanding` calls `set_status`
   * and `update_payment_schedule`).
   */
  readonly afterOutstanding?: (
    tx: DatabaseConnection,
    ids: readonly string[],
  ) => Promise<void>;
  /**
   * Called by the gate when the voucher itself was approved and posted (`cancelling` false) or cancelled (true), after its
   * entries were written, also for a voucher that never posted anything. A return invoice recomputes the status of the
   * invoice it returns (sales_invoice.py 531 to 533).
   */
  readonly afterStep?: (
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly cancelling: boolean;
      /** Who took the step (null for the approval engine's own step), and what `prepare` read about them. */
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ) => Promise<void>;
}

/** A line as the path carries it: every column the ledger keeps. */
export interface LedgerLine {
  account: string;
  debit: number;
  credit: number;
  accountCurrency: string;
  bankAccount: string | null;
  debitInAccountCurrency: number;
  creditInAccountCurrency: number;
  transactionCurrency: string;
  transactionExchangeRate: number;
  debitInTransactionCurrency: number;
  creditInTransactionCurrency: number;
  partyType: PartyType | null;
  party: string | null;
  costCenter: string | null;
  project: string | null;
  dimensions: DimensionValues;
  against: string | null;
  againstVoucherType: string | null;
  againstVoucher: string | null;
  voucherDetailNo: string | null;
  remarks: string | null;
  isOpening: boolean;
  isAdvance: boolean;
  dueDate: string | null;
  financeBook: string | null;
  advanceVoucherType: string | null;
  advanceVoucherNo: string | null;
  postNetValue: boolean;
  skipMerge: boolean;
  postingDate: string | null;
  transfer: boolean;
  only?: LedgerSide | null;
  /** The line the path itself added to round the voucher off. */
  roundOff?: boolean;
  /** The 1-based place of the line in what the builder returned, for the issues of a preview. */
  sourceLine?: number;
  voucherNumber: string | null;
}

/** A reason a voucher cannot be posted, as the preview reports it. */
export interface PostingIssue {
  readonly reason: string;
  readonly message: string;
  /** The 1-based line (before merging) the issue is about, when it is about one. */
  readonly line?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** What a posting says and lets through: told to the person who pressed the step, not kept (budget_controller.py:299,377). */
export interface PostingWarning {
  readonly kind: 'budget';
  readonly message: string;
  readonly data: Readonly<Record<string, unknown>>;
}

/** What the guards of B8 and the later phases are told about the voucher. */
export interface GuardContext {
  readonly connection: DatabaseConnection;
  readonly type: string;
  readonly voucherId: string;
  readonly record: Readonly<Record<string, unknown>>;
  /** True when the path reverses a posted voucher (cancel), false when it posts one. */
  readonly cancelling: boolean;
  readonly actorId: string | null;
  /** The actor may write to a frozen account or party (`role_allowed_for_frozen_entries`). */
  readonly bypassFrozen: boolean;
  /** See {@link PostingPlan.exemptedRoles}. */
  readonly exemptedRoles?: readonly string[];
  /** The posting date of the voucher (`gl_map[0].posting_date`): the day a cost centre allocation is looked up for. */
  readonly postingDate?: string;
  /** The entries are made again for a voucher already posted (`from_repost`): `validate_dimensions_for_pl_and_bs` is not made. */
  readonly fromRepost?: boolean;
  /** See {@link PostingPlan.bypassBudget}. */
  readonly bypassBudget?: boolean;
  /** Says something the posting lets through (a budget set to `Warn`): told to the person who pressed the step, not kept (B18). */
  readonly warn?: (warning: PostingWarning) => void;
  readonly company: PostingCompany;
  readonly settings: PostingSettings;
}

/**
 * The checks the later steps own. Each is called at the place docs/design/accounting.md 3.5 gives it, with the voucher,
 * and throws an `AccountingError` to refuse. B4 installs `NO_GUARDS`, which refuses nothing: the period, the freezing
 * date and the closing voucher are B8's, the dimensions phase 2's, the budget phase 3's.
 */
export interface PostingGuards {
  /** Step 1: `BudgetValidation(gl_map).validate()` (phase 3). Not called when cancelling. */
  validateBudget(
    context: GuardContext,
    lines: readonly LedgerLine[],
  ): Promise<void> | void;
  /** Step 2: `make_acc_dimensions_offsetting_entry` (phase 2); returns the lines plus the offsetting ones. */
  addDimensionOffsetEntries(
    context: GuardContext,
    lines: LedgerLine[],
  ): Promise<LedgerLine[]> | LedgerLine[];
  /** Step 3: `validate_accounting_period` (B8/phase 2), for the posting date, also when cancelling. */
  validateAccountingPeriod(
    context: GuardContext,
    postingDate: string,
  ): Promise<void> | void;
  /** Step 5a: `distribute_gl_based_on_cost_center_allocation` (phase 2). */
  distributeByCostCenterAllocation(
    context: GuardContext,
    lines: LedgerLine[],
  ): Promise<LedgerLine[]> | LedgerLine[];
  /** Step 8: `check_freezing_date` (B8): the company's frozen-till date, with the role allowed to write before it. */
  validateFrozenDate(
    context: GuardContext,
    postingDate: string,
  ): Promise<void> | void;
  /** Step 8: `validate_against_pcv` (B8): no entry on or before a closed period; no opening entry once one is closed. */
  validatePeriodClosing(
    context: GuardContext,
    postingDate: string,
    isOpening: boolean,
  ): Promise<void> | void;
  /** Step 9: `validate_allowed_dimensions` (phase 2): the dimensions an account requires are present. */
  validateRequiredDimensions(
    context: GuardContext,
    lines: readonly LedgerLine[],
  ): Promise<void> | void;
}

export const NO_GUARDS: PostingGuards = {
  validateBudget: () => undefined,
  addDimensionOffsetEntries: (_context, lines) => lines,
  validateAccountingPeriod: () => undefined,
  distributeByCostCenterAllocation: (_context, lines) => lines,
  validateFrozenDate: () => undefined,
  validatePeriodClosing: () => undefined,
  validateRequiredDimensions: () => undefined,
};

/** What `postingStatus` of a posting document holds. */
export const POSTING_STATUSES = ['pending', 'posted', 'reversed'] as const;
export type PostingStatus = (typeof POSTING_STATUSES)[number];
