import { Banknote } from 'lucide-react';

import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';

import type { LineRules, Rule } from '../../catalogs/conditions.js';
import type { CatalogConfig, CatalogKey } from '../../catalogs/config.js';
import type { LinesSpec } from '../../catalogs/lines-editor.js';
import { SALES_TAXES_SPEC } from '../../catalogs/line-specs.js';

/**
 * The payment entry's screen (docs/design/accounting-ui.md 6; every stage-1 field of docs/design/accounting-fields/
 * so-va-thanh-toan.md 3.1 to 3.4): what shows, what is required and what is locked by the other cells (`depends_on`,
 * `mandatory_depends_on`, `read_only_depends_on`), the layout of the three line tables, and where each field of the type
 * stands on the screen (`HEAD_SURFACE`, which a test compares with the server's list).
 */

// The route's few constants are in `kind-defs.ts` (perf-load, 2026-12-14): the route file imports them from there, so it does not pull in
// this file's line tables, which need the editor, the data table and the drag-and-drop library.
import {
  PAYMENT_ICON,
  PAYMENT_PATH,
  PAYMENT_ROUTE_NAME,
  PAYMENT_TYPE,
} from './kind-defs.js';

export { PAYMENT_ICON, PAYMENT_PATH, PAYMENT_ROUTE_NAME, PAYMENT_TYPE };
const KEY = PAYMENT_TYPE as unknown as CatalogKey;

export const PAYMENT_KINDS = ['receive', 'pay', 'internalTransfer'] as const;
export type PaymentKindKey = (typeof PAYMENT_KINDS)[number];

const PARTY_KINDS: Rule = {
  field: 'paymentType',
  oneOf: ['receive', 'pay'],
};
const HAS_PARTY: Rule = {
  allOf: [
    { field: 'paymentType', oneOf: ['receive', 'pay'] },
    { field: 'partyType', filled: true },
  ],
};
const BANK_TYPED: Rule = [
  { field: 'paidFromAccountType', oneOf: ['bank'] },
  { field: 'paidToAccountType', oneOf: ['bank'] },
];

/** The cells above the lines. */
export const PAYMENT_HEAD: CatalogConfig = {
  key: KEY,
  icon: PAYMENT_ICON,
  columns: [],
  createAs: 'drawer',
  drawer: 'record',
  form: [{ rows: ['paymentType', ['postingDate', 'modeOfPayment']] }],
  depends: {},
  // so-va-thanh-toan.md 3.1: the kind and the date are required.
  mandatory: { postingDate: {} },
  readOnlyWhen: {},
};

/** Who pays or is paid (hidden for an internal transfer). */
export const PAYMENT_PARTY: CatalogConfig = {
  ...PAYMENT_HEAD,
  form: [
    // `partyName` is the server's: the picker already shows the name, so no cell repeats it.
    { rows: [['partyType', 'party'], 'partyBankAccount'] },
  ],
  depends: {
    partyType: PARTY_KINDS,
    party: HAS_PARTY,
    partyBankAccount: HAS_PARTY,
  },
  // `party` is required for a receipt or a payment (payment_entry.py:630).
  mandatory: { party: HAS_PARTY, partyType: PARTY_KINDS },
  readOnlyWhen: {},
};

/** The money: accounts, amounts, the bank's own paper. */
export const PAYMENT_MONEY: CatalogConfig = {
  ...PAYMENT_HEAD,
  form: [
    {
      rows: [
        'bankAccount',
        ['paidFrom', 'paidTo'],
        ['paidFromBankAccount', 'paidToBankAccount'],
        ['paidAmount', 'receivedAmount'],
        ['sourceExchangeRate', 'targetExchangeRate'],
        ['chequeNo', 'chequeDate'],
        'expectedDeliveryDate',
        'costCenter',
      ],
    },
  ],
  money: ['paidAmount', 'receivedAmount'],
  depends: {
    bankAccount: PARTY_KINDS,
    paidFrom: [
      { field: 'paymentType', oneOf: ['internalTransfer', 'pay'] },
      { field: 'partyType', filled: true },
    ],
    paidTo: [
      { field: 'paymentType', oneOf: ['internalTransfer', 'receive'] },
      { field: 'partyType', filled: true },
    ],
    paidFromBankAccount: { field: 'paymentType', oneOf: ['internalTransfer'] },
    paidToBankAccount: { field: 'paymentType', oneOf: ['internalTransfer'] },
    receivedAmount: { field: 'paymentType', oneOf: ['internalTransfer'] },
    // `payment_entry.js`: a rate is for an account whose currency is not the company's (ERPNext shows both always; the company's own
    // currency is rate 1, which a person never types).
    // One condition with `allOf`: a list of conditions holds when ANY holds, so two listed conditions would show the cell for an
    // empty account too.
    sourceExchangeRate: {
      allOf: [
        { field: 'paidFromAccountCurrency', filled: true },
        {
          field: 'paidFromAccountCurrency',
          oneOf: [COMPANY_CURRENCY],
          not: true,
        },
      ],
    },
    targetExchangeRate: {
      allOf: [
        { field: 'paidToAccountCurrency', filled: true },
        {
          field: 'paidToAccountCurrency',
          oneOf: [COMPANY_CURRENCY],
          not: true,
        },
      ],
    },
    chequeNo: { field: 'paidTo', filled: true },
    chequeDate: { field: 'paidTo', filled: true },
    // Only for a receipt or a payment with a customer or a supplier: it is the date of the goods the advance is for.
    expectedDeliveryDate: HAS_PARTY,
  },
  mandatory: {
    paidFrom: {},
    paidTo: {},
    paidAmount: {},
    sourceExchangeRate: {
      allOf: [
        { field: 'paidFromAccountCurrency', filled: true },
        {
          field: 'paidFromAccountCurrency',
          oneOf: [COMPANY_CURRENCY],
          not: true,
        },
      ],
    },
    targetExchangeRate: {
      allOf: [
        { field: 'paidToAccountCurrency', filled: true },
        {
          field: 'paidToAccountCurrency',
          oneOf: [COMPANY_CURRENCY],
          not: true,
        },
      ],
    },
    chequeNo: BANK_TYPED,
    chequeDate: BANK_TYPED,
  },
  // The server fills the received amount of a transfer when it is left empty.
  expected: { receivedAmount: {} },
  readOnlyWhen: { paidFromBankAccount: {}, paidToBankAccount: {} },
};

/** The taxes group: the template of the party's side. */
export const PAYMENT_TAX_BLOCK: CatalogConfig = {
  ...PAYMENT_HEAD,
  form: [
    {
      rows: ['salesTaxesAndChargesTemplate', 'purchaseTaxesAndChargesTemplate'],
    },
  ],
  depends: {
    salesTaxesAndChargesTemplate: { field: 'partyType', oneOf: ['customer'] },
    purchaseTaxesAndChargesTemplate: {
      field: 'partyType',
      oneOf: ['supplier'],
    },
  },
  mandatory: {},
  readOnlyWhen: {},
};

/** The words: typed by hand or written by the server. */
export const PAYMENT_REMARKS: CatalogConfig = {
  ...PAYMENT_HEAD,
  form: [{ rows: ['customRemarks', 'remarks'] }],
  depends: {},
  mandatory: {},
  // `remarks` is the server's until the switch is on (`read_only_depends_on: !custom_remarks`).
  readOnlyWhen: { remarks: { field: 'customRemarks', filled: false } },
};

/** Opening entries: only when the company books advances in a separate account (it never does in stage 1). */
export const PAYMENT_MORE: CatalogConfig = {
  ...PAYMENT_HEAD,
  form: [{ rows: ['isOpening'] }],
  depends: {
    isOpening: {
      field: 'bookAdvancePaymentsInSeparatePartyAccount',
      filled: true,
    },
  },
  mandatory: {},
  readOnlyWhen: {},
};

export function checkConfig(): CatalogConfig {
  const blocks = [
    PAYMENT_HEAD,
    PAYMENT_PARTY,
    PAYMENT_MONEY,
    PAYMENT_TAX_BLOCK,
    PAYMENT_REMARKS,
    PAYMENT_MORE,
  ];
  const merged = <
    K extends 'depends' | 'mandatory' | 'readOnlyWhen' | 'expected',
  >(
    key: K,
  ): NonNullable<CatalogConfig[K]> =>
    blocks.reduce<NonNullable<CatalogConfig[K]>>(
      (all, block) => ({ ...all, ...(block[key] ?? {}) }),
      {} as NonNullable<CatalogConfig[K]>,
    );
  return {
    ...PAYMENT_HEAD,
    depends: merged('depends'),
    mandatory: merged('mandatory'),
    expected: merged('expected'),
    readOnlyWhen: merged('readOnlyWhen'),
    lineRules: {
      references: REFERENCE_RULES,
      deductions: DEDUCTION_RULES,
      taxes: TAX_RULES,
    },
  };
}

// ---- Line tables ---------------------------------------------------------------------------------------------------------

const money = () => 'money' as const;
const percent = () => 'percent' as const;

const ALWAYS: Rule = {};

/** `payment_entry_reference`: only the amount (and the term) is typed; the rest is read from the document paid. */
export const REFERENCE_RULES: LineRules = {
  depends: {
    paymentTermOutstanding: { field: 'paymentTerm', filled: true },
    reconcileEffectOn: { field: 'reconcileEffectOn', filled: true },
    advanceVoucherType: { field: 'advanceVoucherType', filled: true },
    advanceVoucherNo: { field: 'advanceVoucherNo', filled: true },
    paymentTermDiscount: { field: 'paymentTermDiscount', filled: true },
    exchangeGainLoss: { field: 'exchangeGainLoss', filled: true },
    exchangeRate: { field: 'referenceDoctype', oneOf: ['purchaseInvoice'] },
  },
  mandatory: {},
  readOnly: {
    documentNumber: ALWAYS,
    referenceDoctype: ALWAYS,
    referenceName: ALWAYS,
    dueDate: ALWAYS,
    billNo: ALWAYS,
    totalAmount: ALWAYS,
    outstandingAmount: ALWAYS,
    exchangeRate: ALWAYS,
    exchangeGainLoss: ALWAYS,
    account: ALWAYS,
    accountType: ALWAYS,
    paymentType: ALWAYS,
    paymentTermOutstanding: ALWAYS,
    reconcileEffectOn: ALWAYS,
    advanceVoucherType: ALWAYS,
    advanceVoucherNo: ALWAYS,
    paymentTermDiscount: ALWAYS,
  },
};

export const DEDUCTION_RULES: LineRules = {
  depends: {
    isExchangeGainLoss: { field: 'isExchangeGainLoss', filled: true },
  },
  mandatory: { account: {}, costCenter: {}, amount: {} },
  readOnly: {
    isExchangeGainLoss: ALWAYS,
    account: { field: 'isExchangeGainLoss', filled: true },
    costCenter: { field: 'isExchangeGainLoss', filled: true },
    amount: { field: 'isExchangeGainLoss', filled: true },
    description: { field: 'isExchangeGainLoss', filled: true },
  },
};

const PREVIOUS_ROW: Rule = {
  field: 'chargeType',
  oneOf: ['onPreviousRowAmount', 'onPreviousRowTotal'],
};

export const TAX_RULES: LineRules = {
  depends: { rowId: PREVIOUS_ROW },
  mandatory: {
    chargeType: {},
    accountHead: {},
    description: {},
    addDeductTax: {},
  },
  readOnly: {
    // "Thực tế" takes the typed amount, every other way works it out.
    taxAmount: {
      field: 'chargeType',
      oneOf: ['onPaidAmount', 'onPreviousRowAmount', 'onPreviousRowTotal'],
    },
    total: ALWAYS,
    baseTaxAmount: ALWAYS,
    baseTotal: ALWAYS,
    currency: ALWAYS,
    netAmount: ALWAYS,
    baseNetAmount: ALWAYS,
  },
};

export const REFERENCES_SPEC: LinesSpec = {
  tableFrom: 760,
  collapse: true,
  copy: 'accountingPayment.referencesEditor',
  ownCopy: ['emptyTitle', 'emptyText'],
  rowSlot: 'payment-reference',
  emptyIcon: Banknote,
  enterField: 'allocatedAmount',
  quickRemove: true,
  noAdd: true,
  view: {
    from: 560,
    totalLabel: 'accountingPayment.viewTotal',
    totals: (rows) => ({
      totalAmount: sumOf(rows, 'totalAmount'),
      outstandingAmount: sumOf(rows, 'outstandingAmount'),
      allocatedAmount: sumOf(rows, 'allocatedAmount'),
    }),
    cells: [
      {
        fields: ['documentNumber'],
        width: 'minmax(0,1fr)',
        need: 8,
        heading: 'accountingPayment.columns.document',
      },
      { fields: ['dueDate'], width: '6.5rem', need: 6.5, drop: 1 },
      {
        fields: ['totalAmount'],
        width: '7rem',
        need: 7,
        unit: money,
        noSuffix: true,
        heading: 'accountingPayment.columns.total',
        drop: 2,
      },
      {
        fields: ['outstandingAmount'],
        width: '7rem',
        need: 7,
        unit: money,
        noSuffix: true,
        heading: 'accountingPayment.columns.outstandingAtEntry',
      },
      {
        fields: ['allocatedAmount'],
        width: '7rem',
        need: 7,
        unit: money,
        noSuffix: true,
        heading: 'accountingPayment.columns.allocated',
      },
    ],
  },
  cells: [
    {
      fields: ['referenceDoctype'],
      width: '8rem',
      need: 8,
      drop: 3,
      heading: 'accountingPayment.columns.kind',
    },
    {
      fields: ['documentNumber'],
      width: 'minmax(0,1fr)',
      need: 11,
      main: true,
      heading: 'accountingPayment.columns.document',
    },
    { fields: ['dueDate'], width: '8rem', need: 8, drop: 2 },
    {
      fields: ['totalAmount'],
      width: '8.5rem',
      need: 8.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingPayment.columns.total',
      drop: 1,
    },
    {
      fields: ['outstandingAmount'],
      width: '8.5rem',
      need: 8.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingPayment.columns.outstandingAtEntry',
      main: true,
    },
    {
      fields: ['allocatedAmount'],
      width: '9.5rem',
      need: 9.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingPayment.columns.allocated',
      main: true,
    },
    { fields: ['referenceName'] },
    { fields: ['billNo'] },
    { fields: ['paymentTerm'] },
    { fields: ['paymentTermOutstanding'], unit: money },
    { fields: ['paymentTermDiscount'], unit: money },
    { fields: ['account'] },
    { fields: ['accountType'] },
    { fields: ['paymentType'] },
    { fields: ['exchangeRate'] },
    { fields: ['exchangeGainLoss'], unit: money },
    { fields: ['reconcileEffectOn'] },
    { fields: ['advanceVoucherType'] },
    { fields: ['advanceVoucherNo'] },
  ],
};

export const DEDUCTIONS_SPEC: LinesSpec = {
  tableFrom: 760,
  collapse: true,
  copy: 'accountingPayment.deductionsEditor',
  ownCopy: ['add', 'emptyTitle', 'emptyText'],
  rowSlot: 'payment-deduction',
  emptyIcon: Banknote,
  enterField: 'amount',
  quickRemove: true,
  view: {
    from: 560,
    totalLabel: 'accountingPayment.viewTotal',
    totals: (rows) => ({ amount: sumOf(rows, 'amount') }),
    cells: [
      { fields: ['account'], width: 'minmax(0,1fr)', need: 8 },
      { fields: ['costCenter'], width: 'minmax(0,1fr)', need: 8, drop: 1 },
      { fields: ['description'], width: 'minmax(0,1fr)', need: 8, drop: 2 },
      {
        fields: ['amount'],
        width: '8rem',
        need: 8,
        unit: money,
        noSuffix: true,
        heading: 'accountingPayment.columns.deductionAmount',
      },
    ],
  },
  cells: [
    { fields: ['account'], width: 'minmax(0,1.2fr)', need: 13, main: true },
    { fields: ['costCenter'], width: 'minmax(0,1fr)', need: 11, drop: 1 },
    {
      fields: ['amount'],
      width: '9.5rem',
      need: 9.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingPayment.columns.deductionAmount',
      main: true,
    },
    { fields: ['description'], width: 'minmax(0,1fr)', need: 10, drop: 2 },
    { fields: ['isExchangeGainLoss'] },
  ],
};

export function taxesSpec(): LinesSpec {
  return {
    tableFrom: 960,
    collapse: true,
    copy: 'accountingPayment.taxesEditor',
    ownCopy: ['add', 'emptyTitle', 'emptyText'],
    rowSlot: 'payment-tax',
    emptyIcon: SALES_TAXES_SPEC.emptyIcon,
    newLine: {
      chargeType: 'onPaidAmount',
      addDeductTax: 'add',
    },
    view: {
      from: 560,
      totalLabel: 'accountingPayment.viewTotal',
      totals: (rows) => ({ taxAmount: sumOf(rows, 'taxAmount') }),
      cells: [
        { fields: ['description'], width: 'minmax(0,1.2fr)', need: 7 },
        { fields: ['accountHead'], width: 'minmax(0,1.2fr)', need: 7 },
        { fields: ['chargeType'], width: '9rem', need: 8, drop: 1 },
        {
          fields: ['rate'],
          width: '5rem',
          need: 4,
          unit: percent,
          heading: 'accountingPayment.columns.rate',
        },
        {
          fields: ['taxAmount'],
          width: '7.5rem',
          need: 6.5,
          unit: money,
          noSuffix: true,
          heading: 'accountingPayment.columns.taxAmount',
        },
      ],
    },
    cells: [
      { fields: ['chargeType'], width: '15rem', need: 15, main: true },
      { fields: ['rowId'], width: '7rem', need: 7, drop: 2 },
      { fields: ['accountHead'], width: 'minmax(0,1fr)', need: 12, main: true },
      {
        fields: ['rate'],
        width: '6.5rem',
        need: 6.5,
        unit: percent,
        main: true,
        heading: 'accountingPayment.columns.rate',
      },
      {
        fields: ['taxAmount'],
        width: '9rem',
        need: 9,
        unit: money,
        noSuffix: true,
        heading: 'accountingPayment.columns.taxAmount',
        main: true,
      },
      { fields: ['description'], width: 'minmax(0,1fr)', need: 10, drop: 1 },
      { fields: ['addDeductTax'] },
      { fields: ['includedInPaidAmount'] },
      { fields: ['costCenter'] },
      { fields: ['total'], unit: money },
      { fields: ['baseTaxAmount'], unit: money },
      { fields: ['baseTotal'], unit: money },
      { fields: ['netAmount'], unit: money },
      { fields: ['baseNetAmount'], unit: money },
      { fields: ['currency'] },
    ],
  };
}

const sumOf = (
  rows: readonly { readonly values: Readonly<Record<string, string>> }[],
  field: string,
): number =>
  rows.reduce((sum, row) => {
    const value = Number(row.values[field] ?? '');
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

// ---- What the screen does with every stage-1 field (so-va-thanh-toan.md, tables 3.1 to 3.4) ----------------------------------

/**
 * Where every field of the payment entry stands on the screen: `form` is a cell the person types in or picks, `shown` is a
 * figure or snapshot the screen draws but cannot be typed in, `kept` is a field the screen carries unchanged (the currencies and
 * the base amounts of one currency, the flags ERPNext hides). `tests/client/accounting-payment-fields.test.ts` compares these
 * lists with the server's, so a field added there cannot be forgotten here.
 */
export const HEAD_SURFACE = {
  form: [
    'paymentType',
    'postingDate',
    'costCenter',
    'modeOfPayment',
    'partyType',
    'party',
    'paidFrom',
    'paidTo',
    'paidAmount',
    'receivedAmount',
    'chequeNo',
    'chequeDate',
    'expectedDeliveryDate',
    'remarks',
    'bankAccount',
    'partyBankAccount',
    'partyCurrency',
    'customRemarks',
    'purchaseTaxesAndChargesTemplate',
    'salesTaxesAndChargesTemplate',
    'isOpening',
  ],
  shown: [
    'paidFromBankAccount',
    'paidToBankAccount',
    'totalAllocatedAmount',
    'unallocatedAmount',
    'differenceAmount',
    'bank',
    'bankAccountNo',
    'totalTaxesAndCharges',
    'inWords',
  ],
  kept: [
    'partyName',
    'paidFromAccountCurrency',
    'paidToAccountCurrency',
    'sourceExchangeRate',
    'basePaidAmount',
    'targetExchangeRate',
    'baseReceivedAmount',
    'baseTotalAllocatedAmount',
    'title',
    'baseTotalTaxesAndCharges',
    'paidAmountAfterTax',
    'basePaidAmountAfterTax',
    'receivedAmountAfterTax',
    'baseReceivedAmountAfterTax',
    'paidFromAccountType',
    'paidToAccountType',
    'bookAdvancePaymentsInSeparatePartyAccount',
    'baseInWords',
    'reconcileOnAdvancePaymentDate',
    'paymentTermDiscountsCalculated',
    // B14: the repeat schedule that made the entry; the server sets it.
    'autoRepeat',
    // Set by the buying voucher of Mua hàng.
    'paymentSource',
    'purchaseDiscount',
    'cashWarning',
    'payeeName',
  ],
} as const;

export const REFERENCE_SURFACE = {
  form: ['allocatedAmount', 'paymentTerm'],
  shown: [
    'referenceDoctype',
    'referenceName',
    'dueDate',
    'billNo',
    'totalAmount',
    'outstandingAmount',
    'exchangeRate',
    'exchangeGainLoss',
    'account',
    'accountType',
    'paymentType',
    'paymentTermOutstanding',
    'reconcileEffectOn',
    'advanceVoucherType',
    'advanceVoucherNo',
    'paymentTermDiscount',
  ],
  kept: [],
} as const;

export const DEDUCTION_SURFACE = {
  form: ['account', 'costCenter', 'amount', 'description'],
  shown: ['isExchangeGainLoss'],
  kept: [],
} as const;

export const TAX_SURFACE = {
  form: [
    'chargeType',
    'rowId',
    'accountHead',
    'description',
    'costCenter',
    'rate',
    'taxAmount',
    'addDeductTax',
    'includedInPaidAmount',
  ],
  shown: [
    'total',
    'baseTaxAmount',
    'baseTotal',
    'netAmount',
    'baseNetAmount',
    'currency',
  ],
  kept: [],
} as const;
