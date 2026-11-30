import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; the first migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-data1-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const run = (id: string, report: string) => ({
  id,
  report,
  parameters: JSON.stringify({}),
  status: 'done',
  progress: 100,
  resultHash: 'abc',
  locked: true,
  manual: JSON.stringify({ '22': 5 }),
  createdAt: now,
});
const grants = (actions: string[], extra = true) =>
  JSON.stringify([
    {
      resource: { type: 'settings', id: 'accounting.reports' },
      actions: actions.map((action) => ({ action })),
    },
    ...(extra
      ? [
          {
            resource: { type: 'settings', id: 'accounting.other' },
            actions: [{ action: 'finalizeTaxReturn' }],
          },
        ]
      : []),
  ]);
const setRow = (key: string, value: string) => ({
  id: key,
  key,
  title: key,
  grants: value,
  createdAt: now,
  updatedAt: now,
});

// data-1: the filed VAT returns and the right to file them go; the run table keeps only what a Prepared Report has; the gross and net
// template goes.
describeMigration('202611302610_accounting_vat_return_unfiled', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('accountingReportRuns')
      .values([run('d1-vat', 'vatReturn'), run('d1-b01', 'balanceSheet')])
      .execute();
    await connection.query
      .insertInto('authorizationPermissionSets')
      .values([
        setRow('d1-both', grants(['view', 'finalizeTaxReturn'])),
        setRow('d1-only', grants(['finalizeTaxReturn'], false)),
        setRow('d1-none', grants(['view'], false)),
      ])
      .execute();
  },
  up: async ({ connection }) => {
    const runs = await connection.query
      .selectFrom('accountingReportRuns')
      .select(['id'])
      .execute<{ id: string }>();
    expect(runs.map((item) => item.id)).toEqual(['d1-b01']);
    const read = async (key: string) => {
      const row = await connection.query
        .selectFrom('authorizationPermissionSets')
        .select(['grants'])
        .where('key', '=', key)
        .executeTakeFirst<{ grants: unknown }>();
      let value: unknown = row?.grants;
      while (typeof value === 'string') value = JSON.parse(value);
      return value as {
        resource: { id: string };
        actions: { action: string }[];
      }[];
    };
    const both = await read('d1-both');
    expect(both[0]?.actions).toEqual([{ action: 'view' }]);
    // Another item that happens to hold the same action name is not touched.
    expect(both[1]?.actions).toEqual([{ action: 'finalizeTaxReturn' }]);
    expect(await read('d1-only')).toEqual([]);
    expect((await read('d1-none'))[0]?.actions).toEqual([{ action: 'view' }]);
  },
  down: async () => {
    // Nothing to restore: the migration says so; the data was test data.
  },
});

describeMigration('202611302620_accounting_prepared_report_runs', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('accountingReportRuns')
      .values(run('d1-keep', 'balanceSheet'))
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const field of ['resultHash', 'locked', 'manual'])
      await expectCollection('accountingReportRuns').not.toHaveField(field);
    for (const field of ['report', 'status', 'resultFile', 'rowCount', 'error'])
      await expectCollection('accountingReportRuns').toHaveField(field);
    const rows = await connection.query
      .selectFrom('accountingReportRuns')
      .select(['id', 'report', 'status'])
      .execute<Record<string, unknown>>();
    expect(rows).toEqual([
      { id: 'd1-keep', report: 'balanceSheet', status: 'done' },
    ]);
  },
  down: async ({ connection, expectCollection }) => {
    for (const field of ['resultHash', 'locked', 'manual'])
      await expectCollection('accountingReportRuns').toHaveField(field);
    const row = await connection.query
      .selectFrom('accountingReportRuns')
      .select(['id', 'locked', 'resultHash'])
      .where('id', '=', 'd1-keep')
      .executeTakeFirst<Record<string, unknown>>();
    expect(row?.id).toBe('d1-keep');
    expect(row?.locked).toBeFalsy();
    expect(row?.resultHash).toBeNull();
  },
});

describeMigration('202611302630_accounting_gross_net_template_removed', {
  sources,
  before: async ({ connection }) => {
    for (const [id, name] of [
      ['d1-gn', 'Lãi gộp và lãi ròng'],
      ['d1-other', 'Mẫu khác [e2e]'],
    ] as const) {
      await connection.query
        .insertInto('financialReportTemplates')
        .values({
          id,
          code: id,
          name,
          reportType: 'profitAndLoss',
          createdAt: now,
          updatedAt: now,
        })
        .execute();
      await connection.query
        .insertInto('financialReportRows')
        .values({ id: `${id}-r`, documentId: id, sort: 1 })
        .execute();
    }
  },
  up: async ({ connection }) => {
    const templates = await connection.query
      .selectFrom('financialReportTemplates')
      .select(['id'])
      .where('id', 'in', ['d1-gn', 'd1-other'])
      .execute<{ id: string }>();
    expect(templates.map((item) => item.id)).toEqual(['d1-other']);
    const rows = await connection.query
      .selectFrom('financialReportRows')
      .select(['id'])
      .where('id', 'in', ['d1-gn-r', 'd1-other-r'])
      .execute<{ id: string }>();
    expect(rows.map((item) => item.id)).toEqual(['d1-other-r']);
  },
  down: async () => {
    // Nothing to restore: the migration says so.
  },
});
