// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  computeFinalTransactions,
  crDrMarker,
  detectColumnMapping,
  detectHeaderRow,
  extractTransactionRows,
  fileProperties,
  floatAmount,
  guessDateFormat,
  parseCsv,
  parseDate,
  parseMt940,
} from '../../server/accounting/bank-statement.js';
import { tokenSetRatio } from '../../server/accounting/bank-party-match.js';
import { evaluateFormula } from '../../server/accounting/bank-rules.js';

describe('statement reading (bank_statement_import_log.py)', () => {
  it('reads amounts as ERPNext does, and the Vietnamese way too', () => {
    expect(floatAmount('1,234.50')).toBe(1234.5);
    expect(floatAmount('2,378.00Cr')).toBe(2378);
    // ERPNext reads no Vietnamese-style number: the comma goes, the dot stays a decimal point.
    expect(floatAmount('1.234.567')).toBeNull();
    expect(floatAmount('abc')).toBeNull();
    expect(floatAmount(0)).toBeNull();
  });
  it('finds a CR/DR marker only on an amount', () => {
    expect(crDrMarker('2,378.00Cr')).toBe('cr');
    expect(crDrMarker('Cr 100')).toBe('cr');
    expect(crDrMarker('INR 50.90 Cr.')).toBe('cr');
    expect(crDrMarker('Dr Smith Clinic 500')).toBeNull();
    expect(crDrMarker('1000')).toBeNull();
  });
  it('guesses and parses dates', () => {
    expect(guessDateFormat('2026-05-17')).toBe('%Y-%m-%d');
    expect(guessDateFormat('17/05/2026')).toBe('%d/%m/%Y');
    expect(guessDateFormat('05/17/2026')).toBe('%m/%d/%Y');
    expect(guessDateFormat('17-May-2026')).toBe('%d-%b-%Y');
    expect(guessDateFormat('hello')).toBeNull();
    expect(parseDate('17/05/2026', '%d/%m/%Y')).toBe('2026-05-17');
    expect(parseDate('31/02/2026', '%d/%m/%Y')).toBeNull();
  });
  it('detects the header, the columns, the formats and splits the amounts', () => {
    const grid = parseCsv(
      'Bank\nDate,Narration,Amount,Dr/Cr\n01/06/2026,A,"1,000",CR\n02/06/2026,B,500,DR\ntotal,,,\n',
    );
    const header = detectHeaderRow(grid);
    expect(header.index).toBe(1);
    const columns = detectColumnMapping(grid[header.index]!);
    expect(columns.map((c) => c.mapsTo)).toEqual(['date', 'description', 'amount', 'debitCredit']);
    const map = Object.fromEntries(columns.map((c) => [c.mapsTo, c.index]));
    const { rows, start, end } = extractTransactionRows(grid, map, header.index);
    expect(rows).toHaveLength(2);
    expect([start, end]).toEqual([2, 3]);
    const props = fileProperties(rows);
    expect(props).toEqual({ dateFormat: '%d/%m/%Y', amountFormat: 'typeCrDr' });
    const final = computeFinalTransactions(rows, props.dateFormat, props.amountFormat);
    expect(final.map((t) => [t.date, t.deposit, t.withdrawal])).toEqual([
      ['2026-06-01', 1000, 0],
      ['2026-06-02', 0, 500],
    ]);
  });
  it('reads MT940', () => {
    const grid = parseMt940(
      ':20:X\n:61:2605170517C1200,00NTRFREF1//B\n:86:Chuyen khoan\n:61:2605180518D300,00NTRFREF2//B\n:86:Rut tien\n:62F:C260518VND10900,00\n',
    );
    expect(grid[1]).toEqual(['2026-05-17', 'C', '1200.00', 'REF1', 'Chuyen khoan', null]);
    expect(grid[2]![1]).toBe('D');
    expect(grid[2]![5]).toBe('10900');
  });
});

describe('fuzzy match and rule formulas', () => {
  it('token set ratio', () => {
    expect(tokenSetRatio('cong ty abc', 'abc cong ty tnhh')).toBeGreaterThanOrEqual(80);
    expect(tokenSetRatio('abc', 'xyz')).toBeLessThan(50);
  });
  it('formulas without eval', () => {
    expect(evaluateFormula('transaction_amount * 0.1', 1000)).toBe(100);
    expect(evaluateFormula('transaction_amount - 25', 1000)).toBe(975);
    expect(evaluateFormula('transaction_amount / 0', 1000)).toBeNull();
  });
});
