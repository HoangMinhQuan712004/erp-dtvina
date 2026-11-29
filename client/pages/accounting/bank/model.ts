/**
 * The pure part of the bank screens (U11-B15): the shapes the `/api/accounting/bank/*` routes answer with, and the sums the
 * reconciliation sheet shows before anything is sent. The server allocates and checks; these sums only say in advance what it will
 * do (`allocate_payment_entries`: each voucher gives what it can, in the order picked, up to what the transaction has left).
 */

export const VOUCHER_KINDS = [
  'paymentEntry',
  'journalEntry',
  'purchaseInvoice',
  'bankTransaction',
] as const;
export type VoucherKind = (typeof VOUCHER_KINDS)[number];

/** One approved bank transaction of the list (`get_bank_transactions`). */
export interface BankTransaction {
  readonly id: string;
  readonly number: string | null;
  readonly date: string;
  readonly deposit: number;
  readonly withdrawal: number;
  readonly currency: string | null;
  readonly description: string | null;
  readonly transactionType: string | null;
  readonly bankAccount: string;
  readonly allocatedAmount: number;
  readonly unallocatedAmount: number;
  readonly referenceNumber: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly status: string;
  readonly matchedTransactionRule: string | null;
}

/** One voucher the server offers for a transaction (`get_linked_payments`), best first. */
export interface Suggestion {
  readonly rank: number;
  readonly paymentDocument: VoucherKind;
  readonly id: string;
  readonly number: string | null;
  readonly paidAmount: number;
  readonly referenceNo: string | null;
  readonly referenceDate: string | null;
  readonly party: string | null;
  readonly partyType: string | null;
  readonly partyName: string | null;
  readonly postingDate: string | null;
  readonly currency: string | null;
}

/** What `GET /accounting/bank/balance` answers. */
export interface BankBalance {
  /** The ledger balance less the debits not cleared plus the credits not cleared: what the statement should show. */
  readonly balance: number;
  readonly ledgerBalance: number;
  readonly closing: { readonly balance: number; readonly date: string | null };
}

/** One voucher a transaction holds (`paymentEntries` of the record). */
export interface MatchedRow {
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly allocatedAmount: number;
  readonly clearanceDate: string | null;
  readonly reconciliationType: string;
}

const cents = (value: number): number => Math.round(value * 100) / 100;

/** Money in or money out: the side with the larger figure (ERPNext keeps both columns, one is 0). */
export const flowOf = (
  txn: Pick<BankTransaction, 'deposit' | 'withdrawal'>,
): 'in' | 'out' => (txn.deposit > txn.withdrawal ? 'in' : 'out');

/** The size of a transaction: `|withdrawal - deposit|`. */
export const sizeOf = (
  txn: Pick<BankTransaction, 'deposit' | 'withdrawal'>,
): number => cents(Math.abs(txn.withdrawal - txn.deposit));

export const keyOf = (
  voucher: Pick<Suggestion, 'paymentDocument' | 'id'>,
): string => `${voucher.paymentDocument}:${voucher.id}`;

export interface Plan {
  /** What each picked voucher will give, in the order picked; 0 when nothing is left for it. */
  readonly rows: readonly { readonly key: string; readonly amount: number }[];
  readonly allocated: number;
  /** What the transaction still has unallocated after the vouchers. */
  readonly remaining: number;
  /** The vouchers together hold more than the transaction has left (the server stops at what is left). */
  readonly over: boolean;
}

/**
 * The allocation of the picked vouchers to a transaction with `unallocated` left. Each voucher gives the least of what it can give
 * and what is left; `over` says the last ones were cut.
 */
export function planAllocation(
  unallocated: number,
  picked: readonly Suggestion[],
): Plan {
  let left = Math.max(0, cents(unallocated));
  let over = false;
  const rows = picked.map((voucher) => {
    const give = Math.max(0, Math.min(cents(voucher.paidAmount), left));
    if (give < cents(voucher.paidAmount)) over = true;
    left = cents(left - give);
    return { key: keyOf(voucher), amount: give };
  });
  return {
    rows,
    allocated: cents(rows.reduce((sum, row) => sum + row.amount, 0)),
    remaining: left,
    over,
  };
}

/** What the card "Chênh lệch" shows: the statement's closing balance less what the books say it should be. */
export const differenceOf = (statement: number, books: number): number =>
  cents(statement - books);

/** A day written `yyyy-mm-dd`, or `''` when it is not one. The stored form only; a view writes a day through `dayText` (`#lib/day-text`). */
export const isoDay = (value: unknown): string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/u.test(value)
    ? value.slice(0, 10)
    : '';

/** Today as `yyyy-mm-dd` in the browser's calendar. */
export function todayText(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The first day of the month of `today`: the reconciliation's first range ("from"). */
export const monthStartText = (today: string): string =>
  `${today.slice(0, 8)}01`;

/** The one the sheet makes by default: money in is a receipt, money out a payment. */
export const voucherSide = (
  txn: Pick<BankTransaction, 'deposit' | 'withdrawal'>,
) => (flowOf(txn) === 'in' ? 'receive' : 'pay');

/** A transaction that can be matched: approved and with something unallocated. */
export const isOpen = (
  txn: Pick<BankTransaction, 'unallocatedAmount'>,
): boolean => txn.unallocatedAmount > 0;

/** Ticks of the list that stay valid after the list was read again. */
export function keepPicked(
  picked: ReadonlySet<string>,
  rows: readonly Pick<BankTransaction, 'id'>[],
): ReadonlySet<string> {
  const present = new Set(rows.map((row) => row.id));
  return new Set([...picked].filter((id) => present.has(id)));
}

/**
 * The columns of a statement that need a choice before the file can be read: the date and an amount (a withdrawal, a deposit, or one
 * `amount` column). Says whether the mapping can be sent (the server refuses with `ACCOUNTING_BANK_STATEMENT_MAPPING` otherwise).
 */
export function mappingReady(targets: readonly string[]): boolean {
  const has = (name: string): boolean => targets.includes(name);
  return has('date') && (has('amount') || has('deposit') || has('withdrawal'));
}
