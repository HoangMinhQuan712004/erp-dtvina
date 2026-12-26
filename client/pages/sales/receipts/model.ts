import { useTranslation } from '@nocobase/i18n/client';

import { formatAmount } from '../../catalogs/form-model.js';
/**
 * What the screens of "Thu tiền" read (`server/routes/sales-collect.ts`) and the form they keep. The screens work no debt out:
 * what is owed, what stays owed and what is kept ahead come from `POST /sales/collect/preview`.
 */

export const PAYMENT_ENTRY = 'paymentEntry';

export interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly currency: string;
}

export type ReceivableBucket =
  | 'notDue'
  | 'w1'
  | 'w2'
  | 'w3'
  | 'overdue1_30'
  | 'overdue31_60'
  | 'overdue61_90'
  | 'overdue90+';

/** A debt a receipt settles: an invoice. */
export type DebtType = 'salesInvoice';

export interface OpenInvoice {
  /** What vouchers still being approved already hold of it. */
  readonly pending?: number;
  readonly type?: DebtType;
  readonly id: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly bucket: ReceivableBucket | null;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
  readonly salesOrder: string | null;
  readonly salesOrderNumber: string | null;
}

export interface OpenOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly deliveryDate: string | null;
  readonly currency: string;
  readonly total: number;
  readonly advancePaid: number;
  readonly left: number;
  /** What the order's terms ask before the goods: its share and what of it is still to collect. */
  readonly advance: {
    readonly percent: number;
    readonly amount: number;
  } | null;
}

/** Money the customer already holds with us: collected ahead, on an order or with no invoice yet. */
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

/** A return the customer is still owed for: taken off what is collected now, or paid back. */
export interface Credit {
  readonly invoiceId: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly currency: string;
  readonly amount: number;
  readonly date: string | null;
  readonly salesOrder?: string | null;
  readonly salesOrderNumber?: string | null;
}

export interface Allocation {
  readonly type: DebtType | 'salesOrder';
  readonly id: string;
  readonly amount: number;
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
}

export interface PayPreview {
  /** Orders held by the credit limit that this receipt lets through. */
  /** What confirming would write (the server's accounts); absent with Kế toán off. */
  readonly entries?: readonly {
    account: string;
    name: string;
    debit: number;
    credit: number;
  }[];
  readonly frees?: readonly { id: string; number: string | null }[];
  readonly currency: string;
  readonly allocations: readonly Allocation[];
  readonly credits: readonly { id: string; amount: number }[];
  readonly ahead: number;
  readonly total: number;
  readonly owed: number;
  readonly returned?: number;
  readonly advanced?: number;
  readonly remaining: number;
  readonly count: number;
  readonly of: number;
}

export interface PaidInvoice {
  readonly type?: DebtType;
  readonly id: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly outstanding: number;
  /** What the invoice owed before this receipt. */
  readonly before?: number | null;
  readonly amount: number;
  readonly bucket: ReceivableBucket | null;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
}

export interface PaidOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly deliveryDate: string | null;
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
  /** A receipt takes money from the customer; a refund pays it back for returned goods. */
  readonly kind: 'receipt' | 'refund';
  readonly status: string;
  readonly customer: { readonly id: string; readonly name: string };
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
  readonly exchangeRate: number | null;
  readonly ahead: number;
  readonly referenceNo: string | null;
  readonly referenceDate: string | null;
  readonly payeeName: string | null;
  readonly remarks: string | null;
  readonly invoices: readonly PaidInvoice[];
  /** The returns taken off this receipt, or paid back by this refund. */
  readonly returns: readonly (Pick<
    Credit,
    'invoiceId' | 'number' | 'einvoiceNumber' | 'amount' | 'date'
  > & { readonly before?: number | null })[];
  readonly orders: readonly PaidOrder[];
  /** A draft also lists the returns still owed, ticked or not. */
  readonly credits: readonly Credit[];
  readonly owed: number;
  readonly returned?: number;
  readonly advanced?: number;
  readonly remaining: number;
  readonly count: number;
  readonly of: number;
  readonly advances: readonly Advance[];
  readonly ledger: readonly LedgerRow[] | null;
  readonly version: number;
  readonly transitions: readonly { readonly name: string }[];
  readonly submitLabel: string | null;
}

/** What the person fills. Amounts are the text of their inputs; a line not ticked has no entry. */
export interface PayForm {
  readonly customer: string;
  readonly source: string;
  readonly date: string;
  readonly amount: string;
  readonly currency: string;
  readonly exchangeRate: string;
  readonly invoices: Readonly<Record<string, string>>;
  readonly orders: Readonly<Record<string, string>>;
  /** What is taken off for returns, by return invoice. */
  readonly credits: Readonly<Record<string, string>>;
  readonly referenceNo: string;
  readonly referenceDate: string;
  readonly payerName: string;
  /** The return ticks of the other side: paying back and taking off keep their own while the person looks at the other. */
  readonly stash?: Readonly<Record<string, string>>;
  /** What the receipt is for: invoices owed, or orders collected ahead. */
  readonly mode: 'invoices' | 'orders' | 'refund';
}

export const toNumber = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

export const plainNumber = (value: number): string =>
  String(Math.round(value * 100) / 100);

const total = (rows: Readonly<Record<string, string>>): number =>
  Object.values(rows).reduce((sum, value) => sum + toNumber(value), 0);

/** What lands in the cash or the bank account for what is ticked. */
export function amountOfRows(form: PayForm): string {
  if (form.mode === 'refund') {
    const back = total(form.credits);
    return back > 0 ? plainNumber(back) : '';
  }
  const sum = total(form.invoices) + total(form.orders);
  const rate =
    form.exchangeRate && toNumber(form.exchangeRate) > 0
      ? toNumber(form.exchangeRate)
      : 1;
  const value = Math.max(0, sum - total(form.credits)) * rate;
  return value > 0 ? plainNumber(value) : '';
}

export function allocationsOf(form: PayForm): Allocation[] {
  return [
    ...Object.entries(form.invoices).map(([id, amount]) => ({
      type: 'salesInvoice' as const,
      id,
      amount: toNumber(amount),
    })),
    ...Object.entries(form.orders).map(([id, amount]) => ({
      type: 'salesOrder' as const,
      id,
      amount: toNumber(amount),
    })),
  ].filter((one) => one.amount > 0);
}

export const creditsTotal = (form: PayForm): number => total(form.credits);

/** The returns taken off: only from invoices collected now. */
export function creditsOf(form: PayForm): { id: string; amount: number }[] {
  if (!Object.keys(form.invoices).length) return [];
  return Object.entries(form.credits)
    .map(([id, amount]) => ({ id, amount: toNumber(amount) }))
    .filter((one) => one.amount > 0);
}

/**
 * A kept draft can name a document that has since been paid, returned or closed. Those rows leave the form (and a
 * row larger than what is still owed is held to it); null when every row still stands.
 */
export function withoutSettled(
  form: PayForm,
  open: PayOpen,
): { readonly form: PayForm; readonly gone: readonly string[] } | null {
  const gone: string[] = [];
  const keep = (
    rows: PayForm['invoices'],
    owed: ReadonlyMap<string, number>,
  ): PayForm['invoices'] =>
    Object.fromEntries(
      Object.entries(rows).flatMap(([id, amount]) => {
        const left = owed.get(id);
        if (left !== undefined && toNumber(amount) <= left + 1e-9)
          return [[id, amount]];
        gone.push(id);
        return left === undefined ? [] : [[id, plainNumber(left)]];
      }),
    );
  const invoices = keep(
    form.invoices,
    new Map(open.invoices.map((one) => [one.id, one.outstanding])),
  );
  const orders = keep(
    form.orders,
    new Map(open.orders.map((one) => [one.id, one.left])),
  );
  const credits = keep(
    form.credits,
    new Map(open.credits.map((one) => [one.invoiceId, one.amount])),
  );
  return gone.length
    ? { form: { ...form, invoices, orders, credits }, gone }
    : null;
}

/** The body of `POST /sales/collect`. */
export function bodyOf(
  form: PayForm,
  options: {
    readonly draft?: boolean;
    readonly id?: string;
    readonly amendedFrom?: string;
    readonly companyCurrency: string;
    readonly foreign: boolean;
  },
): Record<string, unknown> {
  return {
    customer: form.customer,
    source: form.source,
    date: form.date,
    amount: toNumber(form.amount),
    allocations: allocationsOf(form),
    ...(creditsOf(form).length ? { credits: creditsOf(form) } : {}),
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
    ...(form.payerName.trim() ? { payerName: form.payerName.trim() } : {}),
    ...(options.draft ? { draft: true } : {}),
    ...(options.id ? { id: options.id } : {}),
    ...(options.amendedFrom ? { amendedFrom: options.amendedFrom } : {}),
  };
}

/** The body of `POST /sales/collect/refund`: the returns paid back. */
export function refundBodyOf(
  form: PayForm,
  options: {
    readonly draft?: boolean;
    readonly id?: string;
    readonly companyCurrency: string;
    readonly foreign: boolean;
  },
): Record<string, unknown> {
  return {
    customer: form.customer,
    source: form.source,
    date: form.date,
    returns: Object.entries(form.credits)
      .map(([id, amount]) => ({ id, amount: toNumber(amount) }))
      .filter((one) => one.amount > 0),
    ...(toNumber(form.amount) > 0 ? { amount: toNumber(form.amount) } : {}),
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
    ...(form.payerName.trim() ? { payeeName: form.payerName.trim() } : {}),
    ...(options.draft ? { draft: true } : {}),
    ...(options.id ? { id: options.id } : {}),
  };
}

/**
 * What takes returns off invoices with no money: each return is set against the ticked invoices, oldest tick first, up to what
 * each of them still carries (`POST /sales/collect/offset`).
 */
export function offsetPairs(
  form: PayForm,
): { invoice: string; return: string; amount: number }[] {
  const room = Object.entries(form.invoices).map(([id, amount]) => ({
    id,
    left: toNumber(amount),
  }));
  const pairs: { invoice: string; return: string; amount: number }[] = [];
  for (const [credit, text] of Object.entries(form.credits)) {
    let rest = toNumber(text);
    for (const one of room) {
      if (rest <= 0.004) break;
      const part = Math.min(rest, one.left);
      if (part <= 0.004) continue;
      pairs.push({
        invoice: one.id,
        return: credit,
        amount: Math.round(part * 100) / 100,
      });
      one.left -= part;
      rest -= part;
    }
  }
  return pairs;
}

export function sourceLabel(
  source: {
    readonly id?: string | null;
    readonly name: string | null;
    readonly accountNo: string | null;
  },
  cash: string,
): string {
  return source.id === 'cash'
    ? cash
    : [source.name, source.accountNo].filter(Boolean).join(' ');
}

/** The form a saved receipt fills: its draft being worked on, or the cancelled one being amended. */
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
    customer: detail.customer.id,
    source: detail.source.kind === 'cash' ? 'cash' : (detail.source.id ?? ''),
    date: detail.date ?? '',
    amount: plainNumber(detail.amount),
    currency:
      detail.debtCurrency === companyCurrency ? '' : detail.debtCurrency,
    exchangeRate:
      detail.debtCurrency !== detail.currency && detail.exchangeRate
        ? String(detail.exchangeRate)
        : '',
    invoices: rows(detail.invoices),
    orders: rows(detail.orders),
    credits: Object.fromEntries(
      detail.returns.map((one) => [one.invoiceId, plainNumber(one.amount)]),
    ),
    referenceNo: detail.referenceNo ?? '',
    referenceDate: detail.referenceDate ?? '',
    payerName: detail.payeeName ?? '',
    mode:
      detail.kind === 'refund'
        ? 'refund'
        : detail.invoices.some((one) => one.amount > 0)
          ? 'invoices'
          : 'orders',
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

/** The fields still to fill, by name; empty when the receipt can be sent. */
export function missingOf(
  form: PayForm,
  needRate: boolean,
): readonly ('customer' | 'source' | 'amount' | 'date' | 'exchangeRate')[] {
  return (
    [
      ['customer', !form.customer],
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

/**
 * The other list of the same customer. Ticks on invoices and orders stay, and one receipt takes both; paying returns back
 * is a voucher of its own, so its ticks are kept apart from the returns taken off.
 */
export function switchMode(
  form: PayForm,
  mode: PayForm['mode'],
  open: PayOpen,
  currency: string,
): PayForm {
  if (mode === form.mode) return form;
  const refunding = mode === 'refund';
  if (!refunding && form.mode !== 'refund') return { ...form, mode };
  const every = Object.fromEntries(
    open.credits
      .filter((one) => one.currency === currency)
      .map((one) => [one.invoiceId, plainNumber(one.amount)]),
  );
  const next: PayForm = {
    ...form,
    mode,
    credits: form.stash ?? (refunding ? every : {}),
    stash: form.credits,
  };
  return { ...next, amount: amountOfRows(next) };
}
