import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `/accounting/chart` is the chart LOADER tab, declared under `/settings` (client/pages/settings/accounting/routes.ts), so its address is
 * `/settings/accounting/chart`; the account tree itself is the catalog page `/accounting/accounts`. Links wrote `/accounting/chart` and
 * landed on the home page (found 2026-12-09). Each link has to name a page that exists.
 */
const ROOT = path.resolve(import.meta.dirname, '../../client');
const walk = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(tsx?|ts)$/u.test(name) ? [full] : [];
  });

describe('links to the chart of accounts', () => {
  it('no link or catalog path writes the bare /accounting/chart address', () => {
    const offenders = walk(ROOT)
      .filter((file) => !file.endsWith(path.join('settings', 'accounting', 'routes.ts')))
      .filter((file) => /(['"`])\/accounting\/chart\1/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file));
    expect(offenders).toEqual([]);
  });

  it('the account tree is the accounts catalog page and the loader tab is under /settings', () => {
    expect(readFileSync(path.join(ROOT, 'pages/catalogs/modules.ts'), 'utf8')).toMatch(
      /place\('accounting', 'account', 'Accounts', 'accounts'\)/u,
    );
    // The loader is a page of its own, opened from the chart of accounts (docs/design/cai-dat-gon.md).
    const frame = readFileSync(path.join(ROOT, 'pages/settings/accounting/frame.tsx'), 'utf8');
    expect(frame).not.toContain('/accounting/accounts');
    expect(readFileSync(path.join(ROOT, 'pages/catalogs/tree/catalog-tree.tsx'), 'utf8')).toContain(
      "<Link to='/settings/accounting/chart' />",
    );
  });
});
