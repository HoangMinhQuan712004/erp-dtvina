import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { SummaryLine } from '#components/record-page/summary-line';

// Rule 22: a date or an amount in the head's summary line is never cut; a name shrinks first.
it('keeps figures at their full width and lets a name shrink', () => {
  render(
    <SummaryLine
      items={['Thu tiền', '[e2e] Khách hàng', '800.000 VND', '07/12/2026']}
      onClick={vi.fn()}
    />,
  );
  const items = Array.from(
    screen
      .getByRole('button')
      .querySelectorAll<HTMLElement>('[data-summary-item]'),
  );
  expect(items.map((item) => item.className.includes('shrink-0'))).toEqual([
    false,
    false,
    true,
    true,
  ]);
  expect(items[2]?.className).toContain('tabular-nums');
  expect(items[3]?.textContent).toBe('07/12/2026');
});
