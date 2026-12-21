// Chạy thử qt-mold mục 10: the stock balance report opened with "Tồn đến 21/12" at 04:05 on 22/12 in Vietnam, because its default
// day was cut from `toISOString()` (the UTC day, still yesterday until 07:00). The reports' "today" is the company's day.
import { describe, expect, it } from 'vitest';

import { today as purchasingToday } from '../../client/pages/purchasing/reports/model.js';
import { today as stockToday } from '../../client/pages/stock/reports/model.js';

// 04:05 on 22/12/2026 in Vietnam is 21:05 on 21/12 in UTC.
const small = new Date('2026-12-21T21:05:00Z');

describe('the default day of the stock and purchasing reports', () => {
  it('is the company day in the small hours, not the UTC day', () => {
    expect(small.toISOString().slice(0, 10)).toBe('2026-12-21');
    expect(stockToday(small)).toBe('2026-12-22');
    expect(purchasingToday(small)).toBe('2026-12-22');
  });

  it('turns over at Vietnamese midnight', () => {
    expect(stockToday(new Date('2026-12-21T16:59:59Z'))).toBe('2026-12-21');
    expect(stockToday(new Date('2026-12-21T17:00:00Z'))).toBe('2026-12-22');
  });
});
