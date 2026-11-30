import { expect, test } from 'vitest';

import { parseRanges } from '../../client/pages/accounting/reports/aging-model.js';
import { ageingRangeIsValid } from '../../client/pages/settings/accounting/ageing.js';

// F145: ERPNext checks no order on the ageing ranges (`accounts_receivable.py:65`); only a part that is not a whole number is wrong.
test('ageing ranges need not grow, only be whole numbers of days', () => {
  expect(parseRanges('30, 60, 90')).toEqual([30, 60, 90]);
  expect(parseRanges('90, 30')).toEqual([90, 30]);
  expect(parseRanges('0, 15')).toEqual([0, 15]);
  expect(parseRanges('30, x')).toEqual([]);
  expect(ageingRangeIsValid('90, 30')).toBe(true);
  expect(ageingRangeIsValid('30, 60, 90, 120')).toBe(true);
  expect(ageingRangeIsValid('30, abc')).toBe(false);
  expect(ageingRangeIsValid('')).toBe(false);
});
