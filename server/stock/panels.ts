/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-base-to-string --
   Raw knex rows, narrowed where they are read (as in `period.ts`). */
import { usableParts } from './usable.js';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { methodOfItem, readStockContext } from './context.js';
import { kindOfItem } from './item-rules.js';
import { peekLotNumber } from './lot-numbering.js';
import { allowedMethods, type ValuationMethod } from './methods.js';

/**
 * The figures of the Tồn kho tab of an item and of a warehouse (K2u-b; docs/design/kho-ui.md, mục 6 và 7): the bins, the last
 * movement of each pair, the layers a FIFO item still holds, the account a warehouse posts to and which of the four places gave it, and
 * what the item's method list may offer. Everything is read from the ledger (`stock_ledger_entries`) and the bins; nothing is written.
 */

const LEDGER = 'stock_ledger_entries';
const BINS = 'stock_bins';
const MAX_LAYER_ROWS = 20_000;

export interface AccountSource {
  readonly id: string;
  readonly number: string | null;
  readonly name: string | null;
  /** Which place gave the account: the item, its group, the warehouse, a parent warehouse, or the company. */
  readonly source:
    'item' | 'itemGroup' | 'warehouse' | 'parentWarehouse' | 'company';
}

export interface BalanceRow {
  readonly itemCode: string;
  readonly itemName: string | null;
  /** The code people read (`items.code`). */
  readonly itemNumber: string | null;
  readonly uomName: string | null;
  readonly itemGroup: string | null;
  readonly itemGroupName: string | null;
  readonly uom: string | null;
  readonly warehouse: string;
  readonly warehouseName: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly lastDate: string | null;
  readonly lastVoucherType: string | null;
  readonly lastVoucherNo: string | null;
  readonly lastVoucherNumber: string | null;
}

async function lastMovements(
  knex: Knex,
  pairs: readonly { itemCode: string; warehouse: string }[],
): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (!pairs.length) return out;
  // The newest live row of each pair: its `seq` is the pair's counter, so the highest `seq` is the last movement.
  const rows = await knex(LEDGER)
    .where('is_cancelled', false)
    .where((builder) => {
      for (const pair of pairs.slice(0, 500))
        builder.orWhere({
          item_code: pair.itemCode,
          warehouse: pair.warehouse,
        });
    })
    .select(
      'item_code',
      'warehouse',
      'seq',
      'posting_date',
      'voucher_type',
      'voucher_no',
      'voucher_number',
    )
    .orderBy('seq', 'desc');
  for (const row of rows) {
    const key = `${String(row.item_code)}\u0000${String(row.warehouse)}`;
    const before = out.get(key);
    if (!before || numberOf(row.seq) > numberOf(before.seq)) out.set(key, row);
  }
  return out;
}

function balanceOf(
  row: Record<string, unknown>,
  moves: Map<string, Record<string, unknown>>,
  names: {
    items: Map<string, Record<string, unknown>>;
    warehouses: Map<string, string | null>;
    groups: Map<string, string | null>;
    uoms: Map<string, string | null>;
  },
): BalanceRow {
  const itemCode = String(row.item_code);
  const warehouse = String(row.warehouse);
  const last = moves.get(`${itemCode}\u0000${warehouse}`);
  const item = names.items.get(itemCode);
  const qty = numberOf(row.actual_qty);
  const value = numberOf(row.stock_value);
  return {
    itemCode,
    itemName: (item?.name as string | undefined) ?? null,
    itemNumber: (item?.code as string | undefined) ?? null,
    uomName: item?.uom ? (names.uoms.get(String(item.uom)) ?? null) : null,
    itemGroup: (item?.item_group as string | undefined) ?? null,
    itemGroupName: item?.item_group
      ? (names.groups.get(String(item.item_group)) ?? null)
      : null,
    uom:
      (row.stock_uom as string | null) ??
      (item?.uom as string | undefined) ??
      null,
    warehouse,
    warehouseName: names.warehouses.get(warehouse) ?? null,
    qty,
    value,
    rate: qty ? value / qty : numberOf(row.valuation_rate),
    lastDate: last ? dateText(last.posting_date) : null,
    lastVoucherType: last ? String(last.voucher_type) : null,
    lastVoucherNo: last ? String(last.voucher_no) : null,
    lastVoucherNumber: last
      ? ((last.voucher_number as string | null) ?? null)
      : null,
  };
}

async function namesOf(
  knex: Knex,
  items: readonly string[],
  warehouses: readonly string[],
) {
  const itemRows = items.length
    ? await knex('items')
        .whereIn('id', items.slice(0, 2000))
        .select('id', 'name', 'code', 'item_group', 'uom')
    : [];
  const itemMap = new Map<string, Record<string, unknown>>(
    itemRows.map((row) => [String(row.id), row]),
  );
  const groupIds = [
    ...new Set(
      itemRows
        .map((row) => row.item_group)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const groupRows = groupIds.length
    ? await knex('item_groups').whereIn('id', groupIds).select('id', 'name')
    : [];
  const uomIds = [
    ...new Set(
      itemRows
        .map((row) => row.uom)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const uomRows = uomIds.length
    ? await knex('uoms').whereIn('id', uomIds).select('id', 'name')
    : [];
  const warehouseRows = warehouses.length
    ? await knex('warehouses')
        .whereIn('id', warehouses.slice(0, 2000))
        .select('id', 'name')
    : [];
  return {
    items: itemMap,
    uoms: new Map<string, string | null>(
      uomRows.map((row) => [
        String(row.id),
        (row.name as string | null) ?? null,
      ]),
    ),
    groups: new Map<string, string | null>(
      groupRows.map((row) => [
        String(row.id),
        (row.name as string | null) ?? null,
      ]),
    ),
    warehouses: new Map<string, string | null>(
      warehouseRows.map((row) => [
        String(row.id),
        (row.name as string | null) ?? null,
      ]),
    ),
  };
}

async function accountOf(
  knex: Knex,
  id: string,
  source: AccountSource['source'],
): Promise<AccountSource> {
  const row = await knex('accounts')
    .where({ id })
    .first('account_number', 'name');
  return {
    id,
    number: (row?.account_number as string | null) ?? null,
    name: (row?.name as string | null) ?? null,
    source,
  };
}

/** The stock account an item posts to in a warehouse, and the place that gave it (what `gl.ts` looks up, in the same order). */
export async function stockAccountFor(
  knex: Knex,
  context: Awaited<ReturnType<typeof readStockContext>>,
  itemId: string | null,
  itemGroup: string | null,
  warehouse: string | null,
): Promise<AccountSource | null> {
  if (context.company.itemWiseAccounts) {
    if (itemId) {
      const own = await knex('item_default_rows')
        .where({ document_id: itemId })
        .first('default_inventory_account');
      if (own?.default_inventory_account)
        return accountOf(knex, String(own.default_inventory_account), 'item');
    }
    if (itemGroup) {
      const group = await knex('item_group_default_rows')
        .where({ document_id: itemGroup })
        .first('default_inventory_account');
      if (group?.default_inventory_account)
        return accountOf(
          knex,
          String(group.default_inventory_account),
          'itemGroup',
        );
    }
  }
  let current = warehouse;
  let first = true;
  for (let depth = 0; current && depth < 12; depth += 1) {
    const row = await knex('warehouses')
      .where({ id: current })
      .first('account', 'parent_warehouse');
    if (row?.account)
      return accountOf(
        knex,
        String(row.account),
        first ? 'warehouse' : 'parentWarehouse',
      );
    current = (row?.parent_warehouse as string | null) ?? null;
    first = false;
  }
  if (context.company.defaultInventoryAccount)
    return accountOf(knex, context.company.defaultInventoryAccount, 'company');
  return null;
}

export interface ItemPanel {
  /** `false` when the caller does not hold the group `price` of the item: every money figure below is zero or empty and not drawn. */
  readonly priced?: boolean;
  readonly itemCode: string;
  readonly name: string | null;
  readonly itemNumber: string | null;
  readonly groupName: string | null;
  readonly uomName: string | null;
  readonly isStockItem: boolean;
  readonly hasBatchNo: boolean;
  readonly hasSerialNo: boolean;
  /** The number the next new batch gets from the numbering page. */
  readonly nextBatch: string | null;
  readonly nextSerial: string | null;
  readonly hasExpiryDate: boolean;
  readonly shelfLifeInDays: number | null;
  readonly valuationMethod: string | null;
  readonly effectiveMethod: string;
  readonly endOfLife: string | null;
  readonly valuationRate: number | null;
  readonly defaultWarehouse: string | null;
  readonly ledgerRows: number;
  readonly company: {
    readonly framework: string;
    readonly inventoryMethod: string;
    readonly valuationMethod: string;
    readonly itemWiseAccounts: boolean;
  };
  readonly kind: string;
  readonly allowedMethods: readonly ValuationMethod[];
  readonly stockAccount: AccountSource | null;
  readonly totalQty: number;
  readonly totalValue: number;
  readonly balances: readonly BalanceRow[];
  readonly factors: readonly {
    readonly period: string;
    readonly factor: number;
  }[];
}

/** What is on hand of each item named, over every warehouse, by item id; an item with no bin is not listed. */
export async function onHandOf(
  connection: DatabaseConnection,
  itemCodes: readonly string[],
): Promise<Record<string, number>> {
  if (!itemCodes.length) return {};
  const knex = await connection.client<Knex>();
  const rows = await knex(BINS)
    .whereIn('item_code', itemCodes as string[])
    .groupBy('item_code')
    .select('item_code')
    .sum({ qty: 'actual_qty' });
  return Object.fromEntries(
    (rows as unknown as readonly { item_code: string; qty: unknown }[]).map(
      (row) => [String(row.item_code), numberOf(row.qty)],
    ),
  );
}

export async function itemPanel(
  connection: DatabaseConnection,
  itemCode: string,
): Promise<ItemPanel | undefined> {
  const knex = await connection.client<Knex>();
  const item = await knex('items').where({ id: itemCode }).first();
  if (!item) return undefined;
  const context = await readStockContext(connection);
  const bins = await knex(BINS).where({ item_code: itemCode }).select('*');
  const live = bins.filter(
    (row) => numberOf(row.actual_qty) !== 0 || numberOf(row.stock_value) !== 0,
  );
  const moves = await lastMovements(
    knex,
    live.map((row) => ({ itemCode, warehouse: String(row.warehouse) })),
  );
  const names = await namesOf(
    knex,
    [itemCode],
    live.map((row) => String(row.warehouse)),
  );
  const balances = live
    .map((row) => balanceOf(row, moves, names))
    .sort((a, b) =>
      (a.warehouseName ?? '').localeCompare(b.warehouseName ?? '', 'vi'),
    );
  const used = await knex(LEDGER)
    .where({ item_code: itemCode })
    .count({ n: 'id' })
    .first();
  const kind = await kindOfItem(
    knex,
    itemCode,
    { itemGroup: item.item_group as string | undefined },
    context.company.defaultInventoryAccount,
  );
  const periodRows = await knex('stock_valuation_period_items')
    .where({ item_code: itemCode })
    .whereNot('factor', 0)
    .orderBy('period', 'desc')
    .limit(12)
    .select('period', 'factor');
  const totalQty = balances.reduce((sum, row) => sum + row.qty, 0);
  const totalValue = balances.reduce((sum, row) => sum + row.value, 0);
  const stockAccount = await stockAccountFor(
    knex,
    context,
    itemCode,
    (item.item_group as string | null) ?? null,
    (item.default_warehouse as string | null) ?? balances[0]?.warehouse ?? null,
  );
  return {
    itemCode,
    name: (item.name as string | null) ?? null,
    itemNumber: (item.code as string | null) ?? null,
    groupName: item.item_group
      ? (names.groups.get(String(item.item_group)) ?? null)
      : null,
    uomName: item.uom ? (names.uoms.get(String(item.uom)) ?? null) : null,
    isStockItem:
      item.is_stock_item === true ||
      item.is_stock_item === 1 ||
      item.is_stock_item === '1',
    hasBatchNo:
      item.has_batch_no === true ||
      item.has_batch_no === 1 ||
      item.has_batch_no === '1',
    hasSerialNo:
      item.has_serial_no === true ||
      item.has_serial_no === 1 ||
      item.has_serial_no === '1',
    nextBatch: await peekLotNumber('batch'),
    nextSerial: await peekLotNumber('serialNo'),
    hasExpiryDate:
      item.has_expiry_date === true ||
      item.has_expiry_date === 1 ||
      item.has_expiry_date === '1',
    shelfLifeInDays:
      item.shelf_life_in_days === null || item.shelf_life_in_days === undefined
        ? null
        : Number(item.shelf_life_in_days),
    valuationMethod: (item.valuation_method as string | null) ?? null,
    effectiveMethod: methodOfItem(
      {
        id: itemCode,
        valuationMethod: (item.valuation_method as string | null) ?? null,
      },
      context,
    ),
    endOfLife: dateText(item.end_of_life),
    valuationRate:
      item.valuation_rate === null || item.valuation_rate === undefined
        ? null
        : numberOf(item.valuation_rate),
    defaultWarehouse: (item.default_warehouse as string | null) ?? null,
    ledgerRows: numberOf(used?.n),
    company: {
      framework: context.company.framework,
      inventoryMethod: context.company.inventoryMethod,
      valuationMethod: context.company.valuationMethod,
      itemWiseAccounts: context.company.itemWiseAccounts,
    },
    kind,
    allowedMethods: allowedMethods(
      context.company.framework,
      kind,
      context.company.inventoryMethod,
    ),
    stockAccount,
    totalQty,
    totalValue,
    balances,
    factors: periodRows.map((row) => ({
      period: String(row.period),
      factor: numberOf(row.factor),
    })),
  };
}

export interface Layer {
  readonly date: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly qty: number;
  readonly rate: number;
  readonly value: number;
}

/**
 * The layers a pair still holds, oldest first: the receipts of the ledger in time order, each issue taking from the oldest layer
 * (FIFO). The first layer is the one the next issue takes. Opening a pair with a negative balance leaves no layer.
 */
export async function itemLayers(
  connection: DatabaseConnection,
  itemCode: string,
  warehouse: string,
): Promise<readonly Layer[]> {
  const knex = await connection.client<Knex>();
  const rows = await knex(LEDGER)
    .where({ item_code: itemCode, warehouse, is_cancelled: false })
    .orderBy([
      { column: 'posting_datetime', order: 'asc' },
      { column: 'seq', order: 'asc' },
    ])
    .limit(MAX_LAYER_ROWS)
    .select(
      'posting_date',
      'voucher_type',
      'voucher_no',
      'voucher_number',
      'actual_qty',
      'incoming_rate',
      'stock_value_difference',
      'id',
      'value_adjustment',
      'source_sle_id',
    );
  const queue: {
    id: string;
    date: string;
    type: string;
    no: string;
    number: string | null;
    qty: number;
    rate: number;
  }[] = [];
  for (const row of rows) {
    const qty = numberOf(row.actual_qty);
    if (!qty && row.value_adjustment !== null) {
      // A change of value: on the layer of its receipt, or over every layer when the receipt came here by a transfer.
      const own = queue.filter((layer) => layer.id === row.source_sle_id);
      const layers = own.length ? own : queue;
      const held = layers.reduce((sum, layer) => sum + layer.qty, 0);
      if (held > 0)
        for (const layer of layers)
          layer.rate += numberOf(row.stock_value_difference) / held;
      continue;
    }
    if (qty > 0) {
      const rate =
        numberOf(row.incoming_rate) ||
        numberOf(row.stock_value_difference) / qty;
      queue.push({
        id: String(row.id),
        date: dateText(row.posting_date) ?? '',
        type: String(row.voucher_type),
        no: String(row.voucher_no),
        number: (row.voucher_number as string | null) ?? null,
        qty,
        rate,
      });
      continue;
    }
    let left = -qty;
    while (left > 1e-9 && queue.length) {
      const head = queue[0];
      const take = Math.min(head.qty, left);
      head.qty -= take;
      left -= take;
      if (head.qty <= 1e-9) queue.shift();
    }
  }
  return queue.map((layer) => ({
    date: layer.date,
    voucherType: layer.type,
    voucherNo: layer.no,
    voucherNumber: layer.number,
    qty: layer.qty,
    rate: layer.rate,
    value: layer.qty * layer.rate,
  }));
}

export interface WarehousePanel {
  /** `false` when the caller does not hold the group `price` of the item: the values below are zero and not drawn. */
  readonly priced?: boolean;
  readonly id: string;
  readonly name: string | null;
  readonly isGroup: boolean;
  readonly ledgerRows: number;
  readonly itemsWithStock: number;
  readonly totalValue: number;
  readonly children: number;
  readonly inTransitDefault: string | null;
  readonly inTransitName: string | null;
  readonly warehouseType: string | null;
  readonly parentName: string | null;
  /** A group warehouse's direct children with what each (and everything under it) holds. */
  readonly childRows: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly isGroup: boolean;
    readonly warehouseType: string | null;
    readonly itemsWithStock: number;
    readonly totalValue: number;
  }[];
  readonly company: {
    readonly itemWiseAccounts: boolean;
    readonly defaultInventoryAccount: string | null;
  };
  readonly stockAccount: AccountSource | null;
  readonly balances: readonly BalanceRow[];
  readonly moreBalances: number;
  readonly emptyItems: number;
}

/** The bins of a warehouse and of every warehouse under it; `live` are those that hold a quantity or a value. */
async function subtreeBins(knex: Knex, id: string) {
  // A group warehouse shows what its children hold (the tree is read through `parent_warehouse`).
  const ids = [id];
  const rootOf = new Map<string, string>();
  for (let at = 0; at < ids.length && ids.length < 500; at += 1) {
    const kids = await knex('warehouses')
      .where({ parent_warehouse: ids[at] })
      .select('id');
    for (const kid of kids) {
      ids.push(String(kid.id));
      // The direct child each warehouse below belongs to.
      rootOf.set(
        String(kid.id),
        ids[at] === id
          ? String(kid.id)
          : (rootOf.get(ids[at]) ?? String(kid.id)),
      );
    }
  }
  const bins = await knex(BINS).whereIn('warehouse', ids).select('*');
  const live = bins.filter(
    (row) => numberOf(row.actual_qty) !== 0 || numberOf(row.stock_value) !== 0,
  );
  return { ids, rootOf, bins, live };
}

const byValue = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): number =>
  Math.abs(numberOf(b.stock_value)) - Math.abs(numberOf(a.stock_value));

export async function warehousePanel(
  connection: DatabaseConnection,
  id: string,
  limit = 200,
): Promise<WarehousePanel | undefined> {
  const knex = await connection.client<Knex>();
  const warehouse = await knex('warehouses').where({ id }).first();
  if (!warehouse) return undefined;
  const context = await readStockContext(connection);
  const { ids, rootOf, bins, live } = await subtreeBins(knex, id);
  const withStock = live.filter((row) => numberOf(row.actual_qty) > 0);
  const shown = [...live].sort(byValue).slice(0, limit);
  const moves = await lastMovements(
    knex,
    shown.map((row) => ({
      itemCode: String(row.item_code),
      warehouse: String(row.warehouse),
    })),
  );
  const names = await namesOf(
    knex,
    shown.map((row) => String(row.item_code)),
    [...new Set(shown.map((row) => String(row.warehouse)))],
  );
  const used = await knex(LEDGER)
    .whereIn('warehouse', ids)
    .count({ n: 'id' })
    .first();
  const children = await knex('warehouses')
    .where({ parent_warehouse: id })
    .count({ n: 'id' })
    .first();
  const zero = bins.length - live.length;
  const directRows = await knex('warehouses')
    .where({ parent_warehouse: id })
    .orderBy('name')
    .select('id', 'name', 'is_group', 'warehouse_type');
  const childRows = directRows.map((row) => {
    const own = live.filter(
      (bin) => rootOf.get(String(bin.warehouse)) === String(row.id),
    );
    return {
      id: String(row.id),
      name: (row.name as string | null) ?? null,
      isGroup:
        row.is_group === true || row.is_group === 1 || row.is_group === '1',
      warehouseType: (row.warehouse_type as string | null) ?? null,
      itemsWithStock: new Set(
        own
          .filter((bin) => numberOf(bin.actual_qty) > 0)
          .map((bin) => String(bin.item_code)),
      ).size,
      totalValue: own.reduce((sum, bin) => sum + numberOf(bin.stock_value), 0),
    };
  });
  const parent = warehouse.parent_warehouse
    ? await knex('warehouses')
        .where({ id: String(warehouse.parent_warehouse) })
        .first('name')
    : undefined;
  const transitId =
    (warehouse.default_in_transit_warehouse as string | null) ?? null;
  const transit = transitId
    ? await knex('warehouses').where({ id: transitId }).first('name')
    : undefined;
  return {
    id,
    name: (warehouse.name as string | null) ?? null,
    isGroup:
      warehouse.is_group === true ||
      warehouse.is_group === 1 ||
      warehouse.is_group === '1',
    ledgerRows: numberOf(used?.n),
    itemsWithStock: new Set(withStock.map((row) => String(row.item_code))).size,
    totalValue: live.reduce((sum, row) => sum + numberOf(row.stock_value), 0),
    children: numberOf(children?.n),
    inTransitDefault: transitId,
    inTransitName: (transit?.name as string | undefined) ?? null,
    warehouseType: (warehouse.warehouse_type as string | null) ?? null,
    parentName: parent ? ((parent.name as string | undefined) ?? null) : null,
    childRows,
    company: {
      itemWiseAccounts: context.company.itemWiseAccounts,
      defaultInventoryAccount: context.company.defaultInventoryAccount,
    },
    stockAccount: await stockAccountFor(knex, context, null, null, id),
    balances: shown.map((row) => balanceOf(row, moves, names)),
    moreBalances: Math.max(0, live.length - shown.length),
    emptyItems: zero,
  };
}

const unpricedBalance = (row: BalanceRow): BalanceRow => ({
  ...row,
  value: 0,
  rate: 0,
});

/** The panel of an item for a caller who may not see money (the group `price` of the item): rates, values and factors are left out. */
export const unpricedItemPanel = (panel: ItemPanel): ItemPanel => ({
  ...panel,
  priced: false,
  valuationRate: null,
  totalValue: 0,
  balances: panel.balances.map(unpricedBalance),
  factors: [],
});

export const unpricedWarehousePanel = (
  panel: WarehousePanel,
): WarehousePanel => ({
  ...panel,
  priced: false,
  totalValue: 0,
  childRows: panel.childRows.map((row) => ({ ...row, totalValue: 0 })),
  balances: panel.balances.map(unpricedBalance),
});

export const unpricedLayers = (layers: readonly Layer[]): readonly Layer[] =>
  layers.map((layer) => ({ ...layer, rate: 0, value: 0 }));

/** What is still to arrive, what is promised and the minimum of the pairs a warehouse panel shows (mau xem-kho). */
export interface WarehouseSupply {
  readonly item: string;
  readonly warehouse: string;
  readonly incoming: number;
  readonly promised: number;
  readonly level: number | null;
}

export async function warehouseSupply(
  connection: DatabaseConnection,
  pairs: readonly { readonly itemCode: string; readonly warehouse: string }[],
): Promise<WarehouseSupply[]> {
  const items = [...new Set(pairs.map((pair) => pair.itemCode))];
  if (!items.length) return [];
  const knex = await connection.client<Knex>();
  const incoming = new Map<string, number>();
  const promised = new Map<string, number>();
  for (const part of await usableParts(connection, items)) {
    if (!part.warehouse) continue;
    // "Đang về" is what was bought or is moving; a request is not (#312).
    const map = ['purchase', 'billed', 'transit'].includes(part.kind)
      ? incoming
      : part.kind === 'promised' || part.kind === 'reserved'
        ? promised
        : undefined;
    const key = `${part.item}|${part.warehouse}`;
    map?.set(key, roundTo((map.get(key) ?? 0) + part.qty, 9));
  }
  const reorders = await knex('item_reorders')
    .whereIn('document_id', items)
    .orderBy('sort')
    .select('document_id', 'warehouse', 'reorder_level');
  const levels = new Map<string, number>();
  for (const row of reorders) {
    const key = `${String(row.document_id)}|${String(row.warehouse)}`;
    if (!levels.has(key) && numberOf(row.reorder_level) > 0)
      levels.set(key, numberOf(row.reorder_level));
  }
  return pairs.map(({ itemCode, warehouse }) => {
    const key = `${itemCode}|${warehouse}`;
    return {
      item: itemCode,
      warehouse,
      incoming: Math.max(0, incoming.get(key) ?? 0),
      promised: Math.max(0, promised.get(key) ?? 0),
      level: levels.get(key) ?? null,
    };
  });
}

export interface WarehouseHeld {
  readonly rows: readonly (BalanceRow & WarehouseSupply)[];
  readonly total: number;
  readonly below: number;
  readonly itemsWithStock: number;
  readonly totalValue: number;
  readonly isGroup: boolean;
  readonly priced?: boolean;
}

/** One page of what a warehouse holds, with the figures of the whole beside it (mau xem-kho). Only the page is read in full. */
export async function warehouseHeld(
  connection: DatabaseConnection,
  id: string,
  page: number,
  pageSize: number,
): Promise<WarehouseHeld | undefined> {
  const knex = await connection.client<Knex>();
  const warehouse = await knex('warehouses').where({ id }).first();
  if (!warehouse) return undefined;
  const { live } = await subtreeBins(knex, id);
  const shown = [...live]
    .sort(
      (a, b) =>
        byValue(a, b) ||
        `${String(a.item_code)}|${String(a.warehouse)}`.localeCompare(
          `${String(b.item_code)}|${String(b.warehouse)}`,
        ),
    )
    .slice((page - 1) * pageSize, page * pageSize);
  const names = await namesOf(
    knex,
    shown.map((row) => String(row.item_code)),
    [...new Set(shown.map((row) => String(row.warehouse)))],
  );
  const balances = shown.map((row) => balanceOf(row, new Map(), names));
  const supply = await warehouseSupply(connection, balances);
  // "Below the minimum" counts every pair, not only those of the page.
  const reorders = await knex('item_reorders')
    .whereIn('document_id', [
      ...new Set(live.map((row) => String(row.item_code))),
    ])
    .orderBy('sort')
    .select('document_id', 'warehouse', 'reorder_level');
  const levels = new Map<string, number>();
  for (const row of reorders) {
    const key = `${String(row.document_id)}|${String(row.warehouse)}`;
    if (!levels.has(key) && numberOf(row.reorder_level) > 0)
      levels.set(key, numberOf(row.reorder_level));
  }
  return {
    rows: balances.map((row, index) => ({ ...row, ...supply[index] })),
    total: live.length,
    below: live.filter((row) => {
      const level = levels.get(
        `${String(row.item_code)}|${String(row.warehouse)}`,
      );
      return level !== undefined && numberOf(row.actual_qty) < level;
    }).length,
    itemsWithStock: new Set(
      live
        .filter((row) => numberOf(row.actual_qty) > 0)
        .map((row) => String(row.item_code)),
    ).size,
    totalValue: live.reduce((sum, row) => sum + numberOf(row.stock_value), 0),
    isGroup:
      warehouse.is_group === true ||
      warehouse.is_group === 1 ||
      warehouse.is_group === '1',
  };
}

/** For a caller without the money groups the answer carries no money key at all. */
export const unpricedWarehouseHeld = ({
  totalValue: _total,
  rows,
  ...held
}: WarehouseHeld) => ({
  ...held,
  priced: false,
  rows: rows.map(({ value: _value, rate: _rate, ...row }) => row),
});
