/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex rows, narrowed where they are read (as in `panels.ts`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { reorderGroups } from '../purchasing/reorder.js';
import { readStockContext } from './context.js';
import {
  BINS,
  COUNT_CAP,
  LEDGER,
  MAX_PAGE,
  accountMap,
  balancesAt,
  dateOf,
  isReceipt,
  itemGroupTree,
  moneyOf,
  namesOf,
  restrict,
  text,
  warehouseTree,
  type Reach,
  type Row,
  type StockAccount,
} from './reports-shared.js';

/**
 * Sổ kho and Tồn kho (K3; docs/design/kho-ui.md, mục 3 và 4; ERPNext `stock_ledger` and `stock_balance`). Every figure is read from the
 * stock ledger and the bins; nothing is written. `reach` is what the caller may see of items and warehouses (the record scopes).
 */

export interface LedgerQuery {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly item?: string | undefined;
  readonly warehouse?: string | undefined;
  /** `entry` (Phiếu kho), `count` (Kiểm kê) or `invoice` (hoá đơn mua, bán): the voucher kinds the list keeps. */
  readonly kind?: 'entry' | 'count' | 'invoice' | undefined;
  readonly offset: number;
  readonly limit: number;
  /** The most rows an answer may carry (a screen's page, or an export's whole file). */
  readonly maxPage?: number | undefined;
  readonly reach: Reach;
}

export interface LedgerRow {
  readonly id: string;
  readonly date: string | null;
  readonly time: string | null;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly itemCode: string;
  readonly itemNumber: string | null;
  readonly itemName: string | null;
  readonly uomName: string | null;
  /** What the voucher is: `receipt`, `issue`, `transfer` (a Phiếu kho by purpose), `count`, `opening`, `salesInvoice`, `purchaseInvoice` or the raw type. */
  readonly kind: string;
  /** The voucher's own note (diễn giải), when it has one. */
  readonly remark: string | null;
  readonly warehouse: string;
  readonly warehouseName: string | null;
  readonly inQty: number;
  readonly outQty: number;
  readonly qtyAfter: number;
  /** The price of this movement (receipt or issue), and the running average after it. */
  readonly rate: number;
  readonly valuationRate: number;
  readonly valueChange: number;
  readonly valueAfter: number;
  readonly provisional: boolean;
  readonly batchNo: string | null;
  readonly cancelledPair: boolean;
}

export interface LedgerReport {
  readonly mode: 'the' | 'all';
  readonly from: string | null;
  readonly to: string | null;
  readonly rows: readonly LedgerRow[];
  readonly total: number;
  /** The count stopped at the cap: it is "at least" `total`. */
  readonly capped: boolean;
  readonly offset: number;
  readonly limit: number;
  /** The card of one item in one warehouse: the books' opening and closing and the totals of the period. */
  readonly card?: {
    readonly item: {
      readonly id: string;
      readonly code: string | null;
      readonly name: string | null;
      readonly uomName: string | null;
      readonly valuationMethod: string | null;
    };
    readonly warehouse: { readonly id: string; readonly name: string | null };
    readonly account: StockAccount | null;
    readonly openingQty: number;
    readonly openingValue: number;
    readonly closingQty: number;
    readonly closingValue: number;
    readonly inQty: number;
    readonly outQty: number;
    /** What came in and what went out in the period, in money. */
    readonly inValue: number;
    readonly outValue: number;
  };
  /** The rows that still carry a provisional price (settled when the month closes) in the whole answer, not only the page. */
  readonly provisional: {
    readonly count: number;
    readonly capped: boolean;
    readonly firstDate: string | null;
  };
  readonly company: { readonly perpetual: boolean; readonly framework: string };
}

const cap = (knex: Knex, base: Knex.QueryBuilder): Promise<number> =>
  knex
    .from(
      base
        .clone()
        .select(knex.raw('1 as one'))
        .limit(COUNT_CAP + 1)
        .as('c'),
    )
    .count({ n: '*' })
    .then((rows: Row[]) => Number(rows[0]?.n ?? 0));

const ENTRY_KIND: Record<string, string> = {
  materialReceipt: 'receipt',
  materialIssue: 'issue',
  materialTransfer: 'transfer',
  sendToSubcontractor: 'transfer',
};

/** The kind and the note of the vouchers a page of rows belongs to: one read of each voucher table, for the page's ids only. */
async function vouchersOf(
  knex: Knex,
  pageRows: readonly Row[],
): Promise<Map<string, { kind: string; remark: string | null }>> {
  const out = new Map<string, { kind: string; remark: string | null }>();
  const ids = (type: string): string[] => [
    ...new Set(
      pageRows
        .filter((row) => row.voucher_type === type)
        .map((row) => String(row.voucher_no)),
    ),
  ];
  const entries = ids('stockEntry');
  if (entries.length)
    for (const row of await knex<Row>('stock_entries')
      .whereIn('id', entries)
      .select('id', 'purpose', 'remarks'))
      out.set(`stockEntry|${String(row.id)}`, {
        kind: ENTRY_KIND[String(row.purpose)] ?? String(row.purpose),
        remark: text(row.remarks),
      });
  const counts = ids('stockReconciliation');
  if (counts.length)
    for (const row of await knex<Row>('stock_reconciliations')
      .whereIn('id', counts)
      .select('id', 'purpose', 'remarks'))
      out.set(`stockReconciliation|${String(row.id)}`, {
        kind: String(row.purpose) === 'openingStock' ? 'opening' : 'count',
        remark: text(row.remarks),
      });
  return out;
}

export async function ledgerReport(
  connection: DatabaseConnection,
  query: LedgerQuery,
): Promise<LedgerReport> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const limit = Math.min(Math.max(query.limit, 1), query.maxPage ?? MAX_PAGE);
  const warehouses = query.warehouse
    ? await warehouseTree(knex, query.warehouse)
    : undefined;
  const base = (): Knex.QueryBuilder => {
    const builder = restrict(knex<Row>(LEDGER), query.reach).where(
      'is_cancelled',
      false,
    );
    if (query.item) builder.where('item_code', query.item);
    if (warehouses) builder.whereIn('warehouse', warehouses);
    if (query.from) builder.where('posting_date', '>=', query.from);
    if (query.to) builder.where('posting_date', '<=', query.to);
    if (query.kind === 'entry') builder.where('voucher_type', 'stockEntry');
    if (query.kind === 'count')
      builder.where('voucher_type', 'stockReconciliation');
    if (query.kind === 'invoice')
      builder.whereIn('voucher_type', ['salesInvoice', 'purchaseInvoice']);
    return builder;
  };
  const single = Boolean(query.item && warehouses && warehouses.length === 1);
  const pageRows: Row[] = await base()
    .select('*')
    .orderBy('posting_datetime')
    .orderBy('created_at')
    .orderBy('seq')
    .limit(limit)
    .offset(query.offset);
  const counted = pageRows.length < limit && query.offset === 0;
  const total = counted ? pageRows.length : await cap(knex, base());
  const names = await namesOf(
    knex,
    pageRows.map((row) => String(row.item_code)),
    pageRows.map((row) => String(row.warehouse)),
  );
  const voucherInfo = await vouchersOf(knex, pageRows);
  const rows = pageRows.map((row): LedgerRow => {
    const qty = moneyOf(row.actual_qty);
    const value = moneyOf(row.stock_value_difference);
    const item = names.items.get(String(row.item_code));
    return {
      id: String(row.id),
      date: dateOf(row.posting_date),
      time: text(row.posting_time),
      voucherType: String(row.voucher_type),
      voucherNo: String(row.voucher_no),
      voucherNumber: text(row.voucher_number),
      itemCode: String(row.item_code),
      itemNumber: item?.code ?? null,
      itemName: item?.name ?? null,
      uomName: item?.uomName ?? null,
      kind:
        voucherInfo.get(`${String(row.voucher_type)}|${String(row.voucher_no)}`)
          ?.kind ?? String(row.voucher_type),
      remark:
        voucherInfo.get(`${String(row.voucher_type)}|${String(row.voucher_no)}`)
          ?.remark ?? null,
      warehouse: String(row.warehouse),
      warehouseName: names.warehouses.get(String(row.warehouse)) ?? null,
      inQty: isReceipt(qty, value) && qty > 0 ? qty : 0,
      outQty: qty < 0 ? -qty : 0,
      qtyAfter: moneyOf(row.qty_after_transaction),
      rate: qty ? Math.abs(value / qty) : moneyOf(row.valuation_rate),
      valuationRate: moneyOf(row.valuation_rate),
      valueChange: value,
      valueAfter: moneyOf(row.stock_value),
      provisional:
        row.is_provisional_rate === true || row.is_provisional_rate === 1,
      batchNo: text(row.batch_no),
      cancelledPair: false,
    };
  });
  const provisionalRows: Row[] = await base()
    .where('is_provisional_rate', true)
    .select('posting_date')
    .orderBy('posting_date')
    .limit(COUNT_CAP + 1);
  const report: LedgerReport = {
    mode: single ? 'the' : 'all',
    from: query.from ?? null,
    to: query.to ?? null,
    rows,
    total: Math.min(total, COUNT_CAP),
    capped: total > COUNT_CAP,
    offset: query.offset,
    limit,
    provisional: {
      count: Math.min(provisionalRows.length, COUNT_CAP),
      capped: provisionalRows.length > COUNT_CAP,
      firstDate: provisionalRows.length
        ? dateOf(provisionalRows[0].posting_date)
        : null,
    },
    company: {
      perpetual: context.company.perpetual,
      framework: context.company.framework,
    },
  };
  if (!single || !query.item || !query.warehouse) return report;
  const item = query.item;
  const warehouse = query.warehouse;
  const before = query.from
    ? await restrict(knex<Row>(LEDGER), query.reach)
        .where({ item_code: item, warehouse, is_cancelled: false })
        .where('posting_date', '<', query.from)
        .orderBy('posting_datetime', 'desc')
        .orderBy('seq', 'desc')
        .first('qty_after_transaction', 'stock_value')
    : undefined;
  const sums = await base()
    .select(
      knex.raw(
        'coalesce(sum(case when actual_qty > 0 then actual_qty else 0 end), 0) as in_qty',
      ),
      knex.raw(
        'coalesce(sum(case when actual_qty < 0 then -actual_qty else 0 end), 0) as out_qty',
      ),
      knex.raw(
        // A row of value alone is received value when it adds, issued value when it takes off (`isReceipt`).
        'coalesce(sum(case when actual_qty > 0 or (actual_qty = 0 and stock_value_difference > 0) then stock_value_difference else 0 end), 0) as in_value',
      ),
      knex.raw(
        'coalesce(sum(case when actual_qty < 0 or (actual_qty = 0 and stock_value_difference < 0) then -stock_value_difference else 0 end), 0) as out_value',
      ),
      knex.raw('coalesce(sum(stock_value_difference), 0) as change'),
      knex.raw('coalesce(sum(actual_qty), 0) as change_qty'),
    )
    .first();
  const openingQty = moneyOf(before?.qty_after_transaction);
  const openingValue = moneyOf(before?.stock_value);
  const account = (await accountMap(knex, context)).of(item, warehouse);
  const meta = (await namesOf(knex, [item], [warehouse])).items.get(item);
  const warehouseName =
    (await namesOf(knex, [item], [warehouse])).warehouses.get(warehouse) ??
    null;
  return {
    ...report,
    card: {
      item: {
        id: item,
        code: meta?.code ?? null,
        name: meta?.name ?? null,
        uomName: meta?.uomName ?? null,
        valuationMethod:
          meta?.valuationMethod ?? context.settings.valuationMethod ?? null,
      },
      warehouse: { id: warehouse, name: warehouseName },
      account,
      openingQty,
      openingValue,
      closingQty: moneyOf(openingQty + moneyOf(sums.change_qty)),
      closingValue: moneyOf(openingValue + moneyOf(sums.change)),
      inQty: moneyOf(sums.in_qty),
      outQty: moneyOf(sums.out_qty),
      inValue: moneyOf(sums.in_value),
      outValue: moneyOf(sums.out_value),
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ Tồn kho

export interface BalanceQuery {
  /** The stock "đến" this day; empty or today reads the bins. */
  readonly asOf?: string | undefined;
  readonly warehouse?: string | undefined;
  readonly group?: string | undefined;
  readonly view: 'item' | 'warehouse';
  /** One of the four tiles of the strip, used as a filter. */
  readonly tile?: 'all' | 'provisional' | 'low' | undefined;
  readonly search?: string | undefined;
  /** ERPNext's "Include Zero Stock Items" (`include_zero_stock_items`): keeps the items that hold nothing. */
  readonly includeZero?: boolean | undefined;
  readonly offset: number;
  readonly limit: number;
  readonly maxPage?: number | undefined;
  readonly reach: Reach;
}

export interface BalanceLeaf {
  readonly warehouse: string;
  readonly warehouseName: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly provisional: boolean;
}

export interface BalanceNode {
  readonly key: string;
  readonly itemCode: string | null;
  readonly itemNumber: string | null;
  readonly name: string | null;
  readonly uomName: string | null;
  readonly groupName: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly provisional: boolean;
  readonly children: readonly BalanceLeaf[] | readonly BalanceItemLeaf[];
}

export interface BalanceItemLeaf {
  readonly itemCode: string;
  readonly itemNumber: string | null;
  readonly name: string | null;
  readonly uomName: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly provisional: boolean;
}

export interface BalanceReport {
  readonly view: 'item' | 'warehouse';
  readonly asOf: string;
  readonly today: boolean;
  readonly nodes: readonly BalanceNode[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly strip: {
    readonly value: number;
    readonly items: number;
    readonly pairs: number;
    readonly warehouses: number;
    readonly provisionalItems: number;
    /** The month (YYYY-MM) of the oldest provisional price still open, or null. */
    readonly provisionalMonth: string | null;
  };
  readonly company: { readonly perpetual: boolean; readonly framework: string };
}

export async function balanceReport(
  connection: DatabaseConnection,
  query: BalanceQuery,
): Promise<BalanceReport> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const today = context.today;
  const asOf = query.asOf && query.asOf < today ? query.asOf : today;
  const warehouses = query.warehouse
    ? await warehouseTree(knex, query.warehouse)
    : undefined;
  let items: string[] | undefined;
  if (query.group) {
    const groups = await itemGroupTree(knex, query.group);
    items = (
      await knex<Row>('items').whereIn('item_group', groups).select('id')
    ).map((row) => String(row.id));
  }
  let pairs: {
    itemCode: string;
    warehouse: string;
    qty: number;
    value: number;
  }[];
  if (asOf === today) {
    const builder = restrict(knex<Row>(BINS), query.reach).select(
      'item_code',
      'warehouse',
      'actual_qty',
      'stock_value',
    );
    if (warehouses) builder.whereIn('warehouse', warehouses);
    if (items) builder.whereIn('item_code', items);
    pairs = ((await builder) as Row[]).map((row) => ({
      itemCode: String(row.item_code),
      warehouse: String(row.warehouse),
      qty: moneyOf(row.actual_qty),
      value: moneyOf(row.stock_value),
    }));
  } else {
    pairs = await balancesAt(knex, asOf, {
      reach: query.reach,
      items,
      warehouses,
    });
  }
  // "Dưới mức": the item and warehouse pairs the reorder levels would ask for today, also those that hold nothing.
  if (query.tile === 'low') {
    const held = new Map(
      pairs.map((pair) => [`${pair.itemCode}\u0000${pair.warehouse}`, pair]),
    );
    pairs = (await reorderGroups(connection, today))
      .flatMap((group) => group.lines)
      .map((line) => ({
        itemCode: String(line.itemCode),
        warehouse: String(line.warehouse),
      }))
      .filter(
        (line) =>
          (!query.reach.items || query.reach.items.has(line.itemCode)) &&
          (!query.reach.warehouses ||
            query.reach.warehouses.has(line.warehouse)) &&
          (!warehouses || warehouses.includes(line.warehouse)) &&
          (!items || items.includes(line.itemCode)),
      )
      .map(
        (line) =>
          held.get(`${line.itemCode}\u0000${line.warehouse}`) ?? {
            ...line,
            qty: 0,
            value: 0,
          },
      );
  } else if (!query.includeZero)
    // A pair that holds nothing and owes nothing is not stock.
    pairs = pairs.filter((pair) => pair.qty !== 0 || pair.value !== 0);
  const provisionalRows: Row[] = await restrict(knex<Row>(LEDGER), query.reach)
    .where({ is_provisional_rate: true, is_cancelled: false })
    .where('posting_date', '<=', asOf)
    .groupBy('item_code', 'warehouse')
    .select('item_code', 'warehouse')
    .min('posting_date as first_date')
    .limit(50_000);
  const provisionalFirst = provisionalRows
    .map((row) => dateOf(row.first_date))
    .filter((day): day is string => Boolean(day))
    .sort()[0];
  const provisionalPairs = new Set(
    provisionalRows.map(
      (row) => `${String(row.item_code)}\u0000${String(row.warehouse)}`,
    ),
  );
  const keyOf = (pair: { itemCode: string; warehouse: string }) =>
    `${pair.itemCode}\u0000${pair.warehouse}`;
  const provisionalItems = new Set(
    pairs
      .filter((pair) => provisionalPairs.has(keyOf(pair)))
      .map((pair) => pair.itemCode),
  );
  const strip = {
    value: moneyOf(pairs.reduce((sum, pair) => sum + pair.value, 0)),
    items: new Set(pairs.map((pair) => pair.itemCode)).size,
    pairs: pairs.length,
    warehouses: new Set(pairs.map((pair) => pair.warehouse)).size,
    provisionalItems: provisionalItems.size,
    provisionalMonth: provisionalFirst ? provisionalFirst.slice(0, 7) : null,
  };
  if (query.tile === 'provisional')
    pairs = pairs.filter((pair) => provisionalPairs.has(keyOf(pair)));
  const itemIds = [...new Set(pairs.map((pair) => pair.itemCode))];
  const names = await namesOf(knex, itemIds, [
    ...new Set(pairs.map((pair) => pair.warehouse)),
  ]);
  const groupNames = new Map<string, string | null>(
    (await knex<Row>('item_groups').select('id', 'name')).map((row) => [
      String(row.id),
      text(row.name),
    ]),
  );
  const needle = query.search?.trim().toLocaleLowerCase('vi') ?? '';
  const matches = (pair: { itemCode: string; warehouse: string }): boolean => {
    if (!needle) return true;
    const item = names.items.get(pair.itemCode);
    return `${item?.code ?? ''} ${item?.name ?? ''} ${names.warehouses.get(pair.warehouse) ?? ''}`
      .toLocaleLowerCase('vi')
      .includes(needle);
  };
  pairs = pairs.filter(matches);
  const rateOf = (qty: number, value: number): number =>
    qty ? moneyOf(value / qty) : 0;
  const compare = (a: string | null, b: string | null): number =>
    (a ?? '').localeCompare(b ?? '', 'vi');
  let nodes: BalanceNode[];
  if (query.view === 'item') {
    const grouped = new Map<string, typeof pairs>();
    for (const pair of pairs)
      grouped.set(pair.itemCode, [...(grouped.get(pair.itemCode) ?? []), pair]);
    nodes = [...grouped.entries()]
      .map(([code, list]): BalanceNode => {
        const item = names.items.get(code);
        const qty = moneyOf(list.reduce((sum, pair) => sum + pair.qty, 0));
        const value = moneyOf(list.reduce((sum, pair) => sum + pair.value, 0));
        return {
          key: code,
          itemCode: code,
          itemNumber: item?.code ?? null,
          name: item?.name ?? null,
          uomName: item?.uomName ?? null,
          groupName: item?.group ? (groupNames.get(item.group) ?? null) : null,
          qty,
          value,
          rate: rateOf(qty, value),
          provisional: list.some((pair) => provisionalPairs.has(keyOf(pair))),
          children: list
            .map((pair): BalanceLeaf => ({
              warehouse: pair.warehouse,
              warehouseName: names.warehouses.get(pair.warehouse) ?? null,
              qty: pair.qty,
              value: pair.value,
              rate: rateOf(pair.qty, pair.value),
              provisional: provisionalPairs.has(keyOf(pair)),
            }))
            .sort((a, b) => compare(a.warehouseName, b.warehouseName)),
        };
      })
      .sort((a, b) => compare(a.name, b.name));
  } else {
    const grouped = new Map<string, typeof pairs>();
    for (const pair of pairs)
      grouped.set(pair.warehouse, [
        ...(grouped.get(pair.warehouse) ?? []),
        pair,
      ]);
    nodes = [...grouped.entries()]
      .map(([warehouse, list]): BalanceNode => {
        const qty = moneyOf(list.reduce((sum, pair) => sum + pair.qty, 0));
        const value = moneyOf(list.reduce((sum, pair) => sum + pair.value, 0));
        return {
          key: warehouse,
          itemCode: null,
          itemNumber: null,
          name: names.warehouses.get(warehouse) ?? null,
          uomName: null,
          groupName: null,
          qty,
          value,
          rate: 0,
          provisional: list.some((pair) => provisionalPairs.has(keyOf(pair))),
          children: list
            .map((pair): BalanceItemLeaf => {
              const item = names.items.get(pair.itemCode);
              return {
                itemCode: pair.itemCode,
                itemNumber: item?.code ?? null,
                name: item?.name ?? null,
                uomName: item?.uomName ?? null,
                qty: pair.qty,
                value: pair.value,
                rate: rateOf(pair.qty, pair.value),
                provisional: provisionalPairs.has(keyOf(pair)),
              };
            })
            .sort((a, b) => compare(a.name, b.name)),
        };
      })
      .sort((a, b) => compare(a.name, b.name));
  }
  const limit = Math.min(Math.max(query.limit, 1), query.maxPage ?? MAX_PAGE);
  return {
    view: query.view,
    asOf,
    today: asOf === today,
    nodes: nodes.slice(query.offset, query.offset + limit),
    total: nodes.length,
    offset: query.offset,
    limit,
    strip,
    company: {
      perpetual: context.company.perpetual,
      framework: context.company.framework,
    },
  };
}
