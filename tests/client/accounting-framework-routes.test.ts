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
    // B01, B02, B03, their forms for an enterprise that is not a going concern and the six interim forms, and the two groups that
    // hold them.
    expect(tt99.length).toBe(14);
    const tt99Klt = [
      'accountingTt99B01Klt',
      'accountingTt99B02Klt',
      'accountingTt99B03Klt',
    ];
    // B01a, B01b, B01-DNNKLT, B01-DNSN, B02, B02-DNSN, B03 and F01-DNN, and the group that holds them.
    expect(tt133.length).toBe(9);
    expect(tt133).toContain('accountingTt133F01');
    // Every form of the going-concern set shows; the sets of the other bases (not a going concern, micro) are kept by default.
    const going = ['b01a', 'b01b', 'b02', 'b03', 'f01'];
    expect([...frameworkHiddenNames('tt133', going)].sort()).toEqual(
      [
        ...tt99,
        'accountingTt133B01Klt',
        'accountingTt133B01Sn',
        'accountingTt133B02Sn',
      ].sort(),
    );
    // The list of the notes (B09) is one page for the forms of both circulars, so neither regime hides it.
    expect([...frameworkHiddenNames('tt99')].sort()).toEqual(
      [...tt133, ...tt99Klt].sort(),
    );
    expect(
      frameworkHiddenNames(undefined).has('accountingFinancialNotes'),
    ).toBe(false);
    expect(
      [
        ...frameworkHiddenNames('tt99', ['b01klt', 'b02klt', 'b03klt', 'b09']),
      ].filter((name) => name.startsWith('accountingTt99')),
    ).toEqual([
      'accountingTt99B01',
      'accountingTt99B02',
      'accountingTt99B03',
      'accountingTt99B01a',
      'accountingTt99B02a',
      'accountingTt99B03a',
      'accountingTt99B01b',
      'accountingTt99B02b',
      'accountingTt99B03b',
      'accountingTt99InterimReports',
    ]);
  });

  test('a company under Circular 133 sees no Circular 99 page and the other way round, the shared pages stay', () => {
    const hiddenFor133 = frameworkHiddenNames('tt133');
    const hiddenFor99 = frameworkHiddenNames('tt99');
    for (const name of of('accountingTt99')) {
      expect(hiddenFor133.has(name)).toBe(true);
      expect(hiddenFor99.has(name)).toBe(name.endsWith('Klt'));
    }
    // The pages of the other bases (not a going concern, micro) are not in the default set, so only these stay hidden for Circular 133.
    const otherBases = new Set([
      'accountingTt133B01Klt',
      'accountingTt133B01Sn',
      'accountingTt133B02Sn',
    ]);
    for (const name of of('accountingTt133')) {
      expect(hiddenFor99.has(name)).toBe(true);
      expect(hiddenFor133.has(name)).toBe(otherBases.has(name));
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

  test('a fiscal year that is not a going concern shows B01-DNNKLT and a micro enterprise year B01-DNSN and B02-DNSN only', () => {
    const klt = frameworkHiddenNames('tt133', ['b01klt', 'b02', 'b03', 'b09']);
    expect(klt.has('accountingTt133B01Klt')).toBe(false);
    for (const name of [
      'accountingTt133B01a',
      'accountingTt133B01b',
      'accountingTt133B01Sn',
      'accountingTt133B02Sn',
      'accountingTt133F01',
    ])
      expect(klt.has(name)).toBe(true);
    const micro = frameworkHiddenNames('tt133', ['b01sn', 'b02sn', 'b09']);
    for (const name of ['accountingTt133B01Sn', 'accountingTt133B02Sn'])
      expect(micro.has(name)).toBe(false);
    for (const name of [
      'accountingTt133B01a',
      'accountingTt133B01Klt',
      'accountingTt133B02',
      'accountingTt133B03',
      'accountingTt133F01',
    ])
      expect(micro.has(name)).toBe(true);
    // The group that holds the pages is never hidden: a basis always has some statement of its own.
    expect(micro.has('accountingTt133Reports')).toBe(false);
  });

  test('while the regime is unknown neither circular shows', () => {
    const unknown = frameworkHiddenNames(undefined);
    for (const name of [...of('accountingTt99'), ...of('accountingTt133')])
      expect(unknown.has(name)).toBe(true);
  });
});
