import type { DatabaseConnection } from '@nocobase/db';

import { diffFields } from '../audit/service.js';
import type { AuditService } from '../audit/service.js';
import { AccountingError } from './errors.js';
import { asString, flag, text } from './records.js';
import { isShortEntry } from '../features/short-entry.js';

/**
 * Accounts Settings (accounts/doctype/accounts_settings/accounts_settings.py, the first-stage fields of
 * docs/design/accounting-fields/khai-bao.md): one row, `accountSettings.id = 'main'`, made by the migration with the
 * defaults of `accounts_settings.json`.
 */

/** Every Check of the stage-1 form, with ERPNext's default (accounts_settings.json). */
export const SETTINGS_CHECKS = [
  ['checkSupplierInvoiceUniqueness', false],
  ['unlinkPaymentOnCancellationOfInvoice', true],
  ['addTaxesFromItemTaxTemplate', true],
  ['enableOverdueBillingThreshold', false],
  ['showBalanceInCoa', true],
  ['bookTaxDiscountLoss', false],
  ['mergeSimilarAccountHeads', false],
  ['roundRowWiseTax', false],
  ['ignoreIsOpeningCheckForReporting', false],
  ['confirmBeforeResettingPostingDate', true],
  ['addTaxesFromTaxesAndChargesTemplate', false],
  ['enableDiscountsAndMargin', false],
  // Selling Settings `enable_discount_accounting`: kept here because erp2 has no Selling Settings page (migration 202611291000).
  ['enableDiscountAccounting', false],
  ['previewMode', false],
  // Not in the stage-1 field list: the ledger's cancel path reads it (accounts_settings.json `enable_immutable_ledger`).
  ['enableImmutableLedger', false],
  // accounts_settings.json `delete_linked_ledger_entries` (default 0): deleting a cancelled voucher also deletes its ledger rows.
  ['deleteLinkedLedgerEntries', false],
  // B10 (gd2-so-ky-chieu.md 8.1): the reports read the ledger itself, not the closing balances of the period closing vouchers.
  ['ignoreAccountClosingBalance', false],
  // B11 (gd2-so-ky-chieu.md 2.6 item 7): a form shows the dimension cells only when this is on; the posting path never reads it.
  ['enableAccountingDimensions', false],
  // B11: the ledger report starts with its dimension columns off (`frappe.boot.sysdefaults.disable_include_dimensions`).
  ['disableIncludeDimensions', false],
  // B13 (gd2-nhac-no-lap-lai-bao-cao.md 2.2): the invoice's screen offers its payment schedule when a payment request is made.
  ['fetchPaymentScheduleInPaymentRequest', true],
  // add-e3 (accounts_settings.json `create_pr_in_draft_status`, default 1): a payment request made from an invoice is saved as a draft at
  // once; off, the form opens unsaved and nothing exists until the person saves it (`make_payment_request` inserts only when on).
  ['createPrInDraftStatus', true],
  // B13 (gd2-so-ky-chieu.md 7.1): the schedule that runs the process payment reconciliations is on only when this is.
  ['autoReconcilePayments', false],
  // B15 (gd2-ngan-hang.md 5): a transaction's party is guessed by the other side's account or IBAN; names are compared too when fuzzy
  // matching is on; the rules run by the hour over the transactions no rule has seen (accounts_settings.json defaults).
  ['enablePartyMatching', false],
  ['enableFuzzyMatching', false],
  ['automaticallyRunRulesOnUnreconciledTransactions', true],
  // B14 (gd2-nhac-no-lap-lai-bao-cao.md 5.4), Subscription Settings `cancel_after_grace` and `prorate`.
  ['subscriptionCancelAfterGrace', false],
  ['subscriptionProrate', true],
  // B17 (gd3-ngoai-te.md 4): `get_exchange_rate` takes a rate of any age when on; off, only one within `staleDays` of the day.
  ['allowStale', true],
  // B19 (gd3-ngan-sach-phan-bo.md 3.4, accounts_settings.json): the deferred entries are made by the hourly job on their own; they are
  // booked through a journal entry (off: straight to the ledger, under the invoice); that journal is approved at once.
  ['automaticallyProcessDeferredAccountingEntry', true],
  ['bookDeferredEntriesViaJournalEntry', false],
  ['submitJournalEntries', false],
  // B20-1 (gd3-tai-san.md 12, accounts_settings.json): depreciation is booked by the job on its own; the month is cut by the days of the year.
  ['bookAssetDepreciationEntryAutomatically', true],
  ['calculateDeprUsingTotalDays', false],
] as const;

/** accounts_settings.json `book_deferred_entries_based_on`: the share of a period is cut by the days it has or by whole months. */
export const DEFERRED_BASES = ['days', 'months'] as const;
export type DeferredBasis = (typeof DEFERRED_BASES)[number];

export type SettingsCheck = (typeof SETTINGS_CHECKS)[number][0];

/**
 * System Settings `rounding_method` of Frappe: Banker's Rounding (the half goes to the even digit, ERPNext's default) or Commercial
 * (the half goes up, away from zero). It lives in `systemSettings` (server/settings/erp-settings.ts) and is read with these settings
 * (`readSettings`), because the invoices round by it. Only these two: Frappe's third ("Banker's Rounding (legacy)") is its own default only for
 * sites made before the setting existed.
 */
export const ROUNDING_METHODS = ['bankers', 'commercial'] as const;
export type RoundingChoice = (typeof ROUNDING_METHODS)[number];

export interface SettingsView extends Record<SettingsCheck, boolean> {
  creditController: string | null;
  roleAllowedToBypassOverdueBilling: string | null;
  /** B20-1: the role told when the depreciation job fails (`role_to_notify_on_depreciation_failure`). */
  roleToNotifyOnDepreciationFailure: string | null;
  generalLedgerRemarksLength: number;
  receivablePayableRemarksLength: number;
  defaultAgeingRange: string;
  roundingMethod: RoundingChoice;
  bookDeferredEntriesBasedOn: DeferredBasis;
  /** `pcv_job_timeout`: seconds a day of a period closing may run before another process takes it again. */
  pcvJobTimeout: number;
  /** Months of the "normal operating cycle" the balance sheet term lines use when it is longer than 12 months (TT99, TT133 B01 guidance); at least 12. */
  normalOperatingCycleMonths: number;
  /**
   * B12 (gd2-so-ky-chieu.md 5.3), Repost Accounting Ledger Settings' `allowed_types`: the document types a Repost Accounting Ledger
   * may take, one type key per line. ERPNext keeps it in a child table of a single doctype; erp2 keeps the keys in one column.
   */
  repostAllowedTypes: string;
  /** B13, `auto_reconciliation_job_trigger`: minutes between runs of the automatic reconciliation (1 to 59). */
  autoReconciliationJobTrigger: number;
  /** B13, `reconciliation_queue_size`: how many different filters one run takes (5 to 100). */
  reconciliationQueueSize: number;
  /** B15, `transfer_match_days`: how many days apart the two sides of a transfer between our bank accounts may be (default 3). */
  transferMatchDays: number;
  /** B14, Subscription Settings `grace_period`: days after an invoice's due date before a subscription is Unpaid (default 1). */
  subscriptionGracePeriod: number;
  /** B17, `stale_days`: the age in days a stored exchange rate may have when `allowStale` is off (default 1). */
  staleDays: number;
  /** B17, `exchange_gain_loss_posting_date`: the day of the journal that books an exchange gain or loss (default Payment). */
  exchangeGainLossPostingDate: ExchangeGainLossPostingDate;
}

/** accounts_settings.json `exchange_gain_loss_posting_date`: Invoice, Payment, Reconciliation Date. */
export const EXCHANGE_GAIN_LOSS_POSTING_DATES = [
  'invoice',
  'payment',
  'reconciliationDate',
] as const;
export type ExchangeGainLossPostingDate =
  (typeof EXCHANGE_GAIN_LOSS_POSTING_DATES)[number];

export const DEFAULT_REPOST_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
] as const;

/** The allowed types as a list (empty lines dropped, duplicates removed). */
export function repostTypesOf(value: unknown): string[] {
  const keys = (typeof value === 'string' ? value : '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return [...new Set(keys)];
}

export type SettingsInput = Partial<SettingsView>;

export const SETTINGS_FIELDS: readonly string[] = [
  'creditController',
  ...SETTINGS_CHECKS.map(([name]) => name),
  'roleAllowedToBypassOverdueBilling',
  'roleToNotifyOnDepreciationFailure',
  'generalLedgerRemarksLength',
  'receivablePayableRemarksLength',
  'defaultAgeingRange',
  'pcvJobTimeout',
  'normalOperatingCycleMonths',
  'repostAllowedTypes',
  'autoReconciliationJobTrigger',
  'reconciliationQueueSize',
  'transferMatchDays',
  'subscriptionGracePeriod',
  'staleDays',
  'exchangeGainLossPostingDate',
  'bookDeferredEntriesBasedOn',
];

export function settingsView(row: Record<string, unknown>): SettingsView {
  const view: Record<string, unknown> = {
    creditController: text(row.creditController),
    roleAllowedToBypassOverdueBilling: text(
      row.roleAllowedToBypassOverdueBilling,
    ),
    roleToNotifyOnDepreciationFailure: text(
      row.roleToNotifyOnDepreciationFailure,
    ),
    generalLedgerRemarksLength: Number(row.generalLedgerRemarksLength ?? 0),
    receivablePayableRemarksLength: Number(
      row.receivablePayableRemarksLength ?? 0,
    ),
    defaultAgeingRange: asString(row.defaultAgeingRange, '30, 60, 90, 120'),
    roundingMethod:
      row.roundingMethod === 'commercial' ? 'commercial' : 'bankers',
    bookDeferredEntriesBasedOn:
      row.bookDeferredEntriesBasedOn === 'months' ? 'months' : 'days',
    pcvJobTimeout: Number(row.pcvJobTimeout ?? 0) || 3600,
    normalOperatingCycleMonths: Math.max(
      Number(row.normalOperatingCycleMonths ?? 0) || 12,
      12,
    ),
    autoReconciliationJobTrigger:
      Number(row.autoReconciliationJobTrigger ?? 0) || 15,
    reconciliationQueueSize: Number(row.reconciliationQueueSize ?? 0) || 5,
    transferMatchDays:
      row.transferMatchDays === null || row.transferMatchDays === undefined
        ? 3
        : Number(row.transferMatchDays),
    subscriptionGracePeriod:
      row.subscriptionGracePeriod === null ||
      row.subscriptionGracePeriod === undefined
        ? 1
        : Number(row.subscriptionGracePeriod),
    staleDays:
      row.staleDays === null || row.staleDays === undefined
        ? 1
        : Number(row.staleDays),
    exchangeGainLossPostingDate: (
      EXCHANGE_GAIN_LOSS_POSTING_DATES as readonly string[]
    ).includes(String(row.exchangeGainLossPostingDate))
      ? row.exchangeGainLossPostingDate
      : 'payment',
    repostAllowedTypes: row.repostAllowedTypes
      ? repostTypesOf(row.repostAllowedTypes).join('\n')
      : DEFAULT_REPOST_TYPES.join('\n'),
  };
  for (const [name] of SETTINGS_CHECKS) view[name] = flag(row[name]);
  return view as unknown as SettingsView;
}

export async function readSettings(
  connection: DatabaseConnection,
): Promise<SettingsView> {
  const row = await connection.query
    .selectFrom('accountSettings')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) throw new Error('The accounts settings row is missing.');
  // `rounding_method` is System Settings' (202611302900): read from its row.
  const system = await connection.query
    .selectFrom('systemSettings')
    .select(['roundingMethod'])
    .where('id', '=', 'main')
    .executeTakeFirst<{ roundingMethod: string | null }>();
  const view = settingsView({ ...row, roundingMethod: system?.roundingMethod });
  // The short forms have no box for this check: it is always on (.agents/rules/features.md).
  return (await isShortEntry(connection))
    ? { ...view, checkSupplierInvoiceUniqueness: true }
    : view;
}

export interface SettingsContext {
  readonly userId: string;
  readonly roles: ReadonlySet<string>;
  readonly audit: AuditService | undefined;
}

/**
 * "30, 60, 90, 120" as `accounts_receivable.py:63-65` reads it: an empty text is "30, 60, 90, 120", else the parts that are all digits
 * (`isdigit`), in the order written, whatever that order is. ERPNext checks nothing about them, neither in the settings nor in the report.
 */
export function parseAgeingRange(value: string): number[] {
  if (!value.trim()) return [30, 60, 90, 120];
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => /^\d{1,6}$/u.test(part))
    .map(Number);
}

/**
 * `validate` (accounts_settings.py 203 to 211): taxes cannot come from both the item tax template and the taxes and
 * charges template; the two roles must exist.
 */
export async function updateSettings(
  tx: DatabaseConnection,
  input: SettingsInput,
  context: SettingsContext,
): Promise<{ before: SettingsView; after: SettingsView }> {
  const before = await readSettings(tx);
  const next: Record<string, unknown> = { ...before };
  for (const name of SETTINGS_FIELDS) {
    if (!(name in input)) continue;
    const value = (input as Record<string, unknown>)[name];
    next[name] = typeof value === 'string' ? value.trim() || null : value;
  }
  const after = next as unknown as SettingsView;
  if (
    after.addTaxesFromItemTaxTemplate &&
    after.addTaxesFromTaxesAndChargesTemplate
  )
    throw new AccountingError(
      'ACCOUNTING_SETTINGS_TAX_TEMPLATES_BOTH',
      'Taxes cannot be added from both the item tax template and the taxes and charges template.',
      'addTaxesFromTaxesAndChargesTemplate',
    );
  for (const name of [
    'creditController',
    'roleAllowedToBypassOverdueBilling',
    'roleToNotifyOnDepreciationFailure',
  ] as const)
    if (after[name] && !context.roles.has(after[name]))
      throw new AccountingError(
        'ACCOUNTING_SETTINGS_ROLE_NOT_FOUND',
        `The role ${after[name]} does not exist.`,
        name,
      );
  // accounts_settings.py:189-200: the trigger is a minute of the hour, the queue holds 5 to 100 filters.
  if (
    !Number.isInteger(after.autoReconciliationJobTrigger) ||
    after.autoReconciliationJobTrigger < 1 ||
    after.autoReconciliationJobTrigger > 59
  )
    throw new AccountingError(
      'ACCOUNTING_SETTINGS_RECON_TRIGGER',
      'The minutes between automatic reconciliation runs are a whole number from 1 to 59.',
      'autoReconciliationJobTrigger',
    );
  if (
    !Number.isInteger(after.reconciliationQueueSize) ||
    after.reconciliationQueueSize < 5 ||
    after.reconciliationQueueSize > 100
  )
    throw new AccountingError(
      'ACCOUNTING_SETTINGS_RECON_QUEUE',
      'The reconciliation queue size is a whole number from 5 to 100.',
      'reconciliationQueueSize',
    );
  // accounts_settings.py:168 `validate_stale_days`: with stale rates not allowed, "Stale Days should start from 1".
  if (!after.allowStale && !(after.staleDays > 0))
    throw new AccountingError(
      'ACCOUNTING_FX_STALE_DAYS',
      'Stale Days should start from 1.',
      'staleDays',
    );
  if (
    !EXCHANGE_GAIN_LOSS_POSTING_DATES.includes(
      after.exchangeGainLossPostingDate,
    )
  )
    throw new AccountingError(
      'ACCOUNTING_FX_POSTING_DATE',
      'The exchange gain or loss is dated by the invoice, the payment or the reconciliation date.',
      'exchangeGainLossPostingDate',
    );
  if (
    !(DEFERRED_BASES as readonly string[]).includes(
      after.bookDeferredEntriesBasedOn,
    )
  )
    throw new AccountingError(
      'ACCOUNTING_SETTINGS_DEFERRED_BASIS',
      'The deferred entries are cut by days or by months.',
      'bookDeferredEntriesBasedOn',
    );
  after.repostAllowedTypes = repostTypesOf(after.repostAllowedTypes).join('\n');
  const changed = diffFields(
    before as unknown as Record<string, unknown>,
    after as unknown as Record<string, unknown>,
    SETTINGS_FIELDS,
  );
  const names = Object.keys(changed);
  if (!names.length) return { before, after: before };
  const values: Record<string, unknown> = {
    updatedById: context.userId,
    updatedAt: new Date(),
  };
  for (const name of names) values[name] = next[name];
  await tx.query
    .updateTable('accountSettings')
    .set(values)
    .where('id', '=', 'main')
    .execute();
  await context.audit?.record(tx, {
    category: 'admin',
    action: 'accounting.settingsUpdate',
    objectType: 'accounting.settings',
    objectId: 'main',
    objectLabel: 'Accounts Settings',
    changes: { fields: changed },
  });
  return { before, after };
}
