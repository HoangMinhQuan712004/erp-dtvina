// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect, it } from 'vitest';

import dropUnused from '../../database/main/migrations/202612290500_drop_unused_fields.js';
import migration from '../../database/main/migrations/202612310100_qt_mold_default_masters.js';
import { installCommonMasters } from '../../server/catalogs/default-masters/install.js';
import {
  closedBy,
  isPathClosed,
  storedOff,
  withRequirements,
} from '../../server/features/closed.js';
import {
  FEATURE_KEYS,
  FEATURES,
  startsOffWithout,
} from '../../server/features/manifest.js';
import {
  PROJECT_CEILING,
  PROJECT_INDUSTRIES,
  PROJECT_ITEM_GROUPS,
  PROJECT_SWITCHED_ON,
  activeCeiling,
  underTest,
} from '../../server/features/project.js';
import { installProjectMasters } from '../../server/project/masters.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * erp-qt-mold (.agents/rules/project.md): the ceiling, the switches that start on, the pre-selected industry and the default
 * masters. The core's own tests run with this project's data switched off (`underTest`); these read the data directly.
 */
const CEILING = [
  'accounting',
  'salesPos',
  'salesTaxLocations',
  'foreignCurrency',
  'quotations',
  'landedCosts',
  'buyingLists',
  'serialNumbers',
  'traceability',
  'qualityInspection',
  'periodValuation',
  'assetMaintenance',
  'fullEntry',
];

it('the project data is real but the core suite sees a core installation', () => {
  expect(underTest).toBe(true);
  expect(activeCeiling()).toEqual([]);
  expect([...PROJECT_CEILING].sort()).toEqual([...CEILING].sort());
  for (const key of [...PROJECT_CEILING, ...PROJECT_SWITCHED_ON])
    expect(FEATURE_KEYS).toContain(key);
  expect(PROJECT_INDUSTRIES).toEqual(['manufacturing']);
});

it('the ceiling closes the keys of the ceiling and nothing the five subsystems need', () => {
  const closed = closedBy(withRequirements(PROJECT_CEILING));
  for (const key of CEILING) expect(closed.has(key as never)).toBe(true);
  // Nothing else goes with them: every other key is still open (a key that needed one of these would show here).
  const wanted = [
    'purchasing',
    'purchaseOrdering',
    'materialRequests',
    'purchaseReturns',
    'sales',
    'salesQuotes',
    'salesOrdering',
    'stock',
    'fixedAssets',
    'itemGroup',
    'itemBarcodes',
    'itemVariants',
    'batchExpiry',
    'manufacturing',
    'assetStock',
  ];
  for (const key of wanted) expect(closed.has(key as never)).toBe(false);
  expect(isPathClosed(closed, 'accounting/reports/trialBalance')).toBe(true);
  expect(isPathClosed(closed, 'sales/orders')).toBe(false);
  expect(isPathClosed(closed, 'stock/scan')).toBe(false);
});

it('the three switches and Sản xuất start on, everything else that started off in the core still does', () => {
  for (const key of [
    'itemBarcodes',
    'itemVariants',
    'batchExpiry',
    'manufacturing',
    'assetStock',
  ])
    expect(PROJECT_SWITCHED_ON).toContain(key);
  for (const key of PROJECT_SWITCHED_ON)
    expect(FEATURES.find((feature) => feature.key === key)?.startsOff).toBe(
      true,
    );
  const startsOff = startsOffWithout(PROJECT_SWITCHED_ON);
  for (const key of PROJECT_SWITCHED_ON) expect(startsOff).not.toContain(key);
  // With no row at all, the new installation: only the ceiling and the keys still starting off are closed.
  const off = storedOff([], [], startsOff);
  for (const key of PROJECT_SWITCHED_ON) expect(off).not.toContain(key);
  const closed = withRequirements([...PROJECT_CEILING, ...off]);
  for (const key of PROJECT_SWITCHED_ON)
    expect(closed).not.toContain(key as never);
  // The core's own list is unchanged: all four are still `startsOff` there.
  expect(startsOffWithout([])).toEqual(
    expect.arrayContaining(PROJECT_SWITCHED_ON as never),
  );
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // What this project's default configuration carries (`config/features.ts`), set by hand here.
    features: { disabled: [...PROJECT_CEILING], accountingRegime: 'TT133' },
  },
});

test('an administrator cannot switch a key of the ceiling back on', async ({
  app,
}) => {
  const service = app.container.resolve(featuresServiceToken);
  const closed = await service.closed();
  for (const key of CEILING) expect(closed.has(key as never)).toBe(true);
  const view = await service.settings();
  for (const key of CEILING) {
    const item = view.items.find((one) => one.key === key);
    // A key only a project's ceiling closes (`fullEntry`) is not offered to the administrator at all.
    if (FEATURES.find((one) => one.key === key)?.projectOnly) {
      expect(item).toBeUndefined();
      continue;
    }
    expect(item?.enabled).toBe(false);
    expect(item?.lockedByCeiling).toBe(true);
  }
  // Saving with every key off but the ceiling's own left out does not open them.
  await service.save('admin-test', {
    version: view.version,
    disabled: [],
  });
  const after = await service.closed();
  for (const key of CEILING) expect(after.has(key as never)).toBe(true);
});

test('the default masters: groups and the drum, once, beside the core units', async ({
  connection,
}) => {
  const query = connection.query;
  const context = { query } as unknown as MigrationContext;
  const names = async (table: string): Promise<string[]> =>
    (
      (await query.selectFrom(table).select('name').execute()) as {
        name: string;
      }[]
    ).map((row) => row.name);

  // Company not declared: the migration makes nothing.
  await migration.up(context);
  expect(await names('uoms')).toEqual([]);
  expect(await names('itemGroups')).not.toContain('Khuôn');

  await installCommonMasters(query);
  const units = await names('uoms');
  // The units the project needs: four of five are the core's own (lít is "L"), so only "Phuy" is new.
  for (const name of ['Bộ', 'kg', 'L', 'Thùng']) expect(units).toContain(name);
  expect(units).not.toContain('Phuy');
  expect(await names('itemGroups')).not.toContain('Khuôn');

  // Declared company: the migration adds the groups and the drum, once.
  // (The chart-loading route is closed here: accounting is in this project's ceiling. The migration reads the company's row.)
  const company = await query
    .selectFrom('companies')
    .select('id')
    .where('id', '=', 'main')
    .execute();
  expect(company).toHaveLength(1);
  await query
    .updateTable('companies')
    .set({ chartOfAccounts: 'vn_tt99_2025' })
    .where('id', '=', 'main')
    .execute();
  // This migration ran while a unit still had a category and a common code (`202612290500_drop_unused_fields` took them away).
  await dropUnused.down!({
    builder: connection.builder,
    connection,
    query,
  } as unknown as MigrationContext);
  await migration.up(context);
  for (const name of PROJECT_ITEM_GROUPS)
    expect(
      (await names('itemGroups')).filter((one) => one === name),
    ).toHaveLength(1);
  expect((await names('uoms')).filter((one) => one === 'Phuy')).toHaveLength(1);

  // Again, through the migration and through the function a new installation uses: nothing is added twice.
  await migration.up(context);
  expect(await installProjectMasters(query)).toEqual({
    itemGroups: 0,
    uoms: 0,
  });
  expect(
    (await names('itemGroups')).filter((one) => one === 'Sơn'),
  ).toHaveLength(1);
  expect((await names('uoms')).filter((one) => one === 'Phuy')).toHaveLength(1);

  // The tree is numbered: the three leaves sit inside the root.
  const rows = (await query
    .selectFrom('itemGroups')
    .select(['name', 'lft', 'rgt', 'isGroup'])
    .execute()) as {
    name: string;
    lft: number;
    rgt: number;
    isGroup: boolean;
  }[];
  const root = rows.find((row) => row.name === 'Tất cả nhóm hàng')!;
  expect(root.isGroup).toBe(true);
  for (const name of PROJECT_ITEM_GROUPS) {
    const leaf = rows.find((row) => row.name === name)!;
    expect(leaf.isGroup).toBe(false);
    expect(leaf.lft).toBeGreaterThan(root.lft);
    expect(leaf.rgt).toBeLessThan(root.rgt);
    expect(Number(leaf.lft)).toBeLessThan(1_000_000);
  }

  // `down` goes back; the function a new installation uses then makes them again.
  await migration.down(context);
  expect(await names('itemGroups')).not.toContain('Khuôn');
  expect(await names('uoms')).not.toContain('Phuy');
  expect(await installProjectMasters(query)).toEqual({
    itemGroups: 3,
    uoms: 1,
  });
});
