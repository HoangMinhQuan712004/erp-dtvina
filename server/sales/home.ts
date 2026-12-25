import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type {
  DocumentCaller,
  DocumentFilterCondition,
  DocumentService,
} from '../documents/service.js';
import { addDays, today, type Row } from './shared.js';

/**
 * The numbers of the home of Bán hàng (`trang-chu.html`, "Ô số đầu trang" and "Cần chú ý"), read through the document service so that
 * each person counts only the records their role reaches (docs/design/ban-hang-ui.md 2.1). A figure is there only when the person may
 * see the type behind it and its part is switched on; the page counts nothing itself.
 */

export interface HomeFigures {
  /** Orders confirmed that still owe goods; `late` is those past their delivery day. Absent while the stock is off. */
  readonly toDeliver?: { readonly count: number; readonly late: number };
  /** Orders confirmed that still owe an invoice, and what they are worth in the company's money, left to invoice. */
  readonly toBill?: { readonly count: number; readonly amount: number | null };
  /** Quotations open (approved, not lost, not expired); `expiring` is those that run out within three days with no order. */
  readonly quotes?: {
    readonly open: number;
    readonly expiring: number;
    readonly expiringAmount: number | null;
    readonly earliest: string | null;
  };
  /** Orders held. */
  readonly onHold?: { readonly count: number; readonly amount: number | null };
  /** Invoices past their due day and still owing, what is owed in the company's money, and by how many customers. */
  readonly receivable?: {
    readonly count: number;
    readonly amount: number | null;
    readonly customers: number;
  };
  /** The month's revenue (invoices before tax, returns taken off) and the month before. */
  readonly revenue?: {
    readonly month: string;
    readonly amount: number;
    readonly previous: number;
  };
  /** Delivery notes (with Kho on): those written for today, the confirmed ones not invoiced yet and what they are worth and cost. */
  readonly deliveries?: {
    readonly today: number;
    readonly earliestTime: string | null;
    readonly unbilled: number;
    readonly unbilledAmount: number | null;
    readonly cost: number | null;
  };
  /** The oldest late order. */
  readonly lateOrder?: { readonly number: string | null; readonly days: number };
}

const OPEN = ['approved', 'active'];
const SORTS: Readonly<Record<string, string>> = {
  quotation: 'validTill',
  salesOrder: 'deliveryDate',
  salesInvoice: 'dueDate',
  deliveryNote: 'postingDate',
};
const LIVE = ['approved', 'active', 'paused'];

const addMonths = (day: string, months: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
};

const daysBetween = (from: string, to: string): number =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() -
      new Date(`${from}T00:00:00Z`).getTime()) /
      86_400_000,
  );

export async function salesHome(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  off: { readonly quotes: boolean; readonly ordering: boolean; readonly stock: boolean },
  day: string = today(),
): Promise<HomeFigures> {
  const may = async (key: string): Promise<boolean> => {
    const type = registry.get(key);
    return !!type && (await documents.roleScope(caller, type, 'view')) !== false;
  };
  const list = async (
    type: string,
    filter: readonly DocumentFilterCondition[],
    limit = 500,
  ): Promise<Row[]> =>
    (await documents.list(caller, type, { filter, limit, sort: [SORTS[type] ?? 'updatedAt'] }))
      .items;
  const priced = async (
    type: string,
    money: 'price' | 'cost' = 'price',
  ): Promise<boolean> => {
    const found = registry.get(type);
    if (!found) return false;
    return ((await documents.groupLevels(caller, found)).get(money) ?? 'edit') !== 'hidden';
  };
  const result: { -readonly [K in keyof HomeFigures]: HomeFigures[K] } = {};
  if (!off.ordering && (await may('salesOrder'))) {
    const showMoney = await priced('salesOrder');
    if (!off.stock) {
      const waiting = await list('salesOrder', [
        { field: 'status', op: 'in', value: OPEN },
        { field: 'progressDelivered', op: 'lt', value: 100 },
        { field: 'skipDeliveryNote', op: 'eq', value: false },
      ]);
      const late = waiting.filter((row) => {
        const due = dateText(row.deliveryDate);
        return !!due && due < day;
      });
      result.toDeliver = { count: waiting.length, late: late.length };
      const oldest = [...late].sort((a, b) =>
        String(a.deliveryDate).localeCompare(String(b.deliveryDate)),
      )[0];
      if (oldest)
        result.lateOrder = {
          number: text(oldest.number),
          days: daysBetween(String(oldest.deliveryDate).slice(0, 10), day),
        };
    }
    const unbilled = await list('salesOrder', [
      { field: 'status', op: 'in', value: OPEN },
      { field: 'progressInvoiced', op: 'lt', value: 100 },
    ]);
    result.toBill = {
      count: unbilled.length,
      amount: showMoney
        ? unbilled.reduce(
            (sum, row) =>
              sum +
              (numberOf(row.baseGrandTotal) *
                (100 - numberOf(row.progressInvoiced))) /
                100,
            0,
          )
        : null,
    };
    const held = await list('salesOrder', [
      { field: 'status', op: 'eq', value: 'paused' },
    ]);
    if (held.length)
      result.onHold = {
        count: held.length,
        amount: showMoney
          ? held.reduce((sum, row) => sum + numberOf(row.baseGrandTotal), 0)
          : null,
      };
  }
  if (!off.stock && (await may('deliveryNote'))) {
    const showMoney = await priced('deliveryNote');
    const sent = await list('deliveryNote', [
      { field: 'status', op: 'in', value: OPEN },
      { field: 'isReturn', op: 'eq', value: false },
    ]);
    const todays = sent.filter((row) => dateText(row.postingDate) === day);
    const unbilled = sent.filter((row) => numberOf(row.progressInvoiced) < 100);
    const times = todays
      .map((row) => text(row.postingTime))
      .filter(Boolean)
      .sort();
    result.deliveries = {
      today: todays.length,
      earliestTime: times[0] ?? null,
      unbilled: unbilled.length,
      unbilledAmount: showMoney
        ? unbilled.reduce(
            (sum, row) =>
              sum +
              (numberOf(row.baseGrandTotal) * (100 - numberOf(row.progressInvoiced))) / 100,
            0,
          )
        : null,
      cost: (await priced('deliveryNote', 'cost'))
        ? unbilled.reduce((sum, row) => sum + numberOf(row.costOfGoods), 0)
        : null,
    };
  }
  if (!off.quotes && (await may('quotation'))) {
    const showMoney = await priced('quotation');
    const open = await list('quotation', [
      { field: 'status', op: 'in', value: OPEN },
      { field: 'isLost', op: 'eq', value: false },
      { field: 'isExpired', op: 'eq', value: false },
      { field: 'isSuperseded', op: 'eq', value: false },
    ]);
    const soon = open.filter((row) => {
      const last = dateText(row.validTill);
      return (
        !!last &&
        last >= day &&
        last <= addDays(day, 3) &&
        numberOf(row.progressOrdered) === 0
      );
    });
    const earliest = open
      .map((row) => dateText(row.validTill))
      .filter((value): value is string => !!value && value >= day)
      .sort()[0];
    result.quotes = {
      open: open.length,
      expiring: soon.length,
      expiringAmount: showMoney
        ? soon.reduce((sum, row) => sum + numberOf(row.baseGrandTotal), 0)
        : null,
      earliest: earliest ?? null,
    };
  }
  // What is owed is money: without the right to see it the filter itself is refused, so there is nothing to tell.
  if ((await may('salesInvoice')) && (await priced('salesInvoice'))) {
    const overdue = await list('salesInvoice', [
      { field: 'status', op: 'eq', value: 'approved' },
      { field: 'outstandingAmount', op: 'gt', value: 0 },
      { field: 'dueDate', op: 'lt', value: day },
    ]);
    // A zero is told too: the home shows the figure at zero beside the others.
    result.receivable = {
      count: overdue.length,
      amount: overdue.reduce(
        (sum, row) =>
          // What is owed is in the invoice's own currency: its share of the total gives it in the company's money.
          sum +
          (numberOf(row.grandTotal) > 0
            ? (numberOf(row.outstandingAmount) * numberOf(row.baseGrandTotal)) /
              numberOf(row.grandTotal)
            : numberOf(row.outstandingAmount)),
        0,
      ),
      customers: new Set(overdue.map((row) => text(row.customer))).size,
    };
    {
      const first = `${day.slice(0, 7)}-01`;
      const before = addMonths(first, -1);
      const sumOf = async (from: string, to: string): Promise<number> =>
        (
          await list('salesInvoice', [
            { field: 'status', op: 'eq', value: 'approved' },
            { field: 'postingDate', op: 'gte', value: from },
            { field: 'postingDate', op: 'lt', value: to },
          ], 2000)
        ).reduce((sum, row) => sum + numberOf(row.baseNetTotal), 0);
      result.revenue = {
        month: day.slice(0, 7),
        amount: await sumOf(first, addMonths(first, 1)),
        previous: await sumOf(before, first),
      };
    }
  }
  void LIVE;
  return result;
}
