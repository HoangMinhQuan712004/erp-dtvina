import type {
  DocumentFieldDefinition,
  DocumentFieldOption,
} from '../documents/registry.js';
import {
  PAYMENT_CHARGE_TYPES,
  PAYMENT_KINDS,
  PAYMENT_PARTY_TYPES,
  PAYMENT_REFERENCE_TYPES,
} from './payment-types.js';
import { ADD_DEDUCT } from './types.js';

/**
 * The fields of the payment entry and of its three line tables: every stage-1 field of docs/design/accounting-fields/
 * so-va-thanh-toan.md, tables 3.1 to 3.4, and every "3 (lưu từ GĐ1)" currency, rate and exchange column, each the camelCase of
 * ERPNext's fieldname. The tables are `database/main/migrations/202611281400_accounting_payment_entry.ts`; a change here needs a
 * new migration.
 *
 * Differences from ERPNext, all in `.agents/rules/accounting.md` ("Chứng từ thanh toán"):
 * - `reference_no` and `reference_date` are `chequeNo` and `chequeDate`: `referenceNo` is the document table's own column.
 * - `company` is no column (erp2 has one company); `naming_series` is the numbering patterns (PT, PC, CT by `paymentType`);
 *   `status` of ERPNext is the document's own `status`, the approval step.
 * - Nothing is `required` here but `paymentType`: the server fills what it can (accounts, party, amounts) and then refuses with
 *   the reason of the rule (`ACCOUNTING_PE_*`), not a bare "required".
 * - Fields the server derives and replaces whatever is sent: `title`, `partyName`, the currencies and account types, the rates
 *   and the base amounts, the totals, `unallocatedAmount`, `differenceAmount`, the taxes' amounts, `remarks` (unless
 *   `customRemarks`), `inWords`, `bank`, `bankAccountNo`, `paymentTermDiscountsCalculated`, and on a reference its figures
 *   (`totalAmount`, `outstandingAmount`, `dueDate`, `billNo`, `account`, `accountType`, `paymentType`, `exchangeRate`,
 *   `exchangeGainLoss`, `paymentTermOutstanding`, `paymentTermDiscount`).
 * - The currencies and rates (B17): the account currencies are the accounts' own, the rates the day's (`getExchangeRate`) or the one typed, and
 *   `ACCOUNTING_PE_CURRENCY` is gone.
 */

const T = 'accounting.paymentEntry';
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
const txt = (name: string) => field(name, { type: 'text' });
const num = (name: string, options: { readonly filterable?: boolean } = {}) =>
  field(name, { type: 'decimal', digits: MONEY, ...options });
const int = (name: string) => field(name, { type: 'integer' });
const date = (name: string, options: { readonly filterable?: boolean } = {}) =>
  field(name, { type: 'date', ...options });
const flag = (name: string, options: { readonly filterable?: boolean } = {}) =>
  field(name, { type: 'boolean', default: false, ...options });
const cat = (name: string, catalog: string) =>
  field(name, { type: 'catalog', catalog, filterable: true });
const choice = (
  name: string,
  values: readonly string[],
  options: { readonly default?: string; readonly required?: boolean } = {},
) =>
  field(name, {
    type: 'choice',
    options: values.map((value): DocumentFieldOption => ({
      value,
      title: `${T}.options.${name}.${value}`,
    })),
    filterable: true,
    ...options,
  });

export const PAYMENT_HEADER_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  paymentType: choice('paymentType', PAYMENT_KINDS, {
    default: 'receive',
    required: true,
  }),
  postingDate: date('postingDate', { filterable: true }),
  costCenter: cat('costCenter', 'costCenter'),
  modeOfPayment: cat('modeOfPayment', 'modeOfPayment'),
  partyType: choice('partyType', PAYMENT_PARTY_TYPES),
  // The id of a customer or a supplier by `partyType` (ERPNext's Dynamic Link): the form's picker reads its choices from
  // `GET /documents/paymentEntry/options/party/linked?target=`.
  party: field('party', {
    type: 'string',
    maxLength: 64,
    dynamicLink: { typeField: 'partyType', targets: PAYMENT_PARTY_TYPES },
    // Filterable: the invoice's "Gỡ đối trừ" box reads the payments of one party.
    filterable: true,
  }),
  partyName: txt('partyName'),
  paidFrom: cat('paidFrom', 'account'),
  paidFromAccountCurrency: str('paidFromAccountCurrency', 8),
  // "Loại tiền" of the debt or the advance, when no voucher of the references says it (docs/design/ngoai-te.md, decision 1).
  partyCurrency: str('partyCurrency', 8),
  paidFromBankAccount: cat('paidFromBankAccount', 'bankAccount'),
  paidTo: cat('paidTo', 'account'),
  paidToAccountCurrency: str('paidToAccountCurrency', 8),
  paidToBankAccount: cat('paidToBankAccount', 'bankAccount'),
  paidAmount: num('paidAmount'),
  sourceExchangeRate: num('sourceExchangeRate'),
  basePaidAmount: num('basePaidAmount'),
  receivedAmount: num('receivedAmount'),
  targetExchangeRate: num('targetExchangeRate'),
  baseReceivedAmount: num('baseReceivedAmount'),
  // Filterable: the invoice's "Gỡ đối trừ" box looks for the party's payments that were charged to invoices.
  totalAllocatedAmount: num('totalAllocatedAmount', { filterable: true }),
  baseTotalAllocatedAmount: num('baseTotalAllocatedAmount'),
  // Filterable: the list's "Chưa phân bổ hết" tab keeps the vouchers with something still unallocated.
  unallocatedAmount: num('unallocatedAmount', { filterable: true }),
  differenceAmount: num('differenceAmount'),
  chequeNo: str('chequeNo', 140, { searchable: true }),
  chequeDate: date('chequeDate'),
  // The day an advance's goods are expected to be delivered (a receipt) or received (a payment): the payment ledger takes it as the due date,
  // so the balance sheet can put the advance on its short or long line.
  expectedDeliveryDate: date('expectedDeliveryDate'),
  remarks: txt('remarks'),
  bank: txt('bank'),
  bankAccountNo: txt('bankAccountNo'),
  title: str('title', 255),
  bankAccount: cat('bankAccount', 'bankAccount'),
  partyBankAccount: cat('partyBankAccount', 'bankAccount'),
  // Mua hàng (dot-2 1.3): `cash` or a bank account's id, from which the accounts of the payment follow; the settlement
  // discount taken; that a cash payment losing tax was confirmed; who received the cash.
  paymentSource: str('paymentSource', 64),
  purchaseDiscount: num('purchaseDiscount'),
  cashWarning: flag('cashWarning'),
  payeeName: str('payeeName', 140),
  customRemarks: flag('customRemarks'),
  purchaseTaxesAndChargesTemplate: cat(
    'purchaseTaxesAndChargesTemplate',
    'purchaseTaxesAndChargesTemplate',
  ),
  salesTaxesAndChargesTemplate: cat(
    'salesTaxesAndChargesTemplate',
    'salesTaxesAndChargesTemplate',
  ),
  baseTotalTaxesAndCharges: num('baseTotalTaxesAndCharges'),
  totalTaxesAndCharges: num('totalTaxesAndCharges'),
  paidAmountAfterTax: num('paidAmountAfterTax'),
  basePaidAmountAfterTax: num('basePaidAmountAfterTax'),
  receivedAmountAfterTax: num('receivedAmountAfterTax'),
  baseReceivedAmountAfterTax: num('baseReceivedAmountAfterTax'),
  paidFromAccountType: str('paidFromAccountType', 32),
  paidToAccountType: str('paidToAccountType', 32),
  bookAdvancePaymentsInSeparatePartyAccount: flag(
    'bookAdvancePaymentsInSeparatePartyAccount',
  ),
  baseInWords: txt('baseInWords'),
  inWords: txt('inWords'),
  reconcileOnAdvancePaymentDate: flag('reconcileOnAdvancePaymentDate'),
  isOpening: flag('isOpening', { filterable: true }),
  paymentTermDiscountsCalculated: flag('paymentTermDiscountsCalculated'),
  // The auto repeat that made this payment (B14): written by the job, never typed.
  autoRepeat: str('autoRepeat', 64),
};

export const PAYMENT_REFERENCE_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  referenceDoctype: choice('referenceDoctype', PAYMENT_REFERENCE_TYPES),
  referenceName: str('referenceName', 64),
  dueDate: date('dueDate'),
  billNo: str('billNo', 140),
  totalAmount: num('totalAmount'),
  outstandingAmount: num('outstandingAmount'),
  allocatedAmount: num('allocatedAmount'),
  exchangeRate: num('exchangeRate'),
  paymentTerm: cat('paymentTerm', 'paymentTerm'),
  exchangeGainLoss: num('exchangeGainLoss'),
  account: cat('account', 'account'),
  accountType: str('accountType', 32),
  paymentType: str('paymentType', 32),
  paymentTermOutstanding: num('paymentTermOutstanding'),
  reconcileEffectOn: date('reconcileEffectOn'),
  advanceVoucherType: str('advanceVoucherType', 32),
  advanceVoucherNo: str('advanceVoucherNo', 64),
  paymentTermDiscount: num('paymentTermDiscount'),
  // B13 (payment_entry_reference.json): the payment request a row pays and what it still had to be paid.
  paymentRequest: str('paymentRequest', 64),
  paymentRequestOutstanding: num('paymentRequestOutstanding'),
};

export const PAYMENT_DEDUCTION_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  account: cat('account', 'account'),
  costCenter: cat('costCenter', 'costCenter'),
  amount: num('amount'),
  description: txt('description'),
  isExchangeGainLoss: flag('isExchangeGainLoss'),
  // B13: the dunning whose interest and fee this deduction collects (payment_entry_deduction.dunning).
  dunning: str('dunning', 64),
};

export const PAYMENT_TAX_FIELDS: Readonly<
  Record<string, DocumentFieldDefinition>
> = {
  chargeType: choice('chargeType', PAYMENT_CHARGE_TYPES, {
    default: 'onPaidAmount',
  }),
  rowId: int('rowId'),
  accountHead: cat('accountHead', 'account'),
  description: txt('description'),
  costCenter: cat('costCenter', 'costCenter'),
  rate: num('rate'),
  taxAmount: num('taxAmount'),
  total: num('total'),
  baseTaxAmount: num('baseTaxAmount'),
  baseTotal: num('baseTotal'),
  addDeductTax: choice('addDeductTax', ADD_DEDUCT, { default: 'add' }),
  includedInPaidAmount: flag('includedInPaidAmount'),
  currency: str('currency', 8),
  netAmount: num('netAmount'),
  baseNetAmount: num('baseNetAmount'),
};
