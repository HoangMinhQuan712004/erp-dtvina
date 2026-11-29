/**
 * The bank part of the accounting module (B15, docs/design/accounting-fields/gd2-ngan-hang.md; ERPNext accounts/doctype/bank_transaction,
 * bank_transaction_payments, bank_reconciliation_tool, bank_clearance, bank_transaction_rule, bank_account_balance and the report
 * bank_reconciliation_statement). Names only: the rules are in the files named `bank-*.ts`.
 */

export const BANK_TRANSACTION = 'bankTransaction';
export const BANK_TRANSACTION_COLLECTION = 'bankTransactions';
export const BANK_PAYMENT_LINES = 'paymentEntries';
export const BANK_PAYMENT_COLLECTION = 'bankTransactionPayments';
export const BANK_TRANSACTION_RULE = 'bankTransactionRule';
export const BANK_ACCOUNT_BALANCE = 'bankAccountBalance';
export const BANK_ACCOUNT_TYPE = 'bankAccountType';
export const BANK_ACCOUNT_SUBTYPE = 'bankAccountSubtype';

/** `status` of the bank transaction (bank_transaction.json). `settled` is in the list and nothing sets it, as in ERPNext. */
export const BANK_TRANSACTION_STATUSES = [
  'pending',
  'settled',
  'unreconciled',
  'reconciled',
  'cancelled',
] as const;
export type BankTransactionStatus = (typeof BANK_TRANSACTION_STATUSES)[number];

/** `reconciliation_type` of a row: a voucher that was there (`matched`) or one the tool made (`voucherCreated`). */
export const RECONCILIATION_TYPES = ['matched', 'voucherCreated'] as const;
export type ReconciliationType = (typeof RECONCILIATION_TYPES)[number];

/**
 * The vouchers a bank transaction is matched with: the hook `bank_reconciliation_doctypes` (hooks.py:614) of ERPNext is Payment Entry,
 * Journal Entry, Purchase Invoice and Sales Invoice (POS payment rows, not made here); a bank transaction may also be matched with
 * another bank transaction (`reconcile_vouchers` allows it).
 */
export const BANK_VOUCHER_TYPES = [
  'paymentEntry',
  'journalEntry',
  'purchaseInvoice',
] as const;
export const BANK_ROW_DOCUMENTS = [...BANK_VOUCHER_TYPES, BANK_TRANSACTION] as const;
export type BankRowDocument = (typeof BANK_ROW_DOCUMENTS)[number];

/** The `document_types` the suggestion list takes (`get_linked_payments`); `exactMatch` asks for the amount to be equal. */
export const SUGGESTION_KINDS = [
  'paymentEntry',
  'journalEntry',
  'purchaseInvoice',
  'bankTransaction',
  'exactMatch',
] as const;

export const RULE_TRANSACTION_TYPES = ['any', 'withdrawal', 'deposit'] as const;
export const RULE_CLASSIFICATIONS = [
  'bankEntry',
  'paymentEntry',
  'transfer',
] as const;
export const RULE_BANK_ENTRY_TYPES = ['singleAccount', 'multipleAccounts'] as const;
export const RULE_CHECKS = ['contains', 'startsWith', 'endsWith', 'regex'] as const;

/** The 15 values of `maps_to` of a statement column (bank_statement_import_log_column_map.json). */
export const COLUMN_TARGETS = [
  'doNotImport',
  'date',
  'withdrawal',
  'deposit',
  'amount',
  'description',
  'reference',
  'transactionType',
  'debitCredit',
  'balance',
  'includedFee',
  'excludedFee',
  'partyName',
  'partyAccountNumber',
  'partyIban',
] as const;
export type ColumnTarget = (typeof COLUMN_TARGETS)[number];

/** `detected_amount_format`: the six ways a statement writes an amount (compute_final_transactions). */
export const AMOUNT_FORMATS = [
  'separateColumns',
  'amountCrDr',
  'amountSigned',
  'typeCrDr',
  'typeDepositWithdrawal',
  'typeCD',
] as const;
export type AmountFormat = (typeof AMOUNT_FORMATS)[number];

/** `Bank Statement Import Log.status`. */
export const IMPORT_LOG_STATUSES = ['notStarted', 'completed'] as const;

/**
 * The permission item of the clearance tool (`accounting.bankClearance`, action `clear`): changing the clearance date of a voucher
 * is its own right, for the accountant (ERPNext: the Accounts User role of the Bank Clearance doctype).
 */
export const BANK_CLEARANCE_ACCESS = {
  id: 'accounting.bankClearance',
  actions: ['clear'],
} as const;

export const BANK_ACCESS_NOTE =
  'Bank reconciliation needs bankTransaction update (and the voucher types it creates) as `docs/design/accounting-fields/gd2-ngan-hang.md` says.';
