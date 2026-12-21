// A save that leaves an amount as it was writes no change: a decimal column reads back as text ("1.000000") while the
// saved value is a number, and the trail logged "Tỷ giá từ 1 sang 1" for every field of the quotation (owner 2026-12-21).
import { describe, expect, it } from 'vitest';

import { diffFields } from '../../server/audit/service.ts';

describe('diffFields and numbers', () => {
  it('counts the same amount in text and in number as no change', () => {
    expect(
      diffFields(
        { conversionRate: '1.000000', total: '73250000.00', qty: '45' },
        { conversionRate: 1, total: 73250000, qty: 45 },
      ),
    ).toEqual({});
  });

  it('still records an amount that moved, and codes that differ as text', () => {
    expect(
      diffFields({ total: '73250000.00', code: '007' }, { total: 80575000, code: '7' }),
    ).toEqual({
      total: { from: '73250000.00', to: 80575000 },
      code: { from: '007', to: '7' },
    });
  });
});
