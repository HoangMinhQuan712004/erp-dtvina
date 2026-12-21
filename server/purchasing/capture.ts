import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { advanceRateBooking } from '../accounting/advance-rate.js';
import { readCompany } from '../accounting/company.js';
import { importCostOfRow } from '../accounting/import-purchase.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingBuildContext } from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import type { InvoiceSpec } from '../accounting/invoice-types.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { readStockContext } from '../stock/context.js';
import { InventoryAccounts, purchasesAccounts } from '../stock/gl.js';
import { nameNewBatch } from '../stock/entry.js';
import type { StockLedgerService } from '../stock/ledger.js';
import { spreadValueChange } from '../stock/spread.js';
import { receiptLineAssetAccount } from '../assets/receipt-assets.js';
import { accountByNumber } from './invoice-goods.js';
import type { SpreadPart, TaxShare } from './invoice-goods.js';
import { checkChain } from './invoice-chain.js';
import { captureReturn, givesGoodsBack } from './invoice-return.js';
import { computeMoney } from './money.js';
import { awaitedByOthers, waitableQty } from './order-waits.js';
import { countedQty, ledgerQty, payableAccount } from './receipt.js';
import {
  countedAfterReturns,
  returnedOf,
  returnedOfReceiptLines,
} from './returns.js';
import {
  lineField,
  readItems,
  refuse,
  type ItemView,
  type PurchasingDeps,
  type Row,
} from './shared.js';

/**
 * Joins a purchase invoice to what was ordered and received, and at the moment of approval keeps on its rows everything the
 * entries are built from (`invoice-goods.ts`): a repost reads the columns and never matches again.
 */

const EPSILON = 1e-6;
export const APPROVED = ['approved', 'active', 'completed'];

export interface GoodsDeps extends PurchasingDeps {
  readonly stock: () => StockLedgerService;
}

/** What one row of an invoice still takes from its receipt line. */
export interface ReceiptPart {
  readonly receipt: Row;
  readonly line: Row;
  /** In stock units. */
  readonly countedStock: number;
  readonly remainingStock: number;
  /** What the supplier is owed for the whole line, company and invoice currency. */
  readonly owed: number;
  readonly owedDoc: number;
  /** Already invoiced from those amounts. */
  readonly takenAmount: number;
  readonly takenDocAmount: number;
  /** Returned from the receipt, stock units. */
  readonly returnedStock: number;
}

const byId = async (
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, Row>> => {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
};

const approvedIds = async (
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Set<string>> => {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Set();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id'])
    .where('id', 'in', unique)
    .where('status', 'in', APPROVED)
    .execute<Row>();
  return new Set(rows.map((row) => String(row.id)));
};

/** Rows of approved purchase invoices (returns among them) that name `column` in `ids`, not those of `except`. */
export async function invoiceRowsOf(
  tx: DatabaseConnection,
  column:
    | 'purchaseReceiptItem'
    | 'purchaseOrderItem'
    | 'purchaseReceipt'
    | 'purchaseOrder',
  ids: readonly string[],
  except: string | null,
): Promise<Row[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return [];
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where(column, 'in', unique)
    .execute<Row>();
  const approved = await approvedIds(
    tx,
    'purchaseInvoices',
    rows.map((row) => String(row.documentId)),
  );
  return rows.filter(
    (row) =>
      String(row.documentId) !== except && approved.has(String(row.documentId)),
  );
}

export async function receiptParts(
  tx: DatabaseConnection,
  lineIds: readonly string[],
  currency: string,
  except: string | null,
): Promise<Map<string, ReceiptPart>> {
  const lines = await byId(tx, 'purchaseReceiptItems', lineIds);
  const receipts = await byId(
    tx,
    'purchaseReceipts',
    [...lines.values()].map((line) => String(line.documentId)),
  );
  const earlier = await invoiceRowsOf(
    tx,
    'purchaseReceiptItem',
    [...lines.keys()],
    except,
  );
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const returned = await returnedOfReceiptLines(tx, [...lines.keys()], null);
  const out = new Map<string, ReceiptPart>();
  for (const [id, line] of lines) {
    const receipt = receipts.get(String(line.documentId));
    if (!receipt) continue;
    const factor = numberOf(line.conversionFactor) || 1;
    const counted = countedQty(line);
    const ledger = ledgerQty(line);
    const base = numberOf(line.baseNetAmount);
    // A surplus of unknown cause is in the stock and owed to nobody: the same rounding as the receipt's entries.
    const owed = roundTo(
      base - roundTo((base * (ledger - counted)) / (ledger || 1), places),
      places,
    );
    const own = earlier.filter((row) => String(row.purchaseReceiptItem) === id);
    const back = returnedOf(returned, id);
    out.set(id, {
      returnedStock: back.stockQty,
      receipt,
      line,
      countedStock: counted * factor,
      // Goods returned before they were billed are not billed any more, nor is their money.
      remainingStock: roundTo(
        countedAfterReturns(counted * factor, back) -
          numberOf(line.invoicedQty) * factor,
        9,
      ),
      owed,
      owedDoc: roundTo(numberOf(line.netRate) * counted, precisionOf(currency)),
      takenAmount: own.reduce(
        (sum, row) => sum + numberOf(row.provisionalAmount),
        back.amount,
      ),
      takenDocAmount: own.reduce(
        (sum, row) => sum + numberOf(row.provisionalDocAmount),
        back.docAmount,
      ),
    });
  }
  return out;
}

export type RowMode = 'matched' | 'stocked' | 'awaiting' | 'plain';

export function rowMode(
  row: Row,
  header: Row,
  item: ItemView | undefined,
  stockOn: boolean,
): RowMode {
  if (text(row.purchaseReceiptItem)) return 'matched';
  if (!item?.isStockItem || !stockOn || flag(row.isFixedAsset)) return 'plain';
  if (flag(header.updateStock)) return 'stocked';
  if (flag(header.isReturn) || flag(header.isOpening)) return 'plain';
  // Spread over months (242): the row is an expense, no goods are waited for.
  if (flag(row.enableDeferredExpense)) return 'plain';
  return 'awaiting';
}

/** The tax of each row, account by account, adding up to the tax rows the invoice books. */
async function taxShares(
  tx: DatabaseConnection,
  header: Row,
  lines: InvoiceLines,
): Promise<Omit<TaxShare, 'deferred'>[][]> {
  const out = lines.items.map((): Omit<TaxShare, 'deferred'>[] => []);
  if (!lines.taxes.length) return out;
  const { calc } = await computeMoney(tx, {
    currency: String(header.currency),
    conversionRate: numberOf(header.conversionRate) || 1,
    items: lines.items,
    taxes: lines.taxes,
    applyDiscountOn: header.applyDiscountOn,
    additionalDiscountPercentage: header.additionalDiscountPercentage,
    discountAmount: header.discountAmount,
  });
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const accounts = await byId(
    tx,
    'accounts',
    lines.taxes.map((row) => String(row.accountHead)),
  );
  for (const [taxIndex, tax] of lines.taxes.entries()) {
    if (text(tax.category) === 'valuation') continue;
    const sign = text(tax.addDeductTax) === 'deduct' ? -1 : 1;
    const booked = roundTo(
      sign * numberOf(tax.baseTaxAmountAfterDiscountAmount),
      places,
    );
    if (!booked) continue;
    const details = calc.itemWiseTaxDetails.filter(
      (one) => one.taxRow === taxIndex + 1 && one.amount,
    );
    if (!details.length) continue;
    let left = booked;
    const account = String(tax.accountHead);
    const vat = (text(accounts.get(account)?.accountNumber) ?? '').startsWith(
      '133',
    );
    details.forEach((one, at) => {
      const amount =
        at === details.length - 1
          ? roundTo(left, places)
          : roundTo(one.amount, places);
      left -= amount;
      out[one.itemRow - 1]?.push({
        account,
        costCenter: text(tax.costCenter) ?? text(header.costCenter),
        amount,
        vat,
      });
    });
  }
  return out;
}

/** The account goods bought on a row are kept on: the warehouse's, or 611 / 632 when a TT133 company counts at period end. */
export async function goodsAccountOf(
  tx: DatabaseConnection,
  itemCode: string,
  warehouse: string,
): Promise<string> {
  const knex = await tx.client<Knex>();
  const ctx = await readStockContext(tx);
  const stock = await new InventoryAccounts(knex, ctx).of(itemCode, warehouse);
  if (ctx.company.perpetual || ctx.company.framework !== 'tt133') return stock;
  const row = await knex('accounts')
    .where({ id: stock })
    .first<{ account_number?: string } | undefined>('account_number');
  return (await purchasesAccounts(knex)).of(row?.account_number ?? '', stock);
}

/**
 * The hook of the invoice's posting. Fills the columns of `header` and of the rows in place; stores them, and changes the
 * value of goods already received, only for the approval itself.
 */
export async function captureGoods(
  deps: GoodsDeps,
  context: PostingBuildContext,
  header: Row,
  lines: InvoiceLines,
  spec: InvoiceSpec,
): Promise<void> {
  if (spec.kind !== 'purchase') return;
  if (flag(header.goodsCaptured) || flag(header.isOpening)) return;
  // An invoice already in the books without these columns keeps the entries it was given.
  if (text(context.record.postingStatus)) return;
  const tx = context.connection;
  const approval = String(context.record.status) === 'approved';
  const id = String(context.record.id);
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const round = (value: number) => roundTo(value, places);
  const currency = text(header.currency) ?? company.defaultCurrency;
  const vatDirect = company.vatMethod === 'direct';
  const isReturn = flag(header.isReturn);
  const adjustment = flag(header.isSupplierAdjustment);
  const stockOn = !(await deps.closed(tx)).has('stock');
  const rows = lines.items;
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  const modes = rows.map((row) =>
    rowMode(row, header, items.get(text(row.itemCode) ?? ''), stockOn),
  );

  if (
    isReturn &&
    !adjustment &&
    text(header.returnAgainst) &&
    (await givesGoodsBack(tx, String(header.returnAgainst)))
  ) {
    await captureReturn(deps, context, header, lines);
    return;
  }

  if (isReturn && flag(header.updateStock))
    refuse(
      'PURCHASING_PI_RETURN_LATER',
      'Returning goods with the invoice is not available yet.',
      'updateStock',
    );
  const receiptItemIds = rows.flatMap(
    (row) => text(row.purchaseReceiptItem) ?? [],
  );
  if (approval) {
    const received = await byId(tx, 'purchaseReceiptItems', receiptItemIds);
    const ordered = await byId(
      tx,
      'purchaseOrderItems',
      rows.flatMap((row) => text(row.purchaseOrderItem) ?? []),
    );
    // Two invoices of one order or receipt, or an invoice against its cancellation, wait for each other here: what is
    // left to invoice is read after this.
    await lockEntries(tx, [
      ...[...received.values()].flatMap((row) => {
        const order = text(row.purchaseOrder);
        return order ? [docKey('purchaseOrder', order)] : [];
      }),
      ...[...ordered.values()].map((row) =>
        docKey('purchaseOrder', String(row.documentId)),
      ),
      ...[...received.values()].map((row) =>
        docKey('purchaseReceipt', String(row.documentId)),
      ),
    ]);
    await checkChain(tx, deps, header, rows);
  }
  // K57d: a plain row for a fixed asset is captured too, for its VAT (1332).
  const assetRows = rows.some(
    (row, index) =>
      modes[index] === 'plain' && items.get(text(row.itemCode) ?? '')?.isFixedAsset,
  );
  const joins =
    adjustment || vatDirect || assetRows || modes.some((mode) => mode !== 'plain');
  if (!joins) return;

  const parts = await receiptParts(tx, receiptItemIds, currency, id);
  const taxes = await taxShares(tx, header, lines);
  const advanced = adjustment
    ? null
    : await advanceRateBooking(tx, spec, header, lines);
  const orderLines = await byId(
    tx,
    'purchaseOrderItems',
    rows.flatMap((row) => text(row.purchaseOrderItem) ?? []),
  );
  const taken = new Map<string, { qty: number; amount: number; doc: number }>();
  const spread: {
    row: Row;
    receiptId: string;
    detail: string;
    amount: number;
    account: string;
  }[] = [];
  let awaitingAdjustment = false;
  const awaitedElsewhere = await awaitedByOthers(
    tx,
    [...orderLines.values()],
    id,
  );
  const usedOfLine = new Map<string, number>();

  for (const [index, row] of rows.entries()) {
    const mode = modes[index];
    const item = items.get(text(row.itemCode) ?? '');
    const factor = numberOf(row.conversionFactor) || 1;
    const qty = numberOf(row.qty);
    if (vatDirect && flag(header.isImport)) row.importVatDeductible = false;
    const orderLine = orderLines.get(text(row.purchaseOrderItem) ?? '');
    row.orderRate = orderLine
      ? roundTo(
          (numberOf(orderLine.netRate) * factor) /
            (numberOf(orderLine.conversionFactor) || 1),
          9,
        )
      : null;
    row.matchedQty = 0;
    row.missingQty = 0;
    row.awaitingQty = 0;
    row.provisionalAmount = 0;
    row.provisionalDocAmount = 0;
    row.stockSpread = null;

    if (adjustment) {
      row.missingQty = qty;
      row.missingHandling = 'supplierAdjusts';
    } else if (mode === 'matched') {
      const key = String(row.purchaseReceiptItem);
      const part = parts.get(key);
      if (!part || !APPROVED.includes(String(part.receipt.status)))
        refuse(
          'PURCHASING_PI_RECEIPT_NOT_APPROVED',
          'A receipt of this invoice is not approved or was cancelled.',
          lineField(index, 'itemCode'),
        );
      const receiptPayable = await payableAccount(tx, String(header.supplier));
      if (text(header.creditTo) && String(header.creditTo) !== receiptPayable)
        refuse(
          'PURCHASING_PI_ACCOUNT',
          'The invoice must use the payable account of the supplier, as the receipt did.',
          'creditTo',
        );
      const before = taken.get(key) ?? { qty: 0, amount: 0, doc: 0 };
      const remaining = Math.max(part.remainingStock - before.qty, 0);
      // Goods returned after this draft was made: take the quantity again, or say the supplier adjusts.
      if (
        approval &&
        part.returnedStock > 0 &&
        !text(row.missingHandling) &&
        qty * factor > remaining + EPSILON
      ) {
        const back = roundTo(part.returnedStock / factor, 6);
        refuse(
          'PURCHASING_PI_RETURNED',
          `${item?.name ?? ''}: ${back} was returned after the draft was made.`,
          lineField(index, 'qty'),
          { item: item?.name ?? '', qty: back },
        );
      }
      if (remaining <= EPSILON)
        refuse(
          'PURCHASING_PI_FULLY_INVOICED',
          `${item?.name ?? ''}: the receipt is already invoiced in full.`,
          lineField(index, 'qty'),
          { item: item?.name ?? '' },
        );
      const stockQty = qty * factor;
      const matched = Math.min(stockQty, remaining);
      const last = matched >= remaining - EPSILON;
      const provisional = last
        ? round(part.owed - part.takenAmount - before.amount)
        : round((part.owed * matched) / part.countedStock);
      const provisionalDoc = last
        ? roundTo(
            part.owedDoc - part.takenDocAmount - before.doc,
            precisionOf(currency),
          )
        : roundTo(
            (part.owedDoc * matched) / part.countedStock,
            precisionOf(currency),
          );
      taken.set(key, {
        qty: before.qty + matched,
        amount: before.amount + provisional,
        doc: before.doc + provisionalDoc,
      });
      row.purchaseReceipt = String(part.receipt.id);
      row.purchaseOrder = text(part.line.purchaseOrder);
      row.purchaseOrderItem = text(part.line.purchaseOrderItem);
      row.matchedQty = roundTo(matched / factor, 9);
      row.missingQty = roundTo(qty - matched / factor, 9);
      row.provisionalAmount = provisional;
      row.provisionalDocAmount = provisionalDoc;
      if (numberOf(row.missingQty) > EPSILON) {
        if (approval && !text(row.missingHandling))
          refuse(
            'PURCHASING_PI_MISSING_HANDLING',
            `${item?.name ?? ''}: say what happens to the goods billed and not received.`,
            lineField(index, 'missingHandling'),
            { item: item?.name ?? '' },
          );
        row.missingHandling = text(row.missingHandling) ?? 'await';
      } else {
        row.missingQty = 0;
        row.missingHandling = null;
      }
    } else if (mode === 'awaiting') {
      // The part of an order line its receipts already brought is not waited for again (`received_qty` of the order row).
      row.missingQty = waitableQty(
        row,
        orderLine,
        awaitedElsewhere,
        usedOfLine,
      );
      row.missingHandling = numberOf(row.missingQty) > 0 ? 'await' : null;
    } else {
      row.missingHandling = null;
    }

    const handling = text(row.missingHandling);
    if (handling === 'await') row.awaitingQty = row.missingQty;
    if (handling === 'supplierAdjusts' && !adjustment)
      awaitingAdjustment = true;
    const m = qty ? numberOf(row.missingQty) / qty : 0;
    const shares: TaxShare[] = (taxes[index] ?? []).map((one) => ({
      ...one,
      deferred: handling === 'await' ? round(one.amount * m) : 0,
    }));
    row.taxShares = shares.length ? JSON.stringify(shares) : null;
    // What the goods not here are worth, as the debt counts them: what a month end enters on 151.
    const value = round(
      numberOf(row.baseNetAmount) + (advanced?.shares.get(String(row.id)) ?? 0),
    );
    const directVat = vatDirect
      ? round(shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0))
      : 0;
    row.waitingAmount =
      handling === 'await' ? round(round(value * m) + round(directVat * m)) : 0;

    if (
      (mode === 'stocked' || mode === 'matched') &&
      flag(row.enableDeferredExpense)
    )
      refuse(
        'PURCHASING_PI_DEFERRED_GOODS',
        `${item?.name ?? ''}: goods in the warehouse cannot be spread over months.`,
        lineField(index, 'enableDeferredExpense'),
        { item: item?.name ?? '' },
      );
    if (mode === 'stocked') {
      const warehouse =
        text(row.warehouse) ??
        text(header.setWarehouse) ??
        item?.defaultWarehouse;
      if (!warehouse)
        refuse(
          'PURCHASING_PO_WAREHOUSE',
          `Choose the warehouse that receives ${item?.name ?? ''}.`,
          lineField(index, 'warehouse'),
          { item: item?.name ?? '' },
        );
      row.warehouse = warehouse;
      row.expenseAccount = await goodsAccountOf(
        tx,
        String(row.itemCode),
        warehouse,
      );
      if (approval && !text(row.batchNo) && item?.hasBatchNo)
        row.batchNo = await nameNewBatch(tx, String(row.itemCode));
      // What the goods enter the warehouse at: what the entry of the row debits.
      row.provisionalAmount = round(
        numberOf(row.baseNetAmount) +
          (advanced?.shares.get(String(row.id)) ?? 0) +
          (vatDirect
            ? shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0)
            : 0) +
          (flag(header.isImport) ? importCostOfRow(row) : 0),
      );
    }

    if (mode === 'plain') {
      // K57d: an invoice row for a fixed asset that no receipt took in: the VAT is input VAT of a fixed asset, Nợ 1332 and not 1331
      // (TT99 TK 211 mua sắm, 59637:1810-1814; TT133 TK 1332, tt133full.txt:590-593). With the direct method it stays in the cost.
      const vatAccount = item?.isFixedAsset && !vatDirect ? await accountByNumber(tx, '1332') : null;
      const vatAll = round(
        shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0),
      );
      row.stockSpread =
        vatAccount && vatAll
          ? JSON.stringify([
              { account: vatAccount, costCenter: text(row.costCenter), amount: vatAll },
            ])
          : null;
    }

    if (mode === 'matched') {
      // Cost of the received part at the invoice's price, less what the receipt entered it at.
      const net = round(
        numberOf(row.baseNetAmount) +
          (advanced?.shares.get(String(row.id)) ?? 0),
      );
      const vat = vatDirect
        ? round(
            shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0),
          )
        : 0;
      const imported = flag(header.isImport) ? round(importCostOfRow(row)) : 0;
      const kept =
        handling === 'supplierAdjusts'
          ? imported
          : round(imported - round(imported * m));
      const amount = round(
        net -
          round(net * m) +
          (vat - round(vat * m)) +
          kept -
          numberOf(row.provisionalAmount),
      );
      const received = parts.get(String(row.purchaseReceiptItem));
      const assetAccount = received
        ? await receiptLineAssetAccount(tx, received.line)
        : null;
      if (assetAccount && received) {
        // K57d: the receipt took in a fixed asset, nothing is in the stock ledger. What the invoice adds to what the receipt entered goes to
        // the account of the card, and the VAT of a fixed asset to 1332 (TT99 TK 211 mua sắm, 59637:1810-1814; TT133 TK 1332, :590-593).
        row.isFixedAsset = true;
        row.assetCategory = text(received.line.assetCategory);
        row.assetLocation = text(received.line.assetLocation);
        // With the direct method the VAT is part of the cost (the card's account); with the deduction method it is input VAT, 1332.
        const own = round(
          net -
            round(net * m) +
            (flag(header.isImport) ? kept : 0) +
            (vatDirect ? vat - round(vat * m) : 0) -
            numberOf(row.provisionalAmount),
        );
        const vatAll = round(
          shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0),
        );
        const vatHere = round(vatAll - round(vatAll * m));
        const vatAccount = await accountByNumber(tx, '1332');
        const centre = text(row.costCenter);
        const spreadParts: SpreadPart[] = [
          ...(own ? [{ account: assetAccount, costCenter: centre, amount: own }] : []),
          ...(!vatDirect && vatHere && vatAccount
            ? [{ account: vatAccount, costCenter: centre, amount: vatHere }]
            : []),
        ];
        row.stockSpread = spreadParts.length ? JSON.stringify(spreadParts) : null;
      } else if (amount)
        spread.push({
          row,
          receiptId: String(row.purchaseReceipt),
          detail: String(row.purchaseReceiptItem),
          amount,
          account: String(row.expenseAccount),
        });
    }
  }

  if (spread.length && approval) {
    const result = await spreadValueChange(tx, deps.stock(), {
      voucher: {
        voucherType: 'purchaseInvoice',
        voucherId: id,
        voucherNumber: text(context.record.number),
      },
      postingDate: dateText(header.postingDate) ?? '',
      actorId: null,
      lines: spread.map((one) => ({
        receipt: {
          voucherType: 'purchaseReceipt',
          voucherId: one.receiptId,
          detailNo: one.detail,
        },
        amount: one.amount,
        detailNo: String(one.row.id),
      })),
    });
    for (const [at, one] of spread.entries()) {
      const line = result.lines[at];
      const found: SpreadPart[] = [
        ...line.adjustments.map((part) => ({
          account: part.account,
          costCenter: text(one.row.costCenter),
          amount: part.amount,
        })),
        ...line.issued.map((part) => ({
          account: part.account,
          costCenter: part.costCenter,
          amount: part.amount,
        })),
      ];
      one.row.stockSpread = JSON.stringify(found);
    }
  } else
    for (const one of spread)
      one.row.stockSpread = JSON.stringify([
        { account: one.account, costCenter: null, amount: one.amount },
      ]);

  header.goodsCaptured = true;
  header.vatDirect = vatDirect;
  header.awaitingAdjustment = awaitingAdjustment;
  if (!approval) return;
  for (const row of rows) {
    const set: Row = {};
    for (const name of CAPTURED_ROW_FIELDS) set[name] = row[name] ?? null;
    if (flag(header.isImport))
      set.importVatDeductible = row.importVatDeductible !== false;
    // K57d: a row that follows a receipt of a fixed asset is a fixed-asset row too (its cards were made by the receipt).
    if (text(row.purchaseReceiptItem) && flag(row.isFixedAsset)) {
      set.isFixedAsset = true;
      set.assetCategory = text(row.assetCategory);
      set.assetLocation = text(row.assetLocation);
    }
    await tx.query
      .updateTable('purchaseInvoiceItems')
      .set(set)
      .where('id', '=', String(row.id))
      .execute();
  }
  await tx.query
    .updateTable('purchaseInvoices')
    .set({ goodsCaptured: true, vatDirect, awaitingAdjustment })
    .where('id', '=', id)
    .execute();
}

const CAPTURED_ROW_FIELDS = [
  'purchaseReceipt',
  'purchaseOrder',
  'purchaseOrderItem',
  'warehouse',
  'batchNo',
  'expenseAccount',
  'orderRate',
  'matchedQty',
  'provisionalAmount',
  'provisionalDocAmount',
  'missingQty',
  'waitingAmount',
  'missingHandling',
  'awaitingQty',
  'taxShares',
  'stockSpread',
] as const;
