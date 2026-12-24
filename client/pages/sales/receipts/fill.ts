import { freeOf } from '#components/pending-note';
import {
  amountOfRows,
  plainNumber,
  type PayForm,
  type PayOpen,
} from './model.js';

/** A first filling of the lines once the customer's debts are known. */
export function filled(
  form: PayForm,
  open: PayOpen,
  preset: {
    readonly invoice?: string;
    readonly order?: string;
    readonly refund?: boolean;
  },
): PayForm {
  const bank = open.sources.find((one) => one.id !== 'cash');
  const source = form.source || bank?.id || 'cash';
  const order = open.orders.find((one) => one.id === preset.order);
  const invoice = open.invoices.find((one) => one.id === preset.invoice);
  let next: PayForm;
  if (preset.refund) {
    const currency = open.credits[0]?.currency ?? open.currencies[0] ?? '';
    const credits = Object.fromEntries(
      open.credits
        .filter((one) => one.currency === currency)
        .map((one) => [one.invoiceId, plainNumber(one.amount)]),
    );
    next = {
      ...form,
      source: form.source || 'cash',
      currency,
      mode: 'refund',
      invoices: {},
      orders: {},
      credits,
    };
    return { ...next, amount: amountOfRows(next) };
  }
  if (order)
    next = {
      ...form,
      source,
      mode: 'orders',
      currency: order.currency,
      invoices: {},
      orders: {
        [order.id]: plainNumber(order.advance?.amount ?? order.left),
      },
    };
  else if (invoice)
    next = {
      ...form,
      source,
      mode: 'invoices',
      currency: invoice.currency,
      invoices: {
        [invoice.id]: plainNumber(freeOf(invoice.outstanding, invoice)),
      },
      orders: {},
    };
  else if (preset.invoice)
    // The invoice the address names is not open (it was paid in full): nothing is ticked, least of all another invoice of the
    // customer, whom the person did not ask to charge (qt-mold re-check, item 9). The page says so once it fills.
    next = {
      ...form,
      source,
      currency: open.currencies[0] ?? '',
      mode: 'invoices',
      invoices: {},
      orders: {},
    };
  else {
    const currency = open.currencies[0] ?? '';
    const mine = new Set(
      open.invoices
        .filter((one) => one.currency === currency)
        .map((one) => one.id),
    );
    next = {
      ...form,
      source,
      currency,
      mode: !open.invoices.length && open.orders.length ? 'orders' : 'invoices',
      invoices: Object.fromEntries(
        open.suggestion
          .filter((one) => mine.has(one.id))
          .map((one) => [one.id, plainNumber(one.amount)]),
      ),
      orders: {},
    };
  }
  // What the customer owes for returns is suggested off the invoices, as long as something is still left to pay.
  let room = Object.values(next.invoices).reduce(
    (sum, value) => sum + Number(value || 0),
    0,
  );
  const credits: Record<string, string> = {};
  for (const one of open.credits)
    if (one.currency === next.currency && one.amount < room) {
      credits[one.invoiceId] = plainNumber(one.amount);
      room -= one.amount;
    }
  next = { ...next, credits };
  // The rate is not known yet for a foreign bank; the amount follows once it is.
  return { ...next, amount: amountOfRows(next) };
}
