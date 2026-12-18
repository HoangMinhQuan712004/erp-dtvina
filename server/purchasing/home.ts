import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentFilterCondition } from '../documents/service.js';
import {
  daysBetween,
  payableEntries,
  supplierNames,
  weekEndOf,
  type PayableEntry,
  type Visible,
} from './payables.js';
import { owedReturns } from './return-list.js';
import type { Row } from './shared.js';

/**
 * "Cần chú ý" and "Bắt đầu" of the home of Mua hàng (`trang-chu.html`). An item is there only when it has something, and
 * says where its records are: a list and its filter, or a page.
 */

export interface AttentionItem {
  readonly key:
    | 'overdueInvoices'
    | 'dueThisWeek'
    | 'lateOrders'
    | 'unbilledReceipts'
    | 'awaitingAdjustment'
    | 'supplierOwes';
  readonly count: number;
  /** Company currency; null where the person sees no price. */
  readonly amount: number | null;
  /** The oldest or the nearest record the words name. */
  readonly days: number | null;
  readonly date: string | null;
  readonly supplier: string | null;
  readonly number: string | null;
  readonly list: {
    /** `purchaseReturn` is the returns list on its "Người bán nợ lại" tab; it takes no filter. */
    readonly type:
      | 'purchaseInvoice'
      | 'purchaseOrder'
      | 'purchaseReceipt'
      | 'purchaseReturn';
    readonly filter: readonly DocumentFilterCondition[];
  };
}

export interface HomeAccess {
  readonly visible: Visible;
  readonly orders: ReadonlySet<string> | true | false;
  readonly invoices: boolean;
  readonly receipts: boolean;
  readonly orderPrices: boolean;
  readonly receiptPrices: boolean;
  /** "Trả hàng" is on and the person sees invoice prices. */
  readonly returns: boolean;
}

export async function homeAttention(
  connection: DatabaseConnection,
  input: {
    readonly today: string;
    readonly companyCurrency: string;
    readonly access: HomeAccess;
  },
): Promise<AttentionItem[]> {
  const { today, access } = input;
  const places = precisionOf(input.companyCurrency);
  const entries = await payableEntries(connection, {
    today,
    companyCurrency: input.companyCurrency,
    visible: access.visible,
  });
  const out: AttentionItem[] = [];
  const names = await supplierNames(
    connection,
    entries.map((entry) => entry.supplier),
  );
  const invoices = entries.filter(
    (entry) => entry.kind === 'debt' && entry.voucherType === 'purchaseInvoice',
  );
  const sum = (list: readonly PayableEntry[]) =>
    roundTo(
      list.reduce((total, entry) => total + entry.base, 0),
      places,
    );
  const byDue = (list: PayableEntry[]) =>
    [...list].sort((a, b) =>
      String(a.dueDate).localeCompare(String(b.dueDate)),
    );
  if (access.invoices) {
    for (const [key, list] of [
      ['overdueInvoices', invoices.filter((e) => e.bucket === 'overdue')],
      ['dueThisWeek', invoices.filter((e) => e.bucket === 'thisWeek')],
    ] as const) {
      if (!list.length) continue;
      const first = byDue(list)[0];
      out.push({
        key,
        count: list.length,
        amount: sum(list),
        days: key === 'overdueInvoices' ? first.overdueDays : first.daysLeft,
        date: first.dueDate,
        supplier: names.get(first.supplier) ?? null,
        number: null,
        list: {
          type: 'purchaseInvoice',
          filter: [
            { field: 'status', op: 'eq', value: 'approved' },
            { field: 'outstandingAmount', op: 'gt', value: 0 },
            ...(key === 'overdueInvoices'
              ? ([{ field: 'dueDate', op: 'lt', value: today }] as const)
              : ([
                  { field: 'dueDate', op: 'gte', value: today },
                  { field: 'dueDate', op: 'lte', value: weekEndOf(today) },
                ] as const)),
          ],
        },
      });
    }
  }
  const knex = await connection.client<Knex>();
  if (access.orders !== false) {
    const rows: Row[] = await knex('purchase_orders')
      .whereIn('status', ['approved', 'active'])
      .where('schedule_date', '<', today)
      .whereRaw('coalesce(progress_received, 0) < 100')
      .orderBy('schedule_date')
      .select('id', 'number', 'schedule_date as day');
    const own = access.orders;
    const late =
      own === true ? rows : rows.filter((row) => own.has(String(row.id)));
    if (late.length) {
      const day = dateText(late[0].day) as string;
      out.push({
        key: 'lateOrders',
        count: late.length,
        amount: null,
        days: daysBetween(day, today),
        date: day,
        supplier: null,
        number: text(late[0].number),
        list: {
          type: 'purchaseOrder',
          filter: [
            { field: 'status', op: 'in', value: ['approved', 'active'] },
            { field: 'scheduleDate', op: 'lt', value: today },
            { field: 'progressReceived', op: 'lt', value: 100 },
          ],
        },
      });
    }
  }
  if (access.receipts) {
    const unbilled = entries.filter((entry) => entry.kind === 'unbilled');
    if (unbilled.length)
      out.push({
        key: 'unbilledReceipts',
        count: unbilled.length,
        amount: access.receiptPrices ? sum(unbilled) : null,
        days: null,
        date: null,
        supplier: null,
        number: null,
        list: {
          type: 'purchaseReceipt',
          filter: [
            { field: 'status', op: 'in', value: ['approved', 'active'] },
            { field: 'progressInvoiced', op: 'lt', value: 100 },
          ],
        },
      });
  }
  if (access.invoices) {
    const rows: Row[] = await knex('purchase_invoices')
      .where('status', 'approved')
      .where('awaiting_adjustment', true)
      .orderBy('posting_date')
      .select('id', 'number', 'supplier');
    const own = access.visible.purchaseInvoice;
    const waiting =
      own === true ? rows : rows.filter((row) => own.has(String(row.id)));
    if (waiting.length) {
      const supplier = await supplierNames(connection, [
        String(waiting[0].supplier),
      ]);
      out.push({
        key: 'awaitingAdjustment',
        count: waiting.length,
        amount: null,
        days: null,
        date: null,
        supplier: supplier.get(String(waiting[0].supplier)) ?? null,
        number: text(waiting[0].number),
        list: {
          type: 'purchaseInvoice',
          filter: [{ field: 'awaitingAdjustment', op: 'eq', value: true }],
        },
      });
    }
  }
  // Money suppliers owe back for goods returned: the returns of the tab "Người bán nợ lại" of the returns list.
  if (access.invoices && access.returns) {
    const back = await owedReturns(connection, access.visible);
    if (back.length)
      out.push({
        key: 'supplierOwes',
        count: new Set(back.map((one) => one.supplier)).size,
        amount: roundTo(
          back.reduce((total, one) => total + one.base, 0),
          places,
        ),
        days: null,
        date: null,
        supplier: null,
        number: null,
        list: { type: 'purchaseReturn', filter: [] },
      });
  }
  return out;
}

export interface StartStep {
  readonly key: 'suppliers' | 'items' | 'openingDebts';
  readonly done: boolean;
}

/** A company that has bought nothing yet: what to enter first. Null once a purchase document exists. */
export async function startSteps(
  connection: DatabaseConnection,
): Promise<StartStep[] | null> {
  const knex = await connection.client<Knex>();
  const any = async (table: string, where?: Record<string, unknown>) => {
    const query = knex(table).select('id').limit(1);
    if (where) void query.where(where);
    return numberOf((await query).length) > 0;
  };
  if (
    (await any('purchase_orders')) ||
    (await any('purchase_receipts')) ||
    (await any('purchase_invoices', { is_opening: false }))
  )
    return null;
  return [
    { key: 'suppliers', done: await any('suppliers') },
    { key: 'items', done: await any('items', { is_purchase_item: true }) },
    {
      key: 'openingDebts',
      done: await any('purchase_invoices', { is_opening: true }),
    },
  ];
}
