/**
 * The vocabulary of the journal entry (Phiếu kế toán; docs/design/accounting.md 4.6, docs/design/accounting-fields/
 * so-va-thanh-toan.md 4.1 and 4.2). Names are the camelCase of ERPNext's Select options.
 */

/**
 * The 18 entry types of ERPNext's `voucher_type`. What each one does beyond being a label, in stage 1:
 *
 * - `openingEntry` forces `isOpening` (journal_entry.py:142).
 * - `bankEntry` needs the number and date of the bank document (`validate_cheque_info`, :548).
 * - `exchangeGainOrLoss` of a multi-currency entry skips the zero-amount and balance checks (:684, :690). It can be chosen and made by
 *   hand like any other type, as in ERPNext (`journal_entry.json` `voucher_type` options); the reconciliation also makes it.
 * - `debitNote` and `creditNote` skip the check of a referenced invoice's outstanding amount (reference_validator.py:`_validate_invoices`).
 * - `writeOffEntry` has the fields `writeOffBasedOn` and `writeOffAmount`; the button "Lấy hoá đơn còn nợ" fills the lines from the
 *   outstanding invoices (`get_outstanding_invoices`).
 * - `depreciationEntry` (B20-2) is made for the schedule of an asset: its lines name the asset, and approving or cancelling it moves the
 *   value of the asset and the row of the schedule (`asset-depreciation.ts`); a line on a depreciation account needs this type.
 * - Every other type is a label: disposal needs assets (B20-3), the deferred ones the deferral tool (phase 3), the
 *   periodic one stock (Kho), the revaluation exchange rates (phase 3), and `interCompanyJournalEntry` a second company.
 */
export const JOURNAL_VOUCHER_TYPES = [
  'journalEntry',
  'interCompanyJournalEntry',
  'bankEntry',
  'cashEntry',
  'creditCardEntry',
  'debitNote',
  'creditNote',
  'contraEntry',
  'exciseEntry',
  'writeOffEntry',
  'openingEntry',
  'depreciationEntry',
  'assetDisposal',
  'periodicAccountingEntry',
  'exchangeRateRevaluation',
  'exchangeGainOrLoss',
  'deferredRevenue',
  'deferredExpense',
] as const;
export type JournalVoucherType = (typeof JOURNAL_VOUCHER_TYPES)[number];

/**
 * What a line may refer to (`reference_type`). The key of the type is the key of the document type that is referred to; a type
 * that is not registered yet (the invoices and orders come with B6) cannot be named by a line until it is.
 */
export const JOURNAL_REFERENCE_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'salesOrder',
  'purchaseOrder',
  'paymentEntry',
  // B17: the lines of the journals a period-end revaluation makes name the revaluation (`reference_type = Exchange Rate Revaluation`).
  'exchangeRateRevaluation',
  // B20-2: a depreciation entry names the asset it depreciates (`reference_type = Asset`); nothing is checked against it.
  'asset',
] as const;
export type JournalReferenceType = (typeof JOURNAL_REFERENCE_TYPES)[number];

export const JOURNAL_PARTY_TYPES = ['customer', 'supplier'] as const;
export const JOURNAL_WRITE_OFF_BASES = ['receivable', 'payable'] as const;
export const JOURNAL_ADVANCE = ['no', 'yes'] as const;

/** Tables and keys of the type. */
export const JOURNAL_TYPE = 'journalEntry';
export const JOURNAL_COLLECTION = 'journalEntries';
export const JOURNAL_LINES = 'accounts';
export const JOURNAL_LINES_COLLECTION = 'journalEntryAccounts';

/** An entry of more lines than this is submitted and cancelled in a background job (journal_entry.py:216, :229). */
export const JOURNAL_INLINE_LINE_LIMIT = 100;

/** The entry's submit and cancel go to the submission queue past the limit (`queue_submission`, `server/documents/submission-queue.ts`). */
export const JOURNAL_QUEUEABLE = {
  type: 'journalEntry',
  lines: JOURNAL_LINES,
  limit: JOURNAL_INLINE_LINE_LIMIT,
  path: (id: string): string => `/accounting/journal-entries/${encodeURIComponent(id)}`,
} as const;
