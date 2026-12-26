import { useTranslation } from '@nocobase/i18n/client';
import { formatAmount } from '../../catalogs/form-model.js';
import { ORDER_PATH } from '../config.js';
/**
 * What the screens of "Trả tiền" read (`server/routes/purchasing-pay.ts`) and the form they keep. The screens work no
 * debt out: what is owed, what stays owed and what cash would lose come from `POST /purchasing/pay/preview`.
 */

export const PAYMENT_ENTRY = 'paymentEntry';

export interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly currency: string;
}

export type Bucket = 'overdue' | 'thisWeek' | 'nextWeek' | 'later';

/** A debt a payment settles: an invoice, or a cost still owed on a receipt or a buying cost voucher. */
export type DebtType = 'purchaseInvoice' | 'buyingCharge' | 'landedCostVoucher';

export interface OpenInvoice {
  /** What vouchers still being approved already hold of it. */
  readonly pending?: number;
  /** Left out: an invoice. */
  readonly type?: DebtType;
  readonly id: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly bucket: Bucket | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

export interface OpenOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly scheduleDate: string | null;
  readonly currency: string;
  readonly total: number;
  readonly advancePaid: number;
  readonly left: number;
  readonly advance: {
    readonly percent: number;
    readonly amount: number;
  } | null;
}

export interface Advance {
  readonly paymentId: string;
  readonly number?: string | null;
  readonly currency: string;
  readonly amount: number;
  readonly date: string | null;
  readonly order: {
    readonly id: string;
    readonly number: string | null;
  } | null;
}

/** A return the supplier still owes for, offered for deduction from what is paid now. */
export interface Credit {
  readonly invoiceId: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly currency: string;
  readonly amount: number;
  readonly date: string | null;
}

export interface Allocation {
  readonly type: DebtType | 'purchaseOrder';
  readonly id: string;
  readonly amount: number;
}

export interface CashWarning {
  readonly lostVat: number;
  readonly disallowed: number;
  readonly invoices: readonly string[];
}

export interface PayOpen {
  /** By currency: what is owed with returns and money ahead netted off. */
  readonly balance?: Readonly<
    Record<string, { owed: number; returned: number; advanced: number }>
  >;
  readonly asOf: string;
  readonly weekEnd: string;
  readonly currency: string;
  readonly currencies: readonly string[];
  readonly invoices: readonly OpenInvoice[];
  readonly orders: readonly OpenOrder[];
  readonly advances: readonly Advance[];
  readonly credits: readonly Credit[];
  readonly sources: readonly PaySource[];
  readonly suggestion: readonly Allocation[];
  readonly cashWarning: CashWarning | null;
}

export interface PayPreview {
  readonly currency: string;
  readonly allocations: readonly Allocation[];
  readonly ahead: number;
  readonly total: number;
  readonly owed: number;
  readonly returned?: number;
  readonly advanced?: number;
  readonly remaining: number;
  readonly cashWarning: CashWarning | null;
  readonly count: number;
  readonly of: number;
}

export interface PaidInvoice {
  /** A validated payment: what the line owed before it. */
  readonly before?: number | null;
  readonly type?: DebtType;
  readonly id: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly outstanding: number;
  readonly amount: number;
  readonly bucket: Bucket | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

export interface PaidOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly scheduleDate: string | null;
  readonly total: number;
  readonly amount: number;
}

export interface LedgerRow {
  readonly account: string;
  readonly name: string;
  readonly debit: number;
  readonly credit: number;
}

export interface PaymentDetail {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly supplier: { readonly id: string; readonly name: string };
  readonly source: {
    /** `null` on a draft where neither was chosen yet. */
    readonly kind: 'cash' | 'bank' | null;
    readonly id: string | null;
    readonly name: string | null;
    readonly accountNo: string | null;
  };
  readonly date: string | null;
  readonly amount: number;
  readonly currency: string;
  readonly debtCurrency: string;
  readonly discount: number;
  readonly exchangeRate: number | null;
  readonly ahead: number;
  readonly referenceNo: string | null;
  readonly referenceDate: string | null;
  readonly payeeName: string | null;
  readonly remarks: string | null;
  readonly invoices: readonly PaidInvoice[];
  readonly orders: readonly PaidOrder[];
  readonly credits: readonly Pick<
    Credit,
    'invoiceId' | 'number' | 'billNo' | 'amount'
  >[];
  readonly owed: number;
  readonly returned?: number;
  readonly advanced?: number;
  readonly remaining: number;
  readonly count: number;
  readonly of: number;
  readonly advances: readonly Advance[];
  readonly cashWarning: CashWarning | null;
  readonly confirmedCash: boolean;
  readonly lost: {
    readonly lostVat: number;
    readonly disallowed: number;
  } | null;
  readonly ledger: readonly LedgerRow[] | null;
}

/** What the person fills. Amounts are the text of their inputs; a line not ticked has no entry. */
export interface PayForm {
  readonly supplier: string;
  readonly source: string;
  readonly date: string;
  readonly amount: string;
  readonly currency: string;
  readonly exchangeRate: string;
  readonly discount: string;
  readonly invoices: Readonly<Record<string, string>>;
  readonly orders: Readonly<Record<string, string>>;
  /** What is deducted for returns, by return invoice. */
  readonly credits: Readonly<Record<string, string>>;
  readonly referenceNo: string;
  readonly referenceDate: string;
  readonly payeeName: string;
  /** What the payment is for: invoices owed, or orders paid ahead. */
  readonly mode: 'invoices' | 'orders';
}

/** Whether two forms say the same; which of the two tables is on screen is not part of it. */
export const sameForm = (a: PayForm, b: PayForm): boolean =>
  JSON.stringify({ ...a, mode: '' }) === JSON.stringify({ ...b, mode: '' });

export const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

/** Where the line's voucher is read; a buying cost voucher has no screen of its own yet. */
export function linePath(
  kind: 'invoices' | 'orders',
  row: { readonly id: string; readonly type?: DebtType | undefined },
): string | undefined {
  const id = encodeURIComponent(row.id);
  if (kind === 'orders') return `${ORDER_PATH}/${id}`;
  if (row.type === 'buyingCharge') return `/purchasing/purchase-receipts/${id}`;
  if (row.type === 'landedCostVoucher') return undefined;
  return `/purchasing/purchase-invoices/${id}`;
}

export const toNumber = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

export const plainNumber = (value: number): string =>
  String(Math.round(value * 100) / 100);

const total = (rows: Readonly<Record<string, string>>): number =>
  Object.values(rows).reduce((sum, value) => sum + toNumber(value), 0);

/** What leaves the cash or the bank account for what is ticked. */
export function amountOfRows(form: PayForm): string {
  const sum = total(form.invoices) + total(form.orders);
  const rate =
    form.exchangeRate && toNumber(form.exchangeRate) > 0
      ? toNumber(form.exchangeRate)
      : 1;
  const value =
    Math.max(0, sum - total(form.credits) - toNumber(form.discount)) * rate;
  return value > 0 ? plainNumber(value) : '';
}

export function allocationsOf(
  form: PayForm,
  /** The open debts, which say what each ticked line is. */
  debts: readonly Pick<OpenInvoice, 'id' | 'type'>[] = [],
): Allocation[] {
  const types = new Map(debts.map((one) => [one.id, one.type]));
  return [
    ...Object.entries(form.invoices).map(([id, amount]) => ({
      type: types.get(id) ?? ('purchaseInvoice' as const),
      id,
      amount: toNumber(amount),
    })),
    ...Object.entries(form.orders).map(([id, amount]) => ({
      type: 'purchaseOrder' as const,
      id,
      amount: toNumber(amount),
    })),
  ].filter((one) => one.amount > 0);
}

export const creditsTotal = (form: PayForm): number => total(form.credits);

/** The returns deducted: only from invoices paid now. */
export function creditsOf(form: PayForm): { id: string; amount: number }[] {
  if (!Object.keys(form.invoices).length) return [];
  return Object.entries(form.credits)
    .map(([id, amount]) => ({ id, amount: toNumber(amount) }))
    .filter((one) => one.amount > 0);
}

/** The body of `POST /purchasing/pay`. */
export function bodyOf(
  form: PayForm,
  options: {
    readonly draft?: boolean;
    readonly id?: string;
    readonly confirmCash?: boolean;
    readonly amendedFrom?: string;
    readonly companyCurrency: string;
    readonly foreign: boolean;
    readonly debts?: readonly Pick<OpenInvoice, 'id' | 'type'>[] | undefined;
  },
): Record<string, unknown> {
  return {
    supplier: form.supplier,
    source: form.source,
    date: form.date,
    amount: toNumber(form.amount),
    allocations: allocationsOf(form, options.debts),
    ...(creditsOf(form).length ? { credits: creditsOf(form) } : {}),
    ...(toNumber(form.discount) > 0
      ? { discount: toNumber(form.discount) }
      : {}),
    ...(form.currency && form.currency !== options.companyCurrency
      ? { currency: form.currency }
      : {}),
    ...(options.foreign && toNumber(form.exchangeRate) > 0
      ? { exchangeRate: toNumber(form.exchangeRate) }
      : {}),
    ...(form.referenceNo.trim()
      ? { referenceNo: form.referenceNo.trim() }
      : {}),
    ...(bankRefDate(form) ? { referenceDate: bankRefDate(form) } : {}),
    ...(form.payeeName.trim() ? { payeeName: form.payeeName.trim() } : {}),
    ...(options.confirmCash ? { confirmCash: true } : {}),
    ...(options.draft ? { draft: true } : {}),
    ...(options.id ? { id: options.id } : {}),
    ...(options.amendedFrom ? { amendedFrom: options.amendedFrom } : {}),
  };
}

export function sourceLabel(
  source: {
    readonly id?: string | null;
    readonly name: string | null;
    readonly accountNo: string | null;
  },
  cash: string,
): string {
  if (source.id === 'cash') return cash;
  // An account named with its number says it once.
  const number = source.accountNo ?? '';
  const name = source.name ?? '';
  // A long account number keeps its last four digits, so the line is not cut before them.
  if (number.length > 6) {
    const bank = name.replace(number, '').replace(/[\s,()–-]+$/u, '');
    return [bank.trim(), `…${number.slice(-4)}`].filter(Boolean).join(' ');
  }
  return number && name.includes(number)
    ? name
    : [name, number].filter(Boolean).join(' ');
}

/** The form a saved payment fills: its draft being worked on, or the cancelled one being amended. */
export function formOfDetail(
  detail: PaymentDetail,
  companyCurrency: string,
): PayForm {
  // A draft also lists the other open invoices with nothing on them: those are not ticked.
  const rows = (
    list: readonly { readonly id: string; readonly amount: number }[],
  ): Record<string, string> =>
    Object.fromEntries(
      list
        .filter((one) => one.amount > 0)
        .map((one) => [one.id, plainNumber(one.amount)]),
    );
  return {
    supplier: detail.supplier.id,
    source: detail.source.kind === 'cash' ? 'cash' : (detail.source.id ?? ''),
    date: detail.date ?? '',
    amount: plainNumber(detail.amount),
    currency:
      detail.debtCurrency === companyCurrency ? '' : detail.debtCurrency,
    exchangeRate:
      detail.debtCurrency !== detail.currency && detail.exchangeRate
        ? String(detail.exchangeRate)
        : '',
    discount: detail.discount ? plainNumber(detail.discount) : '',
    invoices: rows(detail.invoices),
    orders: rows(detail.orders),
    credits: Object.fromEntries(
      detail.credits.map((one) => [one.invoiceId, plainNumber(one.amount)]),
    ),
    referenceNo: detail.referenceNo ?? '',
    referenceDate: detail.referenceDate ?? '',
    payeeName: detail.payeeName ?? '',
    mode: detail.invoices.some((one) => one.amount > 0) ? 'invoices' : 'orders',
  };
}

/**
 * Money through a bank is not confirmed without the bank's own transaction number (a draft may still be kept without it).
 * The date of the transaction is filled with the day of the voucher and only typed when it differs.
 */
export const bankRefMissing = (form: PayForm): boolean =>
  Boolean(form.source) && form.source !== 'cash' && !form.referenceNo.trim();

export const bankRefDate = (form: PayForm): string =>
  form.referenceDate ||
  (form.source && form.source !== 'cash' ? form.date : '');

/** The fields still to fill, by name; empty when the payment can be sent. */
export function missingOf(
  form: PayForm,
  needRate: boolean,
): readonly ('supplier' | 'source' | 'amount' | 'date' | 'exchangeRate')[] {
  return (
    [
      ['supplier', !form.supplier],
      ['source', !form.source],
      ['amount', toNumber(form.amount) <= 0],
      ['date', !form.date],
      ['exchangeRate', needRate && toNumber(form.exchangeRate) <= 0],
    ] as const
  )
    .filter(([, missing]) => missing)
    .map(([name]) => name);
}

export function useAmountText(): (value: number) => string {
  const { i18n } = useTranslation();
  return (value: number) => formatAmount(plainNumber(value), i18n.language);
}
