// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { DatabaseConnection, MigrationContext } from '@nocobase/db';

import migration from '../../database/main/migrations/202612151000_default_masters.js';
import shortUnits from '../../database/main/migrations/202612151815_default_units_short.js';
import dropUnused from '../../database/main/migrations/202612290500_drop_unused_fields.js';
import {
  BANKS,
  PROVINCES,
  UNIT_CONVERSIONS,
  UNIT_SOURCES,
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

/**
 * The two old default-master migrations write unit categories and common codes, which `202612290500_drop_unused_fields` later
 * took away: a test that runs them puts that schema back first, and drops it again afterwards.
 */
const schema = (connection: DatabaseConnection): MigrationContext =>
  ({
    builder: connection.builder,
    connection,
    query: connection.query,
  }) as unknown as MigrationContext;
const asItWas = async (connection: DatabaseConnection): Promise<void> => {
  await dropUnused.down!(schema(connection));
  // The unit categories the catalog seed of that time made: their names, not the fixed ids, keep the old migration from
  // giving 'Diện tích' and 'Điện tích' the same id.
  const now = new Date();
  for (const name of OLD_UOM_CATEGORIES)
    await connection.query
      .insertInto('uomCategories')
      .values({
        id: crypto.randomUUID(),
        code: name,
        name,
        active: true,
        searchText: `|${name}|`,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
};
const OLD_UOM_CATEGORIES = [
  'Dòng điện',
  'Diện tích',
  'Điện tích',
  'Chiều dài',
  'Áp suất',
  'Thể tích',
  'Năng lượng',
  'Công suất',
  'Khối lượng',
  'Nhiệt độ',
  'Mật độ',
  'Tần số và bước sóng',
  'Thời gian',
  'Lực',
  'Tốc độ',
  'Cảm ứng từ',
  'Nông nghiệp',
];
const asItIs = (connection: DatabaseConnection) =>
  dropUnused.up(schema(connection));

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
  await asItWas(connection);
  // Not declared yet: the migration (run at install) added nothing.
  expect(await count('uoms')).toBe(0);
  await migration.up(context);
  expect(await count('uoms')).toBe(0);

  expect((await load(admin, 'vn_tt99_2025')).status).toBe(200);
  // The chart load made the modes' accounts for the modes that exist: none yet.
  await migration.up(context);
  // That migration ran with the list of its day: 250 units (the short list is `202612151815_default_units_short`).
  expect(await count('uoms')).toBe(250);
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
  await asItIs(connection);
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
  await asItWas(connection);
  await migration.down({ query } as unknown as MigrationContext);
  await asItIs(connection);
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

test('the default units are the short list, named by their standard symbol', () => {
  expect(UNITS).toHaveLength(55);
  const names = UNITS.map((unit) => unit[0]);
  expect(new Set(names).size).toBe(names.length);
  for (const symbol of ['cm', 'mm', 'km', 'm²', 'm³', 'kg', 'g', 'mg', 'tấn', 'L', 'mL', 'kW • h', 'ha', 'giờ'])
    expect(names).toContain(symbol);
  for (const gone of ['Xentimét', 'Yard', 'Versta', 'Torr', 'Tấn-lực (Anh)', 'Diện tích', 'Kg'])
    expect(names).not.toContain(gone);
  // A measure shows its symbol; the full name is only searchable.
  const cm = UNITS.find((unit) => unit[0] === 'cm')!;
  expect(cm[3]).toContain('xentimét');
  // A measure has a legal source and can be cut; a counting unit (and "Công") has no source.
  for (const unit of UNITS) {
    if (unit[2] === 1) expect(unit[0] in UNIT_SOURCES).toBe(false);
    else if (unit[0] !== 'Công') expect(UNIT_SOURCES[unit[0]]).toBeTruthy();
  }
  // The factors name only units of the list, each in one group of the table.
  const groupOf = new Map<string, string>();
  for (const [group, from, to, factor] of UNIT_CONVERSIONS) {
    for (const name of [from, to]) {
      expect(names).toContain(name);
      expect(groupOf.get(name) ?? group).toBe(group);
      groupOf.set(name, group);
    }
    expect(factor).toBeGreaterThan(0);
  }
});

test('the short units migration renames, deletes what nothing uses, spares edited and used rows, and goes back', async ({
  testApp,
  connection,
}) => {
  const query = connection.query;
  const context = { query } as unknown as MigrationContext;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await load(admin, 'vn_tt99_2025')).status).toBe(200);
  await asItWas(connection);
  const units = async (): Promise<
    { id: string; name: string; code: string; symbol: string | null; searchText: string }[]
  > =>
    (await query
      .selectFrom('uoms')
      .select(['id', 'name', 'code', 'symbol', 'searchText'])
      .execute()) as never;
  const byName = async (name: string) =>
    (await units()).find((row) => row.name === name);

  // The state the old migration left: its 250 units (the declare may have made the short list first).
  await query.deleteFrom('uoms').where('id', 'like', 'default-uom-%').execute();
  await migration.up(context);
  const old = await units();
  expect(old.filter((row) => row.id.startsWith('default-uom-'))).toHaveLength(250);
  expect(await byName('Xentimét')).toBeDefined();
  expect(await byName('Yard')).toBeDefined();

  // A person's rows: a unit of their own, an edited default unit, a default unit something uses, an edited rename target.
  const stamp = new Date();
  await query
    .insertInto('uoms')
    .values({
      id: 'mine-uom',
      code: 'Thước',
      active: true,
      name: 'Thước',
      searchText: '|thuoc|',
      createdAt: stamp,
      updatedAt: stamp,
      wholeNumber: false,
    })
    .execute();
  await query.updateTable('uoms').set({ name: 'Torr riêng' }).where('name', '=', 'Torr').execute();
  await query.updateTable('stockSettings').set({ stockUom: 'default-uom-versta' }).where('id', '=', 'main').execute();
  await query.updateTable('uoms').set({ name: 'Cm của tôi' }).where('name', '=', 'Xentimét').execute();
  const metreId = (await byName('Mét'))!.id;

  await shortUnits.up(context);
  const after = await units();
  const names = after.map((row) => row.name);
  // Dropped and unused: gone, with the unit "Diện tích" the old load made by mistake.
  for (const gone of ['Yard', 'Diện tích', 'Pound', 'Tấn-lực (Anh)', 'Đơn vị'])
    expect(names).not.toContain(gone);
  // Dropped but edited, used, or a person's: kept as they are.
  expect(names).toContain('Torr riêng');
  expect(names).toContain('Versta');
  expect(names).toContain('Cm của tôi');
  expect(names).toContain('Thước');
  // Renamed in place, same id, with the symbol and the search text of the new list.
  const metre = after.find((row) => row.id === metreId)!;
  expect(metre.name).toBe('m');
  expect(metre.code).toBe('m');
  expect(metre.symbol).toBe('m');
  expect((await byName('kg'))!.id).toBe('default-uom-kg');
  expect((await byName('m²'))!.searchText).toContain('|met vuong');
  expect((await byName('m³'))!.id).not.toBe(metreId);
  // The edited row was not renamed, so "cm" is made as a new unit; the others of the list are there.
  expect((await byName('cm'))!.id).not.toBe((await byName('Cm của tôi'))!.id);
  expect((await byName('cm'))!.searchText).toContain('xentimet');
  for (const unit of UNITS) expect(names).toContain(unit[0]);
  expect(after.filter((row) => row.id.startsWith('default-uom-'))).toHaveLength(55 + 3);
  expect((await byName('tạ'))!.id).toBe('default-uom-ta');

  // A second run changes nothing.
  await shortUnits.up(context);
  expect(await units()).toHaveLength(after.length);

  // Back: the old names and rows return, the units it added go, the person's rows stay.
  await shortUnits.down(context);
  const back = await units();
  const backNames = back.map((row) => row.name);
  expect(back.filter((row) => row.id.startsWith('default-uom-'))).toHaveLength(250);
  for (const name of ['Mét', 'Kg', 'Mét vuông', 'Kilôoát giờ', 'Yard', 'Diện tích', 'Tấn-lực (Anh)'])
    expect(backNames).toContain(name);
  for (const name of ['m', 'kg', 'yến', 'Túi', 'cm'])
    expect(backNames).not.toContain(name);
  expect(backNames).toContain('Thước');
  expect(backNames).toContain('Torr riêng');
  expect((await byName('Mét'))!.symbol).toBeNull();
  expect((await byName('Kg'))!.searchText).toBe('|kg|kg|||');
  await query.updateTable('stockSettings').set({ stockUom: null }).where('id', '=', 'main').execute();
  await asItIs(connection);
});
