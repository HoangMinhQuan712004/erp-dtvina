import { describe, expect, it } from 'vitest';

import {
  followImport,
  goodsCost,
  hasImportData,
  importTotals,
  withoutImport,
} from '../../client/pages/accounting/invoices/import-form.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';

/** What the form does with the import taxes as the person types (docs/design/nhap-khau.md 3.2), with the numbers of example A. */

const draft = (
  values: Record<string, string>,
  ...rows: Record<string, string>[]
): CatalogDraft => ({
  values: {
    isImport: 'true',
    currency: 'USD',
    customsExchangeRate: '26150',
    baseNetTotal: '263000000',
    ...values,
  },
  lines: {
    items: rows.map((row, index) => ({ key: `r${index}`, values: row })),
  },
});

const row = (draft_: CatalogDraft) => draft_.lines.items![0]!.values;

/** The draft after the person types one cell. */
const type = (
  before: CatalogDraft,
  name: string,
  value: string,
): CatalogDraft =>
  followImport(before, {
    ...before,
    lines: {
      items: before.lines.items!.map((line) => ({
        ...line,
        values: { ...line.values, [name]: value },
      })),
    },
  });

const started = () => {
  const typed = draft({}, { itemCode: 'pump', netAmount: '10000' });
  return followImport({ ...typed, lines: { items: [] } }, typed);
};

describe('the import taxes on the form', () => {
  it('starts a row at 0 % duty and 10 % VAT, and follows the duty rate', () => {
    expect(row(started())).toMatchObject({
      importDutyRate: '0',
      importVatRate: '10',
      customsValue: '261500000',
      importDutyAmount: '0',
      importVatAmount: '26150000',
    });
    const dutied = type(started(), 'importDutyRate', '10');
    expect(row(dutied)).toMatchObject({
      importDutyAmount: '26150000',
      importVatAmount: '28765000',
    });
    expect(importTotals(dutied).payable).toBe(54_915_000);
    expect(goodsCost(dutied)).toBe(289_150_000);
  });

  it('keeps a typed amount until its base changes', () => {
    const typed = type(
      type(started(), 'importDutyRate', '10'),
      'importDutyAmount',
      '26200000',
    );
    expect(row(typed)).toMatchObject({
      importDutyAmount: '26200000',
      importVatAmount: '28770000',
    });
    // Another cell of the invoice changes nothing.
    expect(followImport(typed, typed)).toBe(typed);
    expect(row(type(typed, 'netAmount', '20000')).importDutyAmount).toBe(
      '52300000',
    );
  });

  it('reads a saved amount and its decimal tail as the same number', () => {
    const typed = type(started(), 'importDutyAmount', '5');
    expect(row(type(typed, 'netAmount', '10000.000000')).importDutyAmount).toBe(
      '5',
    );
  });

  it('works everything out again for a new customs rate', () => {
    const before = type(started(), 'importDutyRate', '10');
    const after = followImport(before, {
      ...before,
      values: { ...before.values, customsExchangeRate: '26000' },
    });
    expect(row(after)).toMatchObject({
      customsValue: '260000000',
      importDutyAmount: '26000000',
      importVatAmount: '28600000',
    });
  });

  it('keeps "not subject to VAT" apart from 0 %', () => {
    const none = type(started(), 'importVatRate', '');
    expect(row(none)).toMatchObject({
      importVatRate: '',
      importVatAmount: '0',
    });
    expect(row(type(none, 'netAmount', '5000')).importVatRate).toBe('');
  });

  it('leaves a cell the person emptied empty', () => {
    const emptied = type(started(), 'importVatAmount', '');
    expect(row(emptied).importVatAmount).toBe('');
  });

  it('leaves a domestic invoice and a return alone', () => {
    for (const values of [{ isImport: 'false' }, { isReturn: 'true' }]) {
      const plain = draft(values, { itemCode: 'pump', netAmount: '10000' });
      expect(followImport(plain, plain)).toBe(plain);
    }
  });

  it('asks before the switch throws data away, and empties every import cell', () => {
    const fresh = started();
    expect(
      hasImportData({
        ...fresh,
        values: { ...fresh.values, customsExchangeRate: '' },
      }),
    ).toBe(false);
    const filled = type(fresh, 'importDutyRate', '10');
    expect(hasImportData(filled)).toBe(true);
    const off = withoutImport(filled);
    expect(off.values).toMatchObject({
      isImport: 'false',
      customsExchangeRate: '',
    });
    expect(row(off)).toMatchObject({
      importDutyRate: '',
      importVatAmount: '',
      netAmount: '10000',
    });
  });
});
