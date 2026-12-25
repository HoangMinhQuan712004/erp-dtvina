import { PURCHASE_TAX_FIELDS } from '../accounting/invoice-fields.js';
import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentFieldGroup,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import { orderedPercent, quotedPercent } from './quote-progress.js';
import { PURCHASING_SUBSYSTEM } from './types.js';

/**
 * Yêu cầu báo giá và Báo giá nhà cung cấp (docs/design/mua-hang-fields/dot-3-yeu-cau-va-hoi-gia.md, mục 3 và 4).
 * Their tables are `database/main/migrations/202612190200_quotations.ts`; a change to a field here needs a new
 * migration. Neither posts anything. The rules are `quote-rules.ts`.
 *
 * A request for quotation and its quotations are tied by `supplierQuotations.requestForQuotation`, not by a document
 * link: a link would make the request a source that closes once every supplier answered, and a supplier may still send
 * a second quotation then.
 */
export const REQUEST_FOR_QUOTATION = 'requestForQuotation';
export const SUPPLIER_QUOTATION = 'supplierQuotation';

export const RFQ_COLLECTION = 'requestForQuotations';
export const RFQ_ITEMS_COLLECTION = 'requestForQuotationItems';
export const RFQ_SUPPLIERS_COLLECTION = 'requestForQuotationSuppliers';
export const SQ_COLLECTION = 'supplierQuotations';
export const SQ_ITEMS_COLLECTION = 'supplierQuotationItems';

export const QUOTE_STATUSES = ['pending', 'received'] as const;

/** `validThrough` of a quotation with no last day: filters compare one column instead of "empty or later". */
export const NO_LAST_DAY = '9999-12-31';

const MONEY = [21, 9] as const;

const fieldsOf = (ns: string) => {
  const field = (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `purchasingDocs.${ns}.fields.${name}`,
  });
  return {
    str: (name: string, maxLength = 255, extra: object = {}) =>
      field(name, { type: 'string', maxLength, ...extra }),
    txt: (name: string) => field(name, { type: 'text' }),
    num: (name: string, extra: object = {}) =>
      field(name, { type: 'decimal', digits: MONEY, ...extra }),
    pct: (name: string) =>
      field(name, { type: 'decimal', digits: [9, 4] as const }),
    int: (name: string) => field(name, { type: 'integer' }),
    date: (name: string, extra: object = {}) =>
      field(name, { type: 'date', filterable: true, ...extra }),
    flag: (name: string, fallback = false) =>
      field(name, { type: 'boolean', default: fallback }),
    at: (name: string) => field(name, { type: 'datetime', noCopy: true }),
    cat: (name: string, catalog: string) =>
      field(name, { type: 'catalog', catalog, filterable: true }),
  };
};

const r = fieldsOf('rfq');
const ri = fieldsOf('rfqItem');
const rs = fieldsOf('rfqSupplier');
const q = fieldsOf('quotation');
const qi = fieldsOf('quotationItem');

export function requestForQuotationType(
  onStep?: DocumentTypeDefinition['onStep'],
): DocumentType {
  return defineDocumentType({
    onStep,
    key: REQUEST_FOR_QUOTATION,
    collection: RFQ_COLLECTION,
    kind: 'document',
    title: 'purchasingDocs.rfq.title',
    subsystem: PURCHASING_SUBSYSTEM,
    numbering: {
      pattern: 'YCBG-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'transactionDate',
    },
    fields: {
      transactionDate: r.date('transactionDate'),
      scheduleDate: r.date('scheduleDate'),
      deliveryWarehouse: r.cat('deliveryWarehouse', 'warehouse'),
      subject: r.str('subject', 255, { searchable: true }),
      messageToSupplier: r.txt('messageToSupplier'),
      tcName: r.cat('tcName', 'termsAndConditions'),
      terms: r.txt('terms'),
      remarks: r.txt('remarks'),
      itemSummary: r.str('itemSummary', 500, {
        searchable: true,
        noCopy: true,
      }),
      supplierSummary: r.str('supplierSummary', 500, {
        searchable: true,
        noCopy: true,
      }),
      supplierCount: r.int('supplierCount'),
    },
    lines: [
      {
        key: 'items',
        collection: RFQ_ITEMS_COLLECTION,
        title: 'purchasingDocs.rfq.lines.items',
        fields: {
          itemCode: ri.cat('itemCode', 'item'),
          itemName: ri.str('itemName'),
          description: ri.txt('description'),
          qty: ri.num('qty'),
          uom: ri.cat('uom', 'uom'),
          conversionFactor: { ...ri.num('conversionFactor'), derived: 'shortEntry' as const },
          stockUom: ri.str('stockUom', 64),
          stockQty: ri.num('stockQty'),
          warehouse: ri.cat('warehouse', 'warehouse'),
          scheduleDate: ri.date('scheduleDate'),
          materialRequest: ri.str('materialRequest', 64),
          materialRequestItem: ri.str('materialRequestItem', 64),
        },
      },
      {
        key: 'suppliers',
        collection: RFQ_SUPPLIERS_COLLECTION,
        title: 'purchasingDocs.rfq.lines.suppliers',
        fields: {
          supplier: rs.cat('supplier', 'supplier'),
          supplierName: rs.str('supplierName'),
          contactPerson: rs.str('contactPerson'),
          email: rs.str('email'),
          sendEmail: rs.flag('sendEmail', true),
          emailSentAt: rs.at('emailSentAt'),
          emailKey: rs.str('emailKey', 64, { noCopy: true }),
          quoteStatus: {
            type: 'choice',
            title: 'purchasingDocs.rfqSupplier.fields.quoteStatus',
            options: QUOTE_STATUSES.map((value) => ({
              value,
              title: `purchasingDocs.options.quoteStatus.${value}`,
            })),
            default: 'pending',
          },
        },
      },
    ],
    afterApproval: { fields: ['remarks'] },
    process: {
      execution: {
        parts: [
          {
            key: 'quoted',
            type: SUPPLIER_QUOTATION,
            title: 'purchasingDocs.rfq.parts.quoted',
            progress: quotedPercent,
          },
        ],
      },
      draftsBelowDoNotCount: true,
      closeWithoutBelow: true,
      rules: {
        submit: async ({ lineCount }) => {
          if (!(await lineCount('items')))
            return {
              code: 'PURCHASING_RFQ_NO_ITEMS',
              field: 'lines',
              message: 'The request has no item line.',
            };
          return (
            (await lineCount('suppliers')) > 0 || {
              code: 'PURCHASING_RFQ_NO_SUPPLIER',
              field: 'lines',
              message: 'Choose at least one supplier.',
            }
          );
        },
      },
    },
  });
}

const HEADER_MONEY = [
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'baseGrandTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'roundedTotal',
  'baseRoundedTotal',
  'discountAmount',
  'baseDiscountAmount',
] as const;

const LINE_PRICES = [
  'priceListRate',
  'discountPercentage',
  'discountAmount',
  'rate',
  'amount',
  'netRate',
  'netAmount',
  'baseRate',
  'baseAmount',
  'baseNetRate',
  'baseNetAmount',
] as const;

/** Nhóm thông tin "Giá", as on the purchase order. */
const quotationPrices: DocumentFieldGroup = {
  key: 'cost',
  title: 'docs.groups.cost',
  fields: [
    ...HEADER_MONEY,
    'inWords',
    'baseInWords',
    'additionalDiscountPercentage',
  ],
  lines: {
    items: [...LINE_PRICES],
    taxes: [
      'rate',
      'taxAmount',
      'taxAmountAfterDiscountAmount',
      'total',
      'baseTaxAmount',
      'baseTotal',
      'baseTaxAmountAfterDiscountAmount',
      'netAmount',
      'baseNetAmount',
    ],
  },
};

export function supplierQuotationType(
  onStep?: DocumentTypeDefinition['onStep'],
): DocumentType {
  return defineDocumentType({
    onStep,
    key: SUPPLIER_QUOTATION,
    collection: SQ_COLLECTION,
    kind: 'document',
    title: 'purchasingDocs.quotation.title',
    subsystem: PURCHASING_SUBSYSTEM,
    numbering: {
      pattern: 'BGNCC-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'transactionDate',
    },
    fields: {
      supplier: q.cat('supplier', 'supplier'),
      supplierName: q.str('supplierName', 255, { searchable: true }),
      transactionDate: q.date('transactionDate'),
      validTill: q.date('validTill'),
      validThrough: q.date('validThrough', { noCopy: true }),
      quotationNumber: q.str('quotationNumber', 140, {
        searchable: true,
        noCopy: true,
      }),
      requestForQuotation: q.str('requestForQuotation', 64),
      rfqNumber: q.str('rfqNumber', 64, { searchable: true }),
      currency: q.str('currency', 8, { filterable: true }),
      conversionRate: q.num('conversionRate'),
      deliveryDays: q.int('deliveryDays'),
      paymentTermsTemplate: q.cat(
        'paymentTermsTemplate',
        'paymentTermsTemplate',
      ),
      taxCategory: q.cat('taxCategory', 'taxCategory'),
      taxesAndCharges: q.cat(
        'taxesAndCharges',
        'purchaseTaxesAndChargesTemplate',
      ),
      applyDiscountOn: {
        type: 'choice',
        title: 'purchasingDocs.quotation.fields.applyDiscountOn',
        options: ['grandTotal', 'netTotal'].map((value) => ({
          value,
          title: `purchasingDocs.options.applyDiscountOn.${value}`,
        })),
        default: 'grandTotal',
      },
      additionalDiscountPercentage: q.pct('additionalDiscountPercentage'),
      discountAmount: q.num('discountAmount'),
      baseDiscountAmount: q.num('baseDiscountAmount'),
      tcName: q.cat('tcName', 'termsAndConditions'),
      terms: q.txt('terms'),
      remarks: q.txt('remarks'),
      totalQty: q.num('totalQty'),
      total: q.num('total'),
      baseTotal: q.num('baseTotal'),
      netTotal: q.num('netTotal'),
      baseNetTotal: q.num('baseNetTotal'),
      totalTaxesAndCharges: q.num('totalTaxesAndCharges'),
      baseTotalTaxesAndCharges: q.num('baseTotalTaxesAndCharges'),
      grandTotal: q.num('grandTotal', { filterable: true }),
      baseGrandTotal: q.num('baseGrandTotal'),
      roundingAdjustment: q.num('roundingAdjustment'),
      baseRoundingAdjustment: q.num('baseRoundingAdjustment'),
      roundedTotal: q.num('roundedTotal'),
      baseRoundedTotal: q.num('baseRoundedTotal'),
      inWords: q.txt('inWords'),
      baseInWords: q.txt('baseInWords'),
    },
    fieldGroups: [quotationPrices],
    lines: [
      {
        key: 'items',
        collection: SQ_ITEMS_COLLECTION,
        title: 'purchasingDocs.quotation.lines.items',
        fields: {
          itemCode: qi.cat('itemCode', 'item'),
          itemName: qi.str('itemName'),
          description: qi.txt('description'),
          itemGroup: qi.str('itemGroup'),
          qty: qi.num('qty'),
          uom: qi.cat('uom', 'uom'),
          conversionFactor: { ...qi.num('conversionFactor'), derived: 'shortEntry' as const },
          stockUom: qi.str('stockUom', 64),
          stockQty: qi.num('stockQty'),
          priceListRate: qi.num('priceListRate'),
          discountPercentage: qi.pct('discountPercentage'),
          discountAmount: qi.num('discountAmount'),
          rate: qi.num('rate'),
          amount: qi.num('amount'),
          netRate: qi.num('netRate'),
          netAmount: qi.num('netAmount'),
          baseRate: qi.num('baseRate'),
          baseAmount: qi.num('baseAmount'),
          baseNetRate: qi.num('baseNetRate'),
          baseNetAmount: qi.num('baseNetAmount'),
          itemTaxTemplate: qi.cat('itemTaxTemplate', 'itemTaxTemplate'),
          itemTaxRate: qi.txt('itemTaxRate'),
          leadTimeDays: qi.int('leadTimeDays'),
          requestForQuotationItem: qi.str('requestForQuotationItem', 64),
          materialRequest: qi.str('materialRequest', 64),
          materialRequestItem: qi.str('materialRequestItem', 64),
          orderedQty: qi.num('orderedQty'),
        },
      },
      {
        key: 'taxes',
        collection: 'supplierQuotationTaxes',
        title: 'purchasingDocs.quotation.lines.taxes',
        fields: PURCHASE_TAX_FIELDS,
      },
    ],
    afterApproval: { fields: ['remarks'] },
    process: {
      execution: {
        parts: [
          {
            key: 'ordered',
            type: 'purchaseOrder',
            title: 'purchasingDocs.quotation.parts.ordered',
            progress: orderedPercent,
          },
        ],
      },
      draftsBelowDoNotCount: true,
      closeWithoutBelow: true,
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount('items')) > 0 || {
            code: 'PURCHASING_SQ_NO_ITEMS',
            field: 'lines',
            message: 'The quotation has no item line.',
          },
      },
    },
  });
}
