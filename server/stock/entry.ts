/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by text() and numberOf() */

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { dateText } from '../accounting/records.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentRuleContext } from '../documents/rules.js';
import { lockEntries } from '../process/progress.js';
import { readStockContext } from './context.js';
import {
  STOCK_ENTRY,
  STOCK_ENTRY_COLLECTION,
  STOCK_ENTRY_COSTS,
  STOCK_ENTRY_COSTS_COLLECTION,
  STOCK_ENTRY_ITEMS,
  STOCK_ENTRY_ITEMS_COLLECTION,
  type EntryPurpose,
} from './documents.js';
import { stockError } from './errors.js';
import { issueLotNumber } from './lot-numbering.js';
import { readLotSettings } from './lot-settings.js';
import { isShortEntry } from '../features/short-entry.js';
import { parseSerials } from './serials.js';
import { InventoryAccounts, type StockGlComposer } from './gl.js';
import type { SleRow, StockEntryDraft, StockVoucher } from './ledger.js';
import {
  assertCounterAccount,
  cell,
  flag,
  isTransit,
  numberOf,
  readItems,
  readWarehouses,
  roundTo,
  text,
  timeNow,
  timeText,
  type Row,
} from './voucher-common.js';
import { lastBaseRate } from '../purchasing/shared.js';
import {
  assertLinkedLines,
  dropUnlinkedEntry,
} from '../purchasing/request-links.js';

/**
 * The stock entry (Phiếu kho, k2-chung-tu.md 1 to 4): what its rules fill in and check when it is saved, what it asks of the ledger when
 * it is approved, what the entries facing its stock accounts are, and what the step does to the entry it receives (a transfer in two steps).
 *
 * Nothing here works a stock figure out: the quantity and value of a row are the ledger's (`StockLedgerService`); the figures the rules put
 * on a draft (the rate of an issue, the totals) are an estimate the approval writes over with the ledger's own.
 */

const PURPOSES: readonly EntryPurpose[] = [
  'materialReceipt',
  'materialIssue',
  'materialTransfer',
];
const asPurpose = (value: unknown): EntryPurpose | null =>
  PURPOSES.find((purpose) => purpose === value) ?? null;

interface EntryType {
  readonly purpose: EntryPurpose;
  readonly addToTransit: boolean;
  readonly expenseAccount: string | null;
}

async function readType(
  tx: DatabaseConnection,
  id: string | null,
): Promise<EntryType> {
  if (!id)
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_TYPE',
      'The type of entry is required.',
      'stockEntryType',
    );
  const row = await tx.query
    .selectFrom('stockEntryTypes')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const purpose = asPurpose(row?.purpose);
  if (!row || !purpose)
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_TYPE',
      'The type of entry does not exist.',
      'stockEntryType',
    );
  return {
    purpose,
    addToTransit: flag(row.addToTransit),
    expenseAccount: text(row.expenseAccount),
  };
}

const storedRows = (
  tx: DatabaseConnection,
  collection: string,
  id: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(collection)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();

/** A row leaves stock (has a source) and/or enters it (has a target). */
const leaves = (row: Row): boolean => !!text(row.sWarehouse);
const enters = (row: Row): boolean => !!text(row.tWarehouse);

/**
 * The cost a receipt row adds to its value, share by share (`distribute_additional_costs`, stock_entry.py): each cost is split over the
 * receiving rows by their basic amount (equally when none has one); the last row takes what the rounding left.
 */
export function distributeCosts(
  basicAmounts: readonly number[],
  total: number,
  places: number,
): number[] {
  if (!basicAmounts.length) return [];
  const sum = basicAmounts.reduce((all, value) => all + value, 0);
  const shares = basicAmounts.map((value) =>
    roundTo(sum ? (total * value) / sum : total / basicAmounts.length, places),
  );
  const drift = roundTo(
    total - shares.reduce((all, value) => all + value, 0),
    places,
  );
  shares[shares.length - 1] = roundTo(
    shares[shares.length - 1] + drift,
    places,
  );
  return shares;
}

/** The estimate of the rate an issue is valued at: the valuation rate of the pair's bin, else the item's. Never written to the ledger. */
export async function estimatedRate(
  tx: DatabaseConnection,
  itemCode: string,
  warehouse: string,
  fallback: number,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const bin = await knex('stock_bins')
    .where({ item_code: itemCode, warehouse })
    .first('valuation_rate', 'actual_qty');
  const rate = numberOf(bin?.valuation_rate);
  return rate > 0 ? rate : fallback;
}

/**
 * The rate of an "other receipt" whose maker typed none, in the order of ERPNext's `get_valuation_rate`: the last one in the
 * warehouse, then in any other, then the item's own valuation rate, then the last purchase price. 0 when there is none.
 */
export async function receiptRate(
  tx: DatabaseConnection,
  itemCode: string,
  warehouse: string,
  ownRate: number,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const lastIn = async (where: Record<string, unknown>): Promise<number> =>
    numberOf(
      (
        await knex('stock_ledger_entries')
          .where({ item_code: itemCode, is_cancelled: false, ...where })
          .andWhere('valuation_rate', '>', 0)
          .orderBy('posting_datetime', 'desc')
          .orderBy('seq', 'desc')
          .first('valuation_rate')
      )?.valuation_rate,
    );
  return (
    (await lastIn({ warehouse })) ||
    (await lastIn({})) ||
    ownRate ||
    ((await lastBaseRate(tx, itemCode)) ?? 0)
  );
}

const unitKey = (row: Row): string =>
  `${text(row.itemCode) ?? ''}|${text(row.uom) ?? ''}`;

/**
 * The unit and factor a row is written in. The factor is captured when the row is first saved: the same item in the same unit keeps it
 * (`kept`, the rows as stored), and a receipt of a transfer in transit takes both from the row it receives.
 */
async function lineUnits(
  tx: DatabaseConnection,
  rows: readonly Row[],
  kept: readonly Row[],
): Promise<{
  readonly kept: ReadonlyMap<string, number>;
  readonly sources: ReadonlyMap<string, Row>;
}> {
  const factors = new Map<string, number>();
  for (const row of kept)
    if (numberOf(row.conversionFactor) > 0)
      factors.set(unitKey(row), numberOf(row.conversionFactor));
  const ids = rows
    .map((row) => text(row.steDetail))
    .filter((id): id is string => !!id);
  const sources = ids.length
    ? await tx.query
        .selectFrom(STOCK_ENTRY_ITEMS_COLLECTION)
        .selectAll()
        .where('id', 'in', ids)
        .execute<Row>()
    : [];
  return {
    kept: factors,
    sources: new Map(sources.map((row) => [String(row.id), row])),
  };
}

/**
 * What a save fills in (stock_entry.py `validate`, 343 to 406, in the order of k2-chung-tu.md 2.1): the purpose of the type, the warehouses of
 * the rows, the item's name, unit and group, the rates, the shares of the additional costs, the totals and the account facing the stock.
 * `rows` is the entry as the write holds it; it is changed in place.
 */
export async function deriveEntry(
  tx: DatabaseConnection,
  header: Row,
  items: Row[],
  costs: Row[],
  options: { readonly refreshLines: boolean; readonly kept?: readonly Row[] },
): Promise<void> {
  const context = await readStockContext(tx);
  const type = await readType(tx, text(header.stockEntryType));
  const purpose = type.purpose;
  const outgoing = text(header.outgoingStockEntry);
  header.purpose = purpose;
  const wasTwoStep = flag(header.addToTransit);
  header.addToTransit =
    purpose === 'materialTransfer' && !outgoing && type.addToTransit;
  if (flag(header.setPostingTime)) {
    header.postingDate = text(header.postingDate) ?? companyToday();
    header.postingTime = timeText(header.postingTime);
  } else {
    header.postingDate = companyToday();
    header.postingTime = timeNow();
  }
  if (!options.refreshLines) return;

  const places = context.precision.money;
  const itemInfo = await readItems(
    tx,
    items.map((row) => String(text(row.itemCode) ?? '')).filter(Boolean),
  );
  const fromWarehouse = text(header.fromWarehouse);
  const toWarehouse = text(header.toWarehouse);
  const warehouses = await readWarehouses(
    tx,
    [
      fromWarehouse,
      toWarehouse,
      ...items.flatMap((row) => [text(row.sWarehouse), text(row.tWarehouse)]),
    ].filter((id): id is string => !!id),
  );
  const opening = flag(header.isOpening);
  const transitDefault = (source: string | null): string | null =>
    (source ? warehouses.get(source)?.defaultInTransitWarehouse : null) ??
    context.company.defaultInTransitWarehouse;

  const units = await lineUnits(tx, items, options.kept ?? []);
  for (const [index, row] of items.entries()) {
    const code = text(row.itemCode);
    if (purpose === 'materialReceipt') {
      row.tWarehouse = text(row.tWarehouse) ?? toWarehouse;
      row.sWarehouse = null;
    } else if (purpose === 'materialIssue') {
      row.sWarehouse = text(row.sWarehouse) ?? fromWarehouse;
      row.tWarehouse = null;
    } else {
      row.sWarehouse = text(row.sWarehouse) ?? fromWarehouse;
      // A transfer in two steps goes to the transit warehouse; `toWarehouse` of the head stays the one it is bound for.
      row.tWarehouse =
        text(row.tWarehouse) ??
        (header.addToTransit === true
          ? transitDefault(text(row.sWarehouse))
          : toWarehouse);
      // The type of a saved draft was switched: its rows still name the warehouse of the other way of transferring.
      const target = text(row.tWarehouse) ?? '';
      if (header.addToTransit === true) {
        const road = transitDefault(text(row.sWarehouse));
        if (road && target && !isTransit(warehouses.get(target))) {
          const bound = text(header.toWarehouse);
          if (!bound || isTransit(warehouses.get(bound)))
            header.toWarehouse = target;
          row.tWarehouse = road;
        }
      } else if (
        wasTwoStep &&
        !outgoing &&
        toWarehouse &&
        isTransit(warehouses.get(target))
      )
        row.tWarehouse = toWarehouse;
    }
    const item = code ? itemInfo.get(code) : undefined;
    const source = units.sources.get(String(text(row.steDetail) ?? ''));
    // A receipt of goods on the road always takes them from where they are on the road.
    if (outgoing && source)
      row.sWarehouse = text(source.tWarehouse) ?? row.sWarehouse;
    let factor = 1;
    if (code && item) {
      row.itemName = item.name;
      row.stockUom = item.uom;
      row.itemGroup = item.itemGroupName ?? item.itemGroup;
      row.uom = text(source?.uom) ?? text(row.uom) ?? item.uom;
      const uom = text(row.uom);
      if (uom && uom !== item.uom)
        factor =
          numberOf(source?.conversionFactor) ||
          units.kept.get(unitKey(row)) ||
          (await factorOf(tx, code, uom, cell(STOCK_ENTRY_ITEMS, index, 'uom')))
            .factor;
    }
    row.conversionFactor = factor;
    const qty =
      row.qty === null || row.qty === undefined ? null : numberOf(row.qty);
    if (qty !== null && qty <= 0)
      throw stockError(
        'ACCOUNTING_STOCK_ENTRY_QTY',
        'The quantity must be more than zero.',
        cell(STOCK_ENTRY_ITEMS, index, 'qty'),
      );
    const uom = text(row.uom);
    const stockUom = text(row.stockUom);
    row.transferQty =
      qty !== null && uom && stockUom
        ? await toStock(
            tx,
            qty,
            factor,
            { uom, stockUom },
            cell(STOCK_ENTRY_ITEMS, index, 'qty'),
          )
        : qty;
    row.transferredQty = row.transferredQty ?? 0;
    row.costCenter = text(row.costCenter) ?? text(header.costCenter);
  }

  // Additional costs go on a receipt only (k2-chung-tu.md 2.2 gives them to the receiving rows).
  const costTotal = roundTo(
    costs.reduce((all, row) => all + numberOf(row.amount), 0),
    places,
  );
  if (costs.length && purpose !== 'materialReceipt')
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_COSTS',
      'Additional costs go on a receipt only.',
      cell(STOCK_ENTRY_COSTS, 0, 'amount'),
    );
  costs.forEach((row) => {
    row.baseAmount = roundTo(numberOf(row.amount), places);
  });

  // The rates and the amounts of the rows.
  // Rates are per stock unit, so money is always the stock quantity times the rate.
  for (const row of items) {
    const qty = numberOf(row.transferQty);
    const code = text(row.itemCode);
    const source = text(row.sWarehouse);
    if (source && code) {
      // An issue or the issuing leg of a transfer is valued by the ledger; the person sees an estimate and cannot change it.
      // A batch is valued at its own cost (K1c); the rate is rounded like a typed one so the stored value always saves again.
      const lot = text(row.batchNo);
      const lotBin = lot
        ? await (
            await tx.client<Knex>()
          )('stock_batch_bins')
            .where({ item_code: code, warehouse: source, batch_no: lot })
            .first('valuation_rate')
        : undefined;
      row.basicRate = roundTo(
        numberOf(lotBin?.valuation_rate) > 0
          ? numberOf(lotBin?.valuation_rate)
          : await estimatedRate(
              tx,
              code,
              source,
              itemInfo.get(code)?.valuationRate ?? 0,
            ),
        places + 3,
      );
    } else {
      const target = text(row.tWarehouse);
      let rate = numberOf(row.basicRate);
      if (
        !(rate > 0) &&
        purpose === 'materialReceipt' &&
        !flag(row.allowZeroValuationRate) &&
        code &&
        target
      )
        rate = await receiptRate(
          tx,
          code,
          target,
          numberOf(itemInfo.get(code)?.valuationRate),
        );
      row.basicRate = roundTo(rate, places + 3);
    }
    row.basicAmount = roundTo(qty * numberOf(row.basicRate), places);
    row.additionalCost = 0;
  }
  if (purpose === 'materialReceipt' && costTotal) {
    const receiving = items.filter((row) => enters(row) && !leaves(row));
    const shares = distributeCosts(
      receiving.map((row) => numberOf(row.basicAmount)),
      costTotal,
      places,
    );
    receiving.forEach((row, at) => {
      row.additionalCost = shares[at];
    });
  }
  for (const row of items) {
    const qty = numberOf(row.transferQty);
    row.amount = roundTo(
      numberOf(row.basicAmount) + numberOf(row.additionalCost),
      places,
    );
    row.valuationRate = qty
      ? roundTo(numberOf(row.amount) / qty, places + 3)
      : 0;
  }

  // The account facing the stock account of a row that only enters or only leaves stock (k2-chung-tu.md 3).
  const fallbackAccount =
    type.expenseAccount ?? context.company.stockAdjustmentAccount;
  for (const [index, row] of items.entries()) {
    const single = enters(row) !== leaves(row);
    // A company that counts at the end of the period still enters the receipt of a purchase, so its account facing 611 is needed too (K1c).
    if (single && (context.company.perpetual || purpose === 'materialReceipt'))
      row.expenseAccount = text(row.expenseAccount) ?? fallbackAccount;
    else if (!single) row.expenseAccount = null;
    const account = text(row.expenseAccount);
    if (account)
      await assertCounterAccount(tx, account, {
        opening,
        field: cell(STOCK_ENTRY_ITEMS, index, 'expenseAccount'),
      });
  }
  for (const [index, row] of costs.entries()) {
    const account = text(row.expenseAccount);
    if (account)
      await assertCounterAccount(tx, account, {
        opening: false,
        field: cell(STOCK_ENTRY_COSTS, index, 'expenseAccount'),
      });
  }

  let incoming = 0;
  let leaving = 0;
  let total = 0;
  for (const row of items) {
    if (enters(row)) incoming += numberOf(row.amount);
    if (leaves(row)) leaving += numberOf(row.amount);
    total += numberOf(row.amount);
  }
  header.totalIncomingValue = roundTo(incoming, places);
  header.totalOutgoingValue = roundTo(leaving, places);
  header.valueDifference = roundTo(incoming - leaving, places);
  header.totalAdditionalCosts = costTotal;
  header.totalAmount = roundTo(total, places);
}

/**
 * The checks that wait for the approval, run again at the step (stock_entry.py `validate_warehouse`, `validate_item`, se_material_transfer.py): the
 * warehouses suit the purpose, the transit warehouse is one, the items are kept in stock, the rate of a receipt is there, and a receipt of
 * a transfer in transit takes no more than what is left. Throws the first that fails, naming its cell.
 */
export async function assertEntryPostable(
  tx: DatabaseConnection,
  header: Row,
  items: readonly Row[],
): Promise<void> {
  const context = await readStockContext(tx);
  const purpose = asPurpose(header.purpose);
  if (!purpose)
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_TYPE',
      'The type of entry is required.',
      'stockEntryType',
    );
  if (!items.length)
    throw stockError(
      'ACCOUNTING_STOCK_EMPTY',
      'A stock entry has no rows.',
      'lines',
    );
  const knex = await tx.client<Knex>();
  const setting = await knex('stock_settings')
    .where('id', 'main')
    .first('validate_material_transfer_warehouses');
  const validateTransfer = setting
    ? flag(setting.validate_material_transfer_warehouses)
    : true;
  const warehouses = await readWarehouses(
    tx,
    items
      .flatMap((row) => [text(row.sWarehouse), text(row.tWarehouse)])
      .filter((id): id is string => !!id),
  );
  const outgoing = text(header.outgoingStockEntry);
  const inTransit = flag(header.addToTransit);
  for (const [index, row] of items.entries()) {
    const at = (field: string) => cell(STOCK_ENTRY_ITEMS, index, field);
    const source = text(row.sWarehouse);
    const target = text(row.tWarehouse);
    if (!text(row.itemCode))
      throw stockError(
        'ACCOUNTING_STOCK_UNKNOWN_ITEM',
        'The item is required.',
        at('itemCode'),
      );
    if (!(numberOf(row.qty) > 0))
      throw stockError(
        'ACCOUNTING_STOCK_ENTRY_QTY',
        'The quantity must be more than zero.',
        at('qty'),
      );
    const wrong =
      (purpose === 'materialReceipt' && (!target || source)) ||
      (purpose === 'materialIssue' && (!source || target)) ||
      (purpose === 'materialTransfer' && (!source || !target));
    if (wrong)
      throw stockError(
        'ACCOUNTING_STOCK_ENTRY_WAREHOUSE',
        'The warehouses of the row do not suit the purpose of the entry.',
        at(purpose === 'materialIssue' ? 'sWarehouse' : 'tWarehouse'),
      );
    if (purpose === 'materialTransfer') {
      if (validateTransfer && source === target)
        throw stockError(
          'ACCOUNTING_STOCK_ENTRY_SAME_WAREHOUSE',
          'The source and the target warehouse of a transfer are the same.',
          at('tWarehouse'),
        );
      if (inTransit && !isTransit(warehouses.get(String(target))))
        throw stockError(
          'ACCOUNTING_STOCK_ENTRY_TRANSIT',
          'A transfer in two steps goes to a warehouse of type transit.',
          at('tWarehouse'),
        );
      if (outgoing && !isTransit(warehouses.get(String(source))))
        throw stockError(
          'ACCOUNTING_STOCK_ENTRY_TRANSIT',
          'The receipt of a transfer in transit comes out of a warehouse of type transit.',
          at('sWarehouse'),
        );
    }
    if (
      purpose === 'materialReceipt' &&
      !flag(row.allowZeroValuationRate) &&
      !(numberOf(row.basicRate) > 0)
    )
      throw stockError(
        'ACCOUNTING_STOCK_RECEIPT_PRICE',
        `${text(row.itemName) ?? 'An item'} has no price yet: someone who sees the cost price must enter it before this receipt is confirmed.`,
        at('basicRate'),
        { item: text(row.itemName) ?? '' },
      );
  }
  if (outgoing) await assertReceiptOf(tx, outgoing, header, items);
  void context;
}

/** The receipt names an approved entry in transit, rows that are the entry's rows, and no more than is left of each. */
async function assertReceiptOf(
  tx: DatabaseConnection,
  outgoingId: string,
  header: Row,
  items: readonly Row[],
): Promise<void> {
  await lockEntries(tx, [docKey(STOCK_ENTRY, outgoingId)]);
  const source = await tx.query
    .selectFrom(STOCK_ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', outgoingId)
    .executeTakeFirst<Row>();
  const fail = (message: string, field = 'outgoingStockEntry') =>
    stockError('ACCOUNTING_STOCK_ENTRY_RECEIPT', message, field);
  if (!source || source.status !== 'approved' || !flag(source.addToTransit))
    throw fail(
      'The entry to receive must be an approved transfer in two steps.',
    );
  if (flag(header.addToTransit))
    throw fail('A receipt is not itself a transfer in two steps.');
  const lines = await storedRows(tx, STOCK_ENTRY_ITEMS_COLLECTION, outgoingId);
  const byId = new Map(lines.map((line) => [String(line.id), line]));
  const wanted = new Map<string, number>();
  for (const [index, row] of items.entries()) {
    const line = byId.get(String(text(row.steDetail) ?? ''));
    const field = cell(STOCK_ENTRY_ITEMS, index, 'steDetail');
    if (!line || text(row.againstStockEntry) !== outgoingId)
      throw fail('The row does not belong to the entry being received.', field);
    if (
      text(line.itemCode) !== text(row.itemCode) ||
      text(line.tWarehouse) !== text(row.sWarehouse)
    )
      throw fail(
        'The row does not match the row of the entry being received.',
        field,
      );
    // What is left is counted in the unit of the row being received.
    if (text(line.uom) !== text(row.uom))
      throw fail(
        'The row is not in the unit of the row being received.',
        field,
      );
    wanted.set(
      String(line.id),
      (wanted.get(String(line.id)) ?? 0) + numberOf(row.qty),
    );
  }
  for (const [id, qty] of wanted) {
    const line = byId.get(id);
    if (!line) continue;
    const left = roundTo(numberOf(line.qty) - numberOf(line.transferredQty), 9);
    if (qty > left + 1e-9)
      throw fail(
        `Only ${left} of ${String(line.itemName ?? line.itemCode)} is left to receive.`,
        'items',
      );
  }
}

/** The rules of the entry, for `DocumentService.useRules`. */
export function stockEntryRules(
  connection: () => DatabaseConnection,
  requestsFollow?: (context: DocumentRuleContext, id: string) => Promise<void>,
): DocumentRules {
  return {
    // The series of the number (PNK, PXK, PCK) follows the purpose of the type, which the number is planned before the rules derive.
    forNumbering: async (values) => ({
      purpose: (await readType(connection(), text(values.stockEntryType)))
        .purpose,
    }),
    beforeCreate: async (context, values) => {
      // The system's, never the client's.
      values.perTransferred = null;
      values.transitStatus = null;
      // The purpose picks the series of the number (PNK, PXK, PCK), which is given before the lines are read.
      values.purpose = (
        await readType(context.tx, text(values.stockEntryType))
      ).purpose;
    },
    beforeUpdate: async (context, { before, values }) => {
      delete values.perTransferred;
      delete values.transitStatus;
      if (values.stockEntryType !== undefined)
        values.purpose = (
          await readType(
            context.tx,
            text(values.stockEntryType ?? before.stockEntryType),
          )
        ).purpose;
    },
    lines: async (context, change) => {
      const merged: Row = { ...(change.before ?? {}), ...change.values };
      const items = change.lines?.[STOCK_ENTRY_ITEMS];
      const costs = change.lines?.[STOCK_ENTRY_COSTS];
      // Switching the type alone moves goods between the two ways of transferring, so the stored rows are worked out again.
      const switched =
        !!change.id &&
        !items &&
        change.values.stockEntryType !== undefined &&
        change.values.stockEntryType !== change.before?.stockEntryType;
      const refresh = !!(items || costs) || !change.id || switched;
      const itemRows =
        items ??
        (refresh && change.id
          ? await storedRows(
              context.tx,
              STOCK_ENTRY_ITEMS_COLLECTION,
              change.id,
            )
          : []);
      const costRows =
        costs ??
        (refresh && change.id
          ? await storedRows(
              context.tx,
              STOCK_ENTRY_COSTS_COLLECTION,
              change.id,
            )
          : []);
      const kept =
        refresh && change.id
          ? await storedRows(
              context.tx,
              STOCK_ENTRY_ITEMS_COLLECTION,
              change.id,
            )
          : [];
      await deriveEntry(context.tx, merged, itemRows, costRows, {
        refreshLines: refresh,
        kept,
      });
      if (switched)
        change.replaceLines(
          STOCK_ENTRY_ITEMS,
          itemRows.map((row) => {
            const values = { ...row };
            delete values.id;
            delete values.documentId;
            delete values.sort;
            return values;
          }),
        );
      // A receipt never serves a request, so a line naming one there is refused.
      if (refresh)
        await assertLinkedLines(
          context.tx,
          itemRows,
          merged.purpose === 'materialTransfer'
            ? 'transfer'
            : merged.purpose === 'materialIssue'
              ? 'issue'
              : 'purchase',
        );
      for (const name of [
        'purpose',
        'addToTransit',
        'toWarehouse',
        'postingDate',
        'postingTime',
        'totalIncomingValue',
        'totalOutgoingValue',
        'valueDifference',
        'totalAdditionalCosts',
        'totalAmount',
      ])
        if (name in merged) change.values[name] = merged[name];
      void items;
    },
    afterCreate: async ({ tx }, { id }) => {
      await dropUnlinkedEntry(tx, id);
    },
    // A saved draft takes lines from a request too: the chain follows what the lines name.
    afterUpdate: async (context, { id }) => {
      await requestsFollow?.(context, id);
    },
    beforeRemove: () => Promise.resolve(),
  };
}

/** The entry as the ledger takes it. Refreshes the posting date and time of an entry that does not fix them (`validate_posting_time`). */
/**
 * A receipt line of a batch item that names no batch: the batch is numbered by the numbering page (type `batch`) while Thiết lập kho lets
 * the system make lots. Null for an item not kept by batch, or when lots must be named.
 */
export async function nameNewBatch(
  tx: DatabaseConnection,
  itemCode: string,
): Promise<string | null> {
  const knex = await tx.client<Knex>();
  const item = await knex('items')
    .where({ id: itemCode })
    .first('has_batch_no');
  if (!(
    item &&
    (item.has_batch_no === true ||
      item.has_batch_no === 1 ||
      item.has_batch_no === '1')
  ))
    return null;
  // Thiết lập kho, "Tự tạo lô mới khi nhập" (cong-tac.html): off, the line must name its batch. On, the number comes from the numbering
  // page (type `batch`, pattern LO by default), past a name the item already holds by hand.
  const settings = await readLotSettings(knex);
  if (!settings.autoCreateBatch && !(await isShortEntry(tx))) return null;
  return issueLotNumber(
    tx,
    'batch',
    itemCode,
    async (name) =>
      (await knex('batches')
        .where({ item_code: itemCode, name })
        .first('id')) !== undefined,
  );
}

export async function entryVoucher(
  tx: DatabaseConnection,
  id: string,
  options: { readonly refresh?: boolean } = {},
): Promise<StockVoucher> {
  const header = await tx.query
    .selectFrom(STOCK_ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw stockError(
      'ACCOUNTING_STOCK_EMPTY',
      'The stock entry does not exist.',
      'id',
    );
  const items = await storedRows(tx, STOCK_ENTRY_ITEMS_COLLECTION, id);
  await assertEntryPostable(tx, header, items);
  let postingDate = String(header.postingDate).slice(0, 10);
  let postingTime = timeText(header.postingTime);
  if (options.refresh !== false && !flag(header.setPostingTime)) {
    postingDate = companyToday();
    postingTime = timeNow();
    await tx.query
      .updateTable(STOCK_ENTRY_COLLECTION)
      .set({ postingDate, postingTime })
      .where('id', '=', id)
      .execute();
  }
  const purpose = asPurpose(header.purpose);
  // K57b: a batch past its expiry date may be moved and thrown away, not used (stock_entry `Material Issue`/`Material Transfer`; the
  // owner's rule 18/12/2026): an issue of the type that disposes of goods and every transfer let it through, any other issue does not.
  const typeRow = await tx.query
    .selectFrom('stockEntryTypes')
    .select(['isDisposal'])
    .where('id', '=', String(header.stockEntryType))
    .executeTakeFirst<Row>();
  const expired: 'allow' | 'block' =
    purpose === 'materialTransfer' ||
    (purpose === 'materialIssue' && flag(typeRow?.isDisposal))
      ? 'allow'
      : 'block';
  const entries: StockEntryDraft[] = [];
  for (const row of items) {
    const qty = numberOf(row.transferQty) || numberOf(row.qty);
    const serialNos = parseSerials(row.serialNo);
    const manufacturingDate = dateText(row.manufacturingDate);
    const expiryDate = dateText(row.expiryDate);
    const detail = String(row.id);
    const project = text(row.project) ?? text(header.project);
    let batchNo = text(row.batchNo);
    if (!batchNo && purpose === 'materialReceipt') {
      batchNo = await nameNewBatch(tx, String(row.itemCode));
      // The line keeps the number the batch was given, so the page and the ledger say the same.
      if (batchNo) {
        row.batchNo = batchNo;
        await tx.query
          .updateTable(STOCK_ENTRY_ITEMS_COLLECTION)
          .set({ batchNo })
          .where('id', '=', detail)
          .execute();
      }
    }
    if (purpose === 'materialReceipt')
      entries.push({
        itemCode: String(row.itemCode),
        warehouse: String(row.tWarehouse),
        actualQty: qty,
        // Unrounded, so the stock value of the row is its amount to the last digit.
        incomingRate: numberOf(row.amount) / qty || numberOf(row.valuationRate),
        voucherDetailNo: detail,
        project,
        batchNo,
        manufacturingDate,
        expiryDate,
        serialNos,
      });
    else if (purpose === 'materialIssue')
      entries.push({
        itemCode: String(row.itemCode),
        warehouse: String(row.sWarehouse),
        actualQty: -qty,
        voucherDetailNo: detail,
        project,
        batchNo,
        serialNos,
      });
    else {
      const issueAt = entries.length;
      entries.push({
        itemCode: String(row.itemCode),
        warehouse: String(row.sWarehouse),
        actualQty: -qty,
        voucherDetailNo: detail,
        project,
        batchNo,
        serialNos,
      });
      entries.push({
        itemCode: String(row.itemCode),
        warehouse: String(row.tWarehouse),
        actualQty: qty,
        incomingRateFromIndex: issueAt,
        voucherDetailNo: detail,
        project,
        batchNo,
      });
    }
  }
  return {
    voucherType: STOCK_ENTRY,
    voucherId: id,
    voucherNumber: text(header.number),
    postingDate,
    postingTime,
    entries,
    allowZeroRate: items.some((row) => flag(row.allowZeroValuationRate)),
    expired,
    serialLineTable: STOCK_ENTRY_ITEMS_COLLECTION,
  };
}

interface EntryLines {
  readonly header: Row;
  readonly items: Map<string, Row>;
  readonly costs: Row[];
}
const cache = new WeakMap<object, Map<string, Promise<EntryLines>>>();

async function entryLines(
  tx: DatabaseConnection,
  id: string,
): Promise<EntryLines> {
  let per = cache.get(tx);
  if (!per) {
    per = new Map();
    cache.set(tx, per);
  }
  let found = per.get(id);
  if (!found) {
    found = (async () => {
      const header = (await tx.query
        .selectFrom(STOCK_ENTRY_COLLECTION)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Row>()) as Row;
      const items = await storedRows(tx, STOCK_ENTRY_ITEMS_COLLECTION, id);
      const costs = await storedRows(tx, STOCK_ENTRY_COSTS_COLLECTION, id);
      return {
        header,
        items: new Map(items.map((row) => [String(row.id), row])),
        costs,
      };
    })();
    per.set(id, found);
  }
  return found;
}

/**
 * The account facing the stock account of a ledger row of an entry (k1-loi.md 5). A receipt or an issue: the account of its row. A
 * transfer: the leaving row faces the stock account of the target warehouse, the receiving row is skipped (it faces its own account),
 * so a transfer between two accounts of stock is one entry and a transfer inside one account has none (the mock: "không sinh bút toán
 * vì mọi kho cùng tài khoản 156").
 */
export function stockEntryComposer(): StockGlComposer {
  return {
    async counterAccount(tx, voucher, row: SleRow) {
      const lines = await entryLines(tx, voucher.id);
      const line = lines.items.get(String(row.voucherDetailNo));
      if (!line) return null;
      const purpose = asPurpose(lines.header.purpose);
      if (purpose !== 'materialTransfer') return text(line.expenseAccount);
      const context = await readStockContext(tx);
      const accounts = new InventoryAccounts(await tx.client<Knex>(), context);
      const own = text(line.tWarehouse);
      if (!own) return null;
      // The receiving leg answers its own account, which the composer's caller then skips.
      return accounts.of(String(line.itemCode), own);
    },
    async costCenter(tx, voucher, row) {
      const lines = await entryLines(tx, voucher.id);
      const line = lines.items.get(String(row.voucherDetailNo));
      return text(line?.costCenter) ?? text(lines.header.costCenter) ?? null;
    },
    /** A receipt with additional costs: the basic part faces the row's account, every cost its own (k2-chung-tu.md 2.2, 5). */
    async counterParts(tx, voucher, row, amount) {
      const lines = await entryLines(tx, voucher.id);
      if (
        asPurpose(lines.header.purpose) !== 'materialReceipt' ||
        row.actualQty <= 0
      )
        return null;
      const line = lines.items.get(String(row.voucherDetailNo));
      const extra = numberOf(line?.additionalCost);
      if (!line || !extra || !lines.costs.length) return null;
      const context = await readStockContext(tx);
      const places = context.precision.money;
      const total = lines.costs.reduce(
        (all, cost) => all + numberOf(cost.amount),
        0,
      );
      const basic = roundTo(Math.max(0, amount - extra), places);
      const parts: {
        account: string;
        amount: number;
        costCenter: string | null;
      }[] = [];
      const base =
        text(line.expenseAccount) ?? context.company.stockAdjustmentAccount;
      if (basic > 0 && base)
        parts.push({
          account: base,
          amount: basic,
          costCenter: text(line.costCenter) ?? text(lines.header.costCenter),
        });
      let given = basic;
      lines.costs.forEach((cost, at) => {
        const account = text(cost.expenseAccount);
        if (!account || !total) return;
        const last = at === lines.costs.length - 1;
        const share = last
          ? roundTo(amount - given, places)
          : roundTo((extra * numberOf(cost.amount)) / total, places);
        if (share > 0) {
          parts.push({
            account,
            amount: share,
            costCenter: text(cost.costCenter) ?? text(lines.header.costCenter),
          });
          given = roundTo(given + share, places);
        }
      });
      if (!parts.length || roundTo(given, places) !== roundTo(amount, places))
        return null;
      return parts;
    },
  };
}

/**
 * What the approval writes back to the entry (stock_entry.py `update_stock_ledger` and the figures the screen shows): the rate, the value
 * and the quantity at the source of each row from the ledger's own rows, the totals, and the progress of the entry it receives.
 */
export async function afterEntryStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const knex = await tx.client<Knex>();
  const header = await tx.query
    .selectFrom(STOCK_ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!header) return;
  const items = await storedRows(tx, STOCK_ENTRY_ITEMS_COLLECTION, step.id);
  if (!step.cancelling) {
    const context = await readStockContext(tx);
    const places = context.precision.money;
    const rows = await knex('stock_ledger_entries')
      .where({
        voucher_type: STOCK_ENTRY,
        voucher_no: step.id,
        is_cancelled: false,
      })
      .select(
        'voucher_detail_no',
        'actual_qty',
        'stock_value_difference',
        'qty_after_transaction',
        'valuation_rate',
      );
    let incoming = 0;
    let outgoing = 0;
    let total = 0;
    for (const item of items) {
      const mine = rows.filter((row) => row.voucher_detail_no === item.id);
      const left = mine.find((row) => numberOf(row.actual_qty) < 0);
      const entered = mine.find((row) => numberOf(row.actual_qty) > 0);
      const qty = numberOf(item.transferQty) || numberOf(item.qty);
      const set: Row = {};
      if (left) {
        const value = Math.abs(numberOf(left.stock_value_difference));
        set.basicRate = qty ? roundTo(value / qty, places + 3) : 0;
        set.basicAmount = roundTo(value, places);
        set.amount = roundTo(value, places);
        set.valuationRate = set.basicRate;
        set.actualQty = roundTo(numberOf(left.qty_after_transaction) + qty, 9);
      }
      const amount = numberOf(set.amount ?? item.amount);
      if (entered) incoming += numberOf(entered.stock_value_difference);
      if (left) outgoing += Math.abs(numberOf(left.stock_value_difference));
      total += amount;
      if (Object.keys(set).length)
        await tx.query
          .updateTable(STOCK_ENTRY_ITEMS_COLLECTION)
          .set(set)
          .where('id', '=', item.id)
          .execute();
    }
    await tx.query
      .updateTable(STOCK_ENTRY_COLLECTION)
      .set({
        totalIncomingValue: roundTo(incoming, places),
        totalOutgoingValue: roundTo(outgoing, places),
        valueDifference: roundTo(incoming - outgoing, places),
        totalAmount: roundTo(total, places),
        ...(flag(header.addToTransit)
          ? { perTransferred: 0, transitStatus: 'inTransit' }
          : {}),
      })
      .where('id', '=', step.id)
      .execute();
  }
  const outgoingId = text(header.outgoingStockEntry);
  if (outgoingId)
    await refreshProgress(tx, outgoingId, items, step.cancelling ? -1 : 1);
}

/** `update_transferred_qty`: the received quantity of the lines of the entry in transit, its `perTransferred` and its status. */
async function refreshProgress(
  tx: DatabaseConnection,
  outgoingId: string,
  receiptRows: readonly Row[],
  sign: 1 | -1,
): Promise<void> {
  await lockEntries(tx, [docKey(STOCK_ENTRY, outgoingId)]);
  const lines = await storedRows(tx, STOCK_ENTRY_ITEMS_COLLECTION, outgoingId);
  const byId = new Map(lines.map((line) => [String(line.id), line]));
  for (const row of receiptRows) {
    const line = byId.get(String(text(row.steDetail) ?? ''));
    if (!line) continue;
    const next = Math.max(
      0,
      roundTo(numberOf(line.transferredQty) + sign * numberOf(row.qty), 9),
    );
    line.transferredQty = next;
    await tx.query
      .updateTable(STOCK_ENTRY_ITEMS_COLLECTION)
      .set({ transferredQty: next })
      .where('id', '=', line.id)
      .execute();
  }
  const wanted = lines.reduce((all, line) => all + numberOf(line.qty), 0);
  const got = lines.reduce(
    (all, line) => all + numberOf(line.transferredQty),
    0,
  );
  const percent = wanted ? Math.min(100, roundTo((got / wanted) * 100, 2)) : 0;
  const status =
    got <= 0
      ? 'inTransit'
      : got + 1e-9 >= wanted
        ? 'received'
        : 'partlyReceived';
  await tx.query
    .updateTable(STOCK_ENTRY_COLLECTION)
    .set({ perTransferred: percent, transitStatus: status })
    .where('id', '=', outgoingId)
    .execute();
}

/** Cancelling an entry in transit is refused while a receipt of it is in force (stock_entry.py `on_cancel`, k2-chung-tu.md 2.3). */
export async function assertNoReceipts(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const found = await tx.query
    .selectFrom(STOCK_ENTRY_COLLECTION)
    .select(['id', 'number'])
    .where('outgoingStockEntry', '=', id)
    .where('status', 'in', ['review', 'approved'])
    .executeTakeFirst<Row>();
  if (found)
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_HAS_RECEIPTS',
      `The receipt ${String(found.number ?? found.id)} of this entry is still in force: cancel it first.`,
      'id',
      { receipt: found.id },
    );
}
