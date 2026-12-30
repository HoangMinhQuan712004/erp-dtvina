import type { DatabaseConnection } from '@nocobase/db';

import type { PartyReach } from '../documents/party-reach.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { customersOfUnbilled } from '../project/dtvina/unbilled.js';
import { inChunks } from '../purchasing/payables.js';
import {
  addTo,
  customerLines,
  customerNames,
  emptyFigures,
  isOverdueBucket,
  pageAfter,
  receivableEntries,
  receivableLabels,
  roundFigures,
  type CustomerLine,
  type ReceivableEntry,
  type ReceivableFigures,
  type ReceivableLabel,
  type VisibleInvoices,
} from './receivables.js';
import type { Row } from './shared.js';

/**
 * The screen "Công nợ phải thu" (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md 1): the open vouchers of customers under the
 * filters of the screen, the totals of the whole filter, and a page of customers or of invoices.
 */

export interface ReceivableFilters {
  readonly customer?: string;
  readonly customerGroup?: string;
  readonly territory?: string;
  readonly currency?: string;
  /** `overdue`: only what is late; `week`: what falls due by Sunday, late ones too. */
  readonly due?: 'overdue' | 'week';
  readonly search?: string;
}

export interface ReceivableTotals {
  /** What customers owe at all, in the company's currency: invoices less returns and money received ahead. */
  receivable: number;
  debt: number;
  overdue: number;
  /** Overdue and due up to Sunday together. */
  thisWeek: number;
  nextWeek: number;
  later: number;
  returns: number;
  advances: number;
  /** Delivered or ordered, not yet invoiced: counts against the limit. */
  unbilled: number;
  overdueInvoices: number;
  overdueCustomers: number;
  customers: number;
}

export interface ReceivableView {
  readonly entries: readonly ReceivableEntry[];
  readonly labels: ReadonlyMap<string, ReceivableLabel>;
  readonly names: ReadonlyMap<
    string,
    { name: string; group: string | null; territory: string | null }
  >;
  readonly totals: ReceivableTotals;
  /** The figures of each customer in the company's currency, all currencies together. */
  readonly byCustomer: ReadonlyMap<string, ReceivableFigures>;
  readonly unbilled: ReadonlyMap<string, number>;
}

const OUTSTANDING = ['approved', 'active', 'paused', 'completed'];

/** Delivered or ordered and not yet invoiced, by customer (the share of each order and note not yet invoiced). */
export async function unbilledByCustomer(
  connection: DatabaseConnection,
  customers: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const add = (customer: string, amount: number) =>
    out.set(customer, (out.get(customer) ?? 0) + amount);
  for (const part of inChunks(customers)) {
    const orders = await connection.query
      .selectFrom('salesOrders')
      .select(['customer', 'baseGrandTotal', 'progressInvoiced'])
      .where('customer', 'in', part)
      .where('status', 'in', OUTSTANDING)
      .where('progressInvoiced', '<', 100)
      .execute<Row>();
    for (const row of orders)
      add(
        String(row.customer),
        (numberOf(row.baseGrandTotal) * (100 - numberOf(row.progressInvoiced))) /
          100,
      );
    const notes = await connection.query
      .selectFrom('deliveryNotes')
      .select([
        'customer',
        'baseGrandTotal',
        'progressInvoiced',
        'salesOrder',
        'isReturn',
      ])
      .where('customer', 'in', part)
      .where('status', 'in', OUTSTANDING)
      .where('progressInvoiced', '<', 100)
      .execute<Row>();
    // A note made from an order is part of that order already.
    for (const row of notes)
      if (!flag(row.isReturn) && !text(row.salesOrder))
        add(
          String(row.customer),
          (numberOf(row.baseGrandTotal) *
            (100 - numberOf(row.progressInvoiced))) /
            100,
        );
  }
  return out;
}

export async function receivableSummary(
  connection: DatabaseConnection,
  input: {
    readonly today: string;
    readonly companyCurrency: string;
    readonly visible: VisibleInvoices;
    readonly reach?: PartyReach;
    readonly filters: ReceivableFilters;
  },
): Promise<ReceivableView> {
  const { filters } = input;
  const all = await receivableEntries(connection, {
    today: input.today,
    companyCurrency: input.companyCurrency,
    customer: filters.customer,
    visible: input.visible,
    ...(input.reach ? { reach: input.reach } : {}),
  });
  const names = await customerNames(
    connection,
    all.map((entry) => entry.customer),
  );
  const labels = await receivableLabels(connection, all);
  const words = filters.search?.trim().toLocaleLowerCase('vi');
  const entries = all.filter((entry) => {
    const own = names.get(entry.customer);
    if (filters.currency && entry.currency !== filters.currency) return false;
    if (filters.customerGroup && own?.group !== filters.customerGroup)
      return false;
    if (filters.territory && own?.territory !== filters.territory)
      return false;
    if (filters.due) {
      if (entry.kind !== 'debt') return false;
      const late = isOverdueBucket(entry.bucket);
      if (filters.due === 'overdue' ? !late : !(late || entry.bucket === 'w1'))
        return false;
    }
    if (words) {
      const label = labels.get(entry.voucherId);
      const hay = [own?.name, label?.number, label?.einvoiceNumber]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('vi');
      if (!hay.includes(words)) return false;
    }
    return true;
  });

  const places = precisionOf(input.companyCurrency);
  const byCustomer = new Map<string, ReceivableFigures>();
  const total = emptyFigures();
  const lateInvoices = new Set<string>();
  const lateCustomers = new Set<string>();
  for (const entry of entries) {
    addTo(total, entry, entry.outstandingBase);
    const own = byCustomer.get(entry.customer) ?? emptyFigures();
    addTo(own, entry, entry.outstandingBase);
    byCustomer.set(entry.customer, own);
    if (entry.kind === 'debt' && isOverdueBucket(entry.bucket)) {
      lateInvoices.add(`${entry.voucherType}:${entry.voucherId}`);
      lateCustomers.add(entry.customer);
    }
  }
  for (const [customer, figures] of byCustomer)
    byCustomer.set(customer, roundFigures(figures, places));
  // A share of an order left to invoice has fractions; money is told in the currency's own decimals.
  // Project edition: dtvina. With no filter, orders of customers who owe nothing yet count too.
  const asked = await customersOfUnbilled(connection, input, [
    ...byCustomer.keys(),
  ]);
  const unbilled = new Map(
    [...(await unbilledByCustomer(connection, asked))].map(
      ([customer, amount]) => [customer, roundTo(amount, places)],
    ),
  );
  const rounded = roundFigures(total, places);
  return {
    entries,
    labels,
    names,
    byCustomer,
    unbilled,
    totals: {
      receivable: rounded.total,
      debt: rounded.debt,
      overdue: rounded.overdue,
      thisWeek: rounded.thisWeek,
      nextWeek: rounded.nextWeek,
      later: rounded.later,
      returns: rounded.returns,
      advances: rounded.advances,
      unbilled: roundTo(
        [...unbilled.values()].reduce((sum, one) => sum + one, 0),
        places,
      ),
      overdueInvoices: lateInvoices.size,
      overdueCustomers: lateCustomers.size,
      customers: byCustomer.size,
    },
  };
}

/** The group a voucher sits in on the screen, most urgent first. */
export type InvoiceGroup = 'overdue' | 'thisWeek' | 'nextWeek' | 'later' | 'return';
const GROUP_ORDER: readonly InvoiceGroup[] = [
  'overdue',
  'thisWeek',
  'nextWeek',
  'later',
  'return',
];

export interface InvoiceRow {
  readonly voucherType: string;
  readonly invoice: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly customer: { readonly id: string; readonly name: string };
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly grandTotal: number;
  readonly paid: number;
  /** Below zero for a return not paid back. */
  readonly outstanding: number;
  readonly outstandingBase: number;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
  readonly bucket: ReceivableEntry['bucket'];
  readonly group: InvoiceGroup;
  readonly isReturn: boolean;
  readonly salesOrder: { readonly id: string; readonly number: string | null } | null;
  readonly deliveryNote: { readonly id: string; readonly number: string | null } | null;
}

const groupOf = (entry: ReceivableEntry): InvoiceGroup =>
  entry.kind !== 'debt'
    ? 'return'
    : isOverdueBucket(entry.bucket)
      ? 'overdue'
      : entry.bucket === 'w1'
        ? 'thisWeek'
        : entry.bucket === 'w2'
          ? 'nextWeek'
          : 'later';

export function receivableRows(
  view: ReceivableView,
  input: {
    readonly view: 'customer' | 'invoice';
    readonly cursor: string | undefined;
    readonly limit: number;
    readonly places: number;
  },
): {
  customers: CustomerLine[];
  invoices: InvoiceRow[];
  total: number;
  next: string | null;
} | null {
  if (input.view === 'customer') {
    const lines = customerLines(view.entries, view.names, input.places);
    const page = pageAfter(lines, input.cursor, input.limit);
    return page
      ? { customers: page.rows, invoices: [], total: lines.length, next: page.next }
      : null;
  }
  const rows: InvoiceRow[] = view.entries
    // Money received ahead is not an invoice: it shows on its customer's line, and as money to take off on a receipt.
    .filter((entry) => entry.listed && entry.kind !== 'advance')
    .map((entry) => {
      const label = view.labels.get(entry.voucherId);
      const total = label?.grandTotal ?? 0;
      return {
        voucherType: entry.voucherType,
        invoice: entry.voucherId,
        number: label?.number ?? null,
        einvoiceNumber: label?.einvoiceNumber ?? null,
        customer: {
          id: entry.customer,
          name: view.names.get(entry.customer)?.name ?? entry.customer,
        },
        postingDate: label?.postingDate ?? entry.date,
        dueDate: entry.dueDate,
        currency: entry.currency,
        grandTotal: total,
        paid:
          entry.kind === 'debt' && total > 0
            ? roundTo(total - entry.outstanding, precisionOf(entry.currency))
            : 0,
        outstanding: entry.outstanding,
        outstandingBase: entry.outstandingBase,
        daysOverdue: entry.daysOverdue,
        daysLeft: entry.daysLeft,
        bucket: entry.bucket,
        group: groupOf(entry),
        isReturn: label?.isReturn ?? false,
        salesOrder: label?.salesOrder
          ? { id: label.salesOrder, number: label.salesOrderNumber }
          : null,
        deliveryNote: label?.deliveryNote
          ? { id: label.deliveryNote, number: label.deliveryNoteNumber }
          : null,
      };
    })
    .sort(
      (a, b) =>
        GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
        String(a.dueDate ?? a.postingDate).localeCompare(
          String(b.dueDate ?? b.postingDate),
        ) ||
        String(a.number).localeCompare(String(b.number)) ||
        a.invoice.localeCompare(b.invoice),
    );
  const page = pageAfter(rows, input.cursor, input.limit);
  return page
    ? { customers: [], invoices: page.rows, total: rows.length, next: page.next }
    : null;
}
