import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'numbering-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const registryRow = (key: string, number: string | null) => ({
  key,
  type: 'A',
  recordId: key,
  number,
  scopeUserIds: [],
  scopeUnitIds: [],
  createdAt: new Date(),
});

// Document numbering (build-plan.md, phase 7): patterns, counters, settings and the unique number of the registry.
describeMigration('202611211600_create_numbering', {
  sources,
  before: async ({ connection }) => {
    // Rows from before numbering: no number, and nothing to check.
    await connection.query
      .insertInto('docRegistry')
      .values([registryRow('A:old1', null), registryRow('A:old2', null)])
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('numberingSeries').toExist()).primaryKey,
    ).toEqual(['id']);
    expect(
      (await expectCollection('numberingCounters').toExist()).primaryKey,
    ).toEqual(['seriesId', 'periodKey', 'unitKey']);
    expect(
      (await expectCollection('numberingSettings').toExist()).primaryKey,
    ).toEqual(['type']);
    await expectCollection('numberingSeries').toHaveIndex([
      'type',
      'sortOrder',
    ]);
    await expectCollection('docRegistry').toHaveIndex(['type', 'number'], {
      unique: true,
    });
    // `up` runs again after `down`, on the rows of the first run.
    const run = randomUUID().slice(0, 8);
    const number = `A-${run}-00001`;
    // One counter per (pattern, period, unit).
    const counter = {
      seriesId: `A:${run}`,
      periodKey: '2026',
      unitKey: '',
      lastValue: 1,
    };
    await connection.query
      .insertInto('numberingCounters')
      .values(counter)
      .execute();
    await expect(
      connection.query
        .insertInto('numberingCounters')
        .values(counter)
        .execute(),
    ).rejects.toThrow();
    // Two documents of one type never share a number; many keep none, and another type may reuse it.
    await connection.query
      .insertInto('docRegistry')
      .values([
        registryRow(`A:${run}:1`, number),
        registryRow(`A:${run}:none`, null),
        { ...registryRow(`B:${run}:1`, number), type: 'B' },
      ])
      .execute();
    await expect(
      connection.query
        .insertInto('docRegistry')
        .values(registryRow(`A:${run}:2`, number))
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ connection, expectCollection }) => {
    for (const name of [
      'numberingSeries',
      'numberingCounters',
      'numberingSettings',
    ])
      await expectCollection(name).not.toExist();
    // The plain index is back (the number may repeat again, as before); rows survive the round trip.
    await expectCollection('docRegistry').toHaveIndex(['type', 'number'], {
      unique: false,
    });
    const rows = await connection.query
      .selectFrom('docRegistry')
      .select(['key'])
      .where('type', '=', 'A')
      .execute();
    expect(rows.length).toBeGreaterThanOrEqual(2);
  },
});
