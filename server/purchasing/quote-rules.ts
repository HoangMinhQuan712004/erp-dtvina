import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { readTerms, renderTerms } from '../accounting/terms.js';
import { factorOf, itemUnits, toStock } from '../catalogs/uom.js';
import type { DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';
import { computeMoney, lineMoney, templateTaxes } from './money.js';
import { NO_LAST_DAY } from './quote-types.js';
import { rfqLineOf, type RfqLine } from './quote-match.js';
import { OPEN_QUOTING_STATES } from './quote-links.js';
import { assertLinkedLines } from './request-links.js';
import {
  currencyOf,
  lineField,
  readItems,
  readSupplier,
  refuse,
  today,
  type Row,
  type SupplierView,
} from './shared.js';

/** What a save of a request for quotation or of a quotation fills in and checks (dot-3, mục 3 and 4). */

const SUMMARY_LENGTH = 500;

const summaryOf = (names: readonly string[]): string => {
  const all = [...new Set(names.filter(Boolean))].join(', ');
  return all.length > SUMMARY_LENGTH
    ? `${all.slice(0, SUMMARY_LENGTH - 1)}…`
    : all;
};

const blank = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

const withoutKeys = (row: Row): Row => {
  const rest = { ...row };
  delete rest.id;
  delete rest.documentId;
  delete rest.sort;
  return rest;
};

async function storedLines(
  tx: DatabaseConnection,
  table: string,
  id: string | undefined,
): Promise<Row[]> {
  if (id === undefined) return [];
  return (
    await tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>()
  ).map(withoutKeys);
}

function assertSupplierOpen(supplier: SupplierView): void {
  // A supplier held from ordering is still asked for prices; one no longer used is not.
  if (!supplier.active || supplier.isFrozen)
    throw new DocumentError(
      'INVALID_VALUE',
      `The supplier ${supplier.name} is not in use.`,
      'supplier',
    );
}

/** Item, unit, factor and stock quantity of one line. */
async function itemLine(
  tx: DatabaseConnection,
  row: Row,
  index: number,
  items: Awaited<ReturnType<typeof readItems>>,
  units: Awaited<ReturnType<typeof itemUnits>>,
  codes: { readonly qty: 'PURCHASING_RFQ_QTY' | 'PURCHASING_SQ_QTY' },
): Promise<void> {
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
  row.itemName = text(row.itemName) ?? item.name;
  row.description = text(row.description) ?? item.description;
  const uom = text(row.uom) ?? item.purchaseUom ?? item.stockUom;
  row.uom = uom;
  row.stockUom = item.stockUom;
  let factor = numberOf(row.conversionFactor);
  if (uom === item.stockUom) factor = 1;
  else if (!(factor > 0))
    factor =
      units[item.id]?.units.find((unit) => unit.uom === uom)?.factor ??
      (await factorOf(tx, item.id, uom, lineField(index, 'uom'))).factor;
  row.conversionFactor = factor;
  const qty = numberOf(row.qty);
  if (!(qty > 0))
    refuse(
      codes.qty,
      `${item.name}: the quantity must be above zero.`,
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
}

// ------------------------------------------------------- request for quotation

const RFQ_RECOMPUTE = [
  'transactionDate',
  'scheduleDate',
  'deliveryWarehouse',
  'tcName',
];

export function rfqRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.transactionDate ??= today();
      return Promise.resolve();
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !RFQ_RECOMPUTE.some((name) => name in values))
        return;
      const header: Row = { ...before, ...values };
      const sent =
        lines?.items ?? (await storedLines(tx, 'requestForQuotationItems', id));
      const asked =
        lines?.suppliers ??
        (await storedLines(tx, 'requestForQuotationSuppliers', id));
      if (!sent.length)
        refuse(
          'PURCHASING_RFQ_NO_ITEMS',
          'The request has no item line.',
          'lines',
        );
      if (!asked.length)
        refuse(
          'PURCHASING_RFQ_NO_SUPPLIER',
          'Choose at least one supplier.',
          'lines',
        );
      const ids = sent.map((row) => text(row.itemCode) ?? '');
      const items = await readItems(tx, ids);
      const units = await itemUnits(tx, ids.filter(Boolean));
      const rows: Row[] = [];
      for (const [index, raw] of sent.entries()) {
        const row: Row = { ...raw };
        await itemLine(tx, row, index, items, units, {
          qty: 'PURCHASING_RFQ_QTY',
        });
        row.warehouse =
          text(row.warehouse) ?? text(header.deliveryWarehouse) ?? null;
        row.scheduleDate =
          dateText(row.scheduleDate) ?? dateText(header.scheduleDate);
        rows.push(row);
      }
      await assertLinkedLines(tx, rows, 'purchase');

      const seen = new Set<string>();
      const suppliers: Row[] = [];
      for (const [index, raw] of asked.entries()) {
        const supplierId = text(raw.supplier);
        if (!supplierId)
          throw new DocumentError(
            'INVALID_VALUE',
            `Row ${index + 1}: choose the supplier.`,
            `lines.suppliers.${index}.supplier`,
          );
        const supplier = await readSupplier(tx, supplierId);
        assertSupplierOpen(supplier);
        if (seen.has(supplierId))
          refuse(
            'PURCHASING_RFQ_DUPLICATE_SUPPLIER',
            `${supplier.name} is chosen twice.`,
            `lines.suppliers.${index}.supplier`,
            { supplier: supplier.name },
          );
        seen.add(supplierId);
        const contact = await tx.query
          .selectFrom('suppliers')
          .select(['email', 'contactPerson'])
          .where('id', '=', supplierId)
          .executeTakeFirst<Row>();
        suppliers.push({
          ...raw,
          supplierName: supplier.name,
          contactPerson:
            text(raw.contactPerson) ?? text(contact?.contactPerson),
          email: text(raw.email) ?? text(contact?.email),
          sendEmail: raw.sendEmail === undefined ? true : flag(raw.sendEmail),
          // What only sending and the quotations write: a copy of a request starts with none of it.
          emailSentAt: null,
          emailKey: null,
          quoteStatus: 'pending',
        });
      }
      values.transactionDate = dateText(header.transactionDate) ?? today();
      values.itemSummary = summaryOf(rows.map((row) => String(row.itemName)));
      values.supplierSummary = summaryOf(
        suppliers.map((row) => String(row.supplierName)),
      );
      values.supplierCount = suppliers.length;
      if (!blank(header.tcName) && !text(header.terms)) {
        const terms = await readTerms(tx, String(header.tcName));
        if (terms?.terms) values.terms = renderTerms(terms.terms, header);
      }
      replaceLines('items', rows);
      replaceLines('suppliers', suppliers);
    },
  };
}

// --------------------------------------------------------- supplier quotation

export interface RfqHead {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
}

/** The request a quotation answers: open, and asking this supplier. */
export async function assertQuoting(
  tx: DatabaseConnection,
  rfqId: string,
  supplier: SupplierView,
): Promise<RfqHead> {
  const header = await tx.query
    .selectFrom('requestForQuotations')
    .select(['id', 'number', 'status'])
    .where('id', '=', rfqId)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError(
      'INVALID_VALUE',
      'The request for quotation does not exist.',
      'requestForQuotation',
    );
  const number = text(header.number) ?? '';
  if (header.status === 'closed')
    refuse(
      'PURCHASING_RFQ_CLOSED',
      `The request ${number} is closed.`,
      'requestForQuotation',
      { number },
    );
  if (!OPEN_QUOTING_STATES.includes(String(header.status)))
    refuse(
      'PURCHASING_RFQ_NOT_APPROVED',
      `The request ${number} is not approved.`,
      'requestForQuotation',
      { number },
    );
  const asked = await tx.query
    .selectFrom('requestForQuotationSuppliers')
    .select(['id'])
    .where('documentId', '=', rfqId)
    .where('supplier', '=', supplier.id)
    .executeTakeFirst<Row>();
  if (!asked)
    refuse(
      'PURCHASING_SQ_RFQ_SUPPLIER',
      `${supplier.name} is not in the request ${number}.`,
      'supplier',
      { supplier: supplier.name, number },
    );
  return {
    id: rfqId,
    number: text(header.number),
    status: String(header.status),
  };
}

export async function rfqLines(
  tx: DatabaseConnection,
  rfqId: string,
): Promise<RfqLine[]> {
  return (
    await tx.query
      .selectFrom('requestForQuotationItems')
      .selectAll()
      .where('documentId', '=', rfqId)
      .orderBy('sort')
      .execute<Row>()
  ).map((row) => ({
    id: String(row.id),
    itemCode: String(row.itemCode),
    stockQty: numberOf(row.stockQty),
    row,
  }));
}

const SQ_RECOMPUTE = [
  'supplier',
  'transactionDate',
  'validTill',
  'requestForQuotation',
  'currency',
  'conversionRate',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'discountAmount',
  'paymentTermsTemplate',
  'tcName',
];

export function quotationRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.transactionDate ??= today();
      return Promise.resolve();
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !SQ_RECOMPUTE.some((name) => name in values))
        return;
      const header: Row = { ...before, ...values };
      // A change of supplier takes its defaults again.
      if (before && 'supplier' in values && values.supplier !== before.supplier)
        for (const name of [
          'currency',
          'conversionRate',
          'taxCategory',
          'paymentTermsTemplate',
        ])
          if (!(name in values)) header[name] = null;
      if (
        before &&
        !('conversionRate' in values) &&
        (values.currency ?? before.currency) !== before.currency
      )
        header.conversionRate = null;
      const supplierId = text(header.supplier);
      if (!supplierId)
        throw new DocumentError(
          'INVALID_VALUE',
          'Choose the supplier.',
          'supplier',
        );
      const supplier = await readSupplier(tx, supplierId);
      assertSupplierOpen(supplier);
      const out: Row = { supplierName: supplier.name };
      const transactionDate = dateText(header.transactionDate) ?? today();
      out.transactionDate = transactionDate;
      const validTill = dateText(header.validTill);
      if (validTill && validTill < transactionDate)
        refuse(
          'PURCHASING_SQ_VALID_TILL',
          'The last day of the price is before the quotation date.',
          'validTill',
        );
      out.validThrough = validTill ?? NO_LAST_DAY;
      const money = await currencyOf(tx, {
        currency: header.currency,
        conversionRate: header.conversionRate,
        fallback: supplier.currency,
        date: transactionDate,
      });
      out.currency = money.currency;
      out.conversionRate = money.conversionRate;
      out.paymentTermsTemplate =
        text(header.paymentTermsTemplate) ?? supplier.paymentTerms;
      out.taxCategory = text(header.taxCategory) ?? supplier.taxCategory;

      const rfqId = text(header.requestForQuotation);
      const rfq = rfqId ? await assertQuoting(tx, rfqId, supplier) : null;
      out.rfqNumber = rfq?.number ?? null;
      const asked = rfqId ? await rfqLines(tx, rfqId) : [];

      const sent =
        lines?.items ?? (await storedLines(tx, 'supplierQuotationItems', id));
      if (!sent.length)
        refuse(
          'PURCHASING_SQ_NO_ITEMS',
          'The quotation has no item line.',
          'lines',
        );
      const ids = sent.map((row) => text(row.itemCode) ?? '');
      const items = await readItems(tx, ids);
      const units = await itemUnits(tx, ids.filter(Boolean));
      const taken = new Set<string>();
      const rows: Row[] = [];
      for (const [index, raw] of sent.entries()) {
        const row: Row = { ...raw };
        await itemLine(tx, row, index, items, units, {
          qty: 'PURCHASING_SQ_QTY',
        });
        row.itemGroup = items.get(String(row.itemCode))?.itemGroup ?? null;
        if (numberOf(row.rate) < 0 || numberOf(row.priceListRate) < 0)
          refuse(
            'PURCHASING_PO_RATE',
            `Row ${index + 1}: the rate cannot be negative.`,
            lineField(index, 'rate'),
            { item: String(row.itemName) },
          );
        // A price typed as the unit price alone is the price before discount too: no price list is read.
        if (blank(row.rate) && numberOf(row.priceListRate) > 0) delete row.rate;
        row.orderedQty = 0;
        // The line of the request it answers, and through it the material request: worked out here, never trusted.
        const match = rfqLineOf(row, asked, taken);
        if (match) taken.add(match.id);
        row.requestForQuotationItem = match?.id ?? null;
        row.materialRequest = text(match?.row.materialRequest);
        row.materialRequestItem = text(match?.row.materialRequestItem);
        rows.push(row);
      }

      const retaken =
        'taxesAndCharges' in values &&
        values.taxesAndCharges !== before?.taxesAndCharges;
      const storedTaxes = retaken
        ? []
        : await storedLines(tx, 'supplierQuotationTaxes', id);
      const given = lines?.taxes ?? storedTaxes;
      const taxes = given.length
        ? given.map((row) => ({ ...row }))
        : await templateTaxes(tx, text(header.taxesAndCharges));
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
          baseTaxAmountAfterDiscountAmount:
            tax.baseTaxAmountAfterDiscountAmount,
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
      Object.assign(values, out);
      replaceLines('items', rows);
      replaceLines('taxes', taxRows);
    },
  };
}
