import type {
  DocumentFieldDefinition,
  DocumentFieldOption,
} from '../documents/registry.js';
import {
  ADD_DEDUCT,
  CHARGE_TYPES,
  DISCOUNT_TYPES,
  DUE_DATE_BASES,
  TAX_CATEGORIES,
} from './types.js';
import {
  ADVANCE_REFERENCE_TYPES,
  APPLY_DISCOUNT_ON,
  MARGIN_TYPES,
  PURCHASE_INVOICE_STATUSES,
  SALES_INVOICE_STATUSES,
} from './invoice-types.js';
import {
  EINVOICE_KINDS,
  EINVOICE_STATUSES,
  TAX_MODES,
} from '../sales/einvoice.js';

/**
 * The fields of the two invoices: every stage-1 field of docs/design/accounting-fields/hoa-don.md, tables 1.1 to 1.10, and every
 * "3 (lưu từ GĐ1)" `base_*` / currency column, each the camelCase of ERPNext's fieldname. Their tables are
 * `database/main/migrations/202611281300_accounting_invoices.ts`; a change here needs a new migration.
 *
 * Differences from ERPNext, all in `.agents/rules/accounting.md` ("Hoá đơn"):
 * - `company` is no column (erp2 has one company); `naming_series` is the numbering pattern; `status` of ERPNext is `paymentStatus`
 *   because `status` is the approval step of every document; `is_opening` is a check, as on the journal entry.
 * - Nothing is `required` here: the server fills what it can (accounts, rates, the schedule) and then the rules refuse with
 *   the reason of the rule (`ACCOUNTING_SI_*`, `ACCOUNTING_PI_*`), not a bare "required".
 * - Fields the server derives and replaces whatever is sent: the totals, `base_*`, `outstandingAmount`, `paymentStatus`,
 *   `inWords`, `otherChargesCalculation`, the snapshots of the party (`customerName`, `taxId`, `addressDisplay`, ...), the
 *   against-account lists and the rows' amounts.
 * - A time is a text `HH:MM:SS`; money and rates are decimals of 21 digits, 9 after the point, as the journal entry's.
 */

const T = 'accounting.invoice';
const MONEY: readonly [number, number] = [21, 9];

const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${T}.fields.${name}` });

const str = (
  name: string,
  maxLength = 255,
  options: {
    readonly filterable?: boolean;
    readonly searchable?: boolean;
  } = {},
) => field(name, { type: 'string', maxLength, ...options });
/** Follows from what was entered: left out of the change logs a person reads. */
const derived = (
  definition: DocumentFieldDefinition,
): DocumentFieldDefinition => ({ ...definition, derived: true });
/** The same, except that the full forms let a person type it. */
const derivedShort = (
  definition: DocumentFieldDefinition,
): DocumentFieldDefinition => ({ ...definition, derived: 'shortEntry' });
const txt = (name: string) => field(name, { type: 'text' });
/** A discount takes off between nothing and all of it (#238). */
const limits = (name: string) =>
  /discountPercentage$/iu.test(name) ? { min: 0, max: 100 } : {};
const num = (name: string, options: { readonly filterable?: boolean } = {}) =>
  field(name, {
    type: 'decimal',
    digits: MONEY,
    ...limits(name),
    ...options,
  });
const pct = (name: string) =>
  field(name, { type: 'decimal', digits: [9, 4], ...limits(name) });
const int = (name: string) => field(name, { type: 'integer' });
const date = (name: string, options: { readonly filterable?: boolean } = {}) =>
  field(name, { type: 'date', ...options });
const flag = (
  name: string,
  options: { readonly filterable?: boolean; readonly default?: boolean } = {},
) => field(name, { type: 'boolean', default: false, ...options });
const cat = (name: string, catalog: string) =>
  field(name, { type: 'catalog', catalog, filterable: true });
const choice = (
  name: string,
  values: readonly string[],
  options: { readonly default?: string; readonly titles?: string } = {},
) =>
  field(name, {
    type: 'choice',
    options: values.map((value): DocumentFieldOption => ({
      value,
      title: `${options.titles ?? `${T}.options.${name}`}.${value}`,
    })),
    filterable: true,
    ...(options.default ? { default: options.default } : {}),
  });

/** Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 1): the title of a field that only the sales invoice has, in the words of Bán hàng. */
const sales = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `sales.docs.salesInvoice.fields.${name}`,
});

export const SALES_HEADER_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  customer: cat('customer', 'customer'),
  customerName: txt('customerName'),
  taxId: str('taxId', 64),
  isReturn: flag('isReturn', { filterable: true }),
  costCenter: cat('costCenter', 'costCenter'),
  postingDate: date('postingDate', { filterable: true }),
  postingTime: str('postingTime', 8),
  setPostingTime: flag('setPostingTime'),
  dueDate: date('dueDate', { filterable: true }),
  subscription: str('subscription', 64),
  fromDate: date('fromDate'),
  toDate: date('toDate'),
  returnAgainst: str('returnAgainst', 64),
  poNo: str('poNo', 140, { searchable: true }),
  poDate: date('poDate'),
  addressDisplay: txt('addressDisplay'),
  contactDisplay: txt('contactDisplay'),
  contactMobile: txt('contactMobile'),
  contactEmail: str('contactEmail', 255),
  territory: cat('territory', 'territory'),
  companyAddressDisplay: txt('companyAddressDisplay'),
  currency: str('currency', 8),
  conversionRate: num('conversionRate'),
  sellingPriceList: cat('sellingPriceList', 'priceList'),
  priceListCurrency: str('priceListCurrency', 8),
  plcConversionRate: num('plcConversionRate'),
  totalQty: num('totalQty'),
  baseTotal: num('baseTotal'),
  baseNetTotal: num('baseNetTotal'),
  total: num('total'),
  netTotal: num('netTotal'),
  taxesAndCharges: cat('taxesAndCharges', 'salesTaxesAndChargesTemplate'),
  otherChargesCalculation: txt('otherChargesCalculation'),
  baseTotalTaxesAndCharges: num('baseTotalTaxesAndCharges'),
  totalTaxesAndCharges: num('totalTaxesAndCharges'),
  applyDiscountOn: choice('applyDiscountOn', APPLY_DISCOUNT_ON, {
    default: 'grandTotal',
  }),
  baseDiscountAmount: num('baseDiscountAmount'),
  additionalDiscountPercentage: num('additionalDiscountPercentage'),
  discountAmount: num('discountAmount'),
  baseGrandTotal: num('baseGrandTotal'),
  baseRoundingAdjustment: num('baseRoundingAdjustment'),
  baseRoundedTotal: num('baseRoundedTotal'),
  baseInWords: txt('baseInWords'),
  grandTotal: num('grandTotal'),
  roundingAdjustment: num('roundingAdjustment'),
  roundedTotal: num('roundedTotal'),
  inWords: txt('inWords'),
  totalAdvance: num('totalAdvance'),
  outstandingAmount: num('outstandingAmount', { filterable: true }),
  allocateAdvancesAutomatically: flag('allocateAdvancesAutomatically'),
  paymentTermsTemplate: cat('paymentTermsTemplate', 'paymentTermsTemplate'),
  customerGroup: cat('customerGroup', 'customerGroup'),
  paymentStatus: choice('paymentStatus', SALES_INVOICE_STATUSES, {
    default: 'draft',
  }),
  debitTo: cat('debitTo', 'account'),
  partyAccountCurrency: str('partyAccountCurrency', 8),
  isOpening: flag('isOpening', { filterable: true }),
  remarks: txt('remarks'),
  againstIncomeAccount: txt('againstIncomeAccount'),
  companyTaxId: str('companyTaxId', 64),
  isDebitNote: flag('isDebitNote', { filterable: true }),
  // Thu tiền luôn (ERPNext `is_pos` and its payment row): the account the money went to follows from `paymentSource` (`cash` or a bank
  // account), see invoice-rules.ts.
  isPos: flag('isPos', { filterable: true }),
  paymentSource: str('paymentSource', 64),
  modeOfPayment: cat('modeOfPayment', 'modeOfPayment'),
  cashBankAccount: cat('cashBankAccount', 'account'),
  paidAmount: num('paidAmount'),
  basePaidAmount: num('basePaidAmount'),
  disableRoundedTotal: flag('disableRoundedTotal'),
  additionalDiscountAccount: cat('additionalDiscountAccount', 'account'),
  ignoreDefaultPaymentTermsTemplate: flag('ignoreDefaultPaymentTermsTemplate'),
  isCashOrNonTradeDiscount: flag('isCashOrNonTradeDiscount'),
  onlyIncludeAllocatedPayments: flag('onlyIncludeAllocatedPayments'),
  useCompanyRoundoffCostCenter: flag('useCompanyRoundoffCostCenter'),
  updateOutstandingForSelf: flag('updateOutstandingForSelf', { default: true }),
  // F87 (sales_invoice.json, purchase_invoice.json "Terms and Conditions" and "Printing Settings"): the terms template and the text it
  // gives, and the letter head the print takes.
  tcName: cat('tcName', 'termsAndConditions'),
  terms: txt('terms'),
  letterHead: cat('letterHead', 'letterHead'),
  // Bán hàng dot 0 (docs/design/ban-hang-fields/dot-0-nen.md 4): the electronic invoice the seller issues by hand (nothing is
  // connected to a provider yet) and the way the invoice writes tax. A copy of an invoice starts without any of them.
  einvoiceStatus: field('einvoiceStatus', {
    type: 'choice',
    options: EINVOICE_STATUSES.map((value): DocumentFieldOption => ({
      value,
      title: `${T}.options.einvoiceStatus.${value}`,
    })),
    filterable: true,
    default: 'none',
    noCopy: true,
  }),
  einvoiceKind: field('einvoiceKind', {
    type: 'choice',
    options: EINVOICE_KINDS.map((value): DocumentFieldOption => ({
      value,
      title: `${T}.options.einvoiceKind.${value}`,
    })),
    noCopy: true,
  }),
  einvoiceTemplateCode: field('einvoiceTemplateCode', {
    type: 'string',
    maxLength: 20,
    noCopy: true,
  }),
  einvoiceSeries: field('einvoiceSeries', {
    type: 'string',
    maxLength: 20,
    noCopy: true,
    searchable: true,
  }),
  einvoiceNumber: field('einvoiceNumber', {
    type: 'string',
    maxLength: 20,
    noCopy: true,
    searchable: true,
  }),
  einvoiceTaxCode: field('einvoiceTaxCode', {
    type: 'string',
    maxLength: 64,
    noCopy: true,
  }),
  einvoiceIssuedAt: field('einvoiceIssuedAt', {
    type: 'datetime',
    noCopy: true,
  }),
  einvoiceSignedAt: field('einvoiceSignedAt', {
    type: 'datetime',
    noCopy: true,
  }),
  einvoiceProvider: field('einvoiceProvider', {
    type: 'string',
    maxLength: 64,
    noCopy: true,
  }),
  taxMode: field('taxMode', {
    type: 'choice',
    options: TAX_MODES.map((value): DocumentFieldOption => ({
      value,
      title: `${T}.options.taxMode.${value}`,
    })),
    filterable: true,
    noCopy: true,
  }),
  // The goods an invoice takes out itself, and where it came from (dot-3 1.1). The server fills `salesOrder`, `deliveryNote` and
  // `costOfGoods` (`sales/invoice-chain.ts`); the rest is the person's. Nothing is copied to a new invoice but the choice to take goods out.
  // Bán hàng dot 6 (dot-6-nganh-thue-dia-diem.md 1.4): where the sale is made from; the head office when none is chosen.
  businessLocation: sales('businessLocation', {
    type: 'catalog',
    catalog: 'businessLocation',
    filterable: true,
  }),
  updateStock: sales('updateStock', { type: 'boolean', default: false }),
  setWarehouse: {
    ...sales('setWarehouse', {
      type: 'catalog',
      catalog: 'warehouse',
      filterable: true,
    }),
  },
  salesOrder: {
    ...sales('salesOrder', { type: 'string', maxLength: 64, filterable: true }),
    noCopy: true,
  },
  deliveryNote: {
    ...sales('deliveryNote', {
      type: 'string',
      maxLength: 64,
      filterable: true,
    }),
    noCopy: true,
  },
  updateOrderInvoiced: sales('updateOrderInvoiced', {
    type: 'boolean',
    default: true,
  }),
  // Bán hàng dot 4 (dot-4-tra-hang.md 2.2): `goods` takes goods back, `discount` only lowers the price; the electronic invoice an adjustment
  // invoice adjusts; how much of the invoice came back (server).
  returnKind: field('returnKind', {
    type: 'choice',
    options: ['goods', 'discount'].map((value): DocumentFieldOption => ({
      value,
      title: `sales.docs.salesInvoice.options.returnKind.${value}`,
    })),
    filterable: true,
    noCopy: true,
  }),
  returnReason: {
    ...sales('returnReason', { type: 'string', maxLength: 255 }),
    noCopy: true,
  },
  einvoiceRefNumber: {
    ...sales('einvoiceRefNumber', { type: 'string', maxLength: 20 }),
    noCopy: true,
  },
  einvoiceRefSeries: {
    ...sales('einvoiceRefSeries', { type: 'string', maxLength: 20 }),
    noCopy: true,
  },
  einvoiceRefDate: {
    ...sales('einvoiceRefDate', { type: 'date' }),
    noCopy: true,
  },
  progressReturned: {
    ...sales('progressReturned', { type: 'decimal', digits: MONEY }),
    noCopy: true,
  },
  costOfGoods: {
    ...sales('costOfGoods', { type: 'decimal', digits: MONEY }),
    noCopy: true,
  },
};

export const SALES_ITEM_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  itemCode: cat('itemCode', 'item'),
  itemName: str('itemName', 255),
  description: txt('description'),
  qty: num('qty'),
  stockUom: cat('stockUom', 'uom'),
  uom: cat('uom', 'uom'),
  conversionFactor: derivedShort(num('conversionFactor')),
  stockQty: num('stockQty'),
  priceListRate: num('priceListRate'),
  basePriceListRate: num('basePriceListRate'),
  marginType: derivedShort(choice('marginType', MARGIN_TYPES)),
  marginRateOrAmount: derivedShort(num('marginRateOrAmount')),
  rateWithMargin: derived(num('rateWithMargin')),
  discountPercentage: pct('discountPercentage'),
  discountAmount: derivedShort(num('discountAmount')),
  baseRateWithMargin: derived(num('baseRateWithMargin')),
  rate: num('rate'),
  amount: num('amount'),
  baseRate: num('baseRate'),
  baseAmount: num('baseAmount'),
  netRate: num('netRate'),
  netAmount: num('netAmount'),
  baseNetRate: num('baseNetRate'),
  baseNetAmount: num('baseNetAmount'),
  incomeAccount: cat('incomeAccount', 'account'),
  itemTaxTemplate: cat('itemTaxTemplate', 'itemTaxTemplate'),
  costCenter: cat('costCenter', 'costCenter'),
  financeBook: cat('financeBook', 'financeBook'),
  itemGroup: cat('itemGroup', 'itemGroup'),
  // Bán hàng dot 6: the tax industry group of the line, from the item when it is made; what a plain invoice taxes by.
  taxIndustryGroup: sales('taxIndustryGroup', {
    type: 'catalog',
    catalog: 'taxIndustryGroup',
    filterable: true,
  }),
  itemTaxRate: txt('itemTaxRate'),
  salesInvoiceItem: str('salesInvoiceItem', 64),
  stockUomRate: derived(num('stockUomRate')),
  discountAccount: cat('discountAccount', 'account'),
  distributedDiscountAmount: num('distributedDiscountAmount'),
  // B19 (sales_invoice_item.json): a deferred row books to the holding account until a deferral run moves it to income.
  enableDeferredRevenue: flag('enableDeferredRevenue', { filterable: true }),
  deferredRevenueAccount: cat('deferredRevenueAccount', 'account'),
  serviceStartDate: date('serviceStartDate'),
  serviceEndDate: date('serviceEndDate'),
  serviceStopDate: date('serviceStopDate'),
  // B20-3 (sales_invoice_item.json): a row that sells a card; the two values are stored at approval so a repost gives the same entries.
  isFixedAsset: flag('isFixedAsset'),
  asset: str('asset', 64, { filterable: true }),
  assetGrossValue: num('assetGrossValue'),
  assetValueAfterDepreciation: num('assetValueAfterDepreciation'),
  // Bán hàng dot 3 (dot-3 1.2): the order and note lines this row bills, and what it takes out of the warehouse.
  salesOrder: {
    ...sales('salesOrder', { type: 'string', maxLength: 64 }),
    noCopy: true,
  },
  soDetail: {
    ...sales('soDetail', { type: 'string', maxLength: 64 }),
    noCopy: true,
  },
  deliveryNote: {
    ...sales('deliveryNote', { type: 'string', maxLength: 64 }),
    noCopy: true,
  },
  dnDetail: {
    ...sales('dnDetail', { type: 'string', maxLength: 64 }),
    noCopy: true,
  },
  // How much of the row came back, in the unit of the row (server, from the approved returns).
  returnedQty: {
    ...sales('returnedQty', { type: 'decimal', digits: MONEY }),
    noCopy: true,
  },
  warehouse: sales('warehouse', {
    type: 'catalog',
    catalog: 'warehouse',
    filterable: true,
  }),
  batchNo: sales('batchNo', { type: 'string', maxLength: 140 }),
  serialNo: sales('serialNo', { type: 'text' }),
  incomingRate: {
    ...sales('incomingRate', { type: 'decimal', digits: MONEY }),
    noCopy: true,
  },
  deliveredQty: {
    ...sales('deliveredQty', { type: 'decimal', digits: MONEY }),
    noCopy: true,
  },
  expenseAccount: sales('expenseAccount', {
    type: 'catalog',
    catalog: 'account',
    filterable: true,
  }),
};

export const SALES_TAX_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  chargeType: choice('chargeType', CHARGE_TYPES, {
    titles: 'catalogs.options.chargeType',
  }),
  rowId: int('rowId'),
  accountHead: cat('accountHead', 'account'),
  costCenter: cat('costCenter', 'costCenter'),
  description: txt('description'),
  includedInPrintRate: flag('includedInPrintRate'),
  rate: num('rate'),
  taxAmount: num('taxAmount'),
  total: num('total'),
  taxAmountAfterDiscountAmount: num('taxAmountAfterDiscountAmount'),
  baseTaxAmount: num('baseTaxAmount'),
  baseTotal: num('baseTotal'),
  baseTaxAmountAfterDiscountAmount: num('baseTaxAmountAfterDiscountAmount'),
  dontRecomputeTax: flag('dontRecomputeTax'),
  accountCurrency: str('accountCurrency', 8),
  netAmount: num('netAmount'),
  baseNetAmount: num('baseNetAmount'),
  setByItemTaxTemplate: flag('setByItemTaxTemplate'),
};

export const SALES_ADVANCE_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  referenceType: choice('referenceType', ADVANCE_REFERENCE_TYPES),
  referenceName: str('referenceName', 64),
  remarks: txt('remarks'),
  referenceRow: str('referenceRow', 64),
  advanceAmount: num('advanceAmount'),
  allocatedAmount: num('allocatedAmount'),
};

export const PAYMENT_SCHEDULE_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  paymentTerm: cat('paymentTerm', 'paymentTerm'),
  description: txt('description'),
  dueDate: date('dueDate', { filterable: true }),
  invoicePortion: pct('invoicePortion'),
  paymentAmount: derivedShort(num('paymentAmount')),
  modeOfPayment: cat('modeOfPayment', 'modeOfPayment'),
  paidAmount: num('paidAmount'),
  discountedAmount: derived(num('discountedAmount')),
  outstanding: derived(num('outstanding')),
  discountDate: date('discountDate'),
  discountType: choice('discountType', DISCOUNT_TYPES, {
    default: 'percentage',
    titles: 'catalogs.options.discountType',
  }),
  discount: num('discount'),
  basePaymentAmount: derived(num('basePaymentAmount')),
  baseOutstanding: derived(num('baseOutstanding')),
  basePaidAmount: derived(num('basePaidAmount')),
  dueDateBasedOn: choice('dueDateBasedOn', DUE_DATE_BASES, {
    titles: 'catalogs.options.dueDateBasedOn',
  }),
  creditDays: int('creditDays'),
  creditMonths: int('creditMonths'),
  discountValidityBasedOn: choice('discountValidityBasedOn', DUE_DATE_BASES, {
    titles: 'catalogs.options.discountValidityBasedOn',
  }),
  discountValidity: int('discountValidity'),
};

export const ITEM_WISE_TAX_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  itemRow: str('itemRow', 64),
  taxRow: str('taxRow', 64),
  rate: num('rate'),
  amount: num('amount'),
  taxableAmount: num('taxableAmount'),
};

export const PURCHASE_HEADER_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  supplier: cat('supplier', 'supplier'),
  supplierName: str('supplierName', 255, { searchable: true }),
  taxId: str('taxId', 64),
  dueDate: date('dueDate', { filterable: true }),
  subscription: str('subscription', 64),
  fromDate: date('fromDate'),
  toDate: date('toDate'),
  isPaid: flag('isPaid', { filterable: true }),
  // `cash` or a bank account: the account paid from follows from it (invoice-rules.ts).
  paymentSource: str('paymentSource', 64),
  isReturn: flag('isReturn', { filterable: true }),
  // B16 part 2: imported goods, for [23a] and [24a] of the 01/GTGT.
  isImport: flag('isImport', { filterable: true }),
  // Imported goods (docs/design/nhap-khau.md, 3.1): the customs declaration and the payment of the import VAT. `noCopy`: a
  // duplicate is another shipment. The day and the slip may still be filled in after approval (after-approval.ts).
  customsDeclarationNo: {
    ...str('customsDeclarationNo', 32, { filterable: true, searchable: true }),
    noCopy: true,
  },
  customsDeclarationDate: { ...date('customsDeclarationDate'), noCopy: true },
  customsExchangeRate: num('customsExchangeRate'),
  importVatPaidDate: {
    ...date('importVatPaidDate', { filterable: true }),
    noCopy: true,
  },
  importTaxReceiptNo: { ...str('importTaxReceiptNo', 64), noCopy: true },
  costCenter: cat('costCenter', 'costCenter'),
  postingDate: date('postingDate', { filterable: true }),
  postingTime: str('postingTime', 8),
  setPostingTime: flag('setPostingTime'),
  onHold: flag('onHold', { filterable: true }),
  releaseDate: date('releaseDate'),
  holdComment: txt('holdComment'),
  billNo: str('billNo', 140, { searchable: true }),
  billDate: date('billDate'),
  returnAgainst: str('returnAgainst', 64),
  // Returning goods to the supplier (dot-4 1.1 and 8.1).
  returnDocumentNo: {
    ...str('returnDocumentNo', 140, { searchable: true }),
    noCopy: true,
  },
  collectedBy: { ...str('collectedBy', 140), noCopy: true },
  adjustmentBy: choice('adjustmentBy', ['supplier', 'buyer']),
  adjustmentReceivedDate: { ...date('adjustmentReceivedDate'), noCopy: true },
  offsetAmount: { ...num('offsetAmount'), noCopy: true },
  returnBooking: { ...txt('returnBooking'), noCopy: true },
  returnLostVat: { ...num('returnLostVat'), noCopy: true },
  addressDisplay: txt('addressDisplay'),
  contactDisplay: txt('contactDisplay'),
  contactMobile: txt('contactMobile'),
  contactEmail: txt('contactEmail'),
  currency: str('currency', 8),
  conversionRate: num('conversionRate'),
  buyingPriceList: cat('buyingPriceList', 'priceList'),
  priceListCurrency: str('priceListCurrency', 8),
  plcConversionRate: num('plcConversionRate'),
  totalQty: num('totalQty'),
  baseTotal: num('baseTotal'),
  baseNetTotal: num('baseNetTotal'),
  total: num('total'),
  netTotal: num('netTotal'),
  taxesAndCharges: cat('taxesAndCharges', 'purchaseTaxesAndChargesTemplate'),
  otherChargesCalculation: txt('otherChargesCalculation'),
  baseTaxesAndChargesAdded: num('baseTaxesAndChargesAdded'),
  baseTaxesAndChargesDeducted: num('baseTaxesAndChargesDeducted'),
  baseTotalTaxesAndCharges: num('baseTotalTaxesAndCharges'),
  taxesAndChargesAdded: num('taxesAndChargesAdded'),
  taxesAndChargesDeducted: num('taxesAndChargesDeducted'),
  totalTaxesAndCharges: num('totalTaxesAndCharges'),
  applyDiscountOn: choice('applyDiscountOn', APPLY_DISCOUNT_ON, {
    default: 'grandTotal',
  }),
  baseDiscountAmount: num('baseDiscountAmount'),
  additionalDiscountPercentage: num('additionalDiscountPercentage'),
  discountAmount: num('discountAmount'),
  baseGrandTotal: num('baseGrandTotal'),
  baseRoundingAdjustment: num('baseRoundingAdjustment'),
  baseRoundedTotal: num('baseRoundedTotal'),
  baseInWords: str('baseInWords', 255),
  grandTotal: num('grandTotal'),
  roundingAdjustment: num('roundingAdjustment'),
  roundedTotal: num('roundedTotal'),
  inWords: str('inWords', 255),
  totalAdvance: num('totalAdvance'),
  outstandingAmount: num('outstandingAmount', { filterable: true }),
  disableRoundedTotal: flag('disableRoundedTotal'),
  modeOfPayment: cat('modeOfPayment', 'modeOfPayment'),
  cashBankAccount: cat('cashBankAccount', 'account'),
  // Paying at once in cash from 5 million loses the tax: the person said yes.
  cashConfirmed: flag('cashConfirmed', { default: false }),
  clearanceDate: date('clearanceDate'),
  paidAmount: num('paidAmount'),
  basePaidAmount: num('basePaidAmount'),
  writeOffAmount: num('writeOffAmount'),
  baseWriteOffAmount: num('baseWriteOffAmount'),
  writeOffAccount: cat('writeOffAccount', 'account'),
  writeOffCostCenter: cat('writeOffCostCenter', 'costCenter'),
  allocateAdvancesAutomatically: flag('allocateAdvancesAutomatically'),
  paymentTermsTemplate: cat('paymentTermsTemplate', 'paymentTermsTemplate'),
  creditTo: cat('creditTo', 'account'),
  partyAccountCurrency: str('partyAccountCurrency', 8),
  isOpening: flag('isOpening', { filterable: true }),
  againstExpenseAccount: txt('againstExpenseAccount'),
  paymentStatus: choice('paymentStatus', PURCHASE_INVOICE_STATUSES, {
    default: 'draft',
  }),
  remarks: txt('remarks'),
  billingAddressDisplay: txt('billingAddressDisplay'),
  ignoreDefaultPaymentTermsTemplate: flag('ignoreDefaultPaymentTermsTemplate'),
  onlyIncludeAllocatedPayments: flag('onlyIncludeAllocatedPayments'),
  useCompanyRoundoffCostCenter: flag('useCompanyRoundoffCostCenter'),
  supplierGroup: cat('supplierGroup', 'supplierGroup'),
  updateOutstandingForSelf: flag('updateOutstandingForSelf', { default: true }),
  // F87 (sales_invoice.json, purchase_invoice.json "Terms and Conditions" and "Printing Settings"): the terms template and the text it
  // gives, and the letter head the print takes.
  tcName: cat('tcName', 'termsAndConditions'),
  terms: txt('terms'),
  letterHead: cat('letterHead', 'letterHead'),
  // Invoices that join the goods (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4). The server fills all but the
  // first two; what is captured at approval is never copied.
  // No default: left unsaid on a new invoice, goods bought directly go into the warehouse (`invoice-chain.ts`).
  updateStock: field('updateStock', { type: 'boolean' }),
  setWarehouse: cat('setWarehouse', 'warehouse'),
  progressReceived: { ...pct('progressReceived'), noCopy: true },
  awaitingAdjustment: {
    ...flag('awaitingAdjustment', { filterable: true }),
    noCopy: true,
  },
  isSupplierAdjustment: { ...flag('isSupplierAdjustment'), noCopy: true },
  goodsCaptured: { ...flag('goodsCaptured'), noCopy: true },
  vatDirect: { ...flag('vatDirect'), noCopy: true },
  // Bảng kê thu mua (dot-4 3.1): the kind, the facts of the seller taken on the day, the place and the two signers. The seller's
  // identity number is the group `identity` (`purchasing/buying-list.ts`); `cashWarning` is the server's, never copied.
  purchaseKind: choice('purchaseKind', ['invoice', 'buyingList'], {
    default: 'invoice',
  }),
  sellerName: str('sellerName', 255),
  sellerAddress: txt('sellerAddress'),
  sellerIdNumber: str('sellerIdNumber', 32),
  sellerPhone: str('sellerPhone', 32),
  buyingPlace: cat('buyingPlace', 'buyingPlace'),
  buyerName: str('buyerName', 255),
  signerName: str('signerName', 255),
  cashWarning: { ...flag('cashWarning', { filterable: true }), noCopy: true },
};

export const PURCHASE_ITEM_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  // K57a: a template with variants holds no stock; the picker offers its variants and plain items only.
  itemCode: { ...cat('itemCode', 'item'), pickWhere: { hasVariants: false } },
  itemName: str('itemName', 255),
  description: txt('description'),
  qty: num('qty'),
  stockUom: cat('stockUom', 'uom'),
  uom: cat('uom', 'uom'),
  conversionFactor: derivedShort(num('conversionFactor')),
  stockQty: num('stockQty'),
  priceListRate: num('priceListRate'),
  discountPercentage: pct('discountPercentage'),
  discountAmount: derivedShort(num('discountAmount')),
  basePriceListRate: num('basePriceListRate'),
  rate: num('rate'),
  amount: num('amount'),
  baseRate: num('baseRate'),
  baseAmount: num('baseAmount'),
  netRate: num('netRate'),
  netAmount: num('netAmount'),
  baseNetRate: num('baseNetRate'),
  baseNetAmount: num('baseNetAmount'),
  expenseAccount: cat('expenseAccount', 'account'),
  itemTaxTemplate: cat('itemTaxTemplate', 'itemTaxTemplate'),
  costCenter: cat('costCenter', 'costCenter'),
  financeBook: cat('financeBook', 'financeBook'),
  itemGroup: cat('itemGroup', 'itemGroup'),
  itemTaxRate: txt('itemTaxRate'),
  purchaseInvoiceItem: str('purchaseInvoiceItem', 64),
  stockUomRate: derived(num('stockUomRate')),
  marginType: derivedShort(choice('marginType', MARGIN_TYPES)),
  marginRateOrAmount: derivedShort(num('marginRateOrAmount')),
  rateWithMargin: derived(num('rateWithMargin')),
  baseRateWithMargin: derived(num('baseRateWithMargin')),
  distributedDiscountAmount: num('distributedDiscountAmount'),
  // B19 (purchase_invoice_item.json).
  enableDeferredExpense: flag('enableDeferredExpense', { filterable: true }),
  deferredExpenseAccount: cat('deferredExpenseAccount', 'account'),
  serviceStartDate: date('serviceStartDate'),
  serviceEndDate: date('serviceEndDate'),
  serviceStopDate: date('serviceStopDate'),
  // B20-3 (purchase_invoice_item.json): a row that buys an asset; `wipCompositeAsset` (P5) is the composite card (draft) it gathers cost for.
  isFixedAsset: flag('isFixedAsset'),
  assetLocation: cat('assetLocation', 'location'),
  assetCategory: cat('assetCategory', 'assetCategory'),
  wipCompositeAsset: str('wipCompositeAsset', 64),
  // Imported goods (docs/design/nhap-khau.md, 3.2), in the company's currency; `importVatRate` empty is "not subject to VAT".
  customsValue: num('customsValue'),
  importDutyRate: pct('importDutyRate'),
  importDutyAmount: num('importDutyAmount'),
  exciseRate: pct('exciseRate'),
  exciseAmount: num('exciseAmount'),
  environmentTaxAmount: num('environmentTaxAmount'),
  importVatRate: pct('importVatRate'),
  // Filterable: the warning of the 01/GTGT lists the invoices that still have import VAT to pay.
  importVatAmount: num('importVatAmount', { filterable: true }),
  importVatDeductible: flag('importVatDeductible', { default: true }),
  // What the row is an invoice of, and what arrives with it.
  purchaseOrder: str('purchaseOrder', 64),
  purchaseOrderItem: str('purchaseOrderItem', 64),
  purchaseReceipt: str('purchaseReceipt', 64),
  purchaseReceiptItem: str('purchaseReceiptItem', 64),
  warehouse: cat('warehouse', 'warehouse'),
  batchNo: str('batchNo', 140),
  // K57b: the serial numbers of the line and the dates of the batch it makes.
  serialNo: txt('serialNo'),
  // K57c (purchase_invoice_item.json `quality_inspection`): the inspection of the row; the inspection writes it, not the person.
  qualityInspection: str('qualityInspection', 64),
  manufacturingDate: date('manufacturingDate'),
  expiryDate: date('expiryDate'),
  // K57a (purchase_invoice_item.json `barcode`, `has_item_scanned`); hidden while `itemBarcodes` is off.
  barcode: str('barcode', 140),
  hasItemScanned: flag('hasItemScanned', { default: false }),
  documentQty: num('documentQty'),
  rejectedQty: num('rejectedQty'),
  rejectedReason: str('rejectedReason', 500),
  surplusQty: num('surplusQty'),
  surplusHandling: str('surplusHandling', 32),
  missingHandling: str('missingHandling', 32),
  // Captured by the server (`purchasing/capture.ts`).
  orderRate: { ...num('orderRate'), noCopy: true },
  matchedQty: { ...num('matchedQty'), noCopy: true },
  provisionalAmount: { ...num('provisionalAmount'), noCopy: true },
  provisionalDocAmount: { ...num('provisionalDocAmount'), noCopy: true },
  missingQty: { ...num('missingQty'), noCopy: true },
  waitingAmount: { ...num('waitingAmount'), noCopy: true },
  awaitingQty: { ...num('awaitingQty'), noCopy: true },
  taxShares: { ...txt('taxShares'), noCopy: true },
  stockSpread: { ...txt('stockSpread'), noCopy: true },
  returnAgainstItem: str('returnAgainstItem', 64),
  returnReason: str('returnReason', 140),
  returnShares: { ...txt('returnShares'), noCopy: true },
  // Bảng kê thu mua: what is said of the line on the sheet (column 10 of 02/TNDN).
  lineNote: str('lineNote', 255),
};

export const PURCHASE_TAX_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  category: choice('category', TAX_CATEGORIES, {
    default: 'total',
    titles: 'catalogs.options.chargeCategory',
  }),
  addDeductTax: choice('addDeductTax', ADD_DEDUCT, {
    default: 'add',
    titles: 'catalogs.options.addDeductTax',
  }),
  chargeType: choice('chargeType', CHARGE_TYPES, {
    titles: 'catalogs.options.chargeType',
  }),
  rowId: int('rowId'),
  includedInPrintRate: flag('includedInPrintRate'),
  accountHead: cat('accountHead', 'account'),
  costCenter: cat('costCenter', 'costCenter'),
  description: txt('description'),
  rate: num('rate'),
  taxAmount: num('taxAmount'),
  taxAmountAfterDiscountAmount: num('taxAmountAfterDiscountAmount'),
  total: num('total'),
  baseTaxAmount: num('baseTaxAmount'),
  baseTotal: num('baseTotal'),
  baseTaxAmountAfterDiscountAmount: num('baseTaxAmountAfterDiscountAmount'),
  accountCurrency: str('accountCurrency', 8),
  netAmount: num('netAmount'),
  baseNetAmount: num('baseNetAmount'),
  setByItemTaxTemplate: flag('setByItemTaxTemplate'),
  dontRecomputeTax: flag('dontRecomputeTax'),
  // B16 part 2: the tax of this row may be deducted ([25] of the 01/GTGT); the default is true.
  vatDeductible: flag('vatDeductible', { default: true }),
};

export const PURCHASE_ADVANCE_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  referenceType: choice('referenceType', ADVANCE_REFERENCE_TYPES),
  referenceName: str('referenceName', 64),
  remarks: txt('remarks'),
  referenceRow: str('referenceRow', 64),
  advanceAmount: num('advanceAmount'),
  allocatedAmount: num('allocatedAmount'),
};
