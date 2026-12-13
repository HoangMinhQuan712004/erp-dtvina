import { describe, expect, it } from 'vitest';

import {
  countDone,
  DONE_COUNT_TTL_SECONDS,
  doneKey,
  hourOf,
} from '../../server/directory.js';

const config = { namespace: 'ns', scope: 's' } as never;

function fakeQueue() {
  const calls: unknown[][] = [];
  const queue = {
    getBackend: () => ({
      client: Promise.resolve({
        incr: async (key: string) => void calls.push(['incr', key]),
        hincrby: async (key: string, field: string, by: number) =>
          void calls.push(['hincrby', key, field, by]),
        expire: async (key: string, ttl: number) =>
          void calls.push(['expire', key, ttl]),
      }),
    }),
  };
  return { queue, calls };
}

describe('countDone', () => {
  it('counts into the key of the hour and keeps it 25 hours', async () => {
    const { queue, calls } = fakeQueue();
    const now = Date.UTC(2026, 11, 12, 14, 30);
    await countDone(config, queue, now);
    const key = doneKey('ns', hourOf(now));
    expect(key).toBe(`ns:erp2 jobs-redis:done:${Date.UTC(2026, 11, 12, 14)}`);
    expect(calls).toEqual([
      ['incr', key],
      ['expire', key, DONE_COUNT_TTL_SECONDS],
    ]);
    // A queue with a name also counts into the hash of the hour, under its name.
    const named = fakeQueue();
    await countDone(config, { ...named.queue, name: 'q1' }, now);
    expect(named.calls).toContainEqual([
      'hincrby',
      `ns:erp2 jobs-redis:done-queue:${hourOf(now)}`,
      'q1',
      1,
    ]);
    expect(DONE_COUNT_TTL_SECONDS).toBe(25 * 3600);
  });

  it('puts two jobs of one hour on one key and the next hour on another', () => {
    const a = Date.UTC(2026, 11, 12, 14, 1);
    expect(hourOf(a)).toBe(hourOf(a + 58 * 60_000));
    expect(hourOf(a)).not.toBe(hourOf(a + 60 * 60_000));
  });

  it('never throws, so a counter cannot fail a job', async () => {
    await expect(countDone(config, {}, 0)).resolves.toBeUndefined();
  });
});
