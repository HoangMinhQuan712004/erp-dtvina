import { Tags, Wallet } from 'lucide-react';
import type { ReactElement } from 'react';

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
  newLine: {
    creditDays: '0',
    creditMonths: '0',
    discountType: 'percentage',
    discountValidityBasedOn: 'daysAfterInvoiceDate',
  },
  emptyIcon: Wallet,
  cells: [
    { fields: ['paymentTerm'], width: 'minmax(0,1fr)' },
    {
      fields: ['invoicePortion'],
      width: '7rem',
      heading: 'catalogs.linesEditor.portionHeading',
      unit: percent,
    },
    { fields: ['dueDateBasedOn'], width: '15rem' },
    {
      fields: ['creditDays', 'creditMonths'],
      width: '7.5rem',
      heading: 'catalogs.linesEditor.creditHeading',
      unit: (values) =>
        values.dueDateBasedOn === 'monthsAfterEndOfInvoiceMonth'
          ? 'months'
          : 'days',
    },
    { fields: ['modeOfPayment'], width: '9rem' },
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
  { fields: ['chargeType'], width: '13rem' },
  { fields: ['rowId'], width: '4.5rem' },
  { fields: ['accountHead'], width: 'minmax(0,1fr)' },
  { fields: ['rate'], width: '6.5rem', unit: percent },
  { fields: ['taxAmount'], width: '8rem', unit: money },
  { fields: ['description'], width: 'minmax(0,1fr)' },
  // Detail of the line: the purchase side leads with its two choices, ERPNext's first columns.
  ...(purchase ? [{ fields: ['category'] }, { fields: ['addDeductTax'] }] : []),
  { fields: ['costCenter'] },
  { fields: ['includedInPrintRate'] },
  { fields: ['includedInPaidAmount'] },
];

const taxesSpec = (purchase: boolean): LinesSpec => ({
  tableFrom: 880,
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

export const MODE_ACCOUNT_SPEC: LinesSpec = {
  tableFrom: 0,
  single: true,
  cells: [{ fields: ['defaultAccount'] }],
};

export const PRICE_SPEC: LinesSpec = {
  tableFrom: 640,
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
  cells: [
    { fields: ['item'], width: 'minmax(0,1fr)' },
    {
      fields: ['price'],
      width: '10rem',
      heading: 'catalogs.priceLines.priceColumn',
      unit: money,
    },
  ],
};

/** The line table component of a catalog, from its layout. */
export function linesFor(
  catalog: CatalogKey,
  spec: LinesSpec,
): (props: CatalogLinesProps) => ReactElement {
  return function CatalogLines(props: CatalogLinesProps): ReactElement {
    return <LinesEditor {...props} spec={spec} catalog={catalog} />;
  };
}
