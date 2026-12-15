// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { MigrationContext } from '@nocobase/db';

import migration from '../../database/main/migrations/202612151000_default_masters.js';
import {
  BANKS,
  PROVINCES,
  UNITS,
} from '../../server/catalogs/default-masters/data.js';
import {
  installCommonMasters,
  installCompanyMasters,
} from '../../server/catalogs/default-masters/install.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Default masters (docs/design/du-lieu-mac-dinh.md): the migration for a declared company and its `down`, a second run adding
 * nothing, a row a person edited left alone, the modes of payment following the chart, and the chart's masters file.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const load = (admin: Awaited<ReturnType<typeof signIn>>, template: string) =>
  admin.fetch('/accounting/charts/load', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    body: JSON.stringify({ template }),
  });

test('the migration fills a declared company, adds nothing twice, spares edited rows and goes back', async ({
  testApp,
  connection,
}) => {
  const query = connection.query;
  const context = { query } as unknown as MigrationContext;
  const count = async (table: string): Promise<number> =>
    (await query.selectFrom(table).select('id').execute()).length;
  const defaults = async (table: string): Promise<number> =>
    (
      (await query.selectFrom(table).select('id').execute()) as { id: string }[]
    ).filter((row) => row.id.startsWith('default-')).length;

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // Not declared yet: the migration (run at install) added nothing.
  expect(await count('uoms')).toBe(0);
  await migration.up(context);
  expect(await count('uoms')).toBe(0);

  expect((await load(admin, 'vn_tt99_2025')).status).toBe(200);
  // The chart load made the modes' accounts for the modes that exist: none yet.
  await migration.up(context);
  expect(await count('uoms')).toBe(UNITS.length);
  expect(await count('banks')).toBe(BANKS.length);
  expect(await count('orgUnits')).toBe(12);
  expect(await count('paymentTerms')).toBe(5);
  expect(await count('paymentTermsTemplates')).toBe(5);
  expect(await count('priceLists')).toBe(2);
  expect(await count('modeOfPayments')).toBe(4);

  const territories = (await query
    .selectFrom('territories')
    .select(['id', 'name', 'parentTerritory', 'lft', 'rgt'])
    .execute()) as {
    id: string;
    name: string;
    parentTerritory: string | null;
    lft: number;
    rgt: number;
  }[];
  const vietnam = territories.find((row) => row.name === 'Việt Nam')!;
  expect(
    territories.filter((row) => row.parentTerritory === vietnam.id),
  ).toHaveLength(PROVINCES.length);
  expect(PROVINCES).toHaveLength(34);
  // A valid nested set: the numbers 1..2n each used once, a child inside its parent.
  const numbers = territories
    .flatMap((row) => [row.lft, row.rgt])
    .sort((a, b) => a - b);
  expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  for (const row of territories.filter((item) => item.parentTerritory)) {
    const parent = territories.find((item) => item.id === row.parentTerritory)!;
    expect(row.lft).toBeGreaterThan(parent.lft);
    expect(row.rgt).toBeLessThan(parent.rgt);
  }

  // A unit has its category; the mode of payment of cash is Cash.
  const metre = (await query
    .selectFrom('uoms')
    .select(['category', 'symbol'])
    .where('name', '=', 'Mét')
    .executeTakeFirst()) as { category: string | null; symbol: string | null };
  expect(metre.category).not.toBeNull();
  const cash = (await query
    .selectFrom('modeOfPayments')
    .select(['id', 'modeType'])
    .where('name', '=', 'Tiền mặt')
    .executeTakeFirst()) as { id: string; modeType: string };
  expect(cash.modeType).toBe('cash');

  // Running it again adds nothing.
  const before = {
    uoms: await count('uoms'),
    groups: await count('itemGroups'),
    territories: await count('territories'),
    units: await count('orgUnits'),
  };
  await migration.up(context);
  expect(await count('uoms')).toBe(before.uoms);
  expect(await count('itemGroups')).toBe(before.groups);
  expect(await count('territories')).toBe(before.territories);
  expect(await count('orgUnits')).toBe(before.units);

  // A person's edit survives a second run: a renamed row is not made again under its old name, an edited row keeps its values.
  await query
    .updateTable('uoms')
    .set({ symbol: 'METRE', active: false })
    .where('name', '=', 'Mét')
    .execute();
  await query
    .updateTable('banks')
    .set({ name: 'Vietcombank riêng', code: 'Vietcombank riêng' })
    .where('name', '=', 'Vietcombank')
    .execute();
  await migration.up(context);
  const edited = (await query
    .selectFrom('uoms')
    .select(['symbol', 'active'])
    .where('name', '=', 'Mét')
    .executeTakeFirst()) as { symbol: string; active: unknown };
  expect(edited.symbol).toBe('METRE');
  expect(Boolean(edited.active)).toBe(false);

  // A row something refers to survives `down`; the others go. "Cá nhân" gets a child of a person's.
  const personal = (await query
    .selectFrom('customerGroups')
    .select('id')
    .where('name', '=', 'Cá nhân')
    .executeTakeFirst()) as { id: string };
  await query
    .insertInto('customerGroups')
    .values({
      id: 'mine-1',
      code: 'Nhóm của tôi',
      active: true,
      name: 'Nhóm của tôi',
      searchText: '|nhom cua toi|',
      createdAt: new Date(),
      updatedAt: new Date(),
      isGroup: false,
      parentCustomerGroup: personal.id,
      oldParent: personal.id,
      lft: 1_000_000,
      rgt: 1_000_001,
    })
    .execute();
  await migration.down(context);
  expect(await defaults('uoms')).toBe(0);
  expect(await defaults('territories')).toBe(0);
  expect(await defaults('banks')).toBe(0);
  expect(await defaults('itemGroups')).toBe(0);
  expect(await count('orgUnits')).toBe(0);
  const kept = (await query
    .selectFrom('customerGroups')
    .select('name')
    .execute()) as { name: string }[];
  expect(kept.map((row) => row.name)).toContain('Cá nhân');
  expect(kept.map((row) => row.name)).toContain('Nhóm của tôi');
  expect(kept.map((row) => row.name)).not.toContain('Thương mại');
  // Rows keep their fixed id when a person edits them, so `down` removes an edited row of the migration too.
  expect(await count('uoms')).toBe(0);
});

test('the modes of payment follow the chart: 111 and 112 under Thông tư 99, 1111 and 1121 under Thông tư 133, again after a switch', async ({
  testApp,
  connection,
}) => {
  const query = connection.query;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await installCompanyMasters(query);
  const accountOf = async (mode: string): Promise<string | null> => {
    const row = (await query
      .selectFrom('modeOfPayments')
      .select('id')
      .where('name', '=', mode)
      .executeTakeFirst()) as { id: string };
    const line = (await query
      .selectFrom('modeOfPaymentAccounts')
      .select('defaultAccount')
      .where('documentId', '=', row.id)
      .executeTakeFirst()) as { defaultAccount: string } | undefined;
    if (!line) return null;
    const account = (await query
      .selectFrom('accounts')
      .select('accountNumber')
      .where('id', '=', line.defaultAccount)
      .executeTakeFirst()) as { accountNumber: string } | undefined;
    return account?.accountNumber ?? null;
  };
  expect((await load(admin, 'vn_tt99_2025')).status).toBe(200);
  expect(await accountOf('Tiền mặt')).toBe('111');
  expect(await accountOf('Thẻ tín dụng')).toBe('112');
  expect(await accountOf('Chuyển khoản')).toBe('112');
  expect(await accountOf('Hối phiếu ngân hàng')).toBe('112');
  expect((await load(admin, 'vn_tt133_2016')).status).toBe(200);
  expect(await accountOf('Tiền mặt')).toBe('1111');
  expect(await accountOf('Thẻ tín dụng')).toBe('1121');
  expect(await accountOf('Chuyển khoản')).toBe('1121');
  expect(await accountOf('Hối phiếu ngân hàng')).toBe('1121');
});

test('the installers add only what is missing, and a second call adds nothing', async ({
  connection,
}) => {
  const query = connection.query;
  // The earlier tests of this file share the database: take back what they made.
  await migration.down({ query } as unknown as MigrationContext);
  const first = await installCommonMasters(query);
  expect(first.uoms).toBe(UNITS.length);
  expect(first.provinces).toBe(34);
  expect(first.banks).toBe(BANKS.length);
  const company = await installCompanyMasters(query);
  expect(company.departments).toBe(12);
  expect(company.warehouses).toBe(4);
  const second = await installCommonMasters(query);
  expect(Object.values(second).every((value) => value === 0)).toBe(true);
  const secondCompany = await installCompanyMasters(query);
  expect(Object.values(secondCompany).every((value) => value === 0)).toBe(true);
});
