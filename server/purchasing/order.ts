import type { DatabaseConnection } from '@nocobase/db';
import {
  buildPaymentSchedule,
  type PaymentTermInput,
} from '@erp2/accounting-calc';

import { readTermsTemplate } from '../accounting/invoice-store.js';
import { delinkAdvanceOf } from '../accounting/ledger-sql.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { readTerms, renderTerms } from '../accounting/terms.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import {
  computeMoney,
  lineMoney,
  templateTaxes,
  withItemTaxRows,
} from './money.js';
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
import { lastRateIn, listedBuyingPrice } from './list-price.js';
import { assertQuotationLines, dropUnlinkedQuoted } from './quote-links.js';
import { assertLinkedLines, dropUnlinkedOrder } from './request-links.js';

/** The rules of the purchase order (docs/design/mua-hang-fields/dot-1-don-va-nhan.md, mục 1 và 2). */

export interface OrderValues {
  /** The header values the rules filled. */
  readonly header: Row;
  readonly items: Row[];
  readonly taxes: Row[];
  readonly paymentSchedule: Row[];
  readonly itemWiseTaxDetails: Row[];
}

const blank = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

/**
 * Fills and checks an order and works out its money. `header` is the whole header as it will be stored; `sent` and
 * `sentTaxes` its lines. Used by every save and by "Sửa đơn".
 */
export async function buildOrder(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  header: Row,
  sent: readonly Row[],
  sentTaxes: readonly Row[],
): Promise<OrderValues> {
  const out: Row = {};
  const supplierId = text(header.supplier);
  if (!supplierId)
    throw new DocumentError(
      'INVALID_VALUE',
      'Choose the supplier.',
      'supplier',
    );
  const supplier = await readSupplier(tx, supplierId);
  assertSupplierUsable(supplier);
  out.supplierName = supplier.name;
  const settings = await readSettingsGroup(tx, 'buying');
  const transactionDate = dateText(header.transactionDate) ?? today();
  out.transactionDate = transactionDate;
  const money = await currencyOf(tx, {
    currency: header.currency,
    conversionRate: header.conversionRate,
    fallback: supplier.currency,
    date: transactionDate,
  });
  out.currency = money.currency;
  out.conversionRate = money.conversionRate;
  out.partyAccountCurrency = money.currency;
  const priceList =
    text(header.buyingPriceList) ??
    supplier.priceList ??
    text(settings.buyingPriceList);
  out.buyingPriceList = priceList;
  // A price list carries no currency of its own: its prices are in the company's.
  out.priceListCurrency = priceList ? money.company : money.currency;
  out.plcConversionRate = 1;
  out.paymentTermsTemplate =
    text(header.paymentTermsTemplate) ?? supplier.paymentTerms;
  out.taxCategory = text(header.taxCategory) ?? supplier.taxCategory;

  if (!sent.length)
    refuse('PURCHASING_PO_NO_ITEMS', 'The order has no item line.', 'lines');
  const items = await readItems(
    tx,
    sent.map((row) => text(row.itemCode) ?? ''),
  );
  const closed = await deps.closed(tx);
  const stockOn = !closed.has('stock');
  // The short edition has no box for it: an item may always stand on several lines there (owner 2026-12-23).
  const manyLines =
    settings.allowMultipleItems === true || closed.has('fullEntry');
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const [index, raw] of sent.entries()) {
    const row: Row = { ...raw };
    const item = items.get(text(row.itemCode) ?? '');
    if (!item)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: choose the item.`,
        lineField(index, 'itemCode'),
      );
    if (!item.isPurchaseItem)
      refuse(
        'PURCHASING_PO_ITEM_NOT_PURCHASE',
        `${item.name} is not marked as bought.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    if (!manyLines && seen.has(item.id))
      refuse(
        'PURCHASING_PO_DUPLICATE_ITEM',
        `${item.name} is on the order twice.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    seen.add(item.id);
    row.itemName = text(row.itemName) ?? item.name;
    row.description = text(row.description) ?? item.description;
    row.itemGroup = item.itemGroup;
    const uom = text(row.uom) ?? item.purchaseUom ?? item.stockUom;
    row.uom = uom;
    // The factor is taken when the line is written and kept, whatever the item's units become later.
    let factor = numberOf(row.conversionFactor);
    if (!(factor > 0))
      factor = (await factorOf(tx, item.id, uom, lineField(index, 'uom')))
        .factor;
    row.conversionFactor = factor;
    row.stockUom = item.stockUom;
    const qty = numberOf(row.qty);
    if (!(qty > 0))
      refuse(
        'PURCHASING_PO_QTY',
        `Row ${index + 1}: the quantity must be above zero.`,
        lineField(index, 'qty'),
        { item: item.name },
      );
    row.stockQty = await toStock(
      tx,
      qty,
      factor,
      { uom, stockUom: item.stockUom },
      lineField(index, 'qty'),
    );
    const warehouse =
      text(row.warehouse) ?? text(header.setWarehouse) ?? item.defaultWarehouse;
    row.warehouse = warehouse;
    if (stockOn && item.isStockItem && !warehouse)
      refuse(
        'PURCHASING_PO_WAREHOUSE',
        `Choose the warehouse that receives ${item.name}.`,
        lineField(index, 'warehouse'),
        { item: item.name },
      );
    const scheduleDate =
      dateText(row.scheduleDate) ?? dateText(header.scheduleDate);
    if (!scheduleDate || scheduleDate < transactionDate)
      refuse(
        'PURCHASING_PO_SCHEDULE_DATE',
        `${item.name}: the needed day is required and not before the order date.`,
        lineField(index, 'scheduleDate'),
        { item: item.name },
      );
    row.scheduleDate = scheduleDate;
    const last = await lastBaseRate(tx, item.id);
    row.lastPurchaseRate = lastRateIn(last, factor, money.conversionRate);
    // A price of 0 typed as the price before its discount is not a missing one (#315).
    const typedNothing =
      row.priceListRate !== null &&
      row.priceListRate !== undefined &&
      row.priceListRate !== '' &&
      numberOf(row.priceListRate) === 0 &&
      (numberOf(row.discountPercentage) > 0 ||
        numberOf(row.discountAmount) > 0);
    if (!(numberOf(row.priceListRate) > 0) && !typedNothing && priceList) {
      const listed = await listedBuyingPrice(tx, priceList, item.id, uom, {
        company: money.company,
        currency: money.currency,
      });
      if (listed !== null) row.priceListRate = listed;
    }
    if (blank(row.rate)) {
      if (numberOf(row.priceListRate) > 0) delete row.rate;
      else if (settings.autoFillLastRate === true && last !== null)
        row.rate = row.lastPurchaseRate;
    } else if (numberOf(row.rate) < 0)
      refuse(
        'PURCHASING_PO_RATE',
        `${item.name}: the rate cannot be negative.`,
        lineField(index, 'rate'),
        { item: item.name },
      );
    row.receivedQty = numberOf(row.receivedQty);
    row.invoicedQty = numberOf(row.invoicedQty);
    rows.push(row);
  }
  out.scheduleDate = rows.map((row) => String(row.scheduleDate)).sort()[0];

  const taxes = await withItemTaxRows(tx, rows, sentTaxes, () =>
    templateTaxes(tx, text(header.taxesAndCharges)),
  );
  const result = await computeMoney(tx, {
    currency: money.currency,
    conversionRate: money.conversionRate,
    items: rows,
    taxes,
    applyDiscountOn: header.applyDiscountOn,
    additionalDiscountPercentage: header.additionalDiscountPercentage,
    discountAmount: header.discountAmount,
  });
  rows.forEach((row, index) => {
    const line = result.calc.items[index];
    Object.assign(row, lineMoney(result.calc, index), {
      basePriceListRate: line.basePriceListRate,
      itemTaxRate: line.itemTaxTemplate
        ? JSON.stringify(line.itemTaxRate)
        : null,
    });
  });
  const taxRows = taxes.map((row, index) => {
    const tax = result.calc.taxes[index];
    return {
      ...row,
      taxAmount: tax.taxAmount,
      taxAmountAfterDiscountAmount: tax.taxAmountAfterDiscountAmount,
      total: tax.total,
      baseTaxAmount: tax.baseTaxAmount,
      baseTotal: tax.baseTotal,
      baseTaxAmountAfterDiscountAmount: tax.baseTaxAmountAfterDiscountAmount,
      netAmount: tax.netAmount,
      baseNetAmount: tax.baseNetAmount,
    };
  });
  Object.assign(out, result.header);

  if (!blank(header.tcName) && !text(header.terms)) {
    const terms = await readTerms(tx, String(header.tcName));
    if (terms?.terms)
      out.terms = renderTerms(terms.terms, { ...header, ...out });
  }

  return {
    header: out,
    items: rows,
    taxes: taxRows,
    paymentSchedule: await schedule(
      tx,
      text(out.paymentTermsTemplate),
      transactionDate,
      { ...result.header, conversionRate: money.conversionRate },
      money.currency,
    ),
    itemWiseTaxDetails: result.calc.itemWiseTaxDetails.map((detail) => ({
      itemRow: String(detail.itemRow),
      taxRow: String(detail.taxRow),
      rate: detail.rate,
      amount: detail.amount,
      taxableAmount: detail.taxableAmount,
    })),
  };
}

/** The payments the order's terms announce (the invoice's schedule, counted from the order date). */
async function schedule(
  tx: DatabaseConnection,
  templateId: string | null,
  day: string,
  totals: Row,
  currency: string,
): Promise<Row[]> {
  if (!templateId || !(numberOf(totals.grandTotal) > 0)) return [];
  const template = await readTermsTemplate(tx, templateId);
  if (!template?.active) return [];
  const settings = await readSettings(tx);
  const terms = template.rows.map((row): PaymentTermInput => ({
    paymentTerm: text(row.paymentTerm),
    description: text(row.description),
    invoicePortion: numberOf(row.invoicePortion),
    discountType: text(row.discountType) as PaymentTermInput['discountType'],
    discount: numberOf(row.discount),
    modeOfPayment: text(row.modeOfPayment),
    dueDateBasedOn: text(
      row.dueDateBasedOn,
    ) as PaymentTermInput['dueDateBasedOn'],
    creditDays: numberOf(row.creditDays),
    creditMonths: numberOf(row.creditMonths),
    discountValidityBasedOn: text(
      row.discountValidityBasedOn,
    ) as PaymentTermInput['discountValidityBasedOn'],
    discountValidity: numberOf(row.discountValidity),
  }));
  const built = buildPaymentSchedule(
    {
      kind: 'purchase',
      totals: {
        grandTotal: numberOf(totals.grandTotal),
        baseGrandTotal: numberOf(totals.baseGrandTotal),
        roundedTotal: numberOf(totals.roundedTotal),
        totalAdvance: 0,
        baseRoundedTotal: numberOf(totals.baseRoundedTotal),
        conversionRate: numberOf(totals.conversionRate) || 1,
        currency,
      },
      postingDate: day,
      terms,
      rows: [],
    },
    { roundingMethod: settings.roundingMethod },
  );
  return built.rows.map((row) => ({ ...row }));
}

/** The stored lines of an order, by line key. */
export async function storedOrderLines(
  tx: DatabaseConnection,
  id: string,
): Promise<{
  items: Row[];
  taxes: Row[];
  paymentSchedule: Row[];
  itemWiseTaxDetails: Row[];
}> {
  const read = (table: string) =>
    tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  return {
    items: await read('purchaseOrderItems'),
    taxes: await read('purchaseOrderTaxes'),
    paymentSchedule: await read('purchaseOrderPaymentSchedules'),
    itemWiseTaxDetails: await read('purchaseOrderItemTaxDetails'),
  };
}

export const withoutKeys = (row: Row): Row => {
  const rest = { ...row };
  delete rest.id;
  delete rest.documentId;
  delete rest.sort;
  return rest;
};

/** Header fields whose change moves the money or the lines' defaults. */
const RECOMPUTE = [
  'supplier',
  'transactionDate',
  'scheduleDate',
  'setWarehouse',
  'currency',
  'conversionRate',
  'buyingPriceList',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'discountAmount',
  'paymentTermsTemplate',
  'tcName',
];

export function orderRules(
  deps: PurchasingDeps,
  /** Keeps the chain in step with the lines of a saved draft (`request-chain.ts`). */
  chain?: (context: DocumentRuleContext, id: string) => Promise<void>,
): DocumentRules {
  return {
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      // A change of what a default was taken from takes it again.
      if (before && 'supplier' in values && values.supplier !== before.supplier)
        for (const name of [
          'currency',
          'conversionRate',
          'buyingPriceList',
          'paymentTermsTemplate',
          'taxCategory',
        ])
          if (!(name in values)) header[name] = null;
      if (
        before &&
        !('conversionRate' in values) &&
        (values.currency ?? before.currency) !== before.currency
      )
        header.conversionRate = null;
      const stored =
        id !== undefined ? await storedOrderLines(tx, id) : undefined;
      const items = lines?.items ?? stored?.items ?? [];
      // Tax rows follow the template unless the person sends their own.
      const retaken =
        'taxesAndCharges' in values &&
        values.taxesAndCharges !== before?.taxesAndCharges;
      const taxes = lines?.taxes ?? (retaken ? [] : (stored?.taxes ?? []));
      const built = await buildOrder(tx, deps, header, items, taxes);
      await assertLinkedLines(tx, built.items, 'purchase');
      await assertQuotationLines(tx, text(header.supplier), built.items);
      Object.assign(values, built.header);
      replaceLines('items', built.items.map(withoutKeys));
      replaceLines('taxes', built.taxes.map(withoutKeys));
      replaceLines('paymentSchedule', built.paymentSchedule.map(withoutKeys));
      replaceLines(
        'itemWiseTaxDetails',
        built.itemWiseTaxDetails.map(withoutKeys),
      );
    },
    beforeCreate: (_context, values) => {
      values.transactionDate ??= today();
      return Promise.resolve();
    },
    // "Nhân bản" keeps the line's columns and not the links to the request and the quotation.
    afterCreate: async ({ tx }, { id }) => {
      await dropUnlinkedOrder(tx, id);
      await dropUnlinkedQuoted(tx, id);
    },
    afterUpdate: async (context, { id }) => {
      await chain?.(context, id);
    },
  };
}

export interface Below {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
}

/** The documents made from an order that are past draft. */
export async function submittedBelow(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Below[]> {
  const rows = await tx.query
    .selectFrom('docLinks')
    .innerJoin('docRegistry', 'docRegistry.key', 'docLinks.targetKey')
    .select([
      'docRegistry.type as type',
      'docRegistry.recordId as recordId',
      'docRegistry.number as number',
      'docRegistry.status as status',
    ])
    .where('docLinks.sourceKey', '=', docKey('purchaseOrder', orderId))
    .where('docLinks.sourceLineId', 'is', null)
    .execute<Row>();
  return rows
    .map((row) => ({
      type: String(row.type),
      id: String(row.recordId),
      number: text(row.number),
      status: String(row.status),
    }))
    .filter((row) => !['draft', 'returned', 'cancelled'].includes(row.status));
}

const listOf = (rows: readonly Below[]): string =>
  rows.map((row) => row.number ?? row.id).join(', ');

/** What a step of an order checks or undoes, in the step's transaction. */
export async function orderStep(
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
  },
): Promise<void> {
  const record = await tx.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!record) return;
  if (step.transition === 'submit' || step.transition === 'approve') {
    assertSupplierUsable(await readSupplier(tx, String(record.supplier)));
    const lines = await storedOrderLines(tx, step.id);
    if (!lines.items.length)
      refuse('PURCHASING_PO_NO_ITEMS', 'The order has no item line.', 'lines');
    if (numberOf(record.conversionRate) === 1) return;
    const items = await readItems(
      tx,
      lines.items.map((row) => String(row.itemCode)),
    );
    for (const [index, row] of lines.items.entries()) {
      if (numberOf(row.rate) > 0) continue;
      const name = items.get(String(row.itemCode))?.name ?? '';
      refuse(
        'PURCHASING_PO_RATE',
        `${name}: an order in a foreign currency needs a price.`,
        lineField(index, 'rate'),
        { item: name },
      );
    }
    return;
  }
  if (step.to === 'closed') {
    const pending = (await submittedBelow(tx, step.id)).filter(
      (row) => row.status === 'review',
    );
    if (pending.length)
      refuse(
        'PURCHASING_PO_CLOSE_PENDING',
        `Still waiting for approval: ${listOf(pending)}.`,
        undefined,
        { list: listOf(pending) },
      );
    return;
  }
  if (step.transition === 'cancel') {
    const below = await submittedBelow(tx, step.id);
    if (below.length)
      refuse(
        'PURCHASING_PO_HAS_DOCUMENTS',
        `The order already has ${listOf(below)}. Cancel these first.`,
        undefined,
        { list: listOf(below) },
      );
    // What was paid in advance stays paid, and no longer against this order.
    await delinkAdvanceOf(tx, 'purchaseOrder', step.id);
    await tx.query
      .updateTable('purchaseOrders')
      .set({ advancePaid: 0 })
      .where('id', '=', step.id)
      .execute();
  }
}
