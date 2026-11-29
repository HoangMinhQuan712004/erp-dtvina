import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { companyWeekStart } from '../../server/accounting/company-today.js';

test('the week starts on Monday 00:00 company time, on both sides of UTC midnight', () => {
  // Sunday 2026-11-29 17:00 UTC is already Monday 2026-11-30 00:00 in Vietnam: a new week starts at that instant.
  expect(companyWeekStart(new Date('2026-11-29T16:59:59Z')).toISOString()).toBe(
    '2026-11-22T17:00:00.000Z',
  );
  expect(companyWeekStart(new Date('2026-11-29T17:00:00Z')).toISOString()).toBe(
    '2026-11-29T17:00:00.000Z',
  );
  // Wednesday 2026-12-02 03:00 UTC (10:00 in Vietnam).
  expect(companyWeekStart(new Date('2026-12-02T03:00:00Z')).toISOString()).toBe(
    '2026-11-29T17:00:00.000Z',
  );
});

test('no server file takes "today" from the UTC date (accounting.md: today is companyToday())', () => {
  const root = join(__dirname, '../../server');
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith('.ts')) {
        readFileSync(path, 'utf8')
          .split('\n')
          .forEach((line, index) => {
            if (
              /new Date\(\)\.toISOString\(\)\.(slice|substring)\(0, ?10\)/.test(
                line,
              ) ||
              /CURRENT_DATE|date\('now'\)/.test(line)
            )
              offenders.push(`${path}:${index + 1}`);
          });
      }
    }
  };
  walk(root);
  expect(offenders).toEqual([]);
});
