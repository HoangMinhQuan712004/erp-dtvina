import path from 'node:path';
import type { MigrationSource, QueryAdapter } from '@nocobase/db';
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
    packageName: 'dimension-stamp-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const dimension = (id: string, documentType: string) => ({
  id,
  name: `Chiều ${id}`,
  fieldname: `dim${id}`,
  documentType,
  active: true,
  createdAt: now,
  updatedAt: now,
});

async function version(query: QueryAdapter): Promise<number> {
  const row = await query
    .selectFrom('erpCacheStamps')
    .select('version')
    .where('key', '=', 'dimensions')
    .executeTakeFirst<{ version: unknown }>();
  return Number(row?.version);
}

// The stamp every process compares before it syncs the accounting dimensions (`server/accounting/dimension-schema.ts`): a counter the
// dimension table's triggers raise in the transaction that writes a dimension. `describeMigration` runs up, down and up again.
describeMigration('202612141100_dimension_stamp', {
  sources,
  up: async ({ connection }) => {
    const query = connection.query;
    const start = await version(query);
    expect(start).toBeGreaterThanOrEqual(0);
    await query
      .insertInto('accountingDimensions')
      .values(dimension('a', 'uom'))
      .execute();
    expect(await version(query)).toBe(start + 1);
    // The name, the switch and the fieldname are what a process shows; each raises it.
    await query
      .updateTable('accountingDimensions')
      .set({ name: 'Đổi tên' })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 2);
    await query
      .updateTable('accountingDimensions')
      .set({ active: false })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 3);
    // A column no process reads for this leaves it alone.
    await query
      .updateTable('accountingDimensions')
      .set({ searchText: 'x', updatedAt: new Date() })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 3);
    await query
      .deleteFrom('accountingDimensions')
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 4);
    // A rolled-back write leaves it as it was.
    await expect(
      connection.transaction(async (tx) => {
        await tx.query
          .insertInto('accountingDimensions')
          .values(dimension('gone', 'warehouse'))
          .execute();
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(await version(query)).toBe(start + 4);
    // PostgreSQL raises it once for the rows of one transaction (SQLite's row triggers raise it per row).
    await connection.transaction(async (tx) => {
      await tx.query
        .insertInto('accountingDimensions')
        .values([dimension('b', 'brand'), dimension('c', 'itemGroup')])
        .execute();
    });
    expect(await version(query)).toBe(
      connection.dialect === 'postgres' ? start + 5 : start + 6,
    );
    await query
      .deleteFrom('accountingDimensions')
      .where('id', 'in', ['b', 'c'])
      .execute();
  },
  down: async ({ connection }) => {
    // No trigger is left behind, and the row is gone.
    const row = await connection.query
      .selectFrom('erpCacheStamps')
      .select('version')
      .where('key', '=', 'dimensions')
      .executeTakeFirst<{ version: unknown }>();
    expect(row).toBeUndefined();
    await connection.query
      .insertInto('accountingDimensions')
      .values(dimension('after', 'uom'))
      .execute();
    await connection.query
      .deleteFrom('accountingDimensions')
      .where('id', '=', 'after')
      .execute();
  },
});
