import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { assetReports as en } from '../../client/locales/accounting-b20r/en-US.js';
import { assetReports as vi } from '../../client/locales/accounting-b20r/vi-VN.js';
import { assetReports as zh } from '../../client/locales/accounting-b20r/zh-CN.js';
import { ASSET_REPORT_GROUP } from '../../client/pages/accounting/asset-reports/routes.js';
import { BALANCE_KEYS } from '../../client/pages/accounting/asset-reports/model.js';

const keysOf = (value: unknown, prefix = ''): string[] =>
  Object.entries(value as Record<string, unknown>).flatMap(([key, item]) =>
    typeof item === 'object' && item !== null ? keysOf(item, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
const lookup = (tree: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);

describe('B20-R asset reports (client)', () => {
  it('has the three reports, each behind accounting.reports view, and the card drawer under each', () => {
    const children = ASSET_REPORT_GROUP.children ?? [];
    expect(children.map((route) => route.name)).toEqual([
      'accountingAssetRegister',
      'accountingAssetDepreciationLedger',
      'accountingAssetBalances',
    ]);
    for (const route of children) {
      expect(route.auth).toBe('required');
      expect(route.authz).toEqual({ resource: { type: 'settings', id: 'accounting.reports' }, action: 'view' });
      expect(route.children?.some((child) => child.path === 'assets/:id')).toBe(true);
    }
    // Only the ledger shows depreciation entries, so only it opens a journal.
    const journals = children.filter((route) => route.children?.some((child) => child.path === 'journal-entries/:id'));
    expect(journals.map((route) => route.name)).toEqual(['accountingAssetDepreciationLedger']);
  });

  it('keeps the same keys in the three languages', () => {
    expect(keysOf(vi).sort()).toEqual(keysOf(en).sort());
    expect(keysOf(zh).sort()).toEqual(keysOf(en).sort());
  });

  it('has a heading for every figure column of the balances report, with the day', () => {
    for (const key of BALANCE_KEYS) {
      const text = lookup(vi, `balances.col.${key}`);
      expect(typeof text === 'string').toBe(true);
    }
    expect(vi.balances.col.valueAsOnFromDate).toContain('{{date}}');
    expect(vi.balances.col.netAssetValueAsOnToDate).toContain('{{date}}');
  });

  it('defines every assetReports key the pages ask for', () => {
    const dir = path.resolve(import.meta.dirname, '../../client/pages/accounting/asset-reports');
    const source = readdirSync(dir)
      .filter((file) => /\.tsx?$/u.test(file))
      .map((file) => readFileSync(path.join(dir, file), 'utf8'))
      .join('\n');
    const wanted = [...source.matchAll(/'assetReports\.([A-Za-z.]+)'/gu)].map((match) => match[1]!);
    expect(wanted.length).toBeGreaterThan(30);
    for (const key of wanted) expect(typeof lookup(vi, key) === 'string').toBe(true);
  });
});
