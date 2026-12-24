import { Receipt } from 'lucide-react';

import type { Rule } from '../../catalogs/conditions.js';
import type { CatalogConfig, CatalogKey } from '../../catalogs/config.js';
import { CATALOG_CONFIGS } from '../../catalogs/config.js';
import type { LineRules } from '../../catalogs/conditions.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import type { LinesSpec } from '../../catalogs/lines-editor.js';
import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';
import { amountOf } from './calc.js';
import {
  PURCHASE_TAXES_SPEC,
  SALES_TAXES_SPEC,
} from '../../catalogs/line-specs.js';

import { INVOICE_KINDS, kindOfType } from './kind-defs.js';
import type { InvoiceKind, InvoiceKindKey } from './kind-defs.js';

// The kinds live in `kind-defs.ts` (light, for the route file); everything that already imports them from here still can.
export { INVOICE_KINDS, kindOfType };
export type { InvoiceKind, InvoiceKindKey };

// ---- Payment status (docs/design/accounting-ui.md, "Chỗ cần chủ dự án chọn" 1) ------------------------------------------

/** The statuses the server computes after approval (`paymentStatus`), shown in place of "Đã duyệt". */
export const PAYMENT_STATUSES = [
  'unpaid',
  'partlyPaid',
  'paid',
  'return',
  'creditNoteIssued',
  'debitNoteIssued',
  'overdue',
  'submitted',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// ---- Rules (hoa-don.md columns "Hiện / bắt buộc / chỉ đọc khi") ---------------------------------------------------------

const RETURN_LIKE: Rule = [
  { field: 'isReturn', filled: true },
  { field: 'isDebitNote', filled: true },
];
/** `eval:(!doc.is_pos && !doc.is_return)` (sales) and `eval:(!doc.is_paid && !doc.is_return)` (purchase). */
const SALES_HAS_TERMS: Rule = { field: 'isReturn', filled: false };
const PURCHASE_HAS_TERMS: Rule = {
  allOf: [
    { field: 'isReturn', filled: false },
    { field: 'isPaid', filled: false },
  ],
};

/**
 * `depends_on` of ERPNext's `conversion_rate` (transaction.js `set_dynamic_labels`: the field is shown only while the currency is not the
 * company's): the rate cell is there for a foreign currency invoice and absent for one in the company's currency.
 */
const FOREIGN: Rule = {
  field: 'currency',
  oneOf: [COMPANY_CURRENCY],
  not: true,
};

/** The head of the sales invoice: the cells above the lines, one group each (accounting-ui.md 5, "Đầu hoá đơn"). */
export const SALES_HEAD: CatalogConfig = {
  key: 'salesInvoice' as unknown as CatalogKey,
  icon: Receipt,
  columns: [],
  createAs: 'drawer',
  drawer: 'record',
  form: [
    {
      rows: [
        ['customer', 'postingDate'],
        ['setPostingTime', 'postingTime'],
        'dueDate',
        ['currency', 'conversionRate'],
        'updateOutstandingForSelf',
      ],
    },
  ],
  depends: {
    conversionRate: FOREIGN,
    postingTime: { field: 'setPostingTime', filled: true },
    returnAgainst: RETURN_LIKE,
    updateOutstandingForSelf: [
      {
        allOf: [
          { field: 'isReturn', filled: true },
          { field: 'returnAgainst', filled: true },
        ],
      },
    ],
  },
  // hoa-don.md 1.1: `customer` and `posting_date` are required; `selling_price_list` is too, but the party's price list fills it
  // (`fillParty`) and the server refuses an empty one, so it is only drawn as required (`expected`).
  mandatory: { customer: {}, postingDate: {}, conversionRate: FOREIGN },
  expected: { sellingPriceList: {} },
  // ERPNext (stock_controller.js): the date and time are locked unless "Cho sửa ngày giờ hạch toán" is on.
  readOnlyWhen: {
    postingDate: { field: 'setPostingTime', filled: false },
    postingTime: { field: 'setPostingTime', filled: false },
  },
  lockedOnEdit: [],
};

export const PURCHASE_HEAD: CatalogConfig = {
  ...SALES_HEAD,
  key: 'purchaseInvoice' as unknown as CatalogKey,
  form: [
    {
      rows: [
        ['supplier', 'postingDate'],
        ['billNo', 'billDate'],
        ['setPostingTime', 'postingTime'],
        'dueDate',
        ['currency', 'conversionRate'],
        'updateOutstandingForSelf',
        'isPaid',
      ],
    },
  ],
  depends: { ...SALES_HEAD.depends, customsExchangeRate: FOREIGN },
  mandatory: { supplier: {}, postingDate: {}, conversionRate: FOREIGN },
  // Imported goods (nhap-khau.md 3.1): a draft is saved without these, approving asks for them.
  expected: {
    customsDeclarationNo: {},
    customsDeclarationDate: {},
    customsExchangeRate: {},
    importTaxReceiptNo: { field: 'importVatPaidDate', filled: true },
  },
};

/** Paid at once (purchase): the cash or bank cells, and the write-off group. */
export const PURCHASE_PAID: CatalogConfig = {
  ...PURCHASE_HEAD,
  form: [{ rows: [['modeOfPayment', 'cashBankAccount'], 'paidAmount'] }],
  money: ['paidAmount'],
  depends: {
    modeOfPayment: { field: 'isPaid', filled: true },
    cashBankAccount: { field: 'isPaid', filled: true },
    paidAmount: { field: 'isPaid', filled: true },
  },
  readOnlyWhen: {},
};

export const PURCHASE_WRITE_OFF: CatalogConfig = {
  ...PURCHASE_HEAD,
  form: [
    {
      rows: ['writeOffAmount', ['writeOffAccount', 'writeOffCostCenter']],
    },
  ],
  money: ['writeOffAmount'],
  depends: {
    writeOffAccount: { field: 'writeOffAmount', filled: true },
    writeOffCostCenter: { field: 'writeOffAmount', filled: true },
  },
  mandatory: { writeOffAccount: { field: 'writeOffAmount', filled: true } },
  readOnlyWhen: {},
};

/** The discount that applies to the whole invoice: the three cells that can be typed (accounting-ui.md 5, "Tổng"). */
export const DISCOUNT_BLOCK: CatalogConfig = {
  ...SALES_HEAD,
  form: [
    {
      rows: [
        'applyDiscountOn',
        ['additionalDiscountPercentage', 'discountAmount'],
        'isCashOrNonTradeDiscount',
        'additionalDiscountAccount',
        'disableRoundedTotal',
      ],
    },
  ],
  money: ['discountAmount'],
  percent: ['additionalDiscountPercentage'],
  depends: {
    isCashOrNonTradeDiscount: {
      field: 'applyDiscountOn',
      oneOf: ['grandTotal'],
    },
    // The account the discount is debited to: a cash or non-trade discount needs it (gl_composer.py:100); with discount accounting
    // on (Accounts Settings) it books the whole invoice's discount as well, so the cell is there too.
    additionalDiscountAccount: [
      { field: 'isCashOrNonTradeDiscount', filled: true },
      { field: 'discountAccounting', parent: true, filled: true },
    ],
  },
  // selling_settings.py:195-225: mandatory while discount accounting is on and the invoice has a discount amount.
  mandatory: {
    additionalDiscountAccount: {
      field: 'discountAccounting',
      parent: true,
      filled: true,
      allOf: [{ field: 'discountAmount', filled: true }],
    },
  },
  readOnlyWhen: {},
};

/** The accounting group (folded while the invoice is a new draft). */
export const SALES_ACCOUNTING: CatalogConfig = {
  ...SALES_HEAD,
  form: [
    {
      rows: [
        ['debitTo', 'costCenter'],
        'useCompanyRoundoffCostCenter',
        'remarks',
      ],
    },
  ],
  money: [],
  depends: {},
  mandatory: { debitTo: { field: 'postingDate' } },
  readOnlyWhen: {},
};

export const PURCHASE_ACCOUNTING: CatalogConfig = {
  ...SALES_ACCOUNTING,
  key: 'purchaseInvoice' as unknown as CatalogKey,
  form: [
    {
      rows: [
        ['creditTo', 'costCenter'],
        'useCompanyRoundoffCostCenter',
        'remarks',
      ],
    },
  ],
  mandatory: { creditTo: { field: 'postingDate' } },
};

/** The "Thông tin thêm" group: what is typed (the customer's order number) beside what is copied from the party. */
export const SALES_MORE: CatalogConfig = {
  ...SALES_HEAD,
  form: [
    {
      rows: [
        ['poNo', 'poDate'],
        ['territory', 'sellingPriceList'],
      ],
    },
  ],
  depends: {},
  mandatory: {},
  readOnlyWhen: {},
};

export const PURCHASE_MORE: CatalogConfig = {
  ...SALES_MORE,
  key: 'purchaseInvoice' as unknown as CatalogKey,
  form: [{ rows: ['buyingPriceList'] }],
};

export const TAX_BLOCK: Record<InvoiceKindKey, CatalogConfig> = {
  sales: {
    ...SALES_HEAD,
    form: [{ rows: ['taxesAndCharges'] }],
    depends: {},
    mandatory: {},
    readOnlyWhen: {},
  },
  purchase: {
    ...PURCHASE_HEAD,
    form: [{ rows: ['taxesAndCharges'] }],
    depends: {},
    mandatory: {},
    readOnlyWhen: {},
  },
};

/** The payment group of the Thanh toán tab. */
export const TERMS_BLOCK: Record<InvoiceKindKey, CatalogConfig> = {
  sales: {
    ...SALES_HEAD,
    form: [{ rows: ['paymentTermsTemplate'] }],
    depends: { paymentTermsTemplate: SALES_HAS_TERMS },
    mandatory: {},
    readOnlyWhen: {},
  },
  purchase: {
    ...PURCHASE_HEAD,
    form: [{ rows: ['paymentTermsTemplate'] }],
    depends: { paymentTermsTemplate: PURCHASE_HAS_TERMS },
    mandatory: {},
    readOnlyWhen: {},
  },
};

export const ADVANCE_BLOCK: Record<InvoiceKindKey, CatalogConfig> = {
  sales: {
    ...SALES_HEAD,
    form: [
      {
        rows: ['allocateAdvancesAutomatically', 'onlyIncludeAllocatedPayments'],
      },
    ],
    depends: {
      onlyIncludeAllocatedPayments: {
        field: 'allocateAdvancesAutomatically',
        filled: true,
      },
    },
    mandatory: {},
    readOnlyWhen: {},
  },
  purchase: {
    ...PURCHASE_HEAD,
    form: [
      {
        rows: ['allocateAdvancesAutomatically', 'onlyIncludeAllocatedPayments'],
      },
    ],
    depends: {
      onlyIncludeAllocatedPayments: {
        field: 'allocateAdvancesAutomatically',
        filled: true,
      },
    },
    mandatory: {},
    readOnlyWhen: {},
  },
};

/**
 * The rules of every block of the form in one place, for the check before saving (`problemsOf`): which field shows, which is
 * required, and the rules of each line table.
 */
export function checkConfigOf(kind: InvoiceKind): CatalogConfig {
  const blocks: CatalogConfig[] =
    kind.key === 'sales'
      ? [
          SALES_HEAD,
          SALES_ACCOUNTING,
          SALES_MORE,
          DISCOUNT_BLOCK,
          TAX_BLOCK.sales,
          TERMS_BLOCK.sales,
          ADVANCE_BLOCK.sales,
        ]
      : [
          PURCHASE_HEAD,
          PURCHASE_PAID,
          PURCHASE_WRITE_OFF,
          PURCHASE_ACCOUNTING,
          PURCHASE_MORE,
          DISCOUNT_BLOCK,
          TAX_BLOCK.purchase,
          TERMS_BLOCK.purchase,
          ADVANCE_BLOCK.purchase,
        ];
  const head = blocks[0] ?? SALES_HEAD;
  const merged = <K extends 'depends' | 'mandatory' | 'readOnlyWhen'>(
    key: K,
  ): NonNullable<CatalogConfig[K]> =>
    blocks.reduce<NonNullable<CatalogConfig[K]>>(
      (all, block) => ({ ...all, ...(block[key] ?? {}) }),
      {} as NonNullable<CatalogConfig[K]>,
    );
  return {
    ...head,
    depends: merged('depends'),
    mandatory: merged('mandatory'),
    readOnlyWhen: merged('readOnlyWhen'),
    lineRules: {
      items: itemRules(kind),
      taxes: taxRules(kind),
      paymentSchedule: SCHEDULE_RULES,
      advances: ADVANCE_RULES,
    },
  };
}

export const hasSchedule = (
  kind: InvoiceKind,
  values: Record<string, string>,
): boolean =>
  values.isReturn !== 'true' &&
  !(kind.key === 'purchase' && values.isPaid === 'true') &&
  !(kind.key === 'sales' && values.isPos === 'true');

// ---- Line tables ---------------------------------------------------------------------------------------------------------

const money = () => 'money' as const;
const percent = () => 'percent' as const;

/** The rules of the item rows (`depends_on` of Sales and Purchase Invoice Item). */
export function itemRules(kind: InvoiceKind): LineRules {
  const deferred =
    kind.key === 'sales' ? 'enableDeferredRevenue' : 'enableDeferredExpense';
  const deferredAccount =
    kind.key === 'sales' ? 'deferredRevenueAccount' : 'deferredExpenseAccount';
  const switchedOn: Rule = { field: deferred, filled: true };
  return {
    depends: {
      // sales_invoice_item.json / purchase_invoice_item.json: all four cells `depends_on` the switch.
      [deferredAccount]: switchedOn,
      serviceStartDate: switchedOn,
      serviceEndDate: switchedOn,
      serviceStopDate: switchedOn,
      // B20-3: purchase_invoice_item.json `asset_location`, `asset_category` `depends_on: is_fixed_asset`; the sale row's card is asked only
      // of a row of a fixed-asset item (ERPNext shows it on every row, but the server only reads it where the item is one).
      assetLocation: { field: 'isFixedAsset', filled: true },
      assetCategory: { field: 'isFixedAsset', filled: true },
      asset: { field: 'isFixedAsset', filled: true },
      stockUom: { field: 'uomDiffers', filled: true },
      conversionFactor: { field: 'uomDiffers', filled: true },
      stockQty: { field: 'uomDiffers', filled: true },
      stockUomRate: { field: 'uomDiffers', filled: true },
      discountPercentage: { field: 'priceListRate', filled: true },
      discountAmount: { field: 'priceListRate', filled: true },
      priceListRate: { field: 'priceListRate', filled: true },
      marginType: {
        allOf: [
          { field: 'priceListRate', filled: true },
          { field: 'discountsAndMargin', parent: true, filled: true },
        ],
      },
      marginRateOrAmount: {
        allOf: [
          { field: 'priceListRate', filled: true },
          { field: 'discountsAndMargin', parent: true, filled: true },
          { field: 'marginType', filled: true },
        ],
      },
      rateWithMargin: {
        allOf: [
          { field: 'marginType', filled: true },
          { field: 'marginRateOrAmount', filled: true },
        ],
      },
      distributedDiscountAmount: {
        field: 'distributedDiscountAmount',
        filled: true,
      },
    },
    // Only the item is asked for here: the unit, the account and the cost centre fill themselves from the item, and the
    // server says which of them is still missing (ACCOUNTING_*_ITEM_ACCOUNT_REQUIRED) at the cell.
    mandatory: { itemCode: {} },
    // hoa-don.md 1.2 and 1.8 ask for these too: the item, the party and the company fill them in, so a draft is not stopped
    // for them here, but no cell says "không bắt buộc" (`LineRules.expected`).
    expected: {
      // The account falls back to the item's, its group's and the company's, so a draft is not stopped for it; the dates are what
      // the server (`ACCOUNTING_DEFERRED_DATES_REQUIRED`) asks of a switched-on row.
      serviceStartDate: switchedOn,
      serviceEndDate: switchedOn,
      itemName: {},
      uom: {},
      conversionFactor: {},
      rate: {},
      ...(kind.key === 'sales'
        ? { incomeAccount: {}, costCenter: {} }
        : { qty: {} }),
    },
    readOnly: {
      // `read_only: 1` in purchase_invoice_item.json and sales_invoice_item.json.
      assetCategory: {},
      assetGrossValue: {},
      assetValueAfterDepreciation: {},
      stockUom: {},
      stockQty: {},
      stockUomRate: {},
      priceListRate: {},
      rateWithMargin: {},
      amount: {},
      netRate: {},
      netAmount: {},
      distributedDiscountAmount: {},
    },
  };
}

/** `taxes` rows of the invoice: the catalog template's rules plus the cells the package works out. */
export function taxRules(kind: InvoiceKind): LineRules {
  const base =
    CATALOG_CONFIGS[
      kind.key === 'sales'
        ? 'salesTaxesAndChargesTemplate'
        : 'purchaseTaxesAndChargesTemplate'
    ]?.lineRules?.taxes ?? {};
  return {
    depends: base.depends,
    mandatory: { ...base.mandatory, accountHead: {}, description: {} },
    // hoa-don.md 1.3 and 1.9.
    expected: {
      chargeType: {},
      ...(kind.key === 'purchase' ? { category: {}, addDeductTax: {} } : {}),
    },
    readOnly: {
      ...base.readOnly,
      total: {},
      netAmount: {},
      taxAmountAfterDiscountAmount: {},
    },
  };
}

/** `payment_schedule` rows (the schedule's rules are the payment term's, plus what the settling fills). */
export const SCHEDULE_RULES: LineRules = {
  depends: {
    paidAmount: { field: 'paidAmount', filled: true },
    discountedAmount: { field: 'discountedAmount', filled: true },
    discountDate: { field: 'discount', filled: true },
    creditDays: {
      field: 'dueDateBasedOn',
      oneOf: ['daysAfterInvoiceDate', 'daysAfterEndOfInvoiceMonth'],
    },
    creditMonths: {
      field: 'dueDateBasedOn',
      oneOf: ['monthsAfterEndOfInvoiceMonth'],
    },
    discountValidityBasedOn: { field: 'discount', filled: true },
    discountValidity: { field: 'discountValidityBasedOn', filled: true },
  },
  mandatory: {
    dueDate: {},
    paymentAmount: {},
    discountDate: { field: 'discount', filled: true },
  },
  readOnly: {
    outstanding: {},
    paidAmount: {},
    discountedAmount: {},
    dueDateBasedOn: {},
    creditDays: {},
    creditMonths: {},
    discountValidityBasedOn: {},
    discountValidity: {},
  },
};

/** `advances`: the table has no hand-made rows; the number cells are read, only the amount to take off is typed. */
export const ADVANCE_RULES: LineRules = {
  readOnly: {
    referenceType: {},
    referenceName: {},
    remarks: {},
    advanceAmount: {},
  },
};

export const ITEM_WISE_RULES: LineRules = {
  readOnly: {
    itemRow: {},
    taxRow: {},
    rate: {},
    amount: {},
    taxableAmount: {},
  },
};

const sumOf = (rows: readonly LineDraft[], field: string): number =>
  rows.reduce((sum, row) => sum + amountOf(row.values[field]), 0);

/**
 * An item row's tax rate for the reading table: the rates of the tax rows that fell on it, from the item-wise detail the server
 * saves (`itemWiseTaxDetails`: one row per item row and tax row; `itemRow` is the row's number from 1, as text). A row with no
 * tax says "–".
 */
export function itemTaxRateText(
  rowNumber: number,
  wise: readonly LineDraft[],
  language: string,
): string {
  const rates = wise
    .filter((row) => row.values.itemRow === String(rowNumber))
    .map((row) => Number(row.values.rate ?? 0))
    .filter((rate) => Number.isFinite(rate) && rate !== 0);
  if (!rates.length) return '–';
  const sum = rates.reduce((total, rate) => total + rate, 0);
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 4 }).format(sum)}%`;
}

export function itemsSpec(
  kind: InvoiceKind,
  wise: readonly LineDraft[] = [],
  language = 'vi-VN',
): LinesSpec {
  return {
    tableFrom: 840,
    // The reading table of an approved invoice (accounting-ui.md 5, "Dòng hàng khi xem"): the seven columns the person
    // compares between rows, a foot row, and a click on a row for the rest of its cells.
    view: {
      from: 560,
      totalLabel: 'accountingInvoice.viewTotal',
      totals: (rows) => ({
        qty: sumOf(rows, 'qty'),
        amount: sumOf(rows, 'amount'),
      }),
      // Sized so the seven columns fit the 720px of a tablet's drawer: the name takes what is left and wraps, every heading
      // may wrap onto two lines (`need` counts the widest figure, not the heading).
      cells: [
        { fields: ['itemCode'], width: 'minmax(0,1fr)', need: 7 },
        { fields: ['qty'], width: '3.5rem', need: 3.5 },
        {
          fields: ['uom'],
          width: '3.25rem',
          need: 3.25,
          drop: 2,
          heading: 'accountingInvoice.columns.unit',
        },
        {
          fields: ['rate'],
          width: '6.25rem',
          need: 6.25,
          heading: 'accountingInvoice.columns.rate',
          unit: money,
          noSuffix: true,
        },
        {
          fields: ['discountPercentage'],
          width: '4.5rem',
          need: 4.5,
          drop: 3,
          heading: 'accountingInvoice.columns.discountPercentage',
          unit: percent,
        },
        {
          fields: ['@taxRate'],
          width: '4rem',
          need: 4,
          drop: 1,
          heading: 'accountingInvoice.columns.taxRate',
          number: true,
          read: (_row, index) => itemTaxRateText(index + 1, wise, language),
        },
        {
          fields: ['amount'],
          width: '6.5rem',
          need: 6.5,
          heading: 'accountingInvoice.columns.amount',
          unit: money,
          noSuffix: true,
        },
      ],
    },
    collapse: true,
    copy: 'accountingInvoice.itemsEditor',
    ownCopy: ['add', 'emptyTitle', 'emptyText'],
    rowSlot: 'invoice-item',
    emptyIcon: kind.icon,
    enterField: 'rate',
    quickRemove: true,
    newLine: (rows, parent) => ({
      conversionFactor: '1',
      // A new row starts with the first row's account and cost centre (purchase_invoice.js, `items_add`).
      ...(kind.key === 'purchase' && rows[0]
        ? {
            expenseAccount: rows[0].values.expenseAccount ?? '',
            costCenter: rows[0].values.costCenter ?? parent?.costCenter ?? '',
          }
        : { costCenter: parent?.costCenter ?? '' }),
    }),
    cells: [
      { fields: ['itemCode'], width: 'minmax(0,1.5fr)', need: 14, main: true },
      {
        fields: ['qty'],
        width: '7rem',
        need: 7,
        main: true,
      },
      { fields: ['uom'], width: '7rem', need: 7, drop: 2 },
      {
        fields: ['rate'],
        width: '9.5rem',
        need: 9.5,
        heading: 'accountingInvoice.columns.rate',
        unit: money,
        noSuffix: true,
        main: true,
      },
      {
        fields: ['discountPercentage'],
        width: '6.5rem',
        need: 6.5,
        drop: 3,
        heading: 'accountingInvoice.columns.discountPercentage',
        unit: percent,
      },
      {
        fields: ['amount'],
        width: '9.5rem',
        need: 9.5,
        heading: 'accountingInvoice.columns.amount',
        unit: money,
        noSuffix: true,
        main: true,
      },
      { fields: ['itemName'] },
      { fields: ['description'] },
      { fields: ['conversionFactor'] },
      { fields: ['stockUom'] },
      { fields: ['stockQty'] },
      { fields: ['stockUomRate'] },
      { fields: ['priceListRate'], unit: money },
      { fields: ['marginType'] },
      { fields: ['marginRateOrAmount'] },
      { fields: ['rateWithMargin'], unit: money },
      { fields: ['discountAmount'], unit: money },
      { fields: [kind.itemAccount] },
      { fields: ['costCenter'] },
      { fields: ['itemTaxTemplate'] },
      { fields: ['netRate'], unit: money },
      { fields: ['netAmount'], unit: money },
      { fields: ['distributedDiscountAmount'], unit: money },
      {
        fields: [
          kind.key === 'sales'
            ? 'enableDeferredRevenue'
            : 'enableDeferredExpense',
        ],
      },
      {
        fields: [
          kind.key === 'sales'
            ? 'deferredRevenueAccount'
            : 'deferredExpenseAccount',
        ],
      },
      { fields: ['serviceStartDate'] },
      { fields: ['serviceEndDate'] },
      { fields: ['serviceStopDate'] },
    ],
  };
}

export function taxesSpec(kind: InvoiceKind): LinesSpec {
  const base = kind.key === 'sales' ? SALES_TAXES_SPEC : PURCHASE_TAXES_SPEC;
  return {
    tableFrom: 960,
    collapse: true,
    copy: 'accountingInvoice.taxesEditor',
    ownCopy: ['add', 'emptyTitle', 'emptyText'],
    rowSlot: 'invoice-tax',
    emptyIcon: base.emptyIcon,
    newLine: base.newLine,
    afterChange: base.afterChange,
    // A buyer has no access to the chart of accounts: the purchase side reads the account through Mua hàng.
    fetchOnPick:
      kind.key === 'purchase' && base.fetchOnPick?.accountHead
        ? {
            ...base.fetchOnPick,
            accountHead: {
              ...base.fetchOnPick.accountHead,
              path: (id: string) =>
                `purchasing/accounts/${encodeURIComponent(id)}`,
            },
          }
        : base.fetchOnPick,
    view: {
      from: 560,
      totalLabel: 'accountingInvoice.viewTotal',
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
          heading: 'accountingInvoice.columns.taxRate',
        },
        {
          fields: ['taxAmount'],
          width: '7.5rem',
          need: 6.5,
          unit: money,
          noSuffix: true,
          heading: 'accountingInvoice.columns.taxAmount',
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
        heading: 'accountingInvoice.columns.taxRate',
      },
      {
        fields: ['taxAmount'],
        width: '9rem',
        need: 9,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.taxAmount',
        main: true,
      },
      { fields: ['description'], width: 'minmax(0,1fr)', need: 10, drop: 1 },
      ...(kind.key === 'purchase'
        ? [{ fields: ['category'] }, { fields: ['addDeductTax'] }]
        : []),
      { fields: ['netAmount'], unit: money },
      { fields: ['total'], unit: money },
      { fields: ['taxAmountAfterDiscountAmount'], unit: money },
      { fields: ['costCenter'] },
      { fields: ['includedInPrintRate'] },
    ],
  };
}

export const SCHEDULE_SPEC: LinesSpec = {
  tableFrom: 720,
  collapse: true,
  copy: 'accountingInvoice.scheduleEditor',
  ownCopy: ['add', 'emptyTitle', 'emptyText'],
  rowSlot: 'invoice-schedule',
  emptyIcon: Receipt,
  view: {
    from: 560,
    totalLabel: 'accountingInvoice.viewTotal',
    totals: (rows) => ({
      paymentAmount: sumOf(rows, 'paymentAmount'),
      paidAmount: sumOf(rows, 'paidAmount'),
      outstanding: sumOf(rows, 'outstanding'),
    }),
    cells: [
      { fields: ['paymentTerm'], width: 'minmax(0,1fr)', need: 6, drop: 1 },
      { fields: ['dueDate'], width: '7rem', need: 6.5 },
      {
        fields: ['invoicePortion'],
        width: '4.5rem',
        need: 3.5,
        unit: percent,
        heading: 'accountingInvoice.columns.portion',
        drop: 2,
      },
      {
        fields: ['paymentAmount'],
        width: '7rem',
        need: 6.5,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.scheduleAmount',
      },
      {
        fields: ['paidAmount'],
        width: '7rem',
        need: 6.5,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.schedulePaid',
      },
      {
        fields: ['outstanding'],
        width: '7rem',
        need: 6.5,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.outstanding',
      },
    ],
  },
  newLine: {
    discountType: 'percentage',
    discountValidityBasedOn: 'daysAfterInvoiceDate',
  },
  cells: [
    { fields: ['paymentTerm'], width: 'minmax(0,1fr)', need: 11, drop: 1 },
    { fields: ['dueDate'], width: '11rem', need: 11, main: true },
    {
      fields: ['invoicePortion'],
      width: '6.5rem',
      need: 6.5,
      unit: percent,
      heading: 'accountingInvoice.columns.portion',
      main: true,
    },
    {
      fields: ['paymentAmount'],
      width: '9.5rem',
      need: 9.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingInvoice.columns.scheduleAmount',
      main: true,
    },
    {
      fields: ['outstanding'],
      width: '9.5rem',
      need: 9.5,
      unit: money,
      noSuffix: true,
      heading: 'accountingInvoice.columns.outstanding',
      drop: 2,
    },
    { fields: ['description'] },
    { fields: ['modeOfPayment'] },
    { fields: ['paidAmount'], unit: money },
    { fields: ['discountedAmount'], unit: money },
    { fields: ['discountType'] },
    { fields: ['discount'] },
    { fields: ['discountDate'] },
    { fields: ['dueDateBasedOn'] },
    { fields: ['creditDays'] },
    { fields: ['creditMonths'] },
    { fields: ['discountValidityBasedOn'] },
    { fields: ['discountValidity'] },
  ],
};

export const ADVANCES_SPEC: LinesSpec = {
  tableFrom: 760,
  copy: 'accountingInvoice.advancesEditor',
  ownCopy: ['emptyTitle', 'emptyText'],
  rowSlot: 'invoice-advance',
  emptyIcon: Receipt,
  view: {
    from: 560,
    totalLabel: 'accountingInvoice.viewTotal',
    totals: (rows) => ({
      advanceAmount: sumOf(rows, 'advanceAmount'),
      allocatedAmount: sumOf(rows, 'allocatedAmount'),
    }),
    cells: [
      {
        fields: ['remarks'],
        width: 'minmax(0,1fr)',
        need: 8,
        heading: 'accountingInvoice.columns.advanceVoucher',
      },
      {
        fields: ['advanceAmount'],
        width: '9rem',
        need: 8,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.advanceAmount',
      },
      {
        fields: ['allocatedAmount'],
        width: '9rem',
        need: 8,
        unit: money,
        noSuffix: true,
        heading: 'accountingInvoice.columns.allocatedAmount',
      },
    ],
  },
  cells: [
    // The voucher is told by its number (or what its maker wrote), which "Lấy tiền trả trước" puts in `remarks`; the id it
    // points to stays in the details, as nobody should read or retype a UUID.
    {
      fields: ['remarks'],
      width: 'minmax(0,1fr)',
      need: 12,
      main: true,
      heading: 'accountingInvoice.columns.advanceVoucher',
    },
    {
      fields: ['advanceAmount'],
      width: '10rem',
      need: 10,
      unit: money,
      noSuffix: true,
      heading: 'accountingInvoice.columns.advanceAmount',
      main: true,
    },
    {
      fields: ['allocatedAmount'],
      width: '10rem',
      need: 10,
      unit: money,
      noSuffix: true,
      heading: 'accountingInvoice.columns.allocatedAmount',
      main: true,
    },
    { fields: ['referenceType', 'referenceName'] },
  ],
};

export const ITEM_WISE_SPEC: LinesSpec = {
  tableFrom: 560,
  copy: 'accountingInvoice.itemWiseEditor',
  ownCopy: ['emptyTitle', 'emptyText'],
  rowSlot: 'invoice-item-wise',
  emptyIcon: Receipt,
  cells: [
    { fields: ['itemRow'], width: '6rem', need: 6, main: true },
    { fields: ['taxRow'], width: '6rem', need: 6, main: true },
    { fields: ['rate'], width: '7rem', need: 7, unit: percent },
    { fields: ['taxableAmount'], width: 'minmax(0,1fr)', need: 9, unit: money },
    { fields: ['amount'], width: 'minmax(0,1fr)', need: 9, unit: money },
  ],
};

// ---- What the screen does with every stage-1 field (docs/design/accounting-fields/hoa-don.md, tables 1.1 to 1.10) -----------

/**
 * The surface of every stage-1 field of the two invoices' heads: `form` is a cell the person types in or picks, `shown` is a
 * figure or snapshot the form draws but cannot be typed in, `kept` is a system field the form carries unchanged (stored for
 * stage 3 in the `base_*` columns, the flags ERPNext hides). `tests/client/accounting-invoice-fields.test.ts` compares this
 * with the server's field list so a field added there cannot be forgotten here.
 */
export const HEAD_SURFACE = {
  form: [
    // Bán hàng dot 0: the electronic invoice boxes a person types (the number and the dates after the invoice is approved).
    'einvoiceKind',
    'einvoiceTemplateCode',
    'einvoiceSeries',
    'einvoiceNumber',
    'einvoiceTaxCode',
    'einvoiceIssuedAt',
    'einvoiceSignedAt',
    'updateStock',
    'businessLocation',
    'setWarehouse',
    'paymentSource',
    'customer',
    'supplier',
    'isReturn',
    'isDebitNote',
    'costCenter',
    'postingDate',
    'postingTime',
    'setPostingTime',
    'dueDate',
    'returnAgainst',
    'poNo',
    'poDate',
    'territory',
    'sellingPriceList',
    'buyingPriceList',
    'taxCategory',
    'taxesAndCharges',
    'applyDiscountOn',
    'additionalDiscountPercentage',
    'discountAmount',
    'allocateAdvancesAutomatically',
    'paymentTermsTemplate',
    'debitTo',
    'creditTo',
    'remarks',
    'disableRoundedTotal',
    'isCashOrNonTradeDiscount',
    'additionalDiscountAccount',
    'onlyIncludeAllocatedPayments',
    'useCompanyRoundoffCostCenter',
    'updateOutstandingForSelf',
    'isPaid',
    // A sale's "Thu tiền luôn" (sales/invoice/pay-now.tsx); its other cells are the purchase ones above.
    'isPos',
    'modeOfPayment',
    'cashBankAccount',
    'paidAmount',
    'writeOffAmount',
    'writeOffAccount',
    'writeOffCostCenter',
    'billNo',
    'billDate',
    'onHold',
    'releaseDate',
    'holdComment',
    'isImport',
    // Imported goods: the customs declaration under the item table.
    'customsDeclarationNo',
    'customsDeclarationDate',
    'customsExchangeRate',
    'importVatPaidDate',
    'importTaxReceiptNo',
    // The Print Settings section (letter head) and the terms (tc_name, terms).
    'letterHead',
    'tcName',
    'terms',
  ],
  shown: [
    'einvoiceStatus',
    'einvoiceProvider',
    // How tax is written (the company's choice): the sales invoice tells it, it is not typed.
    'taxMode',
    'customerName',
    'supplierName',
    'taxId',
    'addressDisplay',
    'contactDisplay',
    'contactMobile',
    'contactEmail',
    'companyAddressDisplay',
    'billingAddressDisplay',
    'companyTaxId',
    'customerGroup',
    'supplierGroup',
    'totalQty',
    'total',
    'netTotal',
    'totalTaxesAndCharges',
    'taxesAndChargesAdded',
    'taxesAndChargesDeducted',
    'grandTotal',
    'roundingAdjustment',
    'roundedTotal',
    'inWords',
    'totalAdvance',
    'outstandingAmount',
    'paymentStatus',
    'againstIncomeAccount',
    'againstExpenseAccount',
    'clearanceDate',
    'otherChargesCalculation',
    // The buying list (bảng kê thu mua, `.agents/rules/purchasing-buying-list.md`): the kind, the seller taken on the day, the place and
    // the two signers are cells of the purchase form when its kind is a list.
    'purchaseKind',
    'sellerName',
    'sellerAddress',
    'sellerIdNumber',
    'sellerPhone',
    'buyingPlace',
    'buyerName',
    'signerName',
  ],
  kept: [
    // Bán hàng dot 3: where a sales invoice came from, what it cost, and the return's "deduct from the order" (the screens of Bán hàng read them).
    'salesOrder',
    'deliveryNote',
    'updateOrderInvoiced',
    'costOfGoods',
    // The cash-over-5-million warning is the server's, never typed or copied; the buying list's screens read it from the preview.
    'cashWarning',
    'cashConfirmed',
    'progressReceived',
    'awaitingAdjustment',
    'isSupplierAdjustment',
    'goodsCaptured',
    'vatDirect',
    'currency',
    'conversionRate',
    'priceListCurrency',
    'plcConversionRate',
    'partyAccountCurrency',
    'isOpening',
    'ignoreDefaultPaymentTermsTemplate',
    'baseTotal',
    'baseNetTotal',
    'baseTotalTaxesAndCharges',
    'baseTaxesAndChargesAdded',
    'baseTaxesAndChargesDeducted',
    'baseDiscountAmount',
    'baseGrandTotal',
    'baseRoundingAdjustment',
    'baseRoundedTotal',
    'baseInWords',
    'basePaidAmount',
    'baseWriteOffAmount',
    // Set by the subscription that makes the invoice (U11-B14); no cell of the form edits them.
    'subscription',
    'fromDate',
    'toDate',
    // Returns to a supplier: the return screen will show them.
    'returnDocumentNo',
    // Bán hàng dot 6: set by the return form and the return itself, read by the screens of Bán hàng.
    'returnKind',
    'einvoiceRefNumber',
    'einvoiceRefSeries',
    'einvoiceRefDate',
    'progressReturned',
    // Why a customer returns: asked by the short return form (`sales/return/`).
    'returnReason',
    'collectedBy',
    'adjustmentBy',
    'adjustmentReceivedDate',
    'offsetAmount',
    'returnBooking',
    'returnLostVat',
  ],
} as const;

export const ITEM_SURFACE = {
  /** In the table or in the row's details. */
  form: [
    'warehouse',
    'batchNo',
    // K57b: the serial numbers and the dates of the batch a purchase that updates stock makes.
    'serialNo',
    'manufacturingDate',
    'expiryDate',
    'itemCode',
    'itemName',
    'description',
    'qty',
    'uom',
    'conversionFactor',
    'rate',
    'discountPercentage',
    'discountAmount',
    'marginType',
    'marginRateOrAmount',
    'incomeAccount',
    'expenseAccount',
    'itemTaxTemplate',
    'costCenter',
    // B19: the deferred section of a row, in the strip under it.
    'enableDeferredRevenue',
    'deferredRevenueAccount',
    'enableDeferredExpense',
    'deferredExpenseAccount',
    'serviceStartDate',
    'serviceEndDate',
    'serviceStopDate',
    // B20-3 and P5: the asset cells of a row (the card a sale sells and its two values, where a purchase's card will stand).
    'isFixedAsset',
    'asset',
    'assetGrossValue',
    'assetValueAfterDepreciation',
    'assetLocation',
    'assetCategory',
    'wipCompositeAsset',
    // Imported goods: the import tax table under the item table, and its line popup.
    'customsValue',
    'importDutyRate',
    'importDutyAmount',
    'exciseRate',
    'exciseAmount',
    'environmentTaxAmount',
    'importVatRate',
    'importVatAmount',
    'importVatDeductible',
  ],
  shown: [
    'stockUom',
    'stockQty',
    'stockUomRate',
    'priceListRate',
    'rateWithMargin',
    'amount',
    'netRate',
    'netAmount',
    'distributedDiscountAmount',
  ],
  kept: [
    // The note a line of a buying list carries: stored with the line, no cell of the invoice form edits it.
    'lineNote',
    // K57a: the code the scanner read on the line and the mark that it was scanned (the scan box fills them).
    'barcode',
    'hasItemScanned',
    // K57c: the quality inspection of the row; the inspection writes it, no cell edits it.
    'qualityInspection',
    'purchaseOrder',
    'purchaseOrderItem',
    'purchaseReceipt',
    'purchaseReceiptItem',
    // Bán hàng dot 3: the order and the note lines a sales row bills, the cost read back and what the row counts as delivered.
    'salesOrder',
    'soDetail',
    'deliveryNote',
    'dnDetail',
    'incomingRate',
    'deliveredQty',
    'returnedQty',
    'taxIndustryGroup',
    'documentQty',
    'rejectedQty',
    'rejectedReason',
    'surplusQty',
    'surplusHandling',
    'missingHandling',
    'orderRate',
    'matchedQty',
    'provisionalAmount',
    'provisionalDocAmount',
    'missingQty',
    'waitingAmount',
    'awaitingQty',
    'taxShares',
    'stockSpread',
    // Returns to a supplier: the return screen will show them.
    'returnAgainstItem',
    'returnReason',
    'returnShares',
    'itemGroup',
    'financeBook',
    'itemTaxRate',
    'salesInvoiceItem',
    'purchaseInvoiceItem',
    'discountAccount',
    'basePriceListRate',
    'baseRateWithMargin',
    'baseRate',
    'baseAmount',
    'baseNetRate',
    'baseNetAmount',
  ],
} as const;
