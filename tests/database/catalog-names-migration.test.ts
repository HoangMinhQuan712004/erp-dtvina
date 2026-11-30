import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'catalog-names-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const now = (offset: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, offset));
const base = (id: string, name: string, seconds: number) => ({
  id,
  code: `OLD-${id}`,
  name,
  searchText: `|old-${id}|${name.toLowerCase()}|`,
  createdAt: now(seconds),
  updatedAt: now(seconds),
});

type Connection = Parameters<
  NonNullable<Parameters<typeof describeMigration>[1]['before']>
>[0]['connection'];
const read = async (connection: Connection, table: string, id: string) =>
  await connection.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();

// G18 and G45: a catalog ERPNext names by a field takes its name as the code, and a repeat is renamed. G46 comes with it in the
// next test, which turns a tax rule that was off back on.
describeMigration('202611302910_catalog_names_as_codes', {
  sources,
  before: async ({ connection }) => {
    // Three warehouses of one name (the audit made them), the older keeps it.
    for (const [id, seconds] of [['nm-wh1', 1], ['nm-wh2', 2], ['nm-wh3', 3]] as const)
      await connection.query
        .insertInto('warehouses')
        .values({ ...base(id, '[e2e] kho', seconds) })
        .execute();
    await connection.query
      .insertInto('uoms')
      .values({ ...base('nm-uom', 'Thùng', 1) })
      .execute();
    // A customer repeated takes ERPNext's ` - 1`.
    for (const [id, seconds] of [['nm-c1', 1], ['nm-c2', 2]] as const)
      await connection.query
        .insertInto('customers')
        .values({ ...base(id, 'Khách A', seconds), customerType: 'company' })
        .execute();
    // An account is `number - name`, the name alone with no number.
    await connection.query
      .insertInto('accounts')
      .values({ ...base('nm-a1', 'Tiền mặt', 1), accountNumber: '111' })
      .execute();
    await connection.query
      .insertInto('accounts')
      .values({ ...base('nm-a2', 'Khác', 2) })
      .execute();
    // An item keeps its typed code.
    await connection.query
      .insertInto('items')
      .values({
        ...base('nm-i1', 'Bút', 1),
        code: 'BUT-01',
        itemGroup: 'x',
        uom: 'x',
        itemType: 'goods',
      })
      .execute();
  },
  up: async ({ connection }) => {
    expect((await read(connection, 'warehouses', 'nm-wh1'))?.code).toBe('[e2e] kho');
    const second = await read(connection, 'warehouses', 'nm-wh2');
    expect(second?.code).toBe('[e2e] kho (2)');
    expect(second?.name).toBe('[e2e] kho (2)');
    expect((await read(connection, 'warehouses', 'nm-wh3'))?.code).toBe('[e2e] kho (3)');
    const unit = await read(connection, 'uoms', 'nm-uom');
    expect(unit?.code).toBe('Thùng');
    expect(String(unit?.searchText).startsWith('|thung|')).toBe(true);
    expect((await read(connection, 'customers', 'nm-c1'))?.code).toBe('Khách A');
    const customer = await read(connection, 'customers', 'nm-c2');
    expect(customer?.code).toBe('Khách A - 1');
    expect(customer?.name).toBe('Khách A - 1');
    expect((await read(connection, 'accounts', 'nm-a1'))?.code).toBe('111 - Tiền mặt');
    expect((await read(connection, 'accounts', 'nm-a2'))?.code).toBe('Khác');
    expect((await read(connection, 'items', 'nm-i1'))?.code).toBe('BUT-01');
  },
  // The series numbers cannot be derived again: down leaves the codes.
  down: async ({ connection }) => {
    expect((await read(connection, 'warehouses', 'nm-wh1'))?.code).toBe('[e2e] kho');
  },
});

describeMigration('202611302920_catalog_disable_flag_removed', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('paymentTerms')
      .values({ ...base('df-t1', 'Net 30', 1), active: false })
      .execute();
    await connection.query
      .insertInto('uoms')
      .values({ ...base('df-u1', 'Off', 1), active: false })
      .execute();
  },
  up: async ({ connection }) => {
    // Payment Term has no box in ERPNext: back on. Unit has `enabled`: left off.
    expect(Boolean((await read(connection, 'paymentTerms', 'df-t1'))?.active)).toBe(true);
    expect(Boolean((await read(connection, 'uoms', 'df-u1'))?.active)).toBe(false);
  },
  down: async ({ connection }) => {
    expect(Boolean((await read(connection, 'paymentTerms', 'df-t1'))?.active)).toBe(true);
  },
});
