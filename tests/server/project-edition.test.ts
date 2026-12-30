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
 * DT Vina (.agents/rules/project.md): the ceiling, the switches that start on, the pre-selected industry and the default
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
  'batchExpiry',
  'qualityInspection',
  'periodValuation',
  'purchaseReturns',
  'fullEntry',
  'dtvPapers',
];
const SWITCHED_ON = ['itemBarcodes', 'manufacturing', 'assetStock'];
const GROUPS = [
  'Phôi kim loại',
  'Dao cụ, tiêu hao',
  'Bao gói',
  'Linh kiện máy',
  'Công cụ dụng cụ',
  'Bán thành phẩm',
  'Thành phẩm',
];

it('the project data is real but the core suite sees a core installation', () => {
  expect(underTest).toBe(true);
  expect(activeCeiling()).toEqual([]);
  expect([...PROJECT_CEILING].sort()).toEqual([...CEILING].sort());
  expect([...PROJECT_SWITCHED_ON].sort()).toEqual([...SWITCHED_ON].sort());
  expect(PROJECT_ITEM_GROUPS).toEqual(GROUPS);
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
    'sales',
    'salesQuotes',
    'salesOrdering',
    'stock',
    'fixedAssets',
    'itemGroup',
    'itemBarcodes',
    'itemVariants',
    'manufacturing',
    'assetStock',
    // Bảo trì và sửa chữa: the machines of the workshop are looked after here.
    'assetMaintenance',
    'dtvGoods',
    'dtvCrm',
    'dtvQuality',
  ];
  for (const key of wanted) expect(closed.has(key as never)).toBe(false);
  expect(isPathClosed(closed, 'accounting/reports/trialBalance')).toBe(true);
  expect(isPathClosed(closed, 'sales/orders')).toBe(false);
  expect(isPathClosed(closed, 'stock/scan')).toBe(false);
});

it('the CRM closes with its key, and its papers with Bán hàng', () => {
  const paths = [
    'dtv/itemSpecs/x',
    'dtv/costing/suggest',
    'dtv/customers/x',
    'dtv/activities/x',
    'dtv/contracts/x',
    'dtv/overview',
  ];
  const open = closedBy(withRequirements(PROJECT_CEILING));
  expect(paths.filter((path) => isPathClosed(open, path))).toEqual([]);
  const closed = closedBy(withRequirements([...PROJECT_CEILING, 'dtvCrm']));
  expect(paths.filter((path) => !isPathClosed(closed, path))).toEqual([]);
  expect(isPathClosed(closed, 'dtv/goods/slipOf')).toBe(false);
  const types = FEATURES.find(({ key }) => key === 'dtvCrm')?.types ?? [];
  for (const key of ['dtvCrm', 'sales'] as const) {
    const off = closedBy(withRequirements([...PROJECT_CEILING, key]));
    expect(types.filter((type) => !off.types.has(type))).toEqual([]);
  }
});

it('the switches of the project start on, everything else that started off in the core still does', () => {
  for (const key of PROJECT_SWITCHED_ON)
    expect(FEATURES.find((feature) => feature.key === key)?.startsOff).toBe(
      true,
    );
  const startsOff = startsOffWithout(PROJECT_SWITCHED_ON);
  for (const key of PROJECT_SWITCHED_ON) expect(startsOff).not.toContain(key);
  expect(startsOff).toContain('itemVariants');
  // With no row at all, the new installation: only the ceiling and the keys still starting off are closed.
  const off = storedOff([], [], startsOff);
  for (const key of PROJECT_SWITCHED_ON) expect(off).not.toContain(key);
  const closed = withRequirements([...PROJECT_CEILING, ...off]);
  for (const key of PROJECT_SWITCHED_ON)
    expect(closed).not.toContain(key as never);
  // The core's own list is unchanged: all of them are still `startsOff` there.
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

test('the old migration of the repository this one was copied from still runs, once, and goes back', async ({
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
  const old = ['Khuôn', 'Sơn', 'Nhựa'];
  for (const name of old)
    expect(
      (await names('itemGroups')).filter((one) => one === name),
    ).toHaveLength(1);
  expect((await names('uoms')).filter((one) => one === 'Phuy')).toHaveLength(1);

  // Again: nothing is added twice.
  await migration.up(context);
  expect(
    (await names('itemGroups')).filter((one) => one === 'Sơn'),
  ).toHaveLength(1);
  expect((await names('uoms')).filter((one) => one === 'Phuy')).toHaveLength(1);

  // `down` goes back.
  await migration.down(context);
  for (const name of old) expect(await names('itemGroups')).not.toContain(name);
  expect(await names('uoms')).not.toContain('Phuy');
});

test('the default masters: the seven item groups, once, and no unit of its own', async ({
  connection,
}) => {
  const query = connection.query;
  const names = async (table: string): Promise<string[]> =>
    (
      (await query.selectFrom(table).select('name').execute()) as {
        name: string;
      }[]
    ).map((row) => row.name);

  await installCommonMasters(query);
  const units = await names('uoms');
  // "Bán thành phẩm" is among the core's own groups, so six of the seven are new.
  expect(await names('itemGroups')).toContain('Bán thành phẩm');
  expect(await installProjectMasters(query)).toEqual({
    itemGroups: 6,
    locations: 1,
  });
  for (const name of GROUPS)
    expect(
      (await names('itemGroups')).filter((one) => one === name),
    ).toHaveLength(1);
  // The core's units are enough: bộ, kg, lít (named "L") and thùng are there, and no drum is added.
  for (const name of ['Bộ', 'kg', 'L', 'Thùng']) expect(units).toContain(name);
  expect((await names('uoms')).sort()).toEqual([...units].sort());

  // Again: nothing is added twice.
  expect(await installProjectMasters(query)).toEqual({
    itemGroups: 0,
    locations: 0,
  });

  // The tree is numbered: the leaves sit inside the root.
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
});
