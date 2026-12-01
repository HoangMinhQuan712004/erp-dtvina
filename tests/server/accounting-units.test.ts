// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  assertChartComplete,
  chartFromRows,
  chartFromTree,
  flatten,
  listChartTemplates,
  parseCsv,
} from '../../server/accounting/chart.js';
import { AccountingError } from '../../server/accounting/errors.js';
import {
  addDays,
  addYears,
  assertFiscalYearDates,
  fiscalYearName,
  fullYearEnd,
} from '../../server/accounting/fiscal-year.js';
import { parseAgeingRange } from '../../server/accounting/settings.js';

/**
 * The parts of the accounting setup that need no database: the chart file readers (ERPNext's `chart_of_accounts.py` and
 * `chart_of_accounts_importer.py`), the fiscal year dates and the ageing range.
 */
const fixtures = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);

const HEADER = [
  'Account Name',
  'Parent Account',
  'Account Number',
  'Parent Account Number',
  'Is Group',
  'Account Type',
  'Root Type',
  'Account Currency',
];
/** A file of the importer with the five roots and every mandatory account type. */
const FULL: string[][] = [
  HEADER,
  ['Assets', '', '1', '', '1', '', 'Asset', ''],
  ['Cash', 'Assets', '11', '1', '0', 'Cash', '', ''],
  ['Bank', 'Assets', '12', '1', '0', 'Bank', '', 'VND'],
  ['Receivables', 'Assets', '13', '1', '0', 'Receivable', '', ''],
  ['Stock', 'Assets', '14', '1', '0', 'Stock', '', ''],
  ['Equipment', 'Assets', '15', '1', '0', 'Fixed Asset', '', ''],
  ['Liabilities', '', '2', '', '1', '', 'Liability', ''],
  ['Payables', 'Liabilities', '21', '2', '0', 'Payable', '', ''],
  ['Income', '', '3', '', '1', '', 'Income', ''],
  ['Sales', 'Income', '31', '3', '0', '', '', ''],
  ['Expenses', '', '4', '', '1', '', 'Expense', ''],
  ['Cost of Goods', 'Expenses', '41', '4', '0', 'Cost of Goods Sold', '', ''],
  ['Depreciation', 'Expenses', '42', '4', '0', 'Depreciation', '', ''],
  ['Stock Adjustment', 'Expenses', '43', '4', '0', 'Stock Adjustment', '', ''],
  ['Equity', '', '5', '', '1', '', 'Equity', ''],
];

describe('chart template files', () => {
  it('reads a template: roots give the root type, a node with children is a group', () => {
    const [template] = listChartTemplates(fixtures);
    expect(template).toMatchObject({ key: 'mini', name: 'Mini test chart' });
    expect(template!.defaults).toMatchObject({
      defaultIncomeAccount: '31',
      writeOffAccount: '44',
      bankChargesAccount: '44',
    });
    const nodes = flatten(template!.tree);
    const named = (name: string) => nodes.find((node) => node.name === name)!;
    expect(template!.tree.map((root) => root.rootType)).toEqual([
      'asset',
      'liability',
      'income',
      'expense',
      'equity',
    ]);
    expect(named('Current Assets')).toMatchObject({
      isGroup: true,
      rootType: 'asset',
    });
    expect(named('Cash')).toMatchObject({
      isGroup: false,
      accountType: 'cash',
      rootType: 'asset',
      accountNumber: '111',
    });
    expect(named('Cost of Goods')).toMatchObject({
      accountType: 'costOfGoodsSold',
      rootType: 'expense',
    });
    expect(() => assertChartComplete(template!.tree)).not.toThrow();
  });

  it('gives a second account of the same name a count after it (add_suffix_if_duplicate)', () => {
    const tree = chartFromTree({
      Assets: {
        root_type: 'Asset',
        Cash: { account_type: 'Cash' },
        Sub: { Cash: { account_type: 'Cash' } },
      },
    });
    expect(flatten(tree).map((node) => node.name)).toEqual([
      'Assets',
      'Cash',
      'Sub',
      'Cash 1',
    ]);
  });

  it('refuses a root without a root type, and an unknown account type', () => {
    expect(() => chartFromTree({ Assets: {} })).toThrowError(/root type/iu);
    expect(() =>
      chartFromTree({
        Assets: { root_type: 'Asset', Cash: { account_type: 'Nonsense' } },
      }),
    ).toThrowError(/not an account type/iu);
  });
});

describe('the importer file (CSV or Excel rows)', () => {
  it('parses quoted CSV fields, doubled quotes, a BOM and CRLF', () => {
    expect(parseCsv('﻿a,"b,c","d ""e"""\r\nf,,g\n')).toEqual([
      ['a', 'b,c', 'd "e"'],
      ['f', '', 'g'],
    ]);
  });

  it('builds the tree: parents by number and name, root types flow down, parents of children are groups', () => {
    const tree = chartFromRows(FULL);
    expect(() => assertChartComplete(tree)).not.toThrow();
    const nodes = flatten(tree);
    const bank = nodes.find((node) => node.name === 'Bank')!;
    expect(bank).toMatchObject({
      rootType: 'asset',
      accountCurrency: 'VND',
      accountType: 'bank',
      isGroup: false,
    });
    expect(nodes.find((node) => node.name === 'Assets')!.isGroup).toBe(true);
    // A row that is marked a ledger account but has children is a group.
    const marked = FULL.map((row) => [...row]);
    marked[2]![4] = '0';
    marked.push(['Petty', 'Cash', '111', '11', '0', 'Cash', '', '']);
    expect(
      flatten(chartFromRows(marked)).find((node) => node.name === 'Cash')!
        .isGroup,
    ).toBe(true);
  });

  const reason = (rows: string[][]): string | undefined => {
    try {
      assertChartComplete(chartFromRows(rows));
    } catch (error) {
      return (error as AccountingError).reason;
    }
    return undefined;
  };

  it('refuses a file of the wrong width, a blank one and one with a header only', () => {
    expect(reason([HEADER.slice(0, 7), ['a', '', '', '', '', '', '']])).toBe(
      'ACCOUNTING_CHART_FILE',
    );
    expect(reason([])).toBe('ACCOUNTING_CHART_FILE');
    expect(reason([HEADER])).toBe('ACCOUNTING_CHART_FILE');
  });

  it('refuses a chart that lacks a root, naming it', () => {
    const rows = FULL.filter((row) => row[0] !== 'Equity');
    expect(reason(rows)).toBe('ACCOUNTING_CHART_MISSING_ROOT');
    try {
      chartFromRows(rows);
    } catch (error) {
      expect((error as AccountingError).metadata).toMatchObject({
        missing: ['equity'],
      });
    }
  });

  it('refuses a chart that lacks a mandatory account type', () => {
    const rows = FULL.filter((row) => row[5] !== 'Stock Adjustment');
    expect(reason(rows)).toBe('ACCOUNTING_CHART_MISSING_TYPES');
  });

  it('refuses a missing parent, a loop, a duplicate and a root without a root type', () => {
    expect(
      reason([...FULL, ['Orphan', 'Nowhere', '99', '98', '0', '', '', '']]),
    ).toBe('ACCOUNTING_CHART_ROW');
    expect(
      reason([
        ...FULL,
        ['Loop A', 'Loop B', '91', '92', '1', '', '', ''],
        ['Loop B', 'Loop A', '92', '91', '1', '', '', ''],
      ]),
    ).toBe('ACCOUNTING_CHART_ROW');
    expect(
      reason([...FULL, ['Cash', 'Assets', '11', '1', '0', 'Cash', '', '']]),
    ).toBe('ACCOUNTING_CHART_ROW');
    expect(reason([...FULL, ['Rootless', '', '8', '', '1', '', '', '']])).toBe(
      'ACCOUNTING_CHART_ROW',
    );
    expect(
      reason([
        ...FULL,
        ['Odd', 'Assets', '16', '1', '0', 'Not A Type', '', ''],
      ]),
    ).toBe('ACCOUNTING_CHART_ROW');
  });
});

describe('the Vietnamese chart shipped with the application', () => {
  it("reads and meets the loader's checks", () => {
    const shipped = path.resolve(
      import.meta.dirname,
      '../../server/accounting/charts/vn_tt99_2025.json',
    );
    const raw = JSON.parse(readFileSync(shipped, 'utf8')) as { tree: unknown };
    const tree = chartFromTree(raw.tree);
    expect(() => assertChartComplete(tree)).not.toThrow();
  });
});

describe('fiscal year dates', () => {
  it('adds years as relativedelta does, keeping 29 February valid', () => {
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
  });

  it('ends a full year one year on, less a day', () => {
    expect(fullYearEnd('2026-01-01')).toBe('2026-12-31');
    expect(fullYearEnd('2026-04-01')).toBe('2027-03-31');
    expect(fiscalYearName('2026-01-01', '2026-12-31')).toBe('2026');
    expect(fiscalYearName('2026-04-01', '2027-03-31')).toBe('2026-2027');
  });

  it('refuses an end before the start, and a year that is not one year unless it is short', () => {
    const reason = (start: string, end: string, short = false) => {
      try {
        assertFiscalYearDates({ start, end, short });
      } catch (error) {
        return (error as AccountingError).reason;
      }
      return undefined;
    };
    expect(reason('2026-01-01', '2025-12-31')).toBe(
      'ACCOUNTING_FISCAL_YEAR_DATES',
    );
    expect(reason('2026-01-01', '2026-06-30')).toBe(
      'ACCOUNTING_FISCAL_YEAR_NOT_ONE_YEAR',
    );
    expect(reason('2026-01-01', '2026-06-30', true)).toBeUndefined();
    expect(reason('2026-01-01', '2026-12-31')).toBeUndefined();
  });
});

describe('the ageing range', () => {
  // accounts_receivable.py:63-65: an empty text is "30, 60, 90, 120"; else the parts that are all digits, in the order written.
  it('reads the digits as written and checks nothing else', () => {
    expect(parseAgeingRange('30, 60, 90, 120')).toEqual([30, 60, 90, 120]);
    expect(parseAgeingRange('30,60')).toEqual([30, 60]);
    expect(parseAgeingRange('')).toEqual([30, 60, 90, 120]);
    expect(parseAgeingRange('60, 30')).toEqual([60, 30]);
    expect(parseAgeingRange('30, x')).toEqual([30]);
    expect(parseAgeingRange('0, 30')).toEqual([0, 30]);
  });
});
