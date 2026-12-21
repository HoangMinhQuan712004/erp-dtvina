import {
  CalendarDays,
  CalendarX2,
  ListChecks,
  Mail,
  PackageOpen,
  ScanBarcode,
  SlidersHorizontal,
  Percent,
  Scale,
  Tags,
  Users,
  Wallet,
} from 'lucide-react';
import { createElement, type ReactElement } from 'react';

import { ValueUsage } from '../stock/variants/attribute-usage.js';
import { ItemUnitName, ItemUnitSelect } from '#components/item-unit-select';

import type { CatalogKey } from './config.js';
import type { Values, LinesSpec } from './lines-editor.js';
import { LinesEditor } from './lines-editor.js';
import { PriceItemsDialog } from './price-items-dialog.js';
import type { CatalogLinesProps } from './parts.js';

/**
 * What each line table of the accounting catalogs shows in its columns, and what a change in one cell does to the rest of
 * its line (docs/design/accounting-ui.md, section 2; docs/design/accounting-fields/khai-bao.md for the fields). The rules of
 * which cell shows, is required or is locked are data in `config.ts` (`lineRules`); this file holds the layout and the code.
 */

/** A number from a record the server answered, as the form holds it ("30", "0.5"). */
const plain = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string')
    return /^-?\d+\.\d+$/u.test(value)
      ? value.replace(/0+$/u, '').replace(/\.$/u, '')
      : value;
  return typeof value === 'boolean' ? String(value) : '';
};

const percent = () => 'percent' as const;
const money = () => 'money' as const;

/** payment_terms_template_detail.json: what a row takes from the term it names. */
const TERM_COLUMNS = [
  'description',
  'invoicePortion',
  'dueDateBasedOn',
  'creditDays',
  'creditMonths',
  'modeOfPayment',
  'discountType',
  'discount',
  'discountValidityBasedOn',
  'discountValidity',
] as const;

export const TERMS_SPEC: LinesSpec = {
  tableFrom: 880,
  collapse: true,
  newLine: {
    creditDays: '0',
    creditMonths: '0',
    discountType: 'percentage',
    discountValidityBasedOn: 'daysAfterInvoiceDate',
  },
  emptyIcon: Wallet,
  cells: [
    { fields: ['paymentTerm'], width: 'minmax(0,1fr)', need: 13, main: true },
    {
      fields: ['invoicePortion'],
      width: '7.5rem',
      need: 7.5,
      heading: 'catalogs.linesEditor.portionHeading',
      unit: percent,
    },
    { fields: ['dueDateBasedOn'], width: '16.5rem', need: 16.5, drop: 2 },
    {
      fields: ['creditDays', 'creditMonths'],
      width: '8rem',
      need: 8,
      drop: 3,
      heading: 'catalogs.linesEditor.creditHeading',
      unit: (values) =>
        values.dueDateBasedOn === 'monthsAfterEndOfInvoiceMonth'
          ? 'months'
          : 'days',
    },
    {
      fields: ['modeOfPayment'],
      width: '12rem',
      need: 12,
      drop: 1,
      main: true,
    },
    { fields: ['description'] },
    { fields: ['discountType'] },
    { fields: ['discount'], unit: (values) => discountUnit(values) },
    { fields: ['discountValidityBasedOn'] },
    {
      fields: ['discountValidity'],
      unit: (values) =>
        values.discountValidityBasedOn === 'monthsAfterEndOfInvoiceMonth'
          ? 'months'
          : 'days',
    },
  ],
  fetchOnPick: {
    paymentTerm: {
      catalog: 'paymentTerm',
      // The fields ERPNext fetches without a condition (description, mode of payment) and those it fetches into an empty
      // cell are all taken at the moment the term is chosen; the person may then change them, as on ERPNext.
      apply: (record, values) => {
        const next: Record<string, string> = { ...values };
        for (const name of TERM_COLUMNS) next[name] = plain(record[name]);
        next.creditDays ||= '0';
        next.creditMonths ||= '0';
        next.discountType ||= 'percentage';
        next.discountValidityBasedOn ||= 'daysAfterInvoiceDate';
        return next;
      },
    },
  },
  summary: (values, t) => {
    const portion = values.invoicePortion;
    const basis = values.dueDateBasedOn;
    if (!portion || !basis) return undefined;
    return t(`catalogs.linesEditor.termSummary.${basis}`, {
      portion,
      count:
        basis === 'monthsAfterEndOfInvoiceMonth'
          ? Number(values.creditMonths || 0)
          : Number(values.creditDays || 0),
    });
  },
  footer: (rows, t) => {
    const filled = rows.filter((row) =>
      Object.values(row.values).some((value) => value.trim()),
    );
    if (!filled.length) return undefined;
    const total = filled.reduce(
      (sum, row) => sum + (Number(row.values.invoicePortion || 0) || 0),
      0,
    );
    const rounded = Math.round(total * 100) / 100;
    return {
      text: t('catalogs.linesEditor.portionTotal', { total: rounded }),
      invalid: Math.round(total * 100) !== 10000,
    };
  },
};

function discountUnit(values: Values): 'percent' | 'money' {
  return values.discountType === 'amount' ? 'money' : 'percent';
}

const REFERRING = ['onPreviousRowAmount', 'onPreviousRowTotal'];

/** accounts.js 77 to 128: what a line takes when its type or its account changes. */
function taxAfterChange(
  field: string,
  values: Values,
  at: { readonly index: number },
): Values {
  if (field !== 'chargeType') return values;
  const next: Record<string, string> = { ...values };
  if (values.chargeType === 'actual') next.rate = '';
  else next.taxAmount = '';
  if (REFERRING.includes(values.chargeType ?? '')) {
    // The row just above, unless a row is already named.
    if (!next.rowId && at.index > 0) next.rowId = String(at.index);
  } else next.rowId = '';
  return next;
}

/** accounts.js 130 to 170 and `set_missing_values`: the account names the line and, on a net total, gives its rate. */
const taxAccount: NonNullable<LinesSpec['fetchOnPick']>[string] = {
  catalog: 'account',
  apply: (record, values) => {
    const next: Record<string, string> = { ...values };
    if (!next.description?.trim()) next.description = plain(record.name);
    const rate = plain(record.taxRate);
    if (values.chargeType === 'onNetTotal' && !values.rate && rate)
      next.rate = rate;
    return next;
  },
};

const taxCells = (purchase: boolean): LinesSpec['cells'] => [
  { fields: ['chargeType'], width: '15rem', need: 15, main: true },
  { fields: ['rowId'], width: '8rem', need: 8, drop: 2 },
  {
    fields: ['accountHead'],
    width: 'minmax(0,1fr)',
    need: 12,
    main: true,
  },
  { fields: ['rate'], width: '7rem', need: 7, unit: percent, main: true },
  { fields: ['taxAmount'], width: '9rem', need: 9, unit: money },
  { fields: ['description'], width: 'minmax(0,1fr)', need: 10, drop: 1 },
  // Detail of the line: the purchase side leads with its two choices, ERPNext's first columns.
  ...(purchase ? [{ fields: ['category'] }, { fields: ['addDeductTax'] }] : []),
  { fields: ['costCenter'] },
  { fields: ['includedInPrintRate'] },
  { fields: ['includedInPaidAmount'] },
];

const taxesSpec = (purchase: boolean): LinesSpec => ({
  tableFrom: 880,
  collapse: true,
  newLine: purchase
    ? { category: 'total', addDeductTax: 'add', chargeType: 'onNetTotal' }
    : {},
  emptyIcon: Tags,
  cells: taxCells(purchase),
  afterChange: taxAfterChange,
  fetchOnPick: { accountHead: taxAccount },
});

export const SALES_TAXES_SPEC = taxesSpec(false);
export const PURCHASE_TAXES_SPEC = taxesSpec(true);

export const ITEM_TAX_SPEC: LinesSpec = {
  tableFrom: 520,
  emptyIcon: Tags,
  cells: [
    { fields: ['taxType'], width: 'minmax(0,1fr)' },
    { fields: ['taxRate'], width: '7rem', unit: percent },
    { fields: ['notApplicable'], width: '6rem' },
  ],
  // item_tax_template.py 33 to 37: a row not applicable has a rate of 0.
  afterChange: (field, values) =>
    field === 'notApplicable' && values.notApplicable === 'true'
      ? { ...values, taxRate: '0' }
      : values,
};

/**
 * The table "Chứng từ bị đóng" of an accounting period (closed_document.json): which document types the period closes. The type
 * is a choice among the types that can be closed (`accounting/periods/closableTypes`, the types that post plus the period closing
 * voucher), not free text; the server describes it as a string, so the line is described again here as a choice.
 */
export const PERIOD_CLOSED_SPEC: LinesSpec = {
  tableFrom: 560,
  newLine: { closed: 'true' },
  emptyIcon: CalendarX2,
  quickRemove: true,
  cells: [
    { fields: ['documentType'], width: 'minmax(0,1fr)', need: 14, main: true },
    { fields: ['closed'], width: '7rem', need: 7, main: true },
  ],
};

/**
 * The due schedule of a company's own detail account (accountTermSchedules): the date and the part of the balance due then. The balance sheet
 * reads it to split a long-term item into its part due within a year and the rest (cach-lay-so.md, section 5).
 */
export const TERM_SCHEDULE_SPEC: LinesSpec = {
  tableFrom: 560,
  emptyIcon: CalendarDays,
  quickRemove: true,
  cells: [
    { fields: ['dueDate'], width: '11rem', need: 11, main: true },
    {
      fields: ['amount'],
      width: 'minmax(0,1fr)',
      need: 12,
      unit: money,
      main: true,
    },
  ],
};

/** The letter texts of a dunning type (dunning_letter_text.json): one per language, the default one marked. */
export const LETTER_SPEC: LinesSpec = {
  tableFrom: 760,
  collapse: true,
  newLine: { isDefaultLanguage: 'false' },
  emptyIcon: Mail,
  cells: [
    { fields: ['language'], width: '12rem', need: 12, main: true },
    { fields: ['isDefaultLanguage'], width: '9rem', need: 9, drop: 2 },
    { fields: ['bodyText'], width: 'minmax(0,1fr)', need: 16, main: true },
    { fields: ['closingText'], width: 'minmax(0,1fr)', need: 16, drop: 1 },
  ],
};

/** The description conditions of a bank transaction rule (bank_transaction_rule_description_conditions.json): any one true is a match. */
export const RULE_CONDITIONS_SPEC: LinesSpec = {
  tableFrom: 640,
  collapse: true,
  newLine: { check: 'contains' },
  emptyIcon: Tags,
  cells: [
    { fields: ['check'], width: '10rem', need: 10, main: true },
    { fields: ['value'], width: 'minmax(0,1fr)', need: 16, main: true },
  ],
};

/** The accounts of a multiple account bank entry made by a rule (bank_transaction_rule_accounts.json). */
export const RULE_ACCOUNTS_SPEC: LinesSpec = {
  tableFrom: 880,
  collapse: true,
  emptyIcon: Wallet,
  cells: [
    { fields: ['account'], width: 'minmax(0,1fr)', need: 14, main: true },
    { fields: ['partyType'], width: '8rem', need: 8, drop: 2 },
    { fields: ['party'], width: 'minmax(0,1fr)', need: 12, drop: 2 },
    { fields: ['debit'], width: '9rem', need: 9, main: true },
    { fields: ['credit'], width: '9rem', need: 9, main: true },
  ],
};

/**
 * The accounts of a journal entry template (journal_entry_template_account.json): the account, the party type and party, the
 * cost centre and the project. No amount: a template carries none.
 */
export const TEMPLATE_ACCOUNTS_SPEC: LinesSpec = {
  tableFrom: 880,
  collapse: true,
  emptyIcon: Wallet,
  cells: [
    { fields: ['account'], width: 'minmax(0,1.4fr)', need: 16, main: true },
    { fields: ['partyType'], width: '9rem', need: 9, drop: 3 },
    { fields: ['party'], width: 'minmax(0,1fr)', need: 12, drop: 3 },
    { fields: ['costCenter'], width: 'minmax(0,1fr)', need: 12, drop: 1 },
    { fields: ['project'], width: 'minmax(0,1fr)', need: 12, drop: 2 },
  ],
};

/** The days of a weekly auto repeat (auto_repeat_day.json): one day of the week a row. */
export const REPEAT_DAYS_SPEC: LinesSpec = {
  tableFrom: 0,
  emptyIcon: CalendarDays,
  cells: [{ fields: ['day'], width: 'minmax(0,1fr)', need: 12, main: true }],
};

/** The people of an auto repeat's `assignee` (auto_repeat_user.json): one `user` a row, the people the repeated document is assigned to. */
export const REPEAT_ASSIGNEES_SPEC: LinesSpec = {
  tableFrom: 0,
  emptyIcon: Users,
  cells: [{ fields: ['user'], width: 'minmax(0,1fr)', need: 14, main: true }],
};

/** The plans of a subscription (subscription_plan_detail.json): the plan and how many of it. */
export const SUBSCRIPTION_PLANS_SPEC: LinesSpec = {
  tableFrom: 640,
  collapse: false,
  newLine: { qty: '1' },
  emptyIcon: PackageOpen,
  enterField: 'qty',
  cells: [
    { fields: ['plan'], width: 'minmax(0,1fr)', need: 18, main: true },
    { fields: ['qty'], width: '8rem', need: 8, main: true },
  ],
};

/** The reorder levels of an item, one line a warehouse (dot-3 2.1); the group of warehouses stays in the line's detail. */
export const ITEM_REORDERS_SPEC: LinesSpec = {
  // A table from the item's drawer on a desktop; the source and group of warehouses are in the line's detail.
  tableFrom: 640,
  // A card is headed by its warehouse.
  cardTitle: true,
  collapse: true,
  newLine: { purpose: 'purchase' },
  emptyIcon: PackageOpen,
  cells: [
    { fields: ['warehouse'], width: 'minmax(0,1fr)', need: 8, main: true },
    {
      fields: ['reorderLevel'],
      width: '6.5rem',
      need: 6.5,
      main: true,
      half: true,
    },
    {
      fields: ['reorderQty'],
      width: '8.5rem',
      need: 8.5,
      main: true,
      half: true,
    },
    { fields: ['purpose'], width: '7.5rem', need: 7.5, main: true },
    { fields: ['fromWarehouse'], main: true },
    { fields: ['warehouseGroup'] },
  ],
};

/** The barcodes of an item (item_barcode.json, K57a): the code printed on the item, its type, and the unit the code stands for. */
export const ITEM_BARCODES_SPEC: LinesSpec = {
  tableFrom: 560,
  quickRemove: true,
  enterField: 'barcode',
  // Mock ma-vach.html: a last row "Quét hoặc gõ mã" and the sentence about the check digit beside "Thêm mã vạch".
  copy: 'k57.barcodeLines',
  ownCopy: ['add'],
  blankRow: 'k57.barcodes.blankRow',
  addHint: 'k57.barcodes.addHint',
  emptyIcon: ScanBarcode,
  cells: [
    { fields: ['barcode'], width: 'minmax(0,1fr)', main: true },
    { fields: ['barcodeType'], width: '11rem', need: 11, main: true },
    { fields: ['uom'], width: '12rem', need: 12, main: true },
  ],
};

/**
 * What an item template varies by (the attribute) or a variant's value of each (item_variant_attribute.json, K57a). A variant's rows are
 * made with it; the server refuses a row the template does not have.
 */
export const ITEM_VARIANT_ATTRIBUTES_SPEC: LinesSpec = {
  tableFrom: 480,
  quickRemove: true,
  enterField: 'attributeValue',
  emptyIcon: SlidersHorizontal,
  cells: [
    { fields: ['attribute'], width: 'minmax(0,1fr)', main: true },
    { fields: ['attributeValue'], width: '14rem', need: 14, main: true },
  ],
};

/**
 * The parameters of an inspection template with the standard of each (quality_inspection_template.json `item_quality_inspection_parameter`,
 * K57c; mock chat-luong.html `mau`): the parameter, how it is judged (a number between two limits, a formula or a word) and its limits.
 * The limits and the formula show only for the kind that needs them (`lineRules` of the catalog).
 */
export const QUALITY_TEMPLATE_PARAMETERS_SPEC: LinesSpec = {
  tableFrom: 560,
  quickRemove: true,
  enterField: 'minValue',
  emptyIcon: ListChecks,
  cells: [
    { fields: ['specification'], width: 'minmax(11rem,1fr)', need: 11, main: true },
    { fields: ['numeric'], width: '7.5rem', need: 7.5, main: true },
    { fields: ['formulaBasedCriteria'], width: '8rem', need: 8, main: true },
    { fields: ['minValue'], width: '6rem', need: 6, main: true, half: true },
    { fields: ['maxValue'], width: '6rem', need: 6, main: true, half: true },
    { fields: ['value'], width: '8rem', need: 8 },
    { fields: ['acceptanceFormula'], width: '12rem', need: 12 },
  ],
};

/** The rate of each kind of tax a tax industry group has, by the day it applies from (Bán hàng đợt 6): the latest day not after an invoice's applies. */
export const TAX_INDUSTRY_RATES_SPEC: LinesSpec = {
  tableFrom: 480,
  quickRemove: true,
  enterField: 'rate',
  emptyIcon: Percent,
  cells: [
    { fields: ['effectiveFrom'], width: '12rem', need: 12, main: true },
    { fields: ['kind'], width: 'minmax(0,1fr)', main: true },
    { fields: ['rate'], width: '9rem', need: 9, main: true },
  ],
};

/** The values of a list attribute with the short form of each (item_attribute_value.json, K57a). */
export const ITEM_ATTRIBUTE_VALUES_SPEC: LinesSpec = {
  tableFrom: 480,
  quickRemove: true,
  enterField: 'abbr',
  emptyIcon: SlidersHorizontal,
  cells: [
    { fields: ['attributeValue'], width: 'minmax(0,1fr)', main: true },
    { fields: ['abbr'], width: '10rem', need: 10, main: true },
  ],
  // Mock bien-the.html "tt": the variants that carry each value (a value in use is not deleted).
  tail: {
    heading: 'k57.attribute.usedBy',
    width: '8rem',
    render: (row) => createElement(ValueUsage, { row }),
  },
  addHint: 'k57.attribute.addHint',
};

/** The units an item is also counted in: what one of each is worth in the stock unit (item.json "uoms"). */
export const ITEM_UOMS_SPEC: LinesSpec = {
  tableFrom: 480,
  quickRemove: true,
  enterField: 'conversionFactor',
  emptyIcon: Scale,
  headingNames: { field: 'uom', catalog: 'uom', param: 'unit' },
  cells: [
    { fields: ['uom'], width: 'minmax(0,1fr)', main: true },
    {
      fields: ['conversionFactor'],
      width: '14rem',
      heading: 'catalogs.itemUoms.factor',
      main: true,
    },
  ],
  // The common table's factor is offered when the unit is chosen; the person may type another.
  fetchOnPick: {
    uom: {
      path: (id) => `documents/uom/conversions?uom=${encodeURIComponent(id)}`,
      apply: (answer, values, parent) => {
        const rows = answer as unknown as readonly {
          readonly fromUom: string;
          readonly toUom: string;
          readonly factor: number;
        }[];
        const direct = rows.find(
          (row) => row.fromUom === values.uom && row.toUom === parent?.uom,
        );
        const inverse = rows.find(
          (row) => row.toUom === values.uom && row.fromUom === parent?.uom,
        );
        const factor = direct?.factor ?? (inverse ? 1 / inverse.factor : 0);
        return {
          ...values,
          conversionFactor: factor ? String(Number(factor.toFixed(9))) : '',
        };
      },
    },
  },
};

export const MODE_ACCOUNT_SPEC: LinesSpec = {
  tableFrom: 0,
  single: true,
  fold: true,
  cells: [{ fields: ['defaultAccount'] }],
};

export const PRICE_SPEC: LinesSpec = {
  tableFrom: 640,
  // Under 640px a line is 52px with no label of its own, paged by 10 (12 above); the search is there from the first line.
  compact: true,
  copy: 'catalogs.priceLines',
  ownCopy: [
    'add',
    'addMany',
    'search',
    'noMatch',
    'emptyTitle',
    'emptyText',
    'taken',
    'duplicate',
    'duplicateLine',
    'duplicateEnd',
    'line',
    'menu',
    'remove',
    'removeShort',
  ],
  rowSlot: 'price-line',
  emptyIcon: Tags,
  enterField: 'price',
  quickRemove: true,
  search: { from: 10, field: 'item' },
  addMany: { field: 'item', Dialog: PriceItemsDialog },
  // A unit belongs to its item: another item starts again from its stock unit.
  afterChange: (field, values) =>
    field === 'item' ? { ...values, uom: '' } : values,
  custom: {
    uom: {
      control: ({ values, value, onChange, ...cell }) => (
        <ItemUnitSelect
          {...cell}
          itemId={values.item || undefined}
          value={value}
          onChange={(next) => onChange(next)}
          fill
        />
      ),
      text: (value, values) => (
        <ItemUnitName itemId={values.item || undefined} value={value} />
      ),
    },
  },
  compactRight: 'price',
  compactUnder: 'uom',
  cells: [
    { fields: ['item'], width: 'minmax(0,1fr)' },
    { fields: ['uom'], width: '8rem' },
    {
      fields: ['price'],
      width: '10rem',
      heading: 'catalogs.priceLines.priceColumn',
      unit: money,
      // The heading already says "VND": a line says only the figure (R4-4).
      noSuffix: true,
    },
  ],
};

/**
 * Party_Account of a customer or a group: a company has one row, so the table is two ordinary fields (accounting-ui.md,
 * section 2). The pickers' filters are the server's `pickWhere` of the line field.
 */
const partyAccounts = (receivable: boolean): LinesSpec => ({
  tableFrom: 0,
  single: true,
  fold: true,
  cells: [
    {
      fields: ['account'],
      heading: receivable
        ? 'catalogs.accountingForm.receivableAccount'
        : 'catalogs.accountingForm.payableAccount',
    },
    {
      fields: ['advanceAccount'],
      heading: receivable
        ? 'catalogs.accountingForm.advanceReceived'
        : 'catalogs.accountingForm.advancePaid',
    },
  ],
});
export const RECEIVABLE_ACCOUNTS_SPEC = partyAccounts(true);
export const PAYABLE_ACCOUNTS_SPEC = partyAccounts(false);

/** Customer Credit Limit: one row for the one company, so two ordinary fields; 0 or empty is no limit. */
export const CREDIT_LIMIT_SPEC: LinesSpec = {
  tableFrom: 0,
  single: true,
  fold: true,
  cells: [
    {
      fields: ['creditLimit'],
      unit: money,
      summaryLabel: 'catalogForm.short.creditLimit',
    },
    { fields: ['overdueBillingThreshold'], unit: money },
  ],
};

/** Item Default of an item or an item group: one row, the nine cells the books use, in the order of accounting-ui.md. */
export const ITEM_DEFAULTS_SPEC: LinesSpec = {
  tableFrom: 0,
  single: true,
  // Nine boxes of which a person fills one or two: closed behind "Doanh thu 511, Chi phí 6417, +2".
  fold: true,
  cells: [
    { fields: ['incomeAccount'], summaryLabel: 'catalogForm.short.income' },
    { fields: ['expenseAccount'], summaryLabel: 'catalogForm.short.expense' },
    { fields: ['sellingCostCenter'] },
    { fields: ['buyingCostCenter'] },
    { fields: ['defaultSupplier'] },
    { fields: ['defaultPriceList'] },
    { fields: ['defaultDiscountAccount'] },
    // item_default.json (B19): the two holding accounts of a deferred row, found after the discount account as in ERPNext.
    { fields: ['deferredRevenueAccount'] },
    { fields: ['deferredExpenseAccount'] },
  ],
};

/** Item Tax of an item or an item group: as many rows as templates; a net price range picks the row (item.py). */
export const ITEM_TAXES_SPEC: LinesSpec = {
  tableFrom: 600,
  collapse: true,
  fold: true,
  emptyIcon: Percent,
  cells: [
    {
      fields: ['itemTaxTemplate'],
      width: 'minmax(0,1fr)',
      need: 12,
      main: true,
    },
    { fields: ['validFrom'], width: '10.5rem', need: 10.5, drop: 1 },
    {
      fields: ['minimumNetRate'],
      width: '9.5rem',
      need: 9.5,
      drop: 2,
      heading: 'catalogs.linesEditor.netFrom',
      unit: money,
    },
    {
      fields: ['maximumNetRate'],
      width: '9.5rem',
      heading: 'catalogs.linesEditor.netTo',
      need: 9.5,
      drop: 3,
      unit: money,
    },
  ],
};

/**
 * The rows of a financial report template (financial_report_row.json, B16): the name and reference code, where the figure
 * comes from (accounts, a formula, a source, a blank line), the indent and the look. Formulas and filters are text the
 * server checks on save and on "Kiểm trước".
 */
export const REPORT_ROWS_SPEC: LinesSpec = {
  tableFrom: 1000,
  collapse: true,
  emptyIcon: Tags,
  cells: [
    { fields: ['displayName'], width: 'minmax(0,1.5fr)', need: 16, main: true },
    { fields: ['referenceCode'], width: '9rem', need: 9, drop: 4 },
    { fields: ['dataSource'], width: '11rem', need: 11, main: true },
    { fields: ['indentationLevel'], width: '6.5rem', need: 6.5, drop: 3 },
    { fields: ['balanceType'], width: '9.5rem', need: 9.5, drop: 2 },
    {
      fields: ['calculationFormula'],
      width: 'minmax(0,1.3fr)',
      need: 14,
      drop: 1,
    },
    { fields: ['boldText'], width: '5rem', need: 5, drop: 5 },
    { fields: ['reverseSign'], width: '6rem', need: 6, drop: 6 },
    { fields: ['italicText'], width: '5rem', need: 5, drop: 7 },
    { fields: ['hiddenCalculation'], width: '6rem', need: 6, drop: 8 },
    { fields: ['hideWhenEmpty'], width: '6rem', need: 6, drop: 9 },
    { fields: ['includeInCharts'], width: '6rem', need: 6, drop: 10 },
    { fields: ['fieldtype'], width: '8rem', need: 8, drop: 11 },
    { fields: ['advancedFiltering'], width: '6rem', need: 6, drop: 12 },
    { fields: ['color'], width: '6rem', need: 6, drop: 13 },
  ],
};

const isSpec = (
  specs: LinesSpec | Readonly<Record<string, LinesSpec>>,
): specs is LinesSpec => 'cells' in specs && Array.isArray(specs.cells);

/** The line table component of a catalog, from its layout; one layout per table when the catalog has several. */
export function linesFor(
  catalog: CatalogKey,
  specs: LinesSpec | Readonly<Record<string, LinesSpec>>,
  /** A table shown only while the head says so (`depends_on` of the table: the weekly days of an auto repeat). */
  shownWhen?: (lineKey: string, head: CatalogLinesProps['parent']) => boolean,
): (props: CatalogLinesProps) => ReactElement | null {
  return function CatalogLines(props: CatalogLinesProps): ReactElement | null {
    if (shownWhen && !shownWhen(props.line.key, props.parent)) return null;
    const spec: LinesSpec | undefined = isSpec(specs)
      ? specs
      : specs[props.line.key];
    return spec ? (
      <LinesEditor {...props} spec={spec} catalog={catalog} />
    ) : null;
  };
}
