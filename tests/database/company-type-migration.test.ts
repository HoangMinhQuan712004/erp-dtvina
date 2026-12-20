import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The `user` table the earlier feature migrations look at.
  {
    packageName: '@nocobase/app-plugin-authentication',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authentication/dist/database/migrations',
    ),
  },
  {
    packageName: 'company-type-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

type Connection = Parameters<
  NonNullable<Parameters<typeof describeMigration>[1]['before']>
>[0]['connection'];

const stored = async (connection: Connection) =>
  connection.query.selectFrom('companyTypes').selectAll().execute<{
    id: string;
    industries: string;
    scale: string;
    regime: string;
    source: string;
    applied: string;
    appliedAt: unknown;
    version: number | string;
    employeesBand: string | null;
    revenueBand: string | null;
    selfBooked: unknown;
  }>();

/** An installation that declared its company: a chart of accounts and a fiscal year, as the setup leaves it. */
async function declare(
  connection: Connection,
  chart: string,
  disabled: string[],
): Promise<void> {
  const now = new Date();
  await connection.query
    .insertInto('accounts')
    .values({ id: 'acc-1', name: 'Tiền mặt', createdAt: now, updatedAt: now })
    .execute();
  await connection.query
    .insertInto('fiscalYears')
    .values({
      id: 'fy-1',
      name: '2026',
      yearStartDate: '2026-01-01',
      yearEndDate: '2026-12-31',
      createdAt: now,
      updatedAt: now,
    })
    .execute();
  await connection.query
    .updateTable('companies')
    .set({ chartOfAccounts: chart })
    .where('id', '=', 'main')
    .execute();
  await connection.query
    .deleteFrom('featureToggles')
    .where('id', '=', 'main')
    .execute();
  if (disabled.length)
    await connection.query
      .insertInto('featureToggles')
      .values({
        id: 'main',
        disabled: JSON.stringify(disabled),
        version: 1,
        updatedAt: now,
      })
      .execute();
}

// The two tables: their columns, the primary keys and the one unique index of the law's rows.
describeMigration('202612220300_company_types', {
  sources,
  up: async ({ expectCollection }) => {
    for (const field of [
      'industries',
      'primaryIndustry',
      'scale',
      'regime',
      'employeesBand',
      'revenueBand',
      'capitalOver3',
      'selfBooked',
      'incomeTaxBasis',
      'incomeTaxBasisFrom',
      'source',
      'applied',
      'appliedAt',
      'version',
      'updatedAt',
      'updatedById',
    ])
      await expectCollection('companyTypes').toHaveField(field);
    await expectCollection('companyTypes').toHaveField('industries', {
      nullable: false,
    });
    await expectCollection('companyTypes').toHaveField('selfBooked', {
      nullable: true,
    });
    for (const field of [
      'key',
      'effectiveFrom',
      'numericValue',
      'textValue',
      'unit',
      'sourceRef',
    ])
      await expectCollection('legalParameters').toHaveField(field);
    await expectCollection('legalParameters').toHaveIndex(
      ['key', 'effectiveFrom'],
      { unique: true },
    );
  },
  down: async ({ expectCollection }) => {
    await expectCollection('companyTypes').not.toExist();
    await expectCollection('legalParameters').not.toExist();
  },
});

// An installation that declared its company with the TT133 chart and has every part on: a trade company, books of TT133.
describeMigration('202612220310_company_type_inferred', {
  sources,
  before: async ({ connection }) => {
    await declare(connection, 'vn_tt133_2016', []);
  },
  up: async ({ connection }) => {
    const rows = await stored(connection);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'main',
      scale: 'company',
      regime: 'tt133',
      source: 'inferred',
      employeesBand: null,
      revenueBand: null,
    });
    expect(JSON.parse(rows[0]!.industries)).toEqual(['trade']);
    // Every part of the setup counts as done, so the three steps are never shown.
    expect(JSON.parse(rows[0]!.applied)).toEqual([
      'declare',
      'features',
      'masters',
      'choices',
      'location',
    ]);
    expect(rows[0]!.appliedAt).not.toBeNull();
    expect(rows[0]!.selfBooked).toBeNull();
    expect(Number(rows[0]!.version)).toBe(1);
  },
  down: async ({ connection }) => {
    // The inferred row goes; the table stays for the migration before this one.
    expect(await stored(connection)).toHaveLength(0);
  },
});

// A TT99 company that closed purchasing and stock and sells: services.
describeMigration('202612220310_company_type_inferred', {
  sources,
  before: async ({ connection }) => {
    await declare(connection, 'vn_tt99_2025', ['purchasing', 'stock']);
  },
  up: async ({ connection }) => {
    const rows = await stored(connection);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ regime: 'tt99', source: 'inferred' });
    expect(JSON.parse(rows[0]!.industries)).toEqual(['service']);
  },
  down: async ({ connection }) => {
    expect(await stored(connection)).toHaveLength(0);
  },
});

// A new installation has no chart and no fiscal year: nothing is written, the setup writes the row.
describeMigration('202612220310_company_type_inferred', {
  sources,
  up: async ({ connection }) => {
    expect(await stored(connection)).toHaveLength(0);
  },
  down: async ({ connection }) => {
    expect(await stored(connection)).toHaveLength(0);
  },
});

// The three columns the setup keeps its plan, its lease and its last failure in: they exist after `up` and are gone after `down`.
describeMigration('202612230400_company_type_setup_plan', {
  sources,
  up: async ({ connection }) => {
    const rows = await connection.query
      .selectFrom('companyTypes')
      .select(['plan', 'claimedUntil', 'failure'])
      .execute<{ plan: unknown; claimedUntil: unknown; failure: unknown }>();
    expect(rows).toEqual([]);
  },
  down: async ({ connection }) => {
    await expect(
      connection.query
        .selectFrom('companyTypes')
        .select(['plan'])
        .execute<{ plan: unknown }>(),
    ).rejects.toThrow();
  },
});
