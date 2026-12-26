import type { DatabaseConnection } from '@nocobase/db';
import {
  buildPaymentSchedule,
  type PaymentTermInput,
} from '@erp2/accounting-calc';

import { addressesOf, isAddress } from '../accounting/accounting-mail.js';
import { readTermsTemplate } from '../accounting/invoice-store.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { readTerms, renderTerms } from '../accounting/terms.js';
import { getTaxTemplate } from '../accounting/tax-rules.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import { DocumentError } from '../documents/values.js';
import {
  computeMoney,
  lineMoney,
  templateTaxes,
  withItemTaxRows,
} from '../purchasing/money.js';
import { lastBaseRate } from '../purchasing/shared.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import {
  addDays,
  assertCustomerUsable,
  currencyOf,
  dateText,
  lineField,
  QUOTATION_VALID_DAYS,
  readCustomer,
  readItems,
  refuse,
  today,
  type Row,
  type SalesDeps,
} from './shared.js';
import { listedPrice } from './list-price.js';

/** The rules the head and the lines of a quotation and of a sales order share (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md 1 and 2). */

export type SalesKind = 'quotation' | 'order' | 'delivery';

export interface SalesValues {
  /** The header values the rules filled. */
  readonly header: Row;
  readonly items: Row[];
  readonly taxes: Row[];
  readonly paymentSchedule: Row[];
  readonly itemWiseTaxDetails: Row[];
}

/** What the caller may do that others may not (read before the write transaction opens, `DocumentRules.prepare`). */
export interface SalesRights {
  /** Holds the role of the setting `overrideRateRole`: a rate that differs from the quotation's is let through. */
  readonly overrideRate: boolean;
}

const blank = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

const EPSILON = 1e-9;

/** The line of a quotation an order line was made from, with the head that owns it. */
interface QuotedLine {
  readonly row: Row;
  readonly head: Row;
}

async function quotedLine(
  tx: DatabaseConnection,
  id: string,
): Promise<QuotedLine | undefined> {
  const row = await tx.query
    .selectFrom('quotationItems')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return undefined;
  const head = await tx.query
    .selectFrom('quotations')
    .selectAll()
    .where('id', '=', String(row.documentId))
    .executeTakeFirst<Row>();
  return head ? { row, head } : undefined;
}

/** The line of a sales order a delivery note line was made from, with the head that owns it. */
async function orderedLine(
  tx: DatabaseConnection,
  id: string,
): Promise<QuotedLine | undefined> {
  const row = await tx.query
    .selectFrom('salesOrderItems')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return undefined;
  const head = await tx.query
    .selectFrom('salesOrders')
    .selectAll()
    .where('id', '=', String(row.documentId))
    .executeTakeFirst<Row>();
  return head ? { row, head } : undefined;
}

/**
 * Fills and checks a quotation, an order or a delivery note and works out its money. `header` is the whole header as it will be stored; `sent` and
 * `sentTaxes` its lines. Used by every save and by "Sửa đơn".
 */
export async function buildSalesDocument(
  tx: DatabaseConnection,
  deps: SalesDeps,
  kind: SalesKind,
  header: Row,
  sent: readonly Row[],
  sentTaxes: readonly Row[],
  rights: SalesRights,
): Promise<SalesValues> {
  const out: Row = {};
  const customerId = text(header.customer);
  if (!customerId)
    throw new DocumentError(
      'INVALID_VALUE',
      'Choose the customer.',
      'customer',
    );
  const customer = await readCustomer(tx, customerId);
  assertCustomerUsable(customer);
  out.customerName = customer.name;
  out.customerAddress = text(header.customerAddress) ?? customer.address;
  out.contactPerson = text(header.contactPerson) ?? customer.contactName;
  // The email of the person to contact: typed, else the customer's (the first address when it holds several).
  const typedEmail = text(header.contactEmail);
  if (typedEmail && !isAddress(typedEmail))
    throw new DocumentError(
      'INVALID_VALUE',
      'Write one email address, such as ten@congty.vn.',
      'contactEmail',
    );
  out.contactEmail =
    typedEmail ?? addressesOf(customer.email).find(isAddress) ?? null;
  const settings = await readSettingsGroup(tx, 'selling');
  // The day of a delivery note is the day it left (`postingDate`); the others have a `transactionDate`.
  const dayKey = kind === 'delivery' ? 'postingDate' : 'transactionDate';
  const transactionDate = dateText(header[dayKey]) ?? today();
  out[dayKey] = transactionDate;
  const money = await currencyOf(tx, {
    currency: header.currency,
    conversionRate: header.conversionRate,
    fallback: customer.currency,
    date: transactionDate,
  });
  out.currency = money.currency;
  out.conversionRate = money.conversionRate;
  out.partyAccountCurrency = money.currency;
  const priceList =
    text(header.sellingPriceList) ??
    customer.priceList ??
    text(settings.sellingPriceList);
  out.sellingPriceList = priceList;
  // A price list carries no currency of its own: its prices are in the company's.
  out.priceListCurrency = priceList ? money.company : money.currency;
  out.plcConversionRate = 1;
  out.paymentTermsTemplate =
    text(header.paymentTermsTemplate) ?? customer.paymentTerms;
  out.taxCategory = text(header.taxCategory) ?? customer.taxCategory;
  out.taxesAndCharges =
    text(header.taxesAndCharges) ??
    (
      await getTaxTemplate(tx, {
        type: 'sales',
        party: customer.id,
        partyGroup: customer.group,
        taxCategory: text(out.taxCategory),
        postingDate: transactionDate,
      })
    ).template;

  if (kind === 'quotation') {
    const validTill =
      dateText(header.validTill) ??
      addDays(transactionDate, QUOTATION_VALID_DAYS);
    if (validTill < transactionDate)
      refuse(
        'SALES_VALID_TILL',
        'The last day of the quotation is before its date.',
        'validTill',
      );
    out.validTill = validTill;
  }

  if (!sent.length)
    refuse('SALES_NO_ITEMS', 'The document has no item line.', 'lines');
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
  const quoted = new Map<string, QuotedLine | undefined>();
  const ordered = new Map<string, QuotedLine | undefined>();
  const defaultDelivery = dateText(header.deliveryDate);
  for (const [index, raw] of sent.entries()) {
    const row: Row = { ...raw };
    const item = items.get(text(row.itemCode) ?? '');
    if (!item)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: choose the item.`,
        lineField(index, 'itemCode'),
      );
    if (!item.isSalesItem)
      refuse(
        'SALES_ITEM_NOT_SALEABLE',
        `${item.name} is not marked as sold.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    row.itemName = text(row.itemName) ?? item.name;
    row.description = text(row.description) ?? item.description;
    row.itemGroup = item.itemGroup;
    const uom = text(row.uom) ?? item.stockUom;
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
        'SALES_QTY',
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
      kind !== 'quotation'
        ? (text(row.warehouse) ??
          text(header.setWarehouse) ??
          item.defaultWarehouse)
        : (text(row.warehouse) ?? text(header.setWarehouse));
    row.warehouse = warehouse;
    if (kind !== 'quotation' && stockOn && item.isStockItem && !warehouse)
      refuse(
        'SALES_WAREHOUSE_REQUIRED',
        `Choose the warehouse that delivers ${item.name}.`,
        lineField(index, 'warehouse'),
        { item: item.name },
      );
    if (kind === 'order') {
      const deliveryDate = dateText(row.deliveryDate) ?? defaultDelivery;
      if (!deliveryDate || deliveryDate < transactionDate)
        refuse(
          'SALES_DELIVERY_DATE_BEFORE_ORDER',
          `${item.name}: the delivery day is required and not before the order date.`,
          lineField(index, 'deliveryDate'),
          { item: item.name },
        );
      row.deliveryDate = deliveryDate;
    }
    const quotationItem = text(row.quotationItem);
    const key = [
      item.id,
      text(row.description) ?? '',
      warehouse ?? '',
      quotationItem ?? text(row.soDetail) ?? '',
      text(row.batchNo) ?? '',
    ].join('|');
    if (!manyLines && seen.has(key))
      refuse(
        'SALES_DUPLICATE_ITEM',
        `${item.name} is on the document twice.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    seen.add(key);
    // A price of 0 typed as the price before its discount is not a missing one (#315).
    const typedNothing =
      row.priceListRate !== null &&
      row.priceListRate !== undefined &&
      row.priceListRate !== '' &&
      numberOf(row.priceListRate) === 0 &&
      (numberOf(row.discountPercentage) > 0 ||
        numberOf(row.discountAmount) > 0);
    if (!(numberOf(row.priceListRate) > 0) && !typedNothing && priceList) {
      const listed = await listedPrice(tx, settings, priceList, item.id, uom);
      // A price list of another currency cannot be read into the document's.
      if (listed !== null && out.priceListCurrency === money.currency)
        row.priceListRate = listed;
    }
    if (blank(row.rate) && numberOf(row.priceListRate) > 0) delete row.rate;
    if (numberOf(row.rate) < 0 && settings.allowNegativeRates !== true)
      refuse(
        'SALES_RATE',
        `${item.name}: the rate cannot be negative.`,
        lineField(index, 'rate'),
        { item: item.name },
      );
    if (kind === 'order') {
      row.deliveredQty = numberOf(row.deliveredQty);
      row.invoicedQty = numberOf(row.invoicedQty);
      row.returnedQty = numberOf(row.returnedQty);
      if (quotationItem) {
        if (!quoted.has(quotationItem))
          quoted.set(quotationItem, await quotedLine(tx, quotationItem));
        const source = quoted.get(quotationItem);
        if (!source)
          refuse(
            'SALES_QUOTATION_MISMATCH',
            `${item.name}: the quotation line does not exist.`,
            lineField(index, 'quotationItem'),
            { item: item.name },
          );
        // sales_order.py `validate_with_previous_doc`: the same customer, item and unit as the quotation it comes from.
        if (
          text(source.head.customer) !== customerId ||
          text(source.row.itemCode) !== item.id ||
          text(source.row.uom) !== uom ||
          Math.abs(numberOf(source.row.conversionFactor) - factor) > EPSILON
        )
          refuse(
            'SALES_QUOTATION_MISMATCH',
            `${item.name}: it does not match the quotation.`,
            lineField(index, 'quotationItem'),
            { item: item.name, number: text(source.head.number) ?? '' },
          );
        row.quotation = String(source.head.id);
        // sales_order.py `validate_maintain_same_rate`: the price of the quotation stays unless the setting is off.
        const quotedRate = numberOf(source.row.rate);
        if (
          settings.maintainSameRate === true &&
          settings.maintainSameRateAction !== 'warn' &&
          !rights.overrideRate &&
          quotedRate > 0 &&
          !blank(row.rate) &&
          Math.abs(numberOf(row.rate) - quotedRate) >
            10 ** -precisionOf(money.currency) / 2
        )
          refuse(
            'SALES_RATE_CHANGED',
            `${item.name}: the rate differs from the quotation's.`,
            lineField(index, 'rate'),
            { item: item.name },
          );
        if (blank(row.rate) && !(numberOf(row.priceListRate) > 0))
          row.rate = quotedRate;
      }
    } else if (kind === 'quotation') row.orderedQty = numberOf(row.orderedQty);
    else {
      row.invoicedQty = numberOf(row.invoicedQty);
      row.returnedQty = numberOf(row.returnedQty);
      const soDetail = text(row.soDetail);
      if (soDetail) {
        if (!ordered.has(soDetail))
          ordered.set(soDetail, await orderedLine(tx, soDetail));
        const source = ordered.get(soDetail);
        if (!source)
          refuse(
            'SALES_ORDER_MISMATCH',
            `${item.name}: the order line does not exist.`,
            lineField(index, 'soDetail'),
            { item: item.name },
          );
        // delivery_note.py `validate_with_previous_doc`: the same customer, item and unit as the order it is made from.
        if (
          text(source.head.customer) !== customerId ||
          text(source.row.itemCode) !== item.id ||
          text(source.row.uom) !== uom ||
          Math.abs(numberOf(source.row.conversionFactor) - factor) > EPSILON
        )
          refuse(
            'SALES_ORDER_MISMATCH',
            `${item.name}: it does not match the order.`,
            lineField(index, 'soDetail'),
            { item: item.name, number: text(source.head.number) ?? '' },
          );
        row.againstSalesOrder = String(source.head.id);
        // The price of the order goes with the goods; the person who may not see prices never sends one.
        if (blank(row.rate) && !(numberOf(row.priceListRate) > 0)) {
          row.priceListRate = source.row.priceListRate;
          row.discountPercentage = source.row.discountPercentage;
          row.discountAmount = source.row.discountAmount;
          row.rate = source.row.rate;
          row.itemTaxTemplate =
            text(row.itemTaxTemplate) ?? source.row.itemTaxTemplate;
        }
      }
    }
    rows.push(row);
  }
  if (kind === 'order')
    out.deliveryDate = rows.map((row) => String(row.deliveryDate)).sort()[0];

  const taxes = await withItemTaxRows(
    tx,
    rows,
    sentTaxes,
    () => templateTaxes(tx, text(out.taxesAndCharges), 'sales'),
    'sales',
  );
  const result = await computeMoney(tx, {
    kind: 'sales',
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
  if (settings.validateSellingPrice === true)
    await assertAboveCost(tx, rows, items);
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
  if (kind === 'order')
    // An order of services only has nothing to deliver, whatever the setting says (#277): no note is offered,
    // no list waits for one, and billing it finishes it.
    out.skipDeliveryNote =
      rows.length > 0 &&
      rows.every((row) => !items.get(String(row.itemCode))?.isStockItem);

  if (!blank(header.tcName) && !text(header.terms)) {
    const terms = await readTerms(tx, String(header.tcName));
    if (terms?.terms)
      out.terms = renderTerms(terms.terms, { ...header, ...out });
  }

  return {
    header: out,
    items: rows,
    taxes: taxRows,
    paymentSchedule:
      kind === 'delivery'
        ? []
        : await schedule(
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

/**
 * selling_controller.py `validate_selling_price` (:400): a rate below the last purchase rate, or for an item kept in stock below its
 * last valuation rate, both per the line's unit and in the company's currency, is refused.
 */
async function assertAboveCost(
  tx: DatabaseConnection,
  rows: readonly Row[],
  items: ReadonlyMap<string, { name: string; isStockItem: boolean }>,
): Promise<void> {
  for (const [index, row] of rows.entries()) {
    const item = items.get(String(row.itemCode));
    if (!item) continue;
    const factor = numberOf(row.conversionFactor) || 1;
    const baseRate = numberOf(row.baseRate);
    const last = await lastBaseRate(tx, String(row.itemCode));
    const fail = (floor: number) =>
      refuse(
        'SALES_PRICE_BELOW_COST',
        `${item.name}: the rate is below the cost, ${roundTo(floor, 2)} at least.`,
        lineField(index, 'rate'),
        { item: item.name, floor: roundTo(floor, 2) },
      );
    if (last !== null && baseRate < roundTo(last * factor, 9) - EPSILON)
      fail(last * factor);
    if (!item.isStockItem) continue;
    const valuation = await tx.query
      .selectFrom('stockLedgerEntries')
      .select(['valuationRate'])
      .where('itemCode', '=', String(row.itemCode))
      .where('valuationRate', '>', 0)
      .orderBy('postingDatetime', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    const cost = numberOf(valuation?.valuationRate) * factor;
    if (cost > 0 && baseRate < roundTo(cost, 9) - EPSILON) fail(cost);
  }
}

/** The payments the document's terms announce (the invoice's schedule, counted from the document date). */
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
      kind: 'sales',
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

/** The stored lines of a quotation or an order, by line key. */
export async function storedLines(
  tx: DatabaseConnection,
  kind: SalesKind,
  id: string,
): Promise<{
  items: Row[];
  taxes: Row[];
  paymentSchedule: Row[];
  itemWiseTaxDetails: Row[];
}> {
  const prefix =
    kind === 'order'
      ? 'salesOrder'
      : kind === 'delivery'
        ? 'deliveryNote'
        : 'quotation';
  const read = (table: string) =>
    tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  return {
    items: await read(`${prefix}Items`),
    // The tables are shared in shape with buying: `category` and `addDeductTax` are not fields of a sales tax row, and a save
    // that carries the stored rows over would be refused for naming them.
    taxes: (await read(`${prefix}Taxes`)).map(
      ({ category: _category, addDeductTax: _addDeductTax, ...row }) => row,
    ),
    paymentSchedule:
      kind === 'delivery' ? [] : await read(`${prefix}PaymentSchedules`),
    itemWiseTaxDetails: await read(`${prefix}ItemTaxDetails`),
  };
}

export const withoutKeys = (row: Row): Row => {
  const rest = { ...row };
  delete rest.id;
  delete rest.documentId;
  delete rest.sort;
  return rest;
};
