import { describe, expect, it } from 'vitest';

import {
  featureKeyOf,
  topFeature,
} from '../../client/pages/settings/system-status/error-features.js';

describe('naming a failing route by its feature', () => {
  it('names the module and the screen, not the pattern', () => {
    expect(featureKeyOf('/api/accounting/financial/balanceSheet')).toBe(
      'accountingReports',
    );
    expect(featureKeyOf('/api/accounting/bank/statements')).toBe(
      'accountingBank',
    );
    expect(featureKeyOf('/api/erp/permissions/roles/:id')).toBe('permissions');
  });

  it('puts a catch-all and an unknown route under "other"', () => {
    expect(featureKeyOf('/api/*')).toBe('other');
    expect(featureKeyOf('/api/somethingNew/x')).toBe('other');
  });

  it('counts the routes of one feature together, so the group matches the number of failed requests', () => {
    const top = topFeature([
      { route: '/api/*', count: 2, lastAt: 5 },
      { route: '/client/a.ts', count: 1, lastAt: 9 },
      { route: '/client/b.ts', count: 1, lastAt: 7 },
      { route: '/node_modules/x.js', count: 1, lastAt: 3 },
    ]);
    expect(top).toMatchObject({ count: 3, lastAt: 9 });
    expect(featureKeyOf(top!.route)).toBe('pages');
    expect(topFeature([])).toBeUndefined();
  });
});
