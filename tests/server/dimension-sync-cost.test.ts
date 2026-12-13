// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@nocobase/db';

import {
  dimensionsChanged,
  syncDimensionFields,
} from '../../server/accounting/dimension-schema.js';
import type { DocumentRegistry } from '../../server/documents/registry.js';

/**
 * `syncDimensionFields` runs before every `/api` request (server/routes/dimension-sync.ts), so what it costs is paid by every page:
 * a request may read the `dimensions` stamp and nothing else until the number moves.
 */
const fake = (dimensions: number, withStamp = true) => {
  let reads = 0;
  let dimensionReads = 0;
  let stamp = 7;
  const rows = Array.from({ length: dimensions }, (_, i) => ({
    fieldname: `dim${i}`,
    name: `Dimension ${i}`,
    active: true,
  }));
  const connection: Record<string, unknown> = {
    transaction: async (work: (tx: unknown) => Promise<unknown>) =>
      work(connection),
    query: {
      selectFrom: (table: string) => ({
        select: () =>
          table === 'erpCacheStamps'
            ? {
                where: () => ({
                  executeTakeFirst: async () =>
                    withStamp ? { version: stamp } : undefined,
                }),
              }
            : {
                execute: async () => {
                  dimensionReads += 1;
                  return rows;
                },
              },
      }),
    },
    collections: {
      get: async () => {
        reads += 1;
        return { fields: rows.map((row) => ({ name: row.fieldname })) };
      },
    },
  };
  const registry = {
    applyExtras: () => undefined,
  } as unknown as DocumentRegistry;
  return {
    connection: connection as unknown as DatabaseConnection,
    registry,
    reads: () => reads,
    dimensionReads: () => dimensionReads,
    raise: () => {
      stamp += 1;
    },
  };
};

describe('syncDimensionFields', () => {
  it('reads the fields of each table once per sync, however many dimensions there are', async () => {
    const few = fake(1);
    await syncDimensionFields(few.connection, few.registry, { force: true });
    const many = fake(18);
    await syncDimensionFields(many.connection, many.registry, { force: true });
    expect(few.reads()).toBeGreaterThan(0);
    expect(many.reads()).toBe(few.reads());
  });

  it('reads nothing but the stamp while the number holds, even after the local change flag or a long time', async () => {
    const one = fake(3);
    await syncDimensionFields(one.connection, one.registry);
    const tables = one.reads();
    const rows = one.dimensionReads();
    dimensionsChanged();
    for (let i = 0; i < 5; i += 1)
      await syncDimensionFields(one.connection, one.registry);
    expect(one.reads()).toBe(tables);
    expect(one.dimensionReads()).toBe(rows);
  });

  it('syncs again, once, when the number moves', async () => {
    const one = fake(3);
    await syncDimensionFields(one.connection, one.registry);
    const tables = one.reads();
    one.raise();
    await syncDimensionFields(one.connection, one.registry);
    expect(one.reads()).toBe(tables * 2);
    await syncDimensionFields(one.connection, one.registry);
    expect(one.reads()).toBe(tables * 2);
  });

  it('keeps the one-read-a-second rule where the database has no stamp', async () => {
    const one = fake(3, false);
    await syncDimensionFields(one.connection, one.registry);
    const tables = one.reads();
    await syncDimensionFields(one.connection, one.registry);
    expect(one.reads()).toBe(tables);
  });
});
