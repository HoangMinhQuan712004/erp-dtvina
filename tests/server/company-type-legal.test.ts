// @vitest-environment node
import { expect, test } from 'vitest';

import { LEGAL_ROWS } from '../../database/main/seeds/202612220300_legal_parameters.js';
import { LEGAL_SEED } from '../../server/company-type/legal-data.js';

/** The seed keeps its own copy of the rows (a seed does not import server code); the two lists are one list. */
test('the seed and the list the pure functions read are the same rows', () => {
  expect(LEGAL_ROWS).toEqual(LEGAL_SEED);
});

test('every row has one value, a known unit, a date and a source that names the article and a line', () => {
  const seen = new Set<string>();
  for (const row of LEGAL_SEED) {
    const id = `${row.key}@${row.effectiveFrom}`;
    expect(seen.has(id)).toBe(false);
    seen.add(id);
    expect(row.effectiveFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect((row.numericValue === null) !== (row.textValue === null)).toBe(
      true,
    );
    expect(['vnd', 'percent', 'count', 'date']).toContain(row.unit);
    expect(id.length).toBeLessThanOrEqual(96);
    expect(row.key.length).toBeLessThanOrEqual(64);
    // "(dir/file.txt:123)" or ":123 và :456": the file and the line the sentence was checked at.
    expect(row.sourceRef).toMatch(/\.txt:\d+/u);
    expect(row.sourceRef).toMatch(/Điều|Điều khoản|điều khoản/u);
  }
  // The keys the plan names (3.6) are all there.
  for (const key of [
    'household.vatExemptRevenue',
    'micro.employeesMax',
    'micro.revenueMax.service',
    'micro.revenueMax.production',
    'micro.capitalMax',
    'tt58.firstFiscalYearStart',
  ])
    expect(
      LEGAL_SEED.some((row) => row.key === key),
    ).toBe(true);
});

test('a percent is a percent and an amount is an amount', () => {
  for (const row of LEGAL_SEED) {
    if (row.unit === 'percent')
      expect(row.numericValue! > 0 && row.numericValue! <= 100).toBe(
        true,
      );
    if (row.unit === 'vnd')
      expect(row.numericValue! >= 1_000_000_000).toBe(true);
    if (row.unit === 'date')
      expect(row.textValue).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  }
});
