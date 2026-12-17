import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { ADVANCE_TABLE, PLE_TABLE } from '../accounting/ledger-sql.js';
import type { PostingService } from '../accounting/posting.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { factorOf, priceOf, toStock } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { nameNewBatch } from '../stock/entry.js';
import { buildStockGl, type StockGlComposer } from '../stock/gl.js';
import type { StockVoucher } from '../stock/ledger.js';
import {
  afterArrival,
  arrivalParts,
  arrivalTaxLines,
  fillArrival,
  settleArrival,
} from './arrival.js';
import { accountByNumber } from './invoice-goods.js';
import { computeMoney, lineMoney, templateTaxes } from './money.js';
import { storedOrderLines } from './order.js';
import {
  assertSupplierUsable,
  currencyOf,
  lastBaseRate,
  lineField,
  readItems,
  readSupplier,
  refuse,
  today,
  type PurchasingDeps,
  type Row,
} from './shared.js';

/**
 * The rules of the goods receipt (docs/design/mua-hang-fields/dot-1-don-va-nhan.md, mục 4 và 5, and the coordinator's
 * decisions there: rejected goods and surplus kept for the supplier never enter the stock ledger).
 *
 * A line holds `qty`, what was accepted; `surplusQty` is the part of it beyond what the order still waits for, and
 * `surplusHandling` says what is done with it. What counts against the order, is paid and enters the stock is `qty`
 * less a surplus that is held for the supplier; a surplus of unknown cause enters the stock and is owed to nobody.
 */

const EPSILON = 1e-9;
const QTY_PLACES = 9;

/** What the person holds, read before the write transaction. */
export interface ReceiptCallerRights {
  readonly overrideRate: boolean;
  readonly overReceipt: boolean;
}

export async function receiptRights(
  connection: DatabaseConnection,
  deps: PurchasingDeps,
  userId: string,
): Promise<ReceiptCallerRights> {
  const settings = await readSettingsGroup(connection, 'buying');
  const holds = async (role: unknown): Promise<boolean> => {
    const key = text(role);
    return key ? deps.holdsRole(userId, key) : false;
  };
  return {
    overrideRate: await holds(settings.overrideRateRole),
    overReceipt: await holds(settings.overReceiptRole),
  };
}

export const surplusKeptOut = (row: Row): number =>
  row.surplusHandling === 'hold' || row.surplusHandling === 'unknown'
    ? numberOf(row.surplusQty)
    : 0;

/** What counts against the order and is owed to the supplier, in the line's unit. */
export const countedQty = (row: Row): number =>
  roundTo(numberOf(row.qty) - surplusKeptOut(row), QTY_PLACES);

/** What enters the stock, in the line's unit: everything accepted but a surplus held for the supplier. */
export const ledgerQty = (row: Row): number =>
  roundTo(
    numberOf(row.qty) -
      (row.surplusHandling === 'hold' ? numberOf(row.surplusQty) : 0),
    QTY_PLACES,
  );

interface OrderRef {
  readonly order: Row;
  readonly line: Row;
}

async function readOrderLines(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<Map<string, OrderRef>> {
  const ids = rows.flatMap((row) => text(row.purchaseOrderItem) ?? []);
  const found = new Map<string, OrderRef>();
  if (!ids.length) return found;
  const lines = await tx.query
    .selectFrom('purchaseOrderItems')
    .selectAll()
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  if (!lines.length) return found;
  const orders = await tx.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .where('id', 'in', [...new Set(lines.map((row) => String(row.documentId)))])
    .execute<Row>();
  const byId = new Map(orders.map((row) => [String(row.id), row]));
  for (const line of lines) {
    const order = byId.get(String(line.documentId));
    if (order) found.set(String(line.id), { order, line });
  }
  return found;
}

const itemName = (row: Row): string => text(row.itemName) ?? '';

/** Fills and checks the lines of a receipt and works out their money. Returns the header values it fills. */
async function buildReceipt(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  rights: ReceiptCallerRights,
  header: Row,
  rows: Row[],
): Promise<Row> {
  // Rows of an invoice whose goods had not arrived take its supplier, price and rate.
  const fromInvoice = await fillArrival(tx, header, rows);
  const out: Row = { ...fromInvoice };
  const refs = await readOrderLines(tx, rows);
  const first = [...refs.values()][0]?.order;
  const supplierId = text(header.supplier) ?? text(first?.supplier);
  if (!supplierId)
    throw new DocumentError(
      'INVALID_VALUE',
      'Choose the supplier.',
      'supplier',
    );
  const supplier = await readSupplier(tx, supplierId);
  assertSupplierUsable(supplier);
  out.supplier = supplierId;
  out.supplierName = supplier.name;
  const settings = await readSettingsGroup(tx, 'buying');
  const postingDate = dateText(header.postingDate) ?? today();
  out.postingDate = postingDate;
  const money = await currencyOf(tx, {
    currency: header.currency,
    conversionRate: header.conversionRate,
    fallback: text(first?.currency) ?? supplier.currency,
    date: postingDate,
  });
  out.currency = money.currency;
  out.conversionRate = money.conversionRate;
  out.partyAccountCurrency = money.currency;
  const priceList =
    text(header.buyingPriceList) ??
    text(first?.buyingPriceList) ??
    supplier.priceList ??
    text(settings.buyingPriceList);
  out.buyingPriceList = priceList;

  if (!rows.length)
    refuse(
      'PURCHASING_PR_EMPTY',
      'Every line needs what was received or what was rejected.',
      'lines',
    );
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  const closed = await deps.closed(tx);
  const allowance = numberOf(settings.overReceiptAllowance);
  // What earlier lines of this receipt already take of an order line, in the order's unit.
  const taken = new Map<string, number>();
  const orderRates = new Map<number, { rate: number; netRate: number }>();

  for (const [index, row] of rows.entries()) {
    const item = items.get(text(row.itemCode) ?? '');
    if (!item)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: choose the item.`,
        lineField(index, 'itemCode'),
      );
    if (!item.isStockItem)
      throw new DocumentError(
        'INVALID_VALUE',
        `${item.name} is a service and is not received.`,
        lineField(index, 'itemCode'),
      );
    if (!item.isPurchaseItem)
      refuse(
        'PURCHASING_PO_ITEM_NOT_PURCHASE',
        `${item.name} is not marked as bought.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    const ref = refs.get(text(row.purchaseOrderItem) ?? '');
    if (text(row.purchaseOrderItem) && !ref)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the order line does not exist.`,
        lineField(index, 'itemCode'),
      );
    if (ref) {
      if (String(ref.line.itemCode) !== item.id)
        throw new DocumentError(
          'INVALID_VALUE',
          `Row ${index + 1}: the order line is of another item.`,
          lineField(index, 'itemCode'),
        );
      const number = text(ref.order.number) ?? '';
      if (String(ref.order.supplier) !== supplierId)
        refuse(
          'PURCHASING_PR_SUPPLIER_MISMATCH',
          `Order ${number} is of another supplier.`,
          'supplier',
          { number },
        );
      if (String(ref.order.currency) !== money.currency)
        refuse(
          'PURCHASING_PR_CURRENCY',
          'The currency must be the one of the order.',
          'currency',
          { number },
        );
      row.purchaseOrder = String(ref.order.id);
    } else if (
      settings.poRequired === true &&
      !closed.has('purchaseOrdering') &&
      !text(row.purchaseInvoiceItem)
    )
      refuse(
        'PURCHASING_PR_PO_REQUIRED',
        `${item.name}: make a purchase order first.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    row.itemName = text(row.itemName) ?? item.name;
    row.description = text(row.description) ?? item.description;
    row.itemGroup = item.itemGroup;
    const uom =
      text(row.uom) ?? text(ref?.line.uom) ?? item.purchaseUom ?? item.stockUom;
    row.uom = uom;
    let factor = numberOf(row.conversionFactor);
    if (!(factor > 0))
      factor = (await factorOf(tx, item.id, uom, lineField(index, 'uom')))
        .factor;
    row.conversionFactor = factor;
    row.stockUom = item.stockUom;
    const rejected = numberOf(row.rejectedQty);
    const documentQty = numberOf(row.documentQty);
    const qty =
      row.qty === null || row.qty === undefined
        ? Math.max(documentQty - rejected, 0)
        : numberOf(row.qty);
    row.qty = qty;
    row.rejectedQty = rejected;
    row.documentQty = documentQty || roundTo(qty + rejected, QTY_PLACES);
    if (qty < 0 || rejected < 0 || !(qty + rejected > 0))
      refuse(
        'PURCHASING_PR_EMPTY',
        'Every line needs what was received or what was rejected.',
        lineField(index, 'qty'),
        { item: item.name },
      );
    if (rejected > 0 && !text(row.rejectedReason))
      refuse(
        'PURCHASING_PR_REJECT_REASON',
        'Say why the goods are rejected.',
        lineField(index, 'rejectedReason'),
        { item: item.name },
      );

    // ---- the surplus beyond what the order still waits for ---------------------------------------------------
    let surplus = 0;
    const handling = text(row.surplusHandling);
    if (ref) {
      const orderFactor = numberOf(ref.line.conversionFactor) || 1;
      const lineId = String(ref.line.id);
      const ordered = numberOf(ref.line.qty);
      const remaining = Math.max(
        ordered - numberOf(ref.line.receivedQty) - (taken.get(lineId) ?? 0),
        0,
      );
      const remainingHere = roundTo(
        (remaining * orderFactor) / factor,
        QTY_PLACES,
      );
      const allowed =
        remainingHere + (((ordered * allowance) / 100) * orderFactor) / factor;
      if (handling && qty > allowed + EPSILON)
        surplus = roundTo(qty - remainingHere, QTY_PLACES);
    }
    row.surplusQty = surplus;
    row.surplusHandling = surplus > 0 ? handling : null;
    if (surplus > 0 && (handling === 'buy' || handling === 'unknown')) {
      if (!rights.overReceipt)
        refuse(
          'PURCHASING_PR_SURPLUS_ROLE',
          'Receiving more than the order into stock needs the role for it.',
          lineField(index, 'surplusHandling'),
          { item: item.name },
        );
      if (handling === 'unknown' && closed.has('accounting'))
        throw new DocumentError(
          'INVALID_VALUE',
          'This handling of a surplus is not available.',
          lineField(index, 'surplusHandling'),
        );
    }
    if (ref)
      taken.set(
        String(ref.line.id),
        (taken.get(String(ref.line.id)) ?? 0) +
          (countedQty(row) * factor) /
            (numberOf(ref.line.conversionFactor) || 1),
      );

    row.stockQty = await toStock(
      tx,
      qty,
      factor,
      { uom, stockUom: item.stockUom },
      lineField(index, 'qty'),
    );
    row.rejectedStockQty = roundTo(rejected * factor, QTY_PLACES);
    row.surplusStockQty = roundTo(surplus * factor, QTY_PLACES);
    const warehouse =
      text(row.warehouse) ??
      text(header.setWarehouse) ??
      text(ref?.line.warehouse) ??
      item.defaultWarehouse;
    row.warehouse = warehouse;
    if (!warehouse)
      refuse(
        'PURCHASING_PO_WAREHOUSE',
        `Choose the warehouse that receives ${item.name}.`,
        lineField(index, 'warehouse'),
        { item: item.name },
      );

    // ---- the price: typed, else the order's, else the price list's, else the last one --------------------------
    const typed =
      row.rate === null || row.rate === undefined || row.rate === ''
        ? null
        : numberOf(row.rate);
    if (typed !== null && typed < 0)
      refuse(
        'PURCHASING_PO_RATE',
        `${item.name}: the rate cannot be negative.`,
        lineField(index, 'rate'),
        { item: item.name },
      );
    let rate = typed;
    if (ref) {
      const scale = factor / (numberOf(ref.line.conversionFactor) || 1);
      const orderRate = roundTo(numberOf(ref.line.rate) * scale, 9);
      orderRates.set(index, {
        rate: orderRate,
        netRate: roundTo(numberOf(ref.line.netRate) * scale, 9),
      });
      // An order with no price yet leaves the receipt to say it.
      if (orderRate > 0) {
        rate ??= orderRate;
        if (
          settings.maintainSameRate === true &&
          settings.maintainSameRateAction !== 'warn' &&
          !text(row.purchaseInvoiceItem) &&
          !rights.overrideRate &&
          Math.abs(rate - orderRate) > 10 ** -precisionOf(money.currency) / 2
        )
          refuse(
            'PURCHASING_PR_RATE_DIFFERS',
            `${item.name}: the rate differs from the order's.`,
            lineField(index, 'rate'),
            { item: item.name },
          );
      }
    }
    if (rate === null && priceList) {
      const listed = await priceOf(tx, priceList, item.id, uom);
      if (listed !== null) {
        const currency = await tx.query
          .selectFrom('priceLists')
          .select(['currency'])
          .where('id', '=', priceList)
          .executeTakeFirst<Row>();
        if ((text(currency?.currency) ?? money.company) === money.currency)
          rate = listed;
      }
    }
    if (rate === null && settings.autoFillLastRate === true) {
      const last = await lastBaseRate(tx, item.id);
      if (last !== null)
        rate = roundTo((last * factor) / money.conversionRate, 9);
    }
    row.rate = rate ?? 0;
    row.priceListRate = null;
    row.discountPercentage = null;
    row.discountAmount = null;
    row.returnedToSupplierQty = numberOf(row.returnedToSupplierQty);
    row.invoicedQty = numberOf(row.invoicedQty);
  }

  const template = text(header.taxesAndCharges) ?? text(first?.taxesAndCharges);
  out.taxesAndCharges = template;
  const result = await computeMoney(tx, {
    currency: money.currency,
    conversionRate: money.conversionRate,
    items: rows.map((row) => ({ ...row, qty: countedQty(row) })),
    taxes: await templateTaxes(tx, template),
  });
  rows.forEach((row, index) => {
    Object.assign(row, lineMoney(result.calc, index));
    // The order's own discount over the whole document is in its net price; a line at the order's price keeps it.
    const ordered = orderRates.get(index);
    if (
      ordered &&
      ordered.netRate !== ordered.rate &&
      Math.abs(numberOf(row.rate) - ordered.rate) < 1e-6
    ) {
      const net = roundTo(
        ordered.netRate * countedQty(row),
        precisionOf(money.currency),
      );
      row.netRate = ordered.netRate;
      row.netAmount = net;
      row.baseNetRate = roundTo(ordered.netRate * money.conversionRate, 9);
      row.baseNetAmount = roundTo(
        net * money.conversionRate,
        precisionOf(money.company),
      );
    }
    row.valuationRate = roundTo(
      numberOf(row.baseNetRate) / (numberOf(row.conversionFactor) || 1),
      9,
    );
  });
  const numbers = [
    ...new Set(
      rows.flatMap((row) => {
        const ref = refs.get(text(row.purchaseOrderItem) ?? '');
        return text(ref?.order.number) ?? [];
      }),
    ),
  ];
  out.orderNumbers = numbers.join(', ').slice(0, 500) || null;
  const header_ = result.header;
  for (const name of [
    'totalQty',
    'total',
    'baseTotal',
    'netTotal',
    'baseNetTotal',
    'totalTaxesAndCharges',
    'baseTotalTaxesAndCharges',
    'grandTotal',
    'baseGrandTotal',
  ])
    out[name] = header_[name];
  return out;
}

/** Header fields whose change moves the money or the lines' defaults. */
const RECOMPUTE = [
  'supplier',
  'postingDate',
  'setWarehouse',
  'currency',
  'conversionRate',
  'buyingPriceList',
  'taxesAndCharges',
];

export function receiptRules(deps: PurchasingDeps): DocumentRules {
  return {
    // Roles are read through the organisation snapshot, which may not be read inside the write transaction.
    prepare: async (caller) =>
      receiptRights(deps.connection(), deps, caller.userId),
    lines: async (
      { tx, prepared },
      { id, before, values, lines, replaceLines },
    ) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      if (
        before &&
        !('conversionRate' in values) &&
        ('postingDate' in values || 'currency' in values)
      )
        header.conversionRate = null;
      let rows = lines?.items;
      const stored = !rows && id !== undefined;
      if (stored) rows = await storedReceiptItems(tx, id);
      const built = await buildReceipt(
        tx,
        deps,
        prepared as ReceiptCallerRights,
        header,
        rows ?? [],
      );
      Object.assign(values, built);
      // Lines the write did not send are read and written back as they were, with their money worked out again.
      if (stored && rows)
        replaceLines(
          'items',
          rows.map((row) => {
            const rest = { ...row };
            delete rest.id;
            delete rest.documentId;
            delete rest.sort;
            return rest;
          }),
        );
    },
    beforeCreate: (_context, values) => {
      values.postingDate ??= today();
      return Promise.resolve();
    },
  };
}

export async function storedReceiptItems(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom('purchaseReceiptItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
}

async function readReceipt(tx: DatabaseConnection, id: string): Promise<Row> {
  const record = await tx.query
    .selectFrom('purchaseReceipts')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!record)
    throw new DocumentError('DOC_NOT_FOUND', 'The receipt does not exist.');
  return record;
}

const orderIdsOf = (rows: readonly Row[]): string[] => [
  ...new Set(rows.flatMap((row) => text(row.purchaseOrder) ?? [])),
];

const timeNow = (): string =>
  new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
  });

/**
 * What the money paid in advance against an order covers of goods worth `amount` (in the order's currency) now received
 * (mục 5.4): the advances oldest first, less what earlier receipts used, each at the rate it was paid at.
 */
export async function provisionalValue(
  tx: DatabaseConnection,
  orderId: string,
  currency: string,
  amount: number,
  receiptId: string,
): Promise<{ covered: number; base: number }> {
  const knex = await tx.client<Knex>();
  const advances: Row[] = await knex(`${ADVANCE_TABLE} as a`)
    .leftJoin('payment_entries as p', 'p.id', 'a.voucher_no')
    .where({
      'a.against_voucher_type': 'purchaseOrder',
      'a.against_voucher_no': orderId,
      'a.voucher_type': 'paymentEntry',
      'a.delinked': false,
    })
    .orderBy('p.posting_date')
    .orderBy('a.created_at')
    .select(
      'a.amount',
      'a.currency',
      'p.paid_from_account_currency',
      'p.paid_to_account_currency',
      'p.source_exchange_rate',
      'p.target_exchange_rate',
    );
  if (!advances.length) return { covered: 0, base: 0 };
  const others = await tx.query
    .selectFrom('purchaseReceipts')
    .innerJoin(
      'purchaseReceiptItems',
      'purchaseReceiptItems.documentId',
      'purchaseReceipts.id',
    )
    .select([
      'purchaseReceipts.id as id',
      'purchaseReceipts.advanceAmount as advanceAmount',
    ])
    .where('purchaseReceiptItems.purchaseOrder', '=', orderId)
    .where('purchaseReceipts.status', 'in', ['approved', 'active', 'completed'])
    .where('purchaseReceipts.id', '!=', receiptId)
    .execute<Row>();
  let used = [
    ...new Map(
      others.map((row) => [String(row.id), numberOf(row.advanceAmount)]),
    ).values(),
  ].reduce((sum, value) => sum + value, 0);
  let left = amount;
  let base = 0;
  for (const advance of advances) {
    // The rate of the payment's side that holds the order's currency (the money paid in it, else the debt's).
    const rate =
      text(advance.paid_from_account_currency) === currency
        ? numberOf(advance.source_exchange_rate)
        : text(advance.paid_to_account_currency) === currency
          ? numberOf(advance.target_exchange_rate)
          : 0;
    if (!(rate > 0)) continue;
    const paid = Math.abs(numberOf(advance.amount));
    let foreign = text(advance.currency) === currency ? paid : paid / rate;
    const skipped = Math.min(used, foreign);
    used -= skipped;
    foreign -= skipped;
    const take = Math.min(left, foreign);
    if (!(take > 0)) continue;
    left -= take;
    base += take * rate;
  }
  return { covered: roundTo(amount - left, 9), base };
}

/**
 * The stock rows of a receipt being approved. Runs inside the approval's transaction: locks its orders, judges the
 * receipt against them as they are now, names the new batches and settles the value of each line.
 */
export async function receiptVoucher(
  tx: DatabaseConnection,
  id: string,
  posting: PostingService,
): Promise<StockVoucher> {
  const record = await readReceipt(tx, id);
  const rows = await storedReceiptItems(tx, id);
  const orderIds = orderIdsOf(rows);
  // Two people approving two receipts of one order wait for each other here.
  await lockEntries(
    tx,
    orderIds.map((order) => docKey('purchaseOrder', order)),
  );
  assertSupplierUsable(await readSupplier(tx, String(record.supplier)));
  const refs = await readOrderLines(tx, rows);
  const settings = await readSettingsGroup(tx, 'buying');
  const allowance = numberOf(settings.overReceiptAllowance);
  const added = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const ref = refs.get(text(row.purchaseOrderItem) ?? '');
    if (text(row.purchaseOrderItem) && !ref)
      refuse(
        'PURCHASING_PO_NOT_APPROVED',
        'An order of this receipt is not approved or was cancelled.',
        lineField(index, 'itemCode'),
        { number: '' },
      );
    if (countedQty(row) > 0 && !(numberOf(row.rate) > 0))
      refuse(
        'PURCHASING_PR_RATE_REQUIRED',
        `${itemName(row)}: no price yet.`,
        lineField(index, 'rate'),
        { item: itemName(row) },
      );
    if (!ref) continue;
    const number = text(ref.order.number) ?? '';
    const status = String(ref.order.status);
    if (status === 'paused')
      refuse(
        'PURCHASING_PO_ON_HOLD',
        `Order ${number} is on hold.`,
        undefined,
        { number },
      );
    if (status === 'closed')
      refuse('PURCHASING_PO_CLOSED', `Order ${number} is closed.`, undefined, {
        number,
      });
    if (!['approved', 'active', 'completed'].includes(status))
      refuse(
        'PURCHASING_PO_NOT_APPROVED',
        `Order ${number} is not approved or was cancelled.`,
        undefined,
        { number },
      );
    const orderFactor = numberOf(ref.line.conversionFactor) || 1;
    const factor = numberOf(row.conversionFactor) || 1;
    const lineId = String(ref.line.id);
    const ordered = numberOf(ref.line.qty);
    const before = numberOf(ref.line.receivedQty) + (added.get(lineId) ?? 0);
    // A surplus bought on purpose may pass the order; anything else stays within it and its allowance.
    const counted =
      ((countedQty(row) -
        (row.surplusHandling === 'buy' ? numberOf(row.surplusQty) : 0)) *
        factor) /
      orderFactor;
    if (before + counted > ordered * (1 + allowance / 100) + 1e-6) {
      const remaining = Math.max(ordered - before, 0);
      refuse(
        'PURCHASING_PR_OVER_ORDER',
        `${itemName(row)}: receiving ${countedQty(row)}, the order waits for ${roundTo((remaining * orderFactor) / factor, 6)}.`,
        lineField(index, 'qty'),
        {
          item: itemName(row),
          qty: countedQty(row),
          remaining: roundTo((remaining * orderFactor) / factor, 6),
        },
      );
    }
    added.set(
      lineId,
      (added.get(lineId) ?? 0) + (countedQty(row) * factor) / orderFactor,
    );
  }

  // ---- the day of the receipt ------------------------------------------------------------------------------------
  let postingDate = dateText(record.postingDate) ?? today();
  let postingTime = text(record.postingTime) ?? timeNow();
  if (!flag(record.setPostingTime)) {
    postingDate = today();
    postingTime = timeNow();
    await tx.query
      .updateTable('purchaseReceipts')
      .set({ postingDate, postingTime })
      .where('id', '=', id)
      .execute();
  }

  const value = await settleValue(tx, record, rows);
  await settleArrival(tx, posting, rows, value, postingDate);
  const items = await readItems(
    tx,
    rows.map((row) => String(row.itemCode)),
  );
  const entries: StockVoucher['entries'][number][] = [];
  for (const [index, row] of rows.entries()) {
    const qty = roundTo(
      ledgerQty(row) * (numberOf(row.conversionFactor) || 1),
      QTY_PLACES,
    );
    if (!(qty > 0)) continue;
    let batchNo = text(row.batchNo);
    if (!batchNo && items.get(String(row.itemCode))?.hasBatchNo) {
      batchNo = await nameNewBatch(tx, String(row.itemCode));
      if (batchNo)
        await tx.query
          .updateTable('purchaseReceiptItems')
          .set({ batchNo })
          .where('id', '=', String(row.id))
          .execute();
    }
    entries.push({
      itemCode: String(row.itemCode),
      warehouse: String(row.warehouse),
      actualQty: qty,
      // Unrounded, so the stock value of the row is its value to the last digit.
      incomingRate: value[index] / qty,
      voucherDetailNo: String(row.id),
      project: text(row.project) ?? text(record.project),
      batchNo,
    });
  }
  return {
    voucherType: 'purchaseReceipt',
    voucherId: id,
    voucherNumber: text(record.number),
    postingDate,
    postingTime,
    actorId: null,
    entries,
  };
}

/**
 * The value in company currency each line enters the stock at (a surplus of unknown cause at its price too), with the
 * part money paid in advance covered taken at the advance's rate. Stored on the lines, so the books read the same.
 */
async function settleValue(
  tx: DatabaseConnection,
  record: Row,
  rows: readonly Row[],
): Promise<number[]> {
  const company = (await readCompany(tx)).defaultCurrency;
  const places = precisionOf(company);
  const currency = String(record.currency);
  const rate = numberOf(record.conversionRate) || 1;
  const foreign = rows.map((row) =>
    roundTo(numberOf(row.netRate) * ledgerQty(row), precisionOf(currency)),
  );
  const values = foreign.map((amount) => roundTo(amount * rate, places));
  let advanceAmount = 0;
  if (currency !== company) {
    const byOrder = new Map<string, number[]>();
    rows.forEach((row, index) => {
      const order = text(row.purchaseOrder);
      if (order) byOrder.set(order, [...(byOrder.get(order) ?? []), index]);
    });
    for (const [order, indexes] of byOrder) {
      const total = indexes.reduce((sum, index) => sum + foreign[index], 0);
      if (!(total > 0)) continue;
      const advance = await provisionalValue(
        tx,
        order,
        currency,
        total,
        String(record.id),
      );
      if (!advance.covered) continue;
      advanceAmount += advance.covered;
      const value = roundTo(
        advance.base + (total - advance.covered) * rate,
        places,
      );
      // Shared over the order's lines by their money; the last takes the rounding.
      let left = value;
      indexes.forEach((index, at) => {
        const share =
          at === indexes.length - 1
            ? left
            : roundTo((value * foreign[index]) / total, places);
        values[index] = roundTo(share, places);
        left = roundTo(left - share, places);
      });
    }
  }
  for (const [index, row] of rows.entries()) {
    const stockQty = ledgerQty(row) * (numberOf(row.conversionFactor) || 1);
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({
        baseNetAmount: values[index],
        valuationRate: stockQty > 0 ? roundTo(values[index] / stockQty, 9) : 0,
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await tx.query
    .updateTable('purchaseReceipts')
    .set({ advanceAmount })
    .where('id', '=', String(record.id))
    .execute();
  return values;
}

/**
 * What a line of the order has been received, in the order's unit: from the approved receipts, and from the approved
 * invoices that brought their own goods in (`updateStock`, `purchase_invoice.py` `update_status_updater_args`).
 */
export async function writeReceived(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<void> {
  for (const orderId of orderIds) {
    const lines = (await storedOrderLines(tx, orderId)).items;
    const rows = await tx.query
      .selectFrom('purchaseReceiptItems')
      .innerJoin(
        'purchaseReceipts',
        'purchaseReceipts.id',
        'purchaseReceiptItems.documentId',
      )
      .select([
        'purchaseReceiptItems.purchaseOrderItem as purchaseOrderItem',
        'purchaseReceiptItems.qty as qty',
        'purchaseReceiptItems.surplusQty as surplusQty',
        'purchaseReceiptItems.surplusHandling as surplusHandling',
        'purchaseReceiptItems.conversionFactor as conversionFactor',
      ])
      .where('purchaseReceiptItems.purchaseOrder', '=', orderId)
      .where('purchaseReceipts.status', 'in', [
        'approved',
        'active',
        'completed',
      ])
      .execute<Row>();
    const billed = await tx.query
      .selectFrom('purchaseInvoiceItems')
      .innerJoin(
        'purchaseInvoices',
        'purchaseInvoices.id',
        'purchaseInvoiceItems.documentId',
      )
      .select([
        'purchaseInvoiceItems.purchaseOrderItem as purchaseOrderItem',
        'purchaseInvoiceItems.qty as qty',
        'purchaseInvoiceItems.surplusQty as surplusQty',
        'purchaseInvoiceItems.surplusHandling as surplusHandling',
        'purchaseInvoiceItems.conversionFactor as conversionFactor',
      ])
      .where('purchaseInvoiceItems.purchaseOrder', '=', orderId)
      .where('purchaseInvoices.updateStock', '=', true)
      .where('purchaseInvoices.status', 'in', [
        'approved',
        'active',
        'completed',
      ])
      .execute<Row>();
    for (const line of lines) {
      const orderFactor = numberOf(line.conversionFactor) || 1;
      const received = [...rows, ...billed]
        .filter((row) => String(row.purchaseOrderItem) === String(line.id))
        .reduce(
          (sum, row) =>
            sum +
            (countedQty(row) * (numberOf(row.conversionFactor) || 1)) /
              orderFactor,
          0,
        );
      await tx.query
        .updateTable('purchaseOrderItems')
        .set({ receivedQty: roundTo(received, 6) })
        .where('id', '=', String(line.id))
        .execute();
    }
  }
}

/** "Còn hàng chờ trả": what the company holds for the supplier and has not handed back, on the receipt's head. */
export async function writeReturnPending(
  tx: DatabaseConnection,
  receiptId: string,
  approved: boolean,
): Promise<void> {
  const rows = await storedReceiptItems(tx, receiptId);
  const parts: string[] = [];
  if (approved) {
    const names = new Map(
      (
        await tx.query
          .selectFrom('uoms')
          .select(['id', 'name'])
          .where(
            'id',
            'in',
            rows.map((row) => String(row.uom)),
          )
          .execute<Row>()
      ).map((row) => [String(row.id), String(row.name)]),
    );
    for (const row of rows) {
      const pending = pendingReturn(row);
      if (pending > EPSILON)
        parts.push(
          `${pending} ${names.get(String(row.uom)) ?? ''} ${itemName(row)}`,
        );
    }
  }
  await tx.query
    .updateTable('purchaseReceipts')
    .set({
      returnPending: parts.length > 0,
      returnPendingText: parts.join(', ').slice(0, 500) || null,
    })
    .where('id', '=', receiptId)
    .execute();
}

/** Rejected goods and a surplus held for the supplier, less what was handed back, in the line's unit. */
export const pendingReturn = (row: Row): number =>
  roundTo(
    numberOf(row.rejectedQty) +
      (row.surplusHandling === 'hold' ? numberOf(row.surplusQty) : 0) -
      numberOf(row.returnedToSupplierQty),
    QTY_PLACES,
  );

/** After the ledger rows and the entries of a step: the order, the payable's flag and the head. */
export async function afterReceiptStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
  posting: PostingService,
): Promise<void> {
  const rows = await storedReceiptItems(tx, step.id);
  const record = await readReceipt(tx, step.id);
  // Tax of an invoice dated after the goods arrived is entered on the invoice's day.
  if (!step.cancelling)
    for (const one of await arrivalTaxLines(
      tx,
      rows,
      await payableAccount(tx, String(record.supplier)),
      dateText(record.postingDate) ?? '',
      true,
    ))
      await posting.postDeferredEntries(tx, {
        type: 'purchaseReceipt',
        id: step.id,
        bookingDate: one.date,
        lines: one.lines,
      });
  await writeReceived(tx, orderIdsOf(rows));
  await writeReturnPending(tx, step.id, !step.cancelling);
  const knex = await tx.client<Knex>();
  await knex(PLE_TABLE)
    .where({ voucher_type: 'purchaseReceipt', voucher_no: step.id })
    .update({ is_provisional: true });
  await tx.query
    .updateTable('purchaseReceipts')
    .set({ progressInvoiced: 0 })
    .where('id', '=', step.id)
    .execute();
  await afterArrival(tx, posting, record, rows, step.cancelling);
}

/** A receipt an invoice took stays. */
export async function beforeReceiptCancel(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const rows = await storedReceiptItems(tx, id);
  await lockEntries(
    tx,
    orderIdsOf(rows).map((order) => docKey('purchaseOrder', order)),
  );
  const billed = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select(['purchaseInvoices.id as id'])
    .where('purchaseInvoiceItems.purchaseReceipt', '=', id)
    .where('purchaseInvoices.status', 'in', ['approved', 'active', 'completed'])
    .execute<Row>();
  if (!billed.length) return;
  const invoices = [...new Set(billed.map((row) => String(row.id)))];
  const numbers = invoices.length
    ? (
        await tx.query
          .selectFrom('docRegistry')
          .select(['number'])
          .where('type', '=', 'purchaseInvoice')
          .where('recordId', 'in', invoices)
          .execute<Row>()
      ).map((row) => String(row.number))
    : [];
  const list = numbers.join(', ');
  refuse(
    'PURCHASING_PR_HAS_INVOICE',
    `There is already an invoice ${list}.`,
    undefined,
    { list },
  );
}

// ---- the books ---------------------------------------------------------------------------------------------------------

/** The supplier's payable account: its own, its group's, the company's. */
export async function payableAccount(
  tx: DatabaseConnection,
  supplierId: string,
): Promise<string> {
  const own = await tx.query
    .selectFrom('supplierAccounts')
    .select(['account'])
    .where('documentId', '=', supplierId)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  if (text(own?.account)) return String(own?.account);
  const supplier = await tx.query
    .selectFrom('suppliers')
    .select(['supplierGroup'])
    .where('id', '=', supplierId)
    .executeTakeFirst<Row>();
  if (text(supplier?.supplierGroup)) {
    const group = await tx.query
      .selectFrom('supplierGroupAccounts')
      .select(['account'])
      .where('documentId', '=', String(supplier?.supplierGroup))
      .orderBy('sort')
      .executeTakeFirst<Row>();
    if (text(group?.account)) return String(group?.account);
  }
  const account = (await readCompany(tx)).defaultPayableAccount;
  if (!account)
    throw new DocumentError(
      'PURCHASING_SETUP_INCOMPLETE',
      'The setup of Mua hàng is not complete.',
    );
  return account;
}

/** 3381 "Tài sản thừa chờ giải quyết": the account the company set for a surplus, else the chart's. */
async function surplusAccount(tx: DatabaseConnection): Promise<string> {
  const settings = await readSettingsGroup(tx, 'stock');
  const set = text(settings.stockCountSurplusAccount);
  if (set) return set;
  const row = await tx.query
    .selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '3381')
    .where('isGroup', '=', false)
    .executeTakeFirst<Row>();
  if (!row)
    throw new DocumentError(
      'PURCHASING_SETUP_INCOMPLETE',
      'The setup of Mua hàng is not complete.',
    );
  return String(row.id);
}

/** The other side of the stock entries of a receipt: the supplier's payable; a surplus of unknown cause, 3381. */
export function receiptComposer(): StockGlComposer {
  return {
    // A receipt from invoices enters 151 and tax besides the stock entries: a repost leaves them alone.
    ownEntries: async (tx, voucher) =>
      (await storedReceiptItems(tx, voucher.id)).some((row) =>
        text(row.purchaseInvoiceItem),
      ),
    counterAccount: async (tx, voucher) => {
      const record = await readReceipt(tx, voucher.id);
      return payableAccount(tx, String(record.supplier));
    },
    counterParts: async (tx, voucher, ledger, amount) => {
      const row = await tx.query
        .selectFrom('purchaseReceiptItems')
        .selectAll()
        .where('id', '=', String(ledger.voucherDetailNo))
        .executeTakeFirst<Row>();
      if (text(row?.purchaseInvoiceItem)) {
        const head = await readReceipt(tx, voucher.id);
        return arrivalParts(
          tx,
          row!,
          amount,
          await payableAccount(tx, String(head.supplier)),
          await accountByNumber(tx, '151'),
        );
      }
      if (row?.surplusHandling !== 'unknown') return null;
      const record = await readReceipt(tx, voucher.id);
      const qty = ledgerQty(row);
      const unknown = roundTo(
        (amount * numberOf(row.surplusQty)) / (qty || 1),
        precisionOf((await readCompany(tx)).defaultCurrency),
      );
      const owed = roundTo(amount - unknown, 9);
      const payable = await payableAccount(tx, String(record.supplier));
      return [
        ...(owed ? [{ account: payable, amount: owed, costCenter: null }] : []),
        {
          account: await surplusAccount(tx),
          amount: unknown,
          costCenter: null,
        },
      ];
    },
  };
}

/** The `accounting.build` of a receipt: the stock entries, with the supplier on the payable lines. */
export async function buildReceiptLines(
  context: PostingBuildContext,
): Promise<PostingLine[]> {
  const tx = context.connection;
  const id = String(context.record.id);
  const lines = await buildStockGl(tx, { type: 'purchaseReceipt', id });
  if (!lines.length) return [];
  const record = await readReceipt(tx, id);
  const supplier = String(record.supplier);
  const payable = await payableAccount(tx, supplier);
  const currency = String(record.currency);
  const company = context.company.defaultCurrency;
  const rate = numberOf(record.conversionRate) || 1;
  const rows = await storedReceiptItems(tx, id);
  // The amount of each line in the order's currency: a foreign debt keeps its own figure beside the company's.
  const foreign = new Map(
    rows.map((row) => [
      String(row.id),
      {
        amount: roundTo(
          numberOf(row.netRate) * ledgerQty(row),
          precisionOf(currency),
        ),
        base: numberOf(row.baseNetAmount),
      },
    ]),
  );
  const invoiceOfRow = new Map(
    rows.flatMap((row) =>
      text(row.purchaseInvoiceItem)
        ? [[String(row.id), String(row.purchaseInvoice)] as const]
        : [],
    ),
  );
  const booked = lines.map((line) => {
    const invoice = invoiceOfRow.get(String(line.voucherDetailNo));
    const base = line.debit || line.credit;
    const of = foreign.get(String(line.voucherDetailNo));
    const inForeign =
      currency === company || !of || !of.base
        ? undefined
        : roundTo((of.amount * base) / of.base, precisionOf(currency));
    return {
      account: line.account,
      debit: line.debit,
      credit: line.credit,
      voucherDetailNo: line.voucherDetailNo,
      costCenter: line.costCenter,
      ...(inForeign === undefined
        ? {}
        : {
            transactionCurrency: currency,
            transactionExchangeRate: rate,
            debitInTransactionCurrency: line.debit ? inForeign : 0,
            creditInTransactionCurrency: line.credit ? inForeign : 0,
          }),
      ...(line.account === payable
        ? {
            partyType: 'supplier' as const,
            party: supplier,
            againstVoucherType: invoice ? 'purchaseInvoice' : 'purchaseReceipt',
            againstVoucher: invoice ?? id,
            // The invoice holds this debt in the payment ledger already.
            ...(invoice ? { only: 'gl' as const } : {}),
            // The debt is in the order's currency, also on a payable account kept in dong.
            ...(inForeign === undefined
              ? {}
              : {
                  accountCurrency: currency,
                  debitInAccountCurrency: line.debit ? inForeign : 0,
                  creditInAccountCurrency: line.credit ? inForeign : 0,
                }),
          }
        : {}),
    };
  });
  const tax = await arrivalTaxLines(
    tx,
    rows,
    payable,
    dateText(record.postingDate) ?? '',
    false,
  );
  return [...booked, ...tax.flatMap((one) => one.lines)];
}
