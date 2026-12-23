import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import type { DocumentRules } from '../documents/rules.js';
import {
  costOf,
  placesOf,
  processLossQtyOf,
  rateKey,
  valuationRates,
} from './bom-cost.js';
import type { ManufacturingErrorReason } from './error-reasons.js';
import {
  assertRoutingUsable,
  routingChangedAlone,
  routingOperations,
} from './routing.js';
import { orderedSteps } from './operation-steps.js';
import { readManufacturingSettings, type ShortEntry } from './settings.js';

type Row = Record<string, unknown>;

const refuse = (
  reason: ManufacturingErrorReason,
  message: string,
  field?: string,
): AccountingError => new AccountingError(reason, message, field);

/** The columns keep nine decimals (a repeating 50 / 60 would not fit); ERPNext's database does the same, its memory keeps the long number. */
const stored = (value: number): number => roundTo(value, 9);

const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

const lineField = (line: string, index: number, name: string): string =>
  `lines.${line}.${index}.${name}`;

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => !!value)),
];

const SUMMARY_LENGTH = 500;

interface ItemFacts {
  readonly name: string;
  readonly stockUom: string;
  readonly isStockItem: boolean;
  readonly isFixedAsset: boolean;
}

async function readItemFacts(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, ItemFacts>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom('items')
    .select(['id', 'name', 'uom', 'isStockItem', 'isFixedAsset'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  return new Map(
    rows.map((row) => [
      String(row.id),
      {
        name: text(row.name) ?? String(row.id),
        stockUom: String(row.uom),
        isStockItem: flag(row.isStockItem),
        isFixedAsset: flag(row.isFixedAsset),
      },
    ]),
  );
}

/**
 * The BOM as it is stored after a write (bom.py `validate`, 311-354, for the parts this application keeps): the checks of the head, the
 * materials and the operations, the stock quantity of each material, the process loss, and the cost (`bom-cost.ts`). Returns the head
 * fields to store and the rows of both line tables, in the order the person gave them.
 */
export interface BuiltBom {
  readonly header: Row;
  readonly items: Row[];
  readonly operations: Row[];
}

export async function buildBom(
  tx: DatabaseConnection,
  headerIn: Row,
  itemsIn: readonly Row[],
  operationsIn: readonly Row[],
): Promise<BuiltBom> {
  const withOperations = flag(headerIn.withOperations);
  const itemId = text(headerIn.itemId);
  const quantity = numberOf(headerIn.quantity);
  const out: Row = {};

  // validate_main_item (bom.py:862): the item exists, the BOM takes its stock unit and name; the quantity is above zero.
  const finished = itemId
    ? (await readItemFacts(tx, [itemId])).get(itemId)
    : undefined;
  if (!itemId || !finished)
    throw refuse(
      'ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK',
      'Choose the finished good.',
      'itemId',
    );
  if (!finished.isStockItem)
    throw refuse(
      'ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK',
      `${finished.name} is not kept in stock.`,
      'itemId',
    );
  out.itemName = finished.name;
  out.uomId = finished.stockUom;
  if (!(quantity > 0))
    throw refuse(
      'ACCOUNTING_MFG_BOM_QTY',
      'The quantity must be above zero.',
      'quantity',
    );

  // set_process_loss_qty and validate_uom (bom.py:1378, 1391).
  const percentage = numberOf(headerIn.processLossPercentage);
  if (percentage < 0 || percentage > 100)
    throw refuse(
      'ACCOUNTING_MFG_BOM_LOSS_RANGE',
      'The process loss is a percentage from 0 to 100.',
      'processLossPercentage',
    );
  const lossQty = processLossQtyOf(quantity, percentage);
  if (lossQty && !Number.isInteger(lossQty)) {
    const unit = await tx.query
      .selectFrom('uoms')
      .select(['wholeNumber'])
      .where('id', '=', finished.stockUom)
      .executeTakeFirst<Row>();
    if (flag(unit?.wholeNumber))
      throw refuse(
        'ACCOUNTING_MFG_BOM_LOSS_FRACTION',
        'The unit counts whole things only: the process loss must be a whole number.',
        'processLossPercentage',
      );
  }
  out.processLossQty = lossQty;
  out.processLossPercentage = percentage;
  out.quantity = quantity;

  // validate_materials (bom.py:1030): at least one material, each above zero, none a fixed asset.
  if (!itemsIn.length)
    throw refuse(
      'ACCOUNTING_MFG_BOM_NO_ITEMS',
      'The BOM has no material line.',
      'lines.items',
    );
  const facts = await readItemFacts(
    tx,
    unique(itemsIn.map((row) => text(row.itemId))),
  );
  const warehouseIds = unique(
    itemsIn.map((row) => text(row.sourceWarehouseId)),
  );
  const groups = new Set<string>();
  if (warehouseIds.length)
    for (const row of await tx.query
      .selectFrom('warehouses')
      .select(['id', 'isGroup'])
      .where('id', 'in', warehouseIds)
      .execute<Row>())
      if (flag(row.isGroup)) groups.add(String(row.id));

  // The operations, checked first: a material names the operation it is used at.
  const stations = new Map<string, { hourRate: number }>();
  const operations: Row[] = [];
  const operationIds = new Set<string>();
  if (withOperations) {
    const catalog = new Map<string, string | null>();
    const opIds = unique(operationsIn.map((row) => text(row.operationId)));
    if (opIds.length)
      for (const row of await tx.query
        .selectFrom('operations')
        .select(['id', 'defaultWorkstationId'])
        .where('id', 'in', opIds)
        .execute<Row>())
        catalog.set(String(row.id), text(row.defaultWorkstationId));
    const stationIds = unique(
      operationsIn.map(
        (row) =>
          text(row.workstationId) ??
          catalog.get(text(row.operationId) ?? '') ??
          null,
      ),
    );
    if (stationIds.length)
      for (const row of await tx.query
        .selectFrom('workstations')
        .select(['id', 'hourRate'])
        .where('id', 'in', stationIds)
        .execute<Row>())
        stations.set(String(row.id), { hourRate: numberOf(row.hourRate) });
    for (const [index, raw] of (
      await orderedSteps(tx, operationsIn)
    ).entries()) {
      const operationId = text(raw.operationId);
      if (!operationId)
        throw refuse(
          'ACCOUNTING_MFG_BOM_ROW_OPERATION',
          `Row ${index + 1}: choose the operation.`,
          lineField('operations', index, 'operationId'),
        );
      // `_validate_operation_row` (bom.py:1355): a workstation (the operation's own when none is given) and a time above zero.
      const workstationId =
        text(raw.workstationId) ?? catalog.get(operationId) ?? null;
      const station = workstationId ? stations.get(workstationId) : undefined;
      if (!workstationId || !station)
        throw refuse(
          'ACCOUNTING_MFG_BOM_ROW_WORKSTATION',
          `Row ${index + 1}: choose the workstation.`,
          lineField('operations', index, 'workstationId'),
        );
      const time = numberOf(raw.timeInMins);
      if (!(time > 0))
        throw refuse(
          'ACCOUNTING_MFG_BOM_ROW_TIME',
          `Row ${index + 1}: the time must be above zero.`,
          lineField('operations', index, 'timeInMins'),
        );
      operationIds.add(operationId);
      operations.push({
        ...raw,
        sequence: index + 1,
        operationId,
        workstationId,
        timeInMins: time,
        // `_set_row_hour_rate` (costing.py:197): the hourly cost of the workstation, the total of its parts when it has them.
        hourRate: station.hourRate,
      });
    }
  }

  const items: Row[] = [];
  for (const [index, raw] of itemsIn.entries()) {
    const id = text(raw.itemId);
    const item = id ? facts.get(id) : undefined;
    if (!id || !item)
      throw refuse(
        'ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK',
        `Row ${index + 1}: choose the material.`,
        lineField('items', index, 'itemId'),
      );
    if (item.isFixedAsset)
      throw refuse(
        'ACCOUNTING_MFG_BOM_ITEM_FIXED_ASSET',
        `${item.name} is a fixed asset and cannot be a material.`,
        lineField('items', index, 'itemId'),
      );
    const qty = numberOf(raw.qty);
    if (!(qty > 0))
      throw refuse(
        'ACCOUNTING_MFG_BOM_QTY',
        `Row ${index + 1}: the quantity of ${item.name} must be above zero.`,
        lineField('items', index, 'qty'),
      );
    const uom = text(raw.uomId) ?? item.stockUom;
    const factor =
      uom === item.stockUom
        ? 1
        : (await factorOf(tx, id, uom, lineField('items', index, 'uomId')))
            .factor;
    const warehouse = text(raw.sourceWarehouseId);
    if (warehouse && groups.has(warehouse))
      throw refuse(
        'ACCOUNTING_MFG_BOM_ROW_WAREHOUSE_GROUP',
        `Row ${index + 1}: a group warehouse holds no goods.`,
        lineField('items', index, 'sourceWarehouseId'),
      );
    // The operation of a material is one of the BOM's own; a BOM without operations has none.
    const operationId = withOperations ? text(raw.operationId) : null;
    if (operationId && !operationIds.has(operationId))
      throw refuse(
        'ACCOUNTING_MFG_BOM_ITEM_OPERATION',
        `Row ${index + 1}: ${item.name} is used at an operation the BOM does not have.`,
        lineField('items', index, 'operationId'),
      );
    items.push({
      ...raw,
      itemId: id,
      itemName: item.name,
      qty,
      uomId: uom,
      conversionFactor: factor,
      stockUomId: item.stockUom,
      stockQty: await toStock(
        tx,
        qty,
        factor,
        { uom, stockUom: item.stockUom },
        lineField('items', index, 'qty'),
      ),
      sourceWarehouseId: warehouse,
      operationId,
      includeItemInManufacturing:
        raw.includeItemInManufacturing === undefined ||
        raw.includeItemInManufacturing === null
          ? true
          : flag(raw.includeItemInManufacturing),
    });
  }

  // The cost (`calculate_cost`, costing.py:147): a stock item's rate is its average valuation now, per unit of the line.
  const currency = (await readCompany(tx)).defaultCurrency;
  const rates = await valuationRates(
    tx,
    items.map((row) => ({
      itemId: String(row.itemId),
      sourceWarehouseId: text(row.sourceWarehouseId),
    })),
  );
  const cost = costOf({
    items: items.map((row) => ({
      qty: numberOf(row.qty),
      rate: facts.get(String(row.itemId))?.isStockItem
        ? (rates.get(
            rateKey(String(row.itemId), text(row.sourceWarehouseId)),
          ) ?? 0) * numberOf(row.conversionFactor)
        : 0,
    })),
    operations: operations.map((row) => ({
      hourRate: numberOf(row.hourRate),
      timeInMins: numberOf(row.timeInMins),
    })),
    withOperations,
    places: placesOf(currency),
  });
  for (const [index, row] of items.entries()) {
    row.rate = stored(cost.items[index].rate);
    row.amount = stored(cost.items[index].amount);
  }
  for (const [index, row] of operations.entries())
    row.operatingCost = stored(cost.operations[index].operatingCost);

  out.currency = currency;
  out.rawMaterialCost = stored(cost.rawMaterialCost);
  out.operatingCost = stored(cost.operatingCost);
  out.totalCost = stored(cost.totalCost);
  out.operationCount = operations.length;
  const summary = unique(items.map((row) => text(row.itemName))).join(', ');
  out.materialSummary =
    summary.length > SUMMARY_LENGTH
      ? `${summary.slice(0, SUMMARY_LENGTH - 1)}…`
      : summary;
  return { header: out, items, operations };
}

/** Header fields whose change moves the rows and the cost. */
const RECOMPUTE = [
  'itemId',
  'quantity',
  'processLossPercentage',
  'withOperations',
  'routingId',
];

const stripped = (rows: readonly Row[]): Row[] =>
  rows.map((row) => {
    const rest = { ...row };
    delete rest.id;
    delete rest.documentId;
    delete rest.sort;
    return rest;
  });

/** The rules of a BOM: what a save fills in and checks. A BOM past draft is not rewritten (the framework refuses the edit). */
export function bomRules(
  shortEntry: ShortEntry = () => Promise.resolve(false),
): DocumentRules {
  const stored = (
    tx: DatabaseConnection,
    collection: 'bomItems' | 'bomOperations',
    id: string,
  ) =>
    tx.query
      .selectFrom(collection)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  return {
    beforeCreate: (_context, values) => {
      values.postingDate ??= today();
      return Promise.resolve();
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      // validate_operations_enabled_in_manufacturing_settings (bom.py:829-839): "With operations" cannot be turned on while the switch
      // is off; a BOM that already had it on keeps it, whatever the switch says now.
      if (flag(header.withOperations) && !flag(before?.withOperations)) {
        if (
          !(await shortEntry(tx)) &&
          !(await readManufacturingSettings(tx)).enableOperationsAndJobCards
        )
          throw refuse(
            'ACCOUNTING_MFG_BOM_OPERATIONS_OFF',
            'Cannot enable With Operations as Enable Operations & Job Cards is disabled in Manufacturing Settings.',
            'withOperations',
          );
      }
      const items =
        lines?.items ??
        (id !== undefined ? stripped(await stored(tx, 'bomItems', id)) : []);
      const storedOperations =
        id !== undefined ? stripped(await stored(tx, 'bomOperations', id)) : [];
      let operations = lines?.operations ?? storedOperations;
      // set_routing_operations (bom.py:1307-1312): a routing picked anew is not a disabled one; a BOM with operations and a routing takes the
      // routing's operations when it has none, or when only the routing changed (the person did not touch the rows).
      const routing = text(header.routingId);
      if (routing && routing !== text(before?.routingId))
        await assertRoutingUsable(tx, routing);
      if (
        routing &&
        flag(header.withOperations) &&
        (operations.length === 0 ||
          routingChangedAlone(
            text(before?.routingId),
            routing,
            storedOperations,
            operations,
          ))
      )
        operations = await routingOperations(tx, routing);
      const built = await buildBom(tx, header, items, operations);
      Object.assign(values, built.header);
      replaceLines('items', built.items);
      replaceLines('operations', built.operations);
    },
  };
}
