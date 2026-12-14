import { expect, test } from 'vitest';

import { proposalPath, vietnamTime } from '../../server/approval/ai-service.js';

// The expiry an agent says to a person is Vietnam's time (UTC+7, no summer time), whatever zone the server runs in.
test('vietnamTime writes the moment in Asia/Ho_Chi_Minh', () => {
  expect(vietnamTime(new Date('2026-12-14T09:05:00Z'))).toBe(
    '16:05 ngày 14/12/2026',
  );
  // Across midnight and across the year.
  expect(vietnamTime(new Date('2026-12-14T17:30:00Z'))).toBe(
    '00:30 ngày 15/12/2026',
  );
  expect(vietnamTime(new Date('2026-12-31T20:00:00Z'))).toBe(
    '03:00 ngày 01/01/2027',
  );
});

// An agent's answer opens in a new tab, outside the router's base, so the path carries the application's base path.
test('proposalPath puts the base path in front, and none in development', () => {
  expect(proposalPath('purchaseInvoice', 'abc')).toBe(
    '/settings/process/definitions/purchaseInvoice?proposal=abc',
  );
  expect(proposalPath('purchaseInvoice', 'abc', '')).toBe(
    '/settings/process/definitions/purchaseInvoice?proposal=abc',
  );
  expect(proposalPath('purchaseInvoice', 'abc', '/main')).toBe(
    '/main/settings/process/definitions/purchaseInvoice?proposal=abc',
  );
  expect(proposalPath('a b', 'x/y', '/main/')).toBe(
    '/main/settings/process/definitions/a%20b?proposal=x%2Fy',
  );
});
