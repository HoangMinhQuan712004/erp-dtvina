import { describe, expect, test } from 'vitest';

import { frameworkHiddenNames } from '../../client/lib/accounting-framework-routes.js';
import { FINANCIAL_REPORT_GROUPS } from '../../client/pages/accounting/financial/routes.js';

/**
 * A company sees the statement pages of the circular it keeps its books under: the routes of the other regime are kept from the
 * viewer (`useRouteNavigation`), and while the regime is not known neither set shows.
 */
const names = (
  nodes: readonly { name?: string; children?: readonly unknown[] }[],
): string[] =>
  nodes.flatMap((node) => [
    ...(node.name ? [node.name] : []),
    ...names((node.children ?? []) as never),
  ]);
const all = names(FINANCIAL_REPORT_GROUPS as never);
const of = (prefix: string): string[] =>
  all.filter((name) => name.startsWith(prefix));

describe('the statement pages by accounting regime', () => {
  test('every page of a circular is in the set of that circular and the sets share nothing', () => {
    const tt99 = of('accountingTt99');
    const tt133 = of('accountingTt133');
    expect(tt99.length).toBe(4);
    // B01a, B01b, B02, B03 and F01-DNN, and the group that holds them.
    expect(tt133.length).toBe(6);
    expect(tt133).toContain('accountingTt133F01');
    expect([...frameworkHiddenNames('tt133')].sort()).toEqual([...tt99].sort());
    expect([...frameworkHiddenNames('tt99')].sort()).toEqual([...tt133].sort());
  });

  test('a company under Circular 133 sees no Circular 99 page and the other way round, the shared pages stay', () => {
    const hiddenFor133 = frameworkHiddenNames('tt133');
    const hiddenFor99 = frameworkHiddenNames('tt99');
    for (const name of of('accountingTt99')) {
      expect(hiddenFor133.has(name)).toBe(true);
      expect(hiddenFor99.has(name)).toBe(false);
    }
    for (const name of of('accountingTt133')) {
      expect(hiddenFor99.has(name)).toBe(true);
      expect(hiddenFor133.has(name)).toBe(false);
    }
    for (const shared of [
      'accountingBalanceSheet',
      'accountingProfitAndLoss',
      'accountingCashFlow',
      'accountingReportRuns',
    ]) {
      expect(all).toContain(shared);
      expect(hiddenFor99.has(shared)).toBe(false);
      expect(hiddenFor133.has(shared)).toBe(false);
    }
  });

  test('while the regime is unknown neither circular shows', () => {
    const unknown = frameworkHiddenNames(undefined);
    for (const name of [...of('accountingTt99'), ...of('accountingTt133')])
      expect(unknown.has(name)).toBe(true);
  });
});
