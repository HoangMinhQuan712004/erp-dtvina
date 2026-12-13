import { describe, expect, it } from 'vitest';

import {
  buildModel,
  draftOf,
  setAction,
} from '../../client/pages/settings/permissions/matrix/modules.js';
import {
  unusedRiskGrants,
  type RoleUsageData,
} from '../../client/pages/settings/permissions/matrix/risk-suggestion.js';
import {
  BIG_ADMIN_ITEMS,
  BIG_CATALOG,
  bigMatrix,
} from '../fixtures/permission-catalog.js';

/**
 * "Việc nên làm trước" of a role's Quyền tab (04-vai-tro): a risk permission none of the role's holders used in the
 * last days (M5). It names only what the trail records one to one (`record.delete`, `record.cancel` of `doc.<type>`),
 * and never claims anything on partial or empty evidence.
 */
const texts = {
  type: (title: string) => title,
  action: (_type: unknown, name: string) => name,
  subsystem: (key: string) => key,
  admin: 'Administration',
  adminText: (value: unknown) => (typeof value === 'string' ? value : ''),
};
const model = buildModel(
  BIG_CATALOG,
  BIG_ADMIN_ITEMS,
  texts as unknown as Parameters<typeof buildModel>[2],
);
const saved = draftOf(model, bigMatrix());

const holdsRisk = model.modules.filter(
  (module) =>
    module.kind === 'document' &&
    module.type &&
    (saved[module.key]?.actions ?? []).some(
      (action) => action === 'delete' || action === 'cancel',
    ),
);

const usage = (
  rows: RoleUsageData['rows'],
  over: Partial<RoleUsageData> = {},
) => ({
  role: 'r',
  days: 30,
  holders: 6,
  rows,
  truncated: false,
  ...over,
});

describe('unusedRiskGrants', () => {
  it('has risk permissions to work with in the fixture', () => {
    expect(holdsRisk.length).toBeGreaterThan(0);
  });

  it('lists every delete and cancel the holders never used', () => {
    const found = unusedRiskGrants(model, saved, usage([]));
    expect(found.length).toBeGreaterThan(0);
    for (const item of found)
      expect(['delete', 'cancel']).toContain(item.action);
  });

  it('leaves out a permission the trail shows used', () => {
    const first = unusedRiskGrants(model, saved, usage([]))[0]!;
    const module = model.byKey.get(first.moduleKey)!;
    const used = unusedRiskGrants(
      model,
      saved,
      usage([
        {
          module: `doc.${module.type!.key}`,
          action: `record.${first.action}`,
          count: 3,
        },
      ]),
    );
    expect(
      used.some(
        (item) =>
          item.moduleKey === first.moduleKey && item.action === first.action,
      ),
    ).toBe(false);
  });

  it('claims nothing when nobody holds the role, the usage was cut short, or there is no usage', () => {
    expect(unusedRiskGrants(model, saved, usage([], { holders: 0 }))).toEqual(
      [],
    );
    expect(
      unusedRiskGrants(model, saved, usage([], { truncated: true })),
    ).toEqual([]);
    expect(unusedRiskGrants(model, saved, undefined)).toEqual([]);
  });

  it('does not list a permission the role no longer holds', () => {
    const first = unusedRiskGrants(model, saved, usage([]))[0]!;
    const module = model.byKey.get(first.moduleKey)!;
    const without = {
      ...saved,
      [first.moduleKey]: setAction(
        module,
        saved[first.moduleKey]!,
        first.action,
        false,
      ),
    };
    expect(
      unusedRiskGrants(model, without, usage([])).some(
        (item) =>
          item.moduleKey === first.moduleKey && item.action === first.action,
      ),
    ).toBe(false);
  });
});
