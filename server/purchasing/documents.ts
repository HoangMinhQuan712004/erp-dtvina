import {
  ITEM_WISE_TAX_FIELDS,
  PAYMENT_SCHEDULE_FIELDS,
  PURCHASE_TAX_FIELDS,
} from '../accounting/invoice-fields.js';
import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentFieldGroup,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import type { ProcessRule } from '../process/declaration.js';
import { invoicedPercent, receivedPercent } from './progress.js';
import { CHARGE_TYPES } from './charge-types.js';
import { PURCHASING_SUBSYSTEM } from './types.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { SUPPLIER_QUOTATION } from './quote-types.js';

/**
 * Đơn mua hàng và Phiếu nhận hàng (docs/design/mua-hang-fields/dot-1-don-va-nhan.md). Their tables are
 * `database/main/migrations/202612170500_purchase_orders.ts` and `202612170600_purchase_receipts.ts`; a change to a
 * field here needs a new migration. Nothing is `required`: the server fills what it can and the rules (order.ts,
 * receipt.ts) refuse with their own reason.
 */
export const PURCHASE_ORDER = 'purchaseOrder';
export const PURCHASE_RECEIPT = 'purchaseReceipt';

export const PURCHASE_ORDER_COLLECTION = 'purchaseOrders';
export const PURCHASE_ORDER_ITEMS_COLLECTION = 'purchaseOrderItems';
export const PURCHASE_RECEIPT_COLLECTION = 'purchaseReceipts';
export const PURCHASE_RECEIPT_ITEMS_COLLECTION = 'purchaseReceiptItems';

/** What is done with goods received beyond the order and its allowance. */
export const SURPLUS_HANDLINGS = ['buy', 'hold', 'unknown'] as const;
export type SurplusHandling = (typeof SURPLUS_HANDLINGS)[number];

const MONEY = [21, 9] as const;
type Options = {
  readonly filterable?: boolean;
  readonly searchable?: boolean;
  readonly noCopy?: boolean;
};

export const fieldsOf = (ns: string) => {
  const field = (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `purchasingDocs.${ns}.fields.${name}`,
  });
  return {
    str: (name: string, maxLength = 255, options: Options = {}) =>
      field(name, { type: 'string', maxLength, ...options }),
    txt: (name: string) => field(name, { type: 'text' }),
    num: (name: string, options: Options = {}) =>
      field(name, { type: 'decimal', digits: MONEY, ...options }),
    pct: (name: string) =>
      field(name, {
        type: 'decimal',
        digits: [9, 4] as const,
        // A discount takes off between nothing and all of it (#238).
        ...(/discountPercentage$/iu.test(name) ? { min: 0, max: 100 } : {}),
      }),
    date: (name: string, options: Options = {}) =>
      field(name, { type: 'date', ...options }),
    flag: (name: string, options: Options = {}) =>
      field(name, { type: 'boolean', default: false, ...options }),
    cat: (name: string, catalog: string) =>
      field(name, { type: 'catalog', catalog, filterable: true }),
    choice: (name: string, values: readonly string[], fallback?: string) =>
      field(name, {
        type: 'choice',
        options: values.map((value) => ({
          value,
          title: `purchasingDocs.options.${name}.${value}`,
        })),
        filterable: true,
        ...(fallback ? { default: fallback } : {}),
      }),
  };
};

/** The money of the header, both documents. */
const TOTAL_FIELDS = [
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'baseGrandTotal',
] as const;
/** The money of a line, both documents. */
const LINE_PRICE_FIELDS = [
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

const o = fieldsOf('order');
const oi = fieldsOf('orderItem');
const r = fieldsOf('receipt');
const ri = fieldsOf('receiptItem');

/** Nhóm thông tin "Giá": who does not hold it sees no price, total or tax, and cannot type one. */
const orderPrices: DocumentFieldGroup = {
  key: 'cost',
  title: 'docs.groups.cost',
  fields: [
    ...TOTAL_FIELDS,
    'roundingAdjustment',
    'baseRoundingAdjustment',
    'roundedTotal',
    'baseRoundedTotal',
    'inWords',
    'baseInWords',
    'discountAmount',
    'baseDiscountAmount',
    'additionalDiscountPercentage',
    'advancePaid',
  ],
  lines: {
    items: [...LINE_PRICE_FIELDS, 'basePriceListRate', 'lastPurchaseRate'],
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
    paymentSchedule: [
      'paymentAmount',
      'paidAmount',
      'discountedAmount',
      'outstanding',
      'discount',
      'basePaymentAmount',
      'baseOutstanding',
      'basePaidAmount',
    ],
    itemWiseTaxDetails: ['rate', 'amount', 'taxableAmount'],
  },
};

/** Charges typed on a receipt (dot-4 2.5): split by value or quantity; by hand would ask for prices. */
export const CHARGE_SPLITS = ['amount', 'qty'] as const;

const rc = fieldsOf('receiptCharge');

const receiptPrices: DocumentFieldGroup = {
  key: 'cost',
  title: 'docs.groups.cost',
  fields: ['returnExchange', ...TOTAL_FIELDS, 'advanceAmount'],
  lines: {
    items: [
      'returnSurplusAmount',
      'returnStockValue',
      ...LINE_PRICE_FIELDS,
      'valuationRate',
      'landedCharge',
      'chargeShares',
    ],
  },
};

/** "Before submit": a document with no row asks for nothing. Shown on the disabled button with its reason. */
const needsRows =
  (code: string, message: string): ProcessRule =>
  async ({ lineCount }) =>
    (await lineCount('items')) > 0 || { code, field: 'lines', message };

const purchaseOrder = (): DocumentTypeDefinition => ({
  key: PURCHASE_ORDER,
  collection: PURCHASE_ORDER_COLLECTION,
  kind: 'document',
  title: 'purchasingDocs.order.title',
  subsystem: PURCHASING_SUBSYSTEM,
  numbering: {
    pattern: 'DMH-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'transactionDate',
  },
  sources: [MATERIAL_REQUEST, SUPPLIER_QUOTATION],
  fields: {
    supplier: o.cat('supplier', 'supplier'),
    supplierName: o.str('supplierName', 255, { searchable: true }),
    transactionDate: o.date('transactionDate', { filterable: true }),
    scheduleDate: o.date('scheduleDate', { filterable: true }),
    setWarehouse: o.cat('setWarehouse', 'warehouse'),
    orderConfirmationNo: o.str('orderConfirmationNo', 140, {
      searchable: true,
      noCopy: true,
    }),
    orderConfirmationDate: o.date('orderConfirmationDate', { noCopy: true }),
    contactPerson: o.str('contactPerson'),
    shippingAddress: o.txt('shippingAddress'),
    currency: o.str('currency', 8, { filterable: true }),
    conversionRate: o.num('conversionRate'),
    buyingPriceList: o.cat('buyingPriceList', 'priceList'),
    priceListCurrency: o.str('priceListCurrency', 8),
    plcConversionRate: o.num('plcConversionRate'),
    taxCategory: o.cat('taxCategory', 'taxCategory'),
    taxesAndCharges: o.cat(
      'taxesAndCharges',
      'purchaseTaxesAndChargesTemplate',
    ),
    applyDiscountOn: o.choice(
      'applyDiscountOn',
      ['grandTotal', 'netTotal'],
      'grandTotal',
    ),
    additionalDiscountPercentage: o.pct('additionalDiscountPercentage'),
    discountAmount: o.num('discountAmount'),
    baseDiscountAmount: o.num('baseDiscountAmount'),
    paymentTermsTemplate: o.cat('paymentTermsTemplate', 'paymentTermsTemplate'),
    tcName: o.cat('tcName', 'termsAndConditions'),
    terms: o.txt('terms'),
    remarks: o.txt('remarks'),
    costCenter: o.cat('costCenter', 'costCenter'),
    project: o.cat('project', 'project'),
    totalQty: o.num('totalQty'),
    total: o.num('total'),
    baseTotal: o.num('baseTotal'),
    netTotal: o.num('netTotal'),
    baseNetTotal: o.num('baseNetTotal'),
    totalTaxesAndCharges: o.num('totalTaxesAndCharges'),
    baseTotalTaxesAndCharges: o.num('baseTotalTaxesAndCharges'),
    grandTotal: o.num('grandTotal', { filterable: true }),
    baseGrandTotal: o.num('baseGrandTotal'),
    roundingAdjustment: o.num('roundingAdjustment'),
    baseRoundingAdjustment: o.num('baseRoundingAdjustment'),
    roundedTotal: o.num('roundedTotal'),
    baseRoundedTotal: o.num('baseRoundedTotal'),
    inWords: o.txt('inWords'),
    baseInWords: o.txt('baseInWords'),
    advancePaid: o.num('advancePaid', { filterable: true, noCopy: true }),
    partyAccountCurrency: o.str('partyAccountCurrency', 8),
  },
  fieldGroups: [orderPrices],
  lines: [
    {
      key: 'items',
      collection: PURCHASE_ORDER_ITEMS_COLLECTION,
      title: 'purchasingDocs.order.lines.items',
      fields: {
        itemCode: oi.cat('itemCode', 'item'),
        itemName: oi.str('itemName'),
        description: oi.txt('description'),
        itemGroup: oi.str('itemGroup'),
        scheduleDate: oi.date('scheduleDate'),
        warehouse: oi.cat('warehouse', 'warehouse'),
        qty: oi.num('qty'),
        uom: oi.cat('uom', 'uom'),
        conversionFactor: oi.num('conversionFactor'),
        stockUom: oi.str('stockUom', 64),
        stockQty: oi.num('stockQty'),
        priceListRate: oi.num('priceListRate'),
        basePriceListRate: oi.num('basePriceListRate'),
        discountPercentage: oi.pct('discountPercentage'),
        discountAmount: oi.num('discountAmount'),
        rate: oi.num('rate'),
        amount: oi.num('amount'),
        netRate: oi.num('netRate'),
        netAmount: oi.num('netAmount'),
        baseRate: oi.num('baseRate'),
        baseAmount: oi.num('baseAmount'),
        baseNetRate: oi.num('baseNetRate'),
        baseNetAmount: oi.num('baseNetAmount'),
        lastPurchaseRate: oi.num('lastPurchaseRate'),
        itemTaxTemplate: oi.cat('itemTaxTemplate', 'itemTaxTemplate'),
        itemTaxRate: oi.txt('itemTaxRate'),
        expenseAccount: oi.cat('expenseAccount', 'account'),
        costCenter: oi.cat('costCenter', 'costCenter'),
        project: oi.cat('project', 'project'),
        receivedQty: oi.num('receivedQty'),
        invoicedQty: oi.num('invoicedQty'),
        materialRequest: oi.str('materialRequest', 64),
        materialRequestItem: oi.str('materialRequestItem', 64),
        supplierQuotation: oi.str('supplierQuotation', 64),
        supplierQuotationItem: oi.str('supplierQuotationItem', 64),
      },
    },
    {
      key: 'taxes',
      collection: 'purchaseOrderTaxes',
      title: 'purchasingDocs.order.lines.taxes',
      fields: PURCHASE_TAX_FIELDS,
    },
    {
      key: 'paymentSchedule',
      collection: 'purchaseOrderPaymentSchedules',
      title: 'purchasingDocs.order.lines.paymentSchedule',
      fields: PAYMENT_SCHEDULE_FIELDS,
    },
    {
      key: 'itemWiseTaxDetails',
      collection: 'purchaseOrderItemTaxDetails',
      title: 'purchasingDocs.order.lines.itemWiseTaxDetails',
      fields: ITEM_WISE_TAX_FIELDS,
    },
  ],
  // What the supplier and the buyer still settle after the order is approved; quantities and prices go through "Sửa
  // đơn" (order.ts).
  afterApproval: {
    fields: [
      'scheduleDate',
      'orderConfirmationNo',
      'orderConfirmationDate',
      'contactPerson',
      'shippingAddress',
      'tcName',
      'terms',
      'remarks',
    ],
  },
  process: {
    execution: {
      parts: [
        {
          key: 'received',
          type: PURCHASE_RECEIPT,
          title: 'purchasingDocs.order.parts.received',
          progress: receivedPercent,
        },
        {
          key: 'invoiced',
          type: 'purchaseInvoice',
          title: 'purchasingDocs.order.parts.invoiced',
          progress: invoicedPercent,
        },
      ],
    },
    draftsBelowDoNotCount: true,
    closeWithoutBelow: true,
    rules: {
      submit: needsRows(
        'PURCHASING_PO_NO_ITEMS',
        'The order has no item line.',
      ),
    },
  },
});

const purchaseReceipt = (): DocumentTypeDefinition => ({
  key: PURCHASE_RECEIPT,
  collection: PURCHASE_RECEIPT_COLLECTION,
  kind: 'document',
  title: 'purchasingDocs.receipt.title',
  subsystem: PURCHASING_SUBSYSTEM,
  numbering: {
    pattern: 'PNH-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'postingDate',
  },
  sources: [PURCHASE_ORDER],
  fields: {
    supplier: r.cat('supplier', 'supplier'),
    supplierName: r.str('supplierName', 255, { searchable: true }),
    postingDate: r.date('postingDate', { filterable: true }),
    postingTime: r.str('postingTime', 8),
    setPostingTime: r.flag('setPostingTime'),
    supplierDeliveryNote: r.str('supplierDeliveryNote', 140, {
      searchable: true,
      noCopy: true,
    }),
    deliveredBy: r.str('deliveredBy'),
    transporterName: r.str('transporterName'),
    lrNo: r.str('lrNo', 64),
    setWarehouse: r.cat('setWarehouse', 'warehouse'),
    currency: r.str('currency', 8, { filterable: true }),
    conversionRate: r.num('conversionRate'),
    buyingPriceList: r.cat('buyingPriceList', 'priceList'),
    taxesAndCharges: r.cat(
      'taxesAndCharges',
      'purchaseTaxesAndChargesTemplate',
    ),
    costCenter: r.cat('costCenter', 'costCenter'),
    project: r.cat('project', 'project'),
    remarks: r.txt('remarks'),
    totalQty: r.num('totalQty'),
    total: r.num('total'),
    baseTotal: r.num('baseTotal'),
    netTotal: r.num('netTotal'),
    baseNetTotal: r.num('baseNetTotal'),
    totalTaxesAndCharges: r.num('totalTaxesAndCharges'),
    baseTotalTaxesAndCharges: r.num('baseTotalTaxesAndCharges'),
    grandTotal: r.num('grandTotal', { filterable: true }),
    baseGrandTotal: r.num('baseGrandTotal'),
    partyAccountCurrency: r.str('partyAccountCurrency', 8),
    // The part of the goods, in the order's currency, that money paid in advance covered (valued at the advance's rate).
    advanceAmount: r.num('advanceAmount', { noCopy: true }),
    // Written by the server: the orders of the lines, and what is still held for the supplier to take back.
    orderNumbers: r.str('orderNumbers', 500, {
      searchable: true,
      noCopy: true,
    }),
    returnPending: r.flag('returnPending', { filterable: true, noCopy: true }),
    returnPendingText: r.str('returnPendingText', 500, { noCopy: true }),
    progressInvoiced: r.num('progressInvoiced', {
      filterable: true,
      noCopy: true,
    }),
    // Trả hàng cho nhà cung cấp (dot-4 1.1): a receipt with the flag, its quantities and money negative.
    isReturn: r.flag('isReturn', { filterable: true, noCopy: true }),
    returnAgainst: { ...r.str('returnAgainst', 64), noCopy: true },
    returnDocumentNo: r.str('returnDocumentNo', 140, {
      searchable: true,
      noCopy: true,
    }),
    collectedBy: r.str('collectedBy', 140, { noCopy: true }),
    progressReturned: r.num('progressReturned', { noCopy: true }),
    returnExchange: r.num('returnExchange', { noCopy: true }),
    chargeDistributeBy: r.choice('chargeDistributeBy', CHARGE_SPLITS, 'amount'),
    cashConfirmed: r.flag('cashConfirmed', { noCopy: true }),
  },
  fieldGroups: [receiptPrices],
  lines: [
    {
      key: 'items',
      collection: PURCHASE_RECEIPT_ITEMS_COLLECTION,
      title: 'purchasingDocs.receipt.lines.items',
      fields: {
        // K57a: a template with variants holds no stock; the picker offers its variants and plain items only.
        itemCode: {
          ...ri.cat('itemCode', 'item'),
          pickWhere: { hasVariants: false },
        },
        itemName: ri.str('itemName'),
        description: ri.txt('description'),
        itemGroup: ri.str('itemGroup'),
        documentQty: ri.num('documentQty'),
        qty: ri.num('qty'),
        rejectedQty: ri.num('rejectedQty'),
        rejectedReason: ri.str('rejectedReason'),
        surplusQty: ri.num('surplusQty'),
        surplusHandling: ri.choice('surplusHandling', SURPLUS_HANDLINGS),
        returnedToSupplierQty: ri.num('returnedToSupplierQty'),
        uom: ri.cat('uom', 'uom'),
        conversionFactor: ri.num('conversionFactor'),
        stockUom: ri.str('stockUom', 64),
        stockQty: ri.num('stockQty'),
        rejectedStockQty: ri.num('rejectedStockQty'),
        surplusStockQty: ri.num('surplusStockQty'),
        warehouse: ri.cat('warehouse', 'warehouse'),
        batchNo: ri.str('batchNo', 140, { filterable: true }),
        // K57b: the serial numbers of the line and the dates of the batch it makes.
        serialNo: ri.txt('serialNo'),
        // K57c (purchase_receipt_item.json `quality_inspection`): the inspection of the row; the inspection writes it, not the person.
        qualityInspection: ri.str('qualityInspection', 64),
        manufacturingDate: ri.date('manufacturingDate'),
        expiryDate: ri.date('expiryDate'),
        // K57a (purchase_receipt_item.json `barcode`, `has_item_scanned`); hidden while `itemBarcodes` is off.
        barcode: ri.str('barcode', 140),
        hasItemScanned: ri.flag('hasItemScanned'),
        priceListRate: ri.num('priceListRate'),
        discountPercentage: ri.pct('discountPercentage'),
        discountAmount: ri.num('discountAmount'),
        rate: ri.num('rate'),
        amount: ri.num('amount'),
        netRate: ri.num('netRate'),
        netAmount: ri.num('netAmount'),
        baseRate: ri.num('baseRate'),
        baseAmount: ri.num('baseAmount'),
        baseNetRate: ri.num('baseNetRate'),
        baseNetAmount: ri.num('baseNetAmount'),
        valuationRate: ri.num('valuationRate'),
        itemTaxTemplate: ri.cat('itemTaxTemplate', 'itemTaxTemplate'),
        purchaseOrder: ri.str('purchaseOrder', 64),
        purchaseOrderItem: ri.str('purchaseOrderItem', 64),
        purchaseInvoice: ri.str('purchaseInvoice', 64),
        purchaseInvoiceItem: ri.str('purchaseInvoiceItem', 64),
        invoicedQty: ri.num('invoicedQty'),
        returnAgainstItem: ri.str('returnAgainstItem', 64),
        returnReason: ri.str('returnReason', 140),
        returnedQty: ri.num('returnedQty'),
        returnSurplusAmount: ri.num('returnSurplusAmount'),
        returnStockValue: ri.num('returnStockValue'),
        // A receipt made from an invoice: what of its value was goods in transit, and each account's share of VAT.
        transitAmount: ri.num('transitAmount'),
        taxShares: ri.txt('taxShares'),
        expenseAccount: ri.cat('expenseAccount', 'account'),
        costCenter: ri.cat('costCenter', 'costCenter'),
        project: ri.cat('project', 'project'),
        landedCharge: ri.num('landedCharge'),
        chargeShares: ri.txt('chargeShares'),
        // K57d: a line of a fixed asset takes no stock and makes one draft card for each unit (server/assets/receipt-assets.ts).
        isFixedAsset: ri.flag('isFixedAsset'),
        assetCategory: ri.cat('assetCategory', 'assetCategory'),
        assetLocation: ri.cat('assetLocation', 'location'),
      },
    },
    {
      key: 'charges',
      collection: 'purchaseReceiptCharges',
      title: 'purchasingDocs.receipt.lines.charges',
      fields: {
        chargeType: rc.choice('chargeType', CHARGE_TYPES),
        description: rc.str('description'),
        supplier: rc.cat('supplier', 'supplier'),
        payeeName: rc.str('payeeName'),
        paymentSource: rc.str('paymentSource', 64),
        amount: rc.num('amount'),
        creditAccount: rc.cat('creditAccount', 'account'),
        paymentNumber: rc.str('paymentNumber', 64),
      },
    },
  ],
  afterApproval: { fields: ['remarks'] },
  process: {
    from: {
      [PURCHASE_ORDER]: {
        fields: {
          supplier: 'supplier',
          supplierName: 'supplierName',
          setWarehouse: 'setWarehouse',
          currency: 'currency',
          buyingPriceList: 'buyingPriceList',
          taxesAndCharges: 'taxesAndCharges',
          costCenter: 'costCenter',
          project: 'project',
        },
        lines: {
          line: 'items',
          from: 'items',
          fields: {
            itemCode: 'itemCode',
            itemName: 'itemName',
            description: 'description',
            warehouse: 'warehouse',
            uom: 'uom',
            conversionFactor: 'conversionFactor',
            stockUom: 'stockUom',
          },
          quantity: { from: 'qty', to: 'qty' },
          takenFrom: 'receivedQty',
          goodsOnly: true,
          into: { document: 'purchaseOrder', line: 'purchaseOrderItem' },
        },
      },
    },
    rules: {
      submit: needsRows(
        'PURCHASING_PR_EMPTY',
        'Every line needs what was received or what was rejected.',
      ),
    },
  },
});

/** In the order they are registered: the receipt names the order as its source. */
export function purchasingDocumentTypes(
  orderStep: DocumentTypeDefinition['onStep'],
  receiptAccounting: DocumentTypeDefinition['accounting'],
): readonly DocumentType[] {
  return [
    defineDocumentType({ ...purchaseOrder(), onStep: orderStep }),
    defineDocumentType({
      ...purchaseReceipt(),
      accounting: receiptAccounting,
    }),
  ];
}
