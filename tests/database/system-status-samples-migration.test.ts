import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'system-status-samples-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Tình trạng hệ thống, bản 2: one number per series and moment.
describeMigration('202612121300_system_status_samples', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('systemStatusSamples').toExist()).primaryKey,
    ).toEqual(['series', 'sampledAt']);
    const at = new Date('2026-12-12T08:00:00Z');
    await connection.query
      .insertInto('systemStatusSamples')
      .values([
        { series: 'cpu', sampledAt: at, value: 12.5 },
        // The same moment of another series is another row.
        { series: 'ram', sampledAt: at, value: 70 },
      ])
      .execute();
    // The same series and moment twice is refused, which is what makes a second process writing a slot a no-op.
    await expect(
      connection.query
        .insertInto('systemStatusSamples')
        .values({ series: 'cpu', sampledAt: at, value: 1 })
        .execute(),
    ).rejects.toThrow();
    const rows = await connection.query
      .selectFrom('systemStatusSamples')
      .select(['series', 'value'])
      .where('series', '=', 'cpu')
      .execute<{ series: string; value: unknown }>();
    expect(rows.map((row) => Number(row.value))).toEqual([12.5]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('systemStatusSamples').not.toExist();
  },
});
