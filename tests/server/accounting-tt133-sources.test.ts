// @vitest-environment node
import { expect, test } from 'vitest';

import { createSourceRegistry } from '../../server/accounting/financial/sources.js';
import {
  FLOW_PROFILES,
  frameworkParam,
} from '../../server/accounting/financial/flow-profiles.js';
import {
  FS_SOURCES,
  TT99_SOURCES,
  unassignedExempt,
} from '../../server/accounting/financial/tt99-sources.js';

/**
 * Step 2 of docs/design/accounting-fields/tt133.md 10: the nine report sources under a neutral name (`fs.X`) beside the `tt99.X` ones, the
 * same code under both, and the regime-dependent facts (cash categories, flow rules, B02 name, unassigned exemptions) in one profile each.
 */
test('every tt99 source has an fs twin that is the same code with the same schema', () => {
  const registry = createSourceRegistry();
  for (const source of TT99_SOURCES) registry.add(source);
  for (const source of FS_SOURCES) registry.add(source);
  expect(registry.names().filter((n) => n.startsWith('tt99.'))).toHaveLength(
    12,
  );
  expect(registry.names().filter((n) => n.startsWith('fs.'))).toHaveLength(12);
  for (const old of TT99_SOURCES) {
    const twin = registry.get(old.name.replace('tt99.', 'fs.'))!;
    expect(twin).toBeTruthy();
    expect(twin.compute).toBe(old.compute);
    expect(twin.schema).toBe(old.schema);
    expect(twin.drill).toBe(old.drill);
  }
});

test('a call that names no framework reads as Circular 99 did before the second regime', () => {
  expect(frameworkParam.parse(undefined)).toBe('tt99');
  const cash = TT99_SOURCES.find((s) => s.name === 'tt99.cashDirect')!;
  expect(cash.schema.parse({ indicator: '01' })).toEqual({
    indicator: '01',
    framework: 'tt99',
  });
  const pbt = TT99_SOURCES.find((s) => s.name === 'tt99.profitBeforeTax')!;
  expect(pbt.schema.parse({})).toEqual({ framework: 'tt99' });
  expect(FLOW_PROFILES.tt99.cash).toEqual(['TT99-111', 'TT99-112']);
  expect(FLOW_PROFILES.tt99.b02Template).toBe(
    'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh',
  );
  expect(FLOW_PROFILES.tt99.rules).toHaveLength(19);
  expect(FLOW_PROFILES.tt99.disposalCounter).toHaveLength(9);
});

test('the profiles differ only where the circulars differ', () => {
  expect(FLOW_PROFILES.tt133.cash).toEqual(['TT133-110']);
  expect(FLOW_PROFILES.tt133.supplierPayable).toBe('TT133-411');
  expect(FLOW_PROFILES.tt133.b02Template).toBe(
    'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh',
  );
  // Every indicator of the B03-DNN direct form that a counter account is classified into has at least one rule per direction it can go.
  const indicators = new Set(FLOW_PROFILES.tt133.rules.map((r) => r.indicator));
  for (const code of [
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '21',
    '23',
    '24',
    '25',
    '31',
    '32',
    '33',
    '34',
    '35',
  ])
    expect(indicators.has(code)).toBe(true);
  // Unassigned accounts: TT99 exempts 911 and the production-cost accounts 621 to 627; TT133 exempts 911, 611 and 631 (no indicator).
  expect(unassignedExempt('tt99', '911')).toBe(true);
  expect(unassignedExempt('tt99', '6271')).toBe(true);
  expect(unassignedExempt('tt99', '611')).toBe(false);
  expect(unassignedExempt('tt133', '911')).toBe(true);
  expect(unassignedExempt('tt133', '611')).toBe(true);
  expect(unassignedExempt('tt133', '631')).toBe(true);
  expect(unassignedExempt('tt133', '6271')).toBe(false);
  expect(unassignedExempt('tt133', '632')).toBe(false);
});
