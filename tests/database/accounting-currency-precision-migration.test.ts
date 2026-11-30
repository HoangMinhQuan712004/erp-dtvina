import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-currency-precision-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const formatOf = async (
  connection: {
    query: {
      selectFrom: (table: string) => {
        select: (columns: string[]) => {
          where: (
            column: string,
            op: string,
            value: string,
          ) => {
            executeTakeFirst: <T>() => Promise<T | undefined>;
          };
        };
      };
    };
  },
  code: string,
) =>
  (
    await connection.query
      .selectFrom('currencies')
      .select(['numberFormat'])
      .where('name', '=', code)
      .executeTakeFirst<{ numberFormat: string | null }>()
  )?.numberFormat;

// A currency's own digits go: the digits come from its number format (frappe get_precision_from_currency_format). A row keeps what the
// books rounded to: VND (0) takes `#.###`, USD (2) keeps no format (the system's two), a row of 3 takes `#,###.###`.
describeMigration('202611302810_accounting_currency_precision_removed', {
  sources,
  before: async ({ connection }) => {
    const now = new Date();
    await connection.query
      .insertInto('currencies')
      .values({
        id: 'cp-three',
        code: 'cp-three',
        name: 'KWD',
        active: false,
        searchText: '||kwd|',
        createdAt: now,
        updatedAt: now,
        precision: 3,
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('currencies').not.toHaveField('precision');
    expect(await formatOf(connection, 'VND')).toBe('dot0');
    expect(await formatOf(connection, 'JPY')).toBe('dot0');
    expect(await formatOf(connection, 'USD')).toBeNull();
    expect(await formatOf(connection, 'KWD')).toBe('commaDot3');
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('currencies').toHaveField('precision');
    const digits = async (code: string) =>
      Number(
        (
          await connection.query
            .selectFrom('currencies')
            .select(['precision'])
            .where('name', '=', code)
            .executeTakeFirst<{ precision: unknown }>()
        )?.precision,
      );
    expect(await digits('VND')).toBe(0);
    expect(await digits('USD')).toBe(2);
    expect(await digits('KWD')).toBe(3);
  },
});
