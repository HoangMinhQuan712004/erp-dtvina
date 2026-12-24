import {
  calculateImportTaxes,
  DEFAULT_IMPORT_VAT_RATE,
  importAmountsToRecompute,
  type ImportTaxAmount,
  type ImportTaxChange,
  type ImportTaxLineInput,
  type ImportTaxTotals,
} from '@erp2/accounting-calc';

import {
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';
import { amountOf, plain } from './calc.js';

/**
 * The import part of a purchase invoice on the form (docs/design/nhap-khau.md): the figures follow what is typed, by the same
 * package the server saves with (`calculateImportTaxes`). An amount typed by hand is kept until the value or a rate it is
 * worked out from changes. An invoice with no import taxes is never touched here.
 */

export const IMPORT_HEAD_FIELDS = [
  'customsDeclarationNo',
  'customsDeclarationDate',
  'customsExchangeRate',
  'importVatPaidDate',
  'importTaxReceiptNo',
] as const;

export const IMPORT_ROW_FIELDS = [
  'customsValue',
  'importDutyRate',
  'importDutyAmount',
  'exciseRate',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatRate',
  'importVatAmount',
  'importVatDeductible',
] as const;

type Values = Readonly<Record<string, string>>;

const on = (value: string | undefined): boolean => value === 'true';

/** Whether the invoice carries import taxes: imported goods, not a return and not an opening balance. */
export const isImportTaxed = (values: Values): boolean =>
  on(values.isImport) && !on(values.isReturn) && !on(values.isOpening);

/** The customs rate the figures use: 1 for an invoice in the company currency, else what is typed (none: nothing to work out). */
export function customsRateOf(values: Values): number | null {
  if ((values.currency || COMPANY_CURRENCY) === COMPANY_CURRENCY) return 1;
  const rate = amountOf(values.customsExchangeRate);
  return rate > 0 ? rate : null;
}

const optional = (value: string | undefined): number | null =>
  value ? amountOf(value) : null;

const WORKED_OUT: readonly ImportTaxAmount[] = [
  'customsValue',
  'importDutyAmount',
  'exciseAmount',
  'importVatAmount',
];

const TRIGGERS: readonly ImportTaxChange[] = [
  'netAmount',
  'customsValue',
  'importDutyRate',
  'importDutyAmount',
  'exciseRate',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatRate',
];

const changed = (before: string | undefined, now: string | undefined) =>
  (before ?? '') !== (now ?? '') &&
  // "10000.000000" as the server holds it and "10000" as the form works it out are one number; empty is not 0.
  (!before || !now || amountOf(before) !== amountOf(now));

function followRow(
  before: LineDraft | undefined,
  row: LineDraft,
  rate: number | null,
  rateChanged: boolean,
): LineDraft {
  if (isBlankLine(row)) return row;
  const values: Record<string, string> = { ...row.values };
  const was = before?.values ?? {};
  // A row that never had import figures starts at 0 % duty and the usual VAT; its item then says its own rate.
  if (!values.importDutyRate && !was.importDutyRate) {
    values.importDutyRate = '0';
    if (!values.importVatRate)
      values.importVatRate = String(DEFAULT_IMPORT_VAT_RATE);
  }
  if (!values.importVatDeductible) values.importVatDeductible = 'true';

  const typed = new Set<string>(
    TRIGGERS.filter((name) => before && changed(was[name], row.values[name])),
  );
  const again = new Set<ImportTaxAmount>();
  const causes: ImportTaxChange[] = TRIGGERS.filter((name) => typed.has(name));
  if (rateChanged) causes.push('customsExchangeRate');
  for (const cause of causes)
    for (const name of importAmountsToRecompute(cause, {
      exciseRate: amountOf(values.exciseRate),
    }))
      again.add(name);
  // A rate taken away takes its tax with it.
  if (typed.has('exciseRate') && !amountOf(values.exciseRate))
    again.add('exciseAmount');

  // What is worked out: what a change asks for, and a cell that was never filled. A cell the person emptied stays empty.
  const open = new Set<ImportTaxAmount>(
    WORKED_OUT.filter(
      (name) =>
        (again.has(name) && !typed.has(name)) || (!values[name] && !was[name]),
    ),
  );
  const amount = (name: ImportTaxAmount): number | null =>
    open.has(name) ? null : amountOf(values[name]);
  const input: ImportTaxLineInput = {
    netAmount: amountOf(values.netAmount),
    customsValue: amount('customsValue'),
    importDutyRate: optional(values.importDutyRate),
    importDutyAmount: amount('importDutyAmount'),
    exciseRate: optional(values.exciseRate),
    exciseAmount: amount('exciseAmount'),
    environmentTaxAmount: optional(values.environmentTaxAmount),
    importVatRate: optional(values.importVatRate),
    importVatAmount: amount('importVatAmount'),
    importVatDeductible: values.importVatDeductible !== 'false',
  };
  const [line] = calculateImportTaxes([input], {
    customsExchangeRate: rate,
  }).lines;
  const known = rate !== null || !open.has('customsValue');
  for (const name of open)
    values[name] =
      !known || (name === 'exciseAmount' && !amountOf(values.exciseRate))
        ? ''
        : plain(line[name]);

  const same =
    Object.keys(values).length === Object.keys(row.values).length &&
    Object.keys(values).every((name) => values[name] === row.values[name]);
  return same ? row : { ...row, values };
}

/**
 * The draft after a step, with the import figures following it. `before` is the draft the step started from, `next` the one
 * with the money already worked out (the rows' net amounts).
 */
export function followImport(
  before: CatalogDraft,
  next: CatalogDraft,
): CatalogDraft {
  if (!isImportTaxed(next.values)) return next;
  const rate = customsRateOf(next.values);
  const wasTaxed = isImportTaxed(before.values);
  const rateChanged = wasTaxed && customsRateOf(before.values) !== rate;
  const held = new Map(
    (wasTaxed ? (before.lines.items ?? []) : []).map((row) => [row.key, row]),
  );
  const rows = next.lines.items ?? [];
  const items = rows.map((row) =>
    followRow(held.get(row.key), row, rate, rateChanged),
  );
  return items.every((row, index) => row === rows[index])
    ? next
    : { ...next, lines: { ...next.lines, items } };
}

/** The sums of the import taxes the rows hold. */
export function importTotals(draft: CatalogDraft): ImportTaxTotals {
  return calculateImportTaxes(
    (draft.lines.items ?? [])
      .filter((row) => !isBlankLine(row))
      .map(({ values }) => ({
        netAmount: amountOf(values.netAmount),
        customsValue: amountOf(values.customsValue),
        importDutyRate: amountOf(values.importDutyRate),
        importDutyAmount: amountOf(values.importDutyAmount),
        exciseRate: amountOf(values.exciseRate),
        exciseAmount: amountOf(values.exciseAmount),
        environmentTaxAmount: amountOf(values.environmentTaxAmount),
        importVatRate: optional(values.importVatRate),
        importVatAmount: amountOf(values.importVatAmount),
        importVatDeductible: values.importVatDeductible !== 'false',
      })),
    { customsExchangeRate: 1 },
  ).totals;
}

/** What the goods cost: their value in the company currency, the taxes that are not deducted, and the fees added to value. */
export function goodsCost(draft: CatalogDraft): number {
  const fees = (draft.lines.taxes ?? []).reduce((sum, { values }) => {
    if (
      values.category !== 'valuation' &&
      values.category !== 'valuationAndTotal'
    )
      return sum;
    const amount = amountOf(values.baseTaxAmountAfterDiscountAmount);
    return sum + (values.addDeductTax === 'deduct' ? -amount : amount);
  }, 0);
  return (
    amountOf(draft.values.baseNetTotal) + importTotals(draft).costTax + fees
  );
}

/** Whether switching "Hàng nhập khẩu" off would throw away something the person entered. */
export function hasImportData(draft: CatalogDraft): boolean {
  if (
    IMPORT_HEAD_FIELDS.some(
      // The customs rate of a company currency invoice is the form's own 1.
      (name) =>
        draft.values[name] &&
        !(name === 'customsExchangeRate' && customsRateOf(draft.values) === 1),
    )
  )
    return true;
  return (draft.lines.items ?? []).some((row) =>
    ['importDutyRate', 'exciseRate', 'environmentTaxAmount'].some(
      (name) => amountOf(row.values[name]) !== 0,
    ),
  );
}

/** The draft with every import cell emptied (the switch turned off). */
export function withoutImport(draft: CatalogDraft): CatalogDraft {
  const values: Record<string, string> = { ...draft.values, isImport: 'false' };
  for (const name of IMPORT_HEAD_FIELDS) if (values[name]) values[name] = '';
  const items = (draft.lines.items ?? []).map((row) => {
    if (!IMPORT_ROW_FIELDS.some((name) => row.values[name])) return row;
    const next: Record<string, string> = { ...row.values };
    for (const name of IMPORT_ROW_FIELDS)
      next[name] = name === 'importVatDeductible' ? 'true' : '';
    return { ...row, values: next };
  });
  return { ...draft, values, lines: { ...draft.lines, items } };
}
