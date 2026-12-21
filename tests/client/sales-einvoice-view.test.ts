import { describe, expect, it } from 'vitest';

import { formatEinvoiceMoment } from '../../client/pages/sales/invoice/einvoice-view';

describe('formatEinvoiceMoment', () => {
  it('writes an ISO moment as dd/MM/yyyy HH:mm in local time', () => {
    const local = new Date(2026, 11, 5, 14, 2);
    expect(formatEinvoiceMoment('2026-12-05T14:02:00')).toBe(
      '05/12/2026 14:02',
    );
    expect(formatEinvoiceMoment(local.toISOString())).toBe('05/12/2026 14:02');
  });

  it('writes a date alone without the clock and leaves other text as it is', () => {
    expect(formatEinvoiceMoment('2026-12-05')).toBe('05/12/2026');
    expect(formatEinvoiceMoment('chưa có')).toBe('chưa có');
    expect(formatEinvoiceMoment('2026-13-45T99:99')).toBe('2026-13-45T99:99');
  });
});
