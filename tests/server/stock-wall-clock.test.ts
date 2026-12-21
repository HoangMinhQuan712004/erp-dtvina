// Item 15 of the qt-mold trial run: lots and serials written by raw inserts must carry the host's wall clock, as the
// Repository writes a `Date` into a `datetime` column (a UTC reading made a new lot "7 giờ trước" on a host at +07).
import { afterEach, expect, it } from 'vitest';

import { wallClock } from '../../server/stock/wall-clock.js';

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

it('reads the host clock, not UTC', () => {
  process.env.TZ = 'Asia/Ho_Chi_Minh';
  expect(wallClock(new Date('2026-12-21T21:05:09.123Z'))).toBe(
    '2026-12-22T04:05:09.123',
  );
});

it('is the UTC text on a host at UTC', () => {
  process.env.TZ = 'UTC';
  expect(wallClock(new Date('2026-12-21T21:05:09.123Z'))).toBe(
    '2026-12-21T21:05:09.123',
  );
});
