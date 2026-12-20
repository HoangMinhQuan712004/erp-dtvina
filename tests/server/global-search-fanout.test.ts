// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  GLOBAL_SEARCH_PARALLEL,
  GlobalSearch,
} from '../../server/documents/global-search.js';

/**
 * Global search on PostgreSQL holds one pool connection per type it reads. With about 80 types and a pool of 10, every
 * connection once waited for a second one inside its own read and the process stood still for the pool's acquire
 * timeout (60 s measured, 2026-12-02). The fan-out is bounded now (perf-background.md, B4): never more than
 * GLOBAL_SEARCH_PARALLEL types read at once, and a type that has not started when the request's limit passes answers
 * "not loaded". This runs with fakes: no database, only the count of reads in flight.
 */
const TYPES = 30;
const types = Array.from({ length: TYPES }, (_, index) => ({
  key: `t${index}`,
  kind: 'document',
  title: `t${index}`,
  subsystem: 'x',
  searchFields: [],
  globalSearch: true,
}));

function fixture(readMs: number, closed: ReadonlySet<string> = new Set()) {
  let inFlight = 0;
  let peak = 0;
  const database = {
    connection: () => ({
      dialect: 'postgres',
      transaction: async <T>(work: (tx: unknown) => Promise<T>): Promise<T> =>
        work({
          client: async () => ({ raw: async () => undefined }),
        }),
    }),
  };
  const registry = { list: () => types, toneOf: () => 'neutral' };
  const documents = {
    list: async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, readMs));
      inFlight -= 1;
      return { items: [], total: 0, totalCapped: false };
    },
    findByNumber: async () => [],
    // A type switched off or out of the caller's roles has no view scope.
    viewScope: async (_caller: unknown, type: { key: string }) =>
      closed.has(type.key) ? false : {},
  };
  const search = new GlobalSearch(
    database as never,
    registry as never,
    () => documents as never,
    500,
  );
  return { search, peak: () => peak };
}

describe('global search fan-out', () => {
  it('reads at most GLOBAL_SEARCH_PARALLEL types at once', async () => {
    const { search, peak } = fixture(5);
    await search.search({ userId: 'u', authz: {} } as never, 'abc');
    expect(peak()).toBeGreaterThan(0);
    expect(peak()).toBeLessThanOrEqual(GLOBAL_SEARCH_PARALLEL);
  });

  it('bounds concurrent searches together, not each one', async () => {
    const { search, peak } = fixture(5);
    await Promise.all([
      search.search({ userId: 'u', authz: {} } as never, 'abc'),
      search.search({ userId: 'u', authz: {} } as never, 'abd'),
      search.search({ userId: 'u', authz: {} } as never, 'abe'),
    ]);
    expect(peak()).toBeLessThanOrEqual(GLOBAL_SEARCH_PARALLEL);
  });

  it('reports the types it could not start before the request limit as not loaded', async () => {
    // 30 types x 60 ms over 3 places is 600 ms; the limit is 1.2 s, so make each read slow enough to pass it.
    const { search } = fixture(300);
    const result = await search.search(
      { userId: 'u', authz: {} } as never,
      'abc',
    );
    const states = result.groups.map((group) => group.state);
    expect(states.length).toBeGreaterThan(0);
    expect(states.every((state) => state === 'timeout')).toBe(true);
    expect(result.groups.length).toBeLessThanOrEqual(TYPES);
  }, 30_000);

  it('never names a type the caller may not open, even when it did not answer', async () => {
    // Accounting off on PostgreSQL: the closed types timed out and came back as "not loaded" with their names.
    const closed = new Set(types.filter((_, i) => i % 2 === 0).map((t) => t.key));
    const { search } = fixture(300, closed);
    const result = await search.search(
      { userId: 'u', authz: {} } as never,
      'abc',
    );
    expect(result.groups.length).toBeGreaterThan(0);
    expect(result.groups.some((group) => closed.has(group.type))).toBe(false);
  }, 30_000);
});
