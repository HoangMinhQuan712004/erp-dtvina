import {
  ITEM_WISE_TAX_FIELDS,
  PAYMENT_SCHEDULE_FIELDS,
  SALES_TAX_FIELDS,
} from '../accounting/invoice-fields.js';
import type { DatabaseConnection } from '@nocobase/db';
import type { DocumentFilterCondition } from '../documents/service.js';
import { dateText, today } from './shared.js';
import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentFieldGroup,
  type DocumentType,
  type DocumentTypeDefinition,
} from '../documents/registry.js';
import type { ProcessRule } from '../process/declaration.js';
import {
  deliveredPercent,
  invoicedPercent,
  orderedPercent,
  type StockSwitch,
} from './progress.js';

/**
 * The three documents of the selling chain (docs/design/ban-hang.md 2): the quotation, the sales order and the delivery note.
 * Dot 0 gave them their place in the feature manifest (the switches `salesQuotes`, `salesOrdering` and `stock` close them) and
 * their numbering (BG, DBH, PGH). Dot 1 (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md) gives the quotation and the order their
 * fields, lines, process and rules; the tables are `database/main/migrations/202612240200_sales_quotations_orders.ts`, and a change
 * to a field here needs a new migration. Dot 2 (dot-2-giao-hang.md) gives the delivery note its fields, `202612260100_sales_delivery_notes`; it
 * posts to the stock ledger and, with perpetual stock, to the books (`delivery.ts`). Neither the quotation nor the order posts.
 *
 * Nothing is `required`: the server fills what it can and the rules (`rules.ts`) refuse with their own reason.
 */
export const SALES_SUBSYSTEM = 'sales';

export const QUOTATION = 'quotation';
export const SALES_ORDER = 'salesOrder';
export const DELIVERY_NOTE = 'deliveryNote';
export const SALES_INVOICE = 'salesInvoice';

const MONEY = [21, 9] as const;
type Options = {
  readonly filterable?: boolean;
  readonly searchable?: boolean;
  readonly noCopy?: boolean;
};

/** Builders of the fields of one table, titled `sales.docs.<ns>.fields.<name>`. */
const fieldsOf = (ns: string) => {
  const field = (
    name: string,
    definition: Omit<DocumentFieldDefinition, 'title'>,
  ): DocumentFieldDefinition => ({
    ...definition,
    title: `sales.docs.${ns}.fields.${name}`,
  });
  return {
    str: (name: string, maxLength = 255, options: Options = {}) =>
      field(name, { type: 'string', maxLength, ...options }),
    txt: (name: string) => field(name, { type: 'text' }),
    num: (
      name: string,
      options: Options & { readonly default?: number } = {},
    ) => field(name, { type: 'decimal', digits: MONEY, ...options }),
    pct: (name: string) =>
      field(name, {
        type: 'decimal',
        digits: [9, 4] as const,
        // A discount takes off between nothing and all of it (#238).
        ...(/discountPercentage$/iu.test(name) ? { min: 0, max: 100 } : {}),
      }),
    date: (name: string, options: Options = {}) =>
      field(name, { type: 'date', ...options }),
    at: (name: string) => field(name, { type: 'datetime', noCopy: true }),
    flag: (
      name: string,
      options: Options & { readonly default?: boolean } = {},
    ) => field(name, { type: 'boolean', default: false, ...options }),
    cat: (name: string, catalog: string) =>
      field(name, { type: 'catalog', catalog, filterable: true }),
    choice: (name: string, values: readonly string[], fallback?: string) =>
      field(name, {
        type: 'choice',
        options: values.map((value) => ({
          value,
          title: `sales.docs.options.${name}.${value}`,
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
  'basePriceListRate',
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
const TAX_PRICE_FIELDS = [
  'rate',
  'taxAmount',
  'taxAmountAfterDiscountAmount',
  'total',
  'baseTaxAmount',
  'baseTotal',
  'baseTaxAmountAfterDiscountAmount',
  'netAmount',
  'baseNetAmount',
] as const;

const q = fieldsOf('quotation');
const qi = fieldsOf('quotationItem');
const ql = fieldsOf('quotationLostReason');
const o = fieldsOf('salesOrder');
const oi = fieldsOf('salesOrderItem');

/** Nhóm thông tin "Giá": who does not hold it sees no price, total or tax, and cannot type one. */
const priceGroup = (extraFields: readonly string[]): DocumentFieldGroup => ({
  key: 'price',
  title: 'sales.docs.groups.price',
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
    ...extraFields,
  ],
  lines: {
    items: [...LINE_PRICE_FIELDS],
    taxes: [...TAX_PRICE_FIELDS],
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
});

/** "Before submit": a document with no row asks for nothing. Shown on the disabled button with its reason. */
const needsRows =
  (code: string, message: string): ProcessRule =>
  async ({ lineCount }) =>
    (await lineCount('items')) > 0 || { code, field: 'lines', message };

/** What both documents keep in the head, apart from the dates and the links each has of its own. */
const sharedHead = (f: ReturnType<typeof fieldsOf>) => ({
  customer: f.cat('customer', 'customer'),
  customerName: f.str('customerName', 255, { searchable: true }),
  currency: f.str('currency', 8, { filterable: true }),
  conversionRate: f.num('conversionRate'),
  sellingPriceList: f.cat('sellingPriceList', 'priceList'),
  priceListCurrency: f.str('priceListCurrency', 8),
  plcConversionRate: f.num('plcConversionRate'),
  taxCategory: f.cat('taxCategory', 'taxCategory'),
  taxesAndCharges: f.cat('taxesAndCharges', 'salesTaxesAndChargesTemplate'),
  applyDiscountOn: f.choice(
    'applyDiscountOn',
    ['grandTotal', 'netTotal'],
    'grandTotal',
  ),
  additionalDiscountPercentage: f.pct('additionalDiscountPercentage'),
  discountAmount: f.num('discountAmount'),
  baseDiscountAmount: f.num('baseDiscountAmount'),
  paymentTermsTemplate: f.cat('paymentTermsTemplate', 'paymentTermsTemplate'),
  tcName: f.cat('tcName', 'termsAndConditions'),
  terms: f.txt('terms'),
  customerAddress: f.txt('customerAddress'),
  shippingAddress: f.txt('shippingAddress'),
  contactPerson: f.str('contactPerson'),
  contactEmail: f.str('contactEmail', 255),
  remarks: f.txt('remarks'),
  totalQty: f.num('totalQty'),
  total: f.num('total'),
  baseTotal: f.num('baseTotal'),
  netTotal: f.num('netTotal'),
  baseNetTotal: f.num('baseNetTotal'),
  totalTaxesAndCharges: f.num('totalTaxesAndCharges'),
  baseTotalTaxesAndCharges: f.num('baseTotalTaxesAndCharges'),
  grandTotal: f.num('grandTotal', { filterable: true }),
  baseGrandTotal: f.num('baseGrandTotal'),
  roundingAdjustment: f.num('roundingAdjustment'),
  baseRoundingAdjustment: f.num('baseRoundingAdjustment'),
  roundedTotal: f.num('roundedTotal'),
  baseRoundedTotal: f.num('baseRoundedTotal'),
  inWords: f.txt('inWords'),
  baseInWords: f.txt('baseInWords'),
  partyAccountCurrency: f.str('partyAccountCurrency', 8),
});

/** The columns of a line both documents have. */
const sharedLine = (f: ReturnType<typeof fieldsOf>) => ({
  itemCode: f.cat('itemCode', 'item'),
  itemName: f.str('itemName'),
  description: f.txt('description'),
  itemGroup: f.str('itemGroup'),
  warehouse: f.cat('warehouse', 'warehouse'),
  qty: f.num('qty'),
  uom: f.cat('uom', 'uom'),
  conversionFactor: {
    ...f.num('conversionFactor'),
    derived: 'shortEntry' as const,
  },
  stockUom: f.str('stockUom', 64),
  stockQty: f.num('stockQty'),
  priceListRate: f.num('priceListRate'),
  basePriceListRate: f.num('basePriceListRate'),
  discountPercentage: f.pct('discountPercentage'),
  discountAmount: {
    ...f.num('discountAmount'),
    derived: 'shortEntry' as const,
  },
  rate: f.num('rate'),
  amount: f.num('amount'),
  netRate: f.num('netRate'),
  netAmount: f.num('netAmount'),
  baseRate: f.num('baseRate'),
  baseAmount: f.num('baseAmount'),
  baseNetRate: f.num('baseNetRate'),
  baseNetAmount: f.num('baseNetAmount'),
  itemTaxTemplate: f.cat('itemTaxTemplate', 'itemTaxTemplate'),
  itemTaxRate: f.txt('itemTaxRate'),
  projectedQty: f.num('projectedQty'),
  actualQty: f.num('actualQty'),
});

const tailLines = (
  ns: 'quotation' | 'salesOrder',
): DocumentTypeDefinition['lines'] => [
  {
    key: 'taxes',
    collection: `${ns}Taxes`,
    title: `sales.docs.${ns}.lines.taxes`,
    fields: SALES_TAX_FIELDS,
  },
  {
    key: 'paymentSchedule',
    collection: `${ns}PaymentSchedules`,
    title: `sales.docs.${ns}.lines.paymentSchedule`,
    fields: PAYMENT_SCHEDULE_FIELDS,
  },
  {
    key: 'itemWiseTaxDetails',
    collection: `${ns}ItemTaxDetails`,
    title: `sales.docs.${ns}.lines.itemWiseTaxDetails`,
    fields: ITEM_WISE_TAX_FIELDS,
  },
];

/**
 * A last day from today on (or none) brings an expired quotation back to "Mở" (quotation.py `set_expired_status`), in the
 * transaction that moved the day. A lost quotation stays lost: that is its own flag.
 */
export async function reviveQuotation(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const row = await tx.query
    .selectFrom('quotations')
    .select(['isExpired', 'validTill'])
    .where('id', '=', id)
    .executeTakeFirst<{ isExpired: unknown; validTill: unknown }>();
  if (!row?.isExpired) return;
  const last = dateText(row.validTill);
  if (last && last < today()) return;
  await tx.query
    .updateTable('quotations')
    .set({ isExpired: false })
    .where('id', '=', id)
    .execute();
}

/**
 * The quotation's tabs: `lapsed` ("Đã đóng") is lost, replaced or past its last day (the nightly job that sets `isExpired` may not have run
 * yet), `current` is a quotation still within it.
 */
function quotationValidity(
  value: string,
): readonly (readonly DocumentFilterCondition[])[] {
  const day = today();
  const kept = { field: 'status', op: 'ne', value: 'cancelled' } as const;
  if (value === 'lapsed')
    return [
      [kept, { field: 'isLost', op: 'eq', value: true }],
      [kept, { field: 'isExpired', op: 'eq', value: true }],
      [kept, { field: 'isSuperseded', op: 'eq', value: true }],
      [
        { field: 'status', op: 'eq', value: 'approved' },
        { field: 'validTill', op: 'lt', value: day },
      ],
    ];
  return [
    [{ field: 'status', op: 'ne', value: 'approved' }],
    [{ field: 'validTill', op: 'gte', value: day }],
    [{ field: 'validTill', op: 'empty' }],
  ];
}

const quotation = (): DocumentTypeDefinition => ({
  virtualFilters: { validity: quotationValidity },
  key: QUOTATION,
  collection: 'quotations',
  kind: 'document',
  title: 'sales.docs.quotation.title',
  subsystem: SALES_SUBSYSTEM,
  numbering: {
    pattern: 'BG-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'transactionDate',
  },
  fields: {
    ...sharedHead(q),
    transactionDate: q.date('transactionDate', { filterable: true }),
    validTill: q.date('validTill', { filterable: true }),
    // Written by the command "Đánh dấu mất" and by the nightly job; never copied to a new quotation.
    isLost: q.flag('isLost', { filterable: true, noCopy: true }),
    lostAt: q.at('lostAt'),
    lostNote: { ...q.txt('lostNote'), noCopy: true },
    isExpired: q.flag('isExpired', { filterable: true, noCopy: true }),
    // "Báo giá lại" (server/sales/requote.ts): what this one replaces, checked when it is made; an amendment keeps it.
    supersedes: { ...q.str('supersedes', 64), noCopy: true },
    supersedesNumber: {
      ...q.str('supersedesNumber'),
      noCopy: true,
      derived: true,
      serverOnly: true,
    },
    // Set once the one that replaces this is confirmed.
    isSuperseded: {
      ...q.flag('isSuperseded', { filterable: true }),
      figure: true,
      serverOnly: true,
    },
    supersededBy: {
      ...q.str('supersededBy', 64),
      // Not a `figure`: confirming a record sets its figures to nought, which here would be the text "0.0".
      noCopy: true,
      serverOnly: true,
    },
    supersededByNumber: {
      ...q.str('supersededByNumber'),
      noCopy: true,
      serverOnly: true,
    },
    // The newest letter with the customer (server/sales/quotation-mails.ts writes them; no person does).
    mailState: {
      ...q.choice(
        'mailState',
        ['none', 'sending', 'sent', 'replied', 'failed'],
        'none',
      ),
      noCopy: true,
      derived: true,
      serverOnly: true,
    },
    mailAt: { ...q.at('mailAt'), derived: true, serverOnly: true },
    mailUnread: {
      ...q.flag('mailUnread', { noCopy: true }),
      derived: true,
      serverOnly: true,
    },
  },
  fieldGroups: [priceGroup([])],
  lines: [
    {
      key: 'items',
      collection: 'quotationItems',
      title: 'sales.docs.quotation.lines.items',
      fields: {
        ...sharedLine(qi),
        orderedQty: { ...qi.num('orderedQty'), noCopy: true },
      },
    },
    ...(tailLines('quotation') ?? []),
    {
      key: 'lostReasons',
      collection: 'quotationLostReasons',
      title: 'sales.docs.quotation.lines.lostReasons',
      fields: { lostReason: { ...ql.str('lostReason'), noCopy: true } },
    },
  ],
  // What the customer and the seller still settle after the quotation is approved (quotation.json `allow_on_submit`).
  afterApproval: {
    onChange: async (tx, { id, changed }) => {
      if (changed.includes('validTill')) await reviveQuotation(tx, id);
    },
    fields: [
      'validTill',
      'tcName',
      'terms',
      'customerAddress',
      'shippingAddress',
      'contactPerson',
      'remarks',
    ],
  },
  process: {
    execution: {
      parts: [
        {
          key: 'ordered',
          type: SALES_ORDER,
          title: 'sales.docs.quotation.parts.ordered',
          progress: orderedPercent,
        },
      ],
    },
    draftsBelowDoNotCount: true,
    closeWithoutBelow: true,
    rules: {
      submit: needsRows('SALES_NO_ITEMS', 'The quotation has no item line.'),
    },
  },
});

const salesOrder = (stock: StockSwitch): DocumentTypeDefinition => ({
  key: SALES_ORDER,
  collection: 'salesOrders',
  kind: 'document',
  title: 'sales.docs.salesOrder.title',
  subsystem: SALES_SUBSYSTEM,
  numbering: {
    pattern: 'DBH-{YYYY}-{#####}',
    reset: 'year',
    dateField: 'transactionDate',
  },
  sources: [QUOTATION],
  fields: {
    ...sharedHead(o),
    transactionDate: o.date('transactionDate', { filterable: true }),
    deliveryDate: o.date('deliveryDate', { filterable: true }),
    poNo: o.str('poNo', 140, { searchable: true, noCopy: true }),
    poDate: o.date('poDate', { noCopy: true }),
    setWarehouse: o.cat('setWarehouse', 'warehouse'),
    skipDeliveryNote: o.flag('skipDeliveryNote', {
      filterable: true,
      noCopy: true,
    }),
    advancePaid: o.num('advancePaid', { filterable: true, noCopy: true }),
    bypassCreditLimitCheck: o.flag('bypassCreditLimitCheck'),
  },
  fieldGroups: [priceGroup(['advancePaid'])],
  lines: [
    {
      key: 'items',
      collection: 'salesOrderItems',
      title: 'sales.docs.salesOrder.lines.items',
      fields: {
        ...sharedLine(oi),
        deliveryDate: oi.date('deliveryDate'),
        quotation: { ...oi.str('quotation', 64), noCopy: true },
        quotationItem: { ...oi.str('quotationItem', 64), noCopy: true },
        deliveredQty: { ...oi.num('deliveredQty'), noCopy: true },
        invoicedQty: { ...oi.num('invoicedQty'), noCopy: true },
        returnedQty: { ...oi.num('returnedQty'), noCopy: true },
        // Written by Sản xuất (server/manufacturing/work-order-steps.ts) from the work orders of the line; read only here.
        workOrderQty: {
          ...oi.num('workOrderQty', { default: 0 }),
          noCopy: true,
        },
        producedQty: { ...oi.num('producedQty', { default: 0 }), noCopy: true },
      },
    },
    ...(tailLines('salesOrder') ?? []),
  ],
  // The customer's order number and the contacts stay open after approval; quantities, prices and the delivery day go through
  // "Sửa đơn" (commands.ts). `bypassCreditLimitCheck` is for the credit controller (rules.ts).
  afterApproval: {
    fields: [
      'poNo',
      'poDate',
      'paymentTermsTemplate',
      'setWarehouse',
      'customerAddress',
      'shippingAddress',
      'contactPerson',
      'bypassCreditLimitCheck',
      'tcName',
      'terms',
      'remarks',
    ],
  },
  process: {
    from: {
      [QUOTATION]: {
        fields: {
          customer: 'customer',
          customerName: 'customerName',
          currency: 'currency',
          sellingPriceList: 'sellingPriceList',
          taxCategory: 'taxCategory',
          taxesAndCharges: 'taxesAndCharges',
          applyDiscountOn: 'applyDiscountOn',
          additionalDiscountPercentage: 'additionalDiscountPercentage',
          discountAmount: 'discountAmount',
          paymentTermsTemplate: 'paymentTermsTemplate',
          tcName: 'tcName',
          terms: 'terms',
          customerAddress: 'customerAddress',
          shippingAddress: 'shippingAddress',
          contactPerson: 'contactPerson',
          contactEmail: 'contactEmail',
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
            priceListRate: 'priceListRate',
            discountPercentage: 'discountPercentage',
            discountAmount: 'discountAmount',
            rate: 'rate',
            itemTaxTemplate: 'itemTaxTemplate',
          },
          // In the unit of the line: an order line keeps the unit and factor of the quotation line (`validate_with_previous_doc`), so this is the
          // stock quantity over a constant, and the engine can check it from what the form sends, before the rules work `stockQty` out.
          quantity: { from: 'qty', to: 'qty' },
          takenFrom: 'orderedQty',
          into: { document: 'quotation', line: 'quotationItem' },
        },
      },
    },
    execution: {
      parts: [
        {
          key: 'delivered',
          type: DELIVERY_NOTE,
          title: 'sales.docs.salesOrder.parts.delivered',
          progress: deliveredPercent(stock),
        },
        {
          key: 'invoiced',
          type: SALES_INVOICE,
          title: 'sales.docs.salesOrder.parts.invoiced',
          progress: invoicedPercent,
        },
      ],
    },
    draftsBelowDoNotCount: true,
    closeWithoutBelow: true,
    rules: {
      submit: needsRows('SALES_NO_ITEMS', 'The order has no item line.'),
    },
  },
});

/** The money of a delivery note: who does not hold the group "Giá" sees none of it (owner decision 20/12/2026: the shop floor sees no price). */
const deliveryPrices: DocumentFieldGroup = {
  key: 'price',
  title: 'sales.docs.groups.price',
  highRisk: true,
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
  ],
  lines: {
    items: [...LINE_PRICE_FIELDS],
    taxes: [...TAX_PRICE_FIELDS],
    itemWiseTaxDetails: ['rate', 'amount', 'taxableAmount'],
  },
};

/** The cost of the goods that left: the group "Giá vốn", apart from the selling prices. */
const deliveryCost: DocumentFieldGroup = {
  key: 'cost',
  title: 'docs.groups.cost',
  highRisk: true,
  fields: ['costOfGoods'],
  lines: { items: ['incomingRate'] },
};

/**
 * `printWithoutAmount` (delivery_note.json `print_without_amount`) starts ticked on a new note: the money on this slip is
 * the cost and the customer signs it. The forms show it the other way round, "In giá vốn".
 */
const deliveryNote = (): DocumentTypeDefinition => {
  const d = fieldsOf('deliveryNote');
  const di = fieldsOf('deliveryNoteItem');
  return {
    key: DELIVERY_NOTE,
    collection: 'deliveryNotes',
    kind: 'document',
    title: 'sales.docs.deliveryNote.title',
    subsystem: SALES_SUBSYSTEM,
    numbering: {
      pattern: 'PGH-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    sources: [SALES_ORDER],
    fields: {
      customer: d.cat('customer', 'customer'),
      customerName: d.str('customerName', 255, { searchable: true }),
      postingDate: d.date('postingDate', { filterable: true }),
      postingTime: d.str('postingTime', 8),
      setPostingTime: d.flag('setPostingTime'),
      setWarehouse: d.cat('setWarehouse', 'warehouse'),
      businessLocation: d.cat('businessLocation', 'businessLocation'),
      salesOrder: { ...d.str('salesOrder', 64), noCopy: true },
      salesOrderNumber: {
        ...d.str('salesOrderNumber', 64, { searchable: true }),
        noCopy: true,
      },
      poNo: d.str('poNo', 140, { searchable: true }),
      poDate: d.date('poDate'),
      currency: d.str('currency', 8, { filterable: true }),
      conversionRate: d.num('conversionRate'),
      sellingPriceList: d.cat('sellingPriceList', 'priceList'),
      priceListCurrency: d.str('priceListCurrency', 8),
      plcConversionRate: d.num('plcConversionRate'),
      taxCategory: d.cat('taxCategory', 'taxCategory'),
      taxesAndCharges: d.cat('taxesAndCharges', 'salesTaxesAndChargesTemplate'),
      applyDiscountOn: d.choice(
        'applyDiscountOn',
        ['grandTotal', 'netTotal'],
        'grandTotal',
      ),
      additionalDiscountPercentage: d.pct('additionalDiscountPercentage'),
      discountAmount: d.num('discountAmount'),
      baseDiscountAmount: d.num('baseDiscountAmount'),
      tcName: d.cat('tcName', 'termsAndConditions'),
      terms: d.txt('terms'),
      customerAddress: d.txt('customerAddress'),
      shippingAddress: d.txt('shippingAddress'),
      contactPerson: d.str('contactPerson'),
      transporterName: d.str('transporterName'),
      driverName: d.str('driverName'),
      lrNo: d.str('lrNo', 64),
      lrDate: d.date('lrDate'),
      vehicleNo: d.str('vehicleNo', 64),
      printWithoutAmount: d.flag('printWithoutAmount', {
        default: true,
        noCopy: true,
      }),
      isReturn: d.flag('isReturn', { filterable: true, noCopy: true }),
      returnAgainst: { ...d.str('returnAgainst', 64), noCopy: true },
      // Why the goods came back (dot-4-tra-hang.md 2.1).
      returnReason: {
        ...d.str('returnReason', 255, { searchable: true }),
        noCopy: true,
      },
      progressInvoiced: d.num('progressInvoiced', {
        filterable: true,
        noCopy: true,
      }),
      progressReturned: d.num('progressReturned', { noCopy: true }),
      isConsignment: d.flag('isConsignment', { noCopy: true }),
      remarks: d.txt('remarks'),
      totalQty: d.num('totalQty'),
      total: d.num('total'),
      baseTotal: d.num('baseTotal'),
      netTotal: d.num('netTotal'),
      baseNetTotal: d.num('baseNetTotal'),
      totalTaxesAndCharges: d.num('totalTaxesAndCharges'),
      baseTotalTaxesAndCharges: d.num('baseTotalTaxesAndCharges'),
      grandTotal: d.num('grandTotal', { filterable: true }),
      baseGrandTotal: d.num('baseGrandTotal'),
      roundingAdjustment: d.num('roundingAdjustment'),
      baseRoundingAdjustment: d.num('baseRoundingAdjustment'),
      roundedTotal: d.num('roundedTotal'),
      baseRoundedTotal: d.num('baseRoundedTotal'),
      inWords: d.txt('inWords'),
      baseInWords: d.txt('baseInWords'),
      partyAccountCurrency: d.str('partyAccountCurrency', 8),
      costOfGoods: d.num('costOfGoods', { noCopy: true }),
    },
    fieldGroups: [deliveryPrices, deliveryCost],
    lines: [
      {
        key: 'items',
        collection: 'deliveryNoteItems',
        title: 'sales.docs.deliveryNote.lines.items',
        fields: {
          itemCode: {
            ...di.cat('itemCode', 'item'),
            pickWhere: { hasVariants: false },
          },
          itemName: di.str('itemName'),
          description: di.txt('description'),
          itemGroup: di.str('itemGroup'),
          warehouse: di.cat('warehouse', 'warehouse'),
          qty: di.num('qty'),
          uom: di.cat('uom', 'uom'),
          conversionFactor: {
            ...di.num('conversionFactor'),
            derived: 'shortEntry' as const,
          },
          stockUom: di.str('stockUom', 64),
          stockQty: di.num('stockQty'),
          priceListRate: di.num('priceListRate'),
          basePriceListRate: di.num('basePriceListRate'),
          discountPercentage: di.pct('discountPercentage'),
          discountAmount: {
            ...di.num('discountAmount'),
            derived: 'shortEntry' as const,
          },
          rate: di.num('rate'),
          amount: di.num('amount'),
          netRate: di.num('netRate'),
          netAmount: di.num('netAmount'),
          baseRate: di.num('baseRate'),
          baseAmount: di.num('baseAmount'),
          baseNetRate: di.num('baseNetRate'),
          baseNetAmount: di.num('baseNetAmount'),
          itemTaxTemplate: di.cat('itemTaxTemplate', 'itemTaxTemplate'),
          itemTaxRate: di.txt('itemTaxRate'),
          projectedQty: di.num('projectedQty'),
          actualQty: di.num('actualQty'),
          batchNo: di.str('batchNo', 140, { filterable: true }),
          serialNo: di.txt('serialNo'),
          // "Hàng lên xe": ticked at the van, kept on the line (migration 202612260410).
          loaded: { ...di.flag('loaded'), noCopy: true },
          againstSalesOrder: {
            ...di.str('againstSalesOrder', 64),
            noCopy: true,
          },
          soDetail: { ...di.str('soDetail', 64), noCopy: true },
          againstSalesInvoice: {
            ...di.str('againstSalesInvoice', 64),
            noCopy: true,
          },
          siDetail: { ...di.str('siDetail', 64), noCopy: true },
          dnDetail: { ...di.str('dnDetail', 64), noCopy: true },
          incomingRate: { ...di.num('incomingRate'), noCopy: true },
          invoicedQty: { ...di.num('invoicedQty'), noCopy: true },
          returnedQty: { ...di.num('returnedQty'), noCopy: true },
          expenseAccount: di.cat('expenseAccount', 'account'),
          costCenter: di.cat('costCenter', 'costCenter'),
          project: di.cat('project', 'project'),
        },
      },
      {
        key: 'taxes',
        collection: 'deliveryNoteTaxes',
        title: 'sales.docs.deliveryNote.lines.taxes',
        fields: SALES_TAX_FIELDS,
      },
      {
        key: 'itemWiseTaxDetails',
        collection: 'deliveryNoteItemTaxDetails',
        title: 'sales.docs.deliveryNote.lines.itemWiseTaxDetails',
        fields: ITEM_WISE_TAX_FIELDS,
      },
    ],
    // What the carrier, the address and the print still say after the goods left; the lines, the day and the money do not change.
    afterApproval: {
      fields: [
        'poNo',
        'poDate',
        'shippingAddress',
        'contactPerson',
        'transporterName',
        'driverName',
        'lrNo',
        'lrDate',
        'vehicleNo',
        'printWithoutAmount',
        'tcName',
        'terms',
        'remarks',
      ],
    },
    process: {
      from: {
        [SALES_ORDER]: {
          fields: {
            customer: 'customer',
            customerName: 'customerName',
            setWarehouse: 'setWarehouse',
            currency: 'currency',
            sellingPriceList: 'sellingPriceList',
            taxCategory: 'taxCategory',
            taxesAndCharges: 'taxesAndCharges',
            applyDiscountOn: 'applyDiscountOn',
            additionalDiscountPercentage: 'additionalDiscountPercentage',
            discountAmount: 'discountAmount',
            tcName: 'tcName',
            terms: 'terms',
            customerAddress: 'customerAddress',
            shippingAddress: 'shippingAddress',
            contactPerson: 'contactPerson',
            poNo: 'poNo',
            poDate: 'poDate',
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
              priceListRate: 'priceListRate',
              discountPercentage: 'discountPercentage',
              discountAmount: 'discountAmount',
              rate: 'rate',
              itemTaxTemplate: 'itemTaxTemplate',
            },
            // In the unit of the line: a delivery line keeps the unit and factor of the order line (`validate_with_previous_doc`).
            quantity: { from: 'qty', to: 'qty' },
            // The order's `deliveredQty` is written by the note itself when it is approved (delivery.ts `writeDelivered`).
            takenFrom: 'deliveredQty',
            goodsOnly: true,
            into: { document: 'againstSalesOrder', line: 'soDetail' },
          },
        },
      },
      rules: {
        submit: needsRows(
          'SALES_NO_ITEMS',
          'The delivery note has no item line.',
        ),
      },
    },
  };
};

/**
 * In the order they are registered: the order names the quotation as its source. `orderStep` runs after each step of an order
 * (the credit limit, the customer's order number), `quotationStep` after each step of a quotation.
 */
export const salesDocumentTypes = (
  steps: {
    readonly quotation?: DocumentTypeDefinition['onStep'];
    readonly order?: DocumentTypeDefinition['onStep'];
  },
  stock: StockSwitch,
  deliveryAccounting?: DocumentTypeDefinition['accounting'],
): readonly DocumentType[] => [
  defineDocumentType({ ...quotation(), onStep: steps.quotation }),
  defineDocumentType({ ...salesOrder(stock), onStep: steps.order }),
  defineDocumentType({
    ...deliveryNote(),
    ...(deliveryAccounting ? { accounting: deliveryAccounting } : {}),
  }),
];
