// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  cachedResult,
  clearResultCache,
  RESULT_TTL_MS,
} from '../../server/accounting/reports/result-cache.js';

describe('the 60 second memory of a built report result', () => {
  it('builds once for equal keys within the TTL, again after it, and again after a writer cleared it', async () => {
    const connection = {};
    let clock = 1_000;
    let builds = 0;
    const read = (key = 'a') =>
      cachedResult(connection, key, async () => ++builds, () => clock);
    expect(await read()).toBe(1);
    expect(await read()).toBe(1);
    clock += RESULT_TTL_MS - 1;
    expect(await read()).toBe(1);
    clock += 2;
    expect(await read()).toBe(2);
    clearResultCache();
    expect(await read()).toBe(3);
    // Another key is another result.
    expect(await read('b')).toBe(4);
  });

  it('gives two readers of the same filters one build, keeps nothing from a failed build, and never mixes two connections', async () => {
    const connection = {};
    let builds = 0;
    const slow = () =>
      cachedResult(connection, 'k', async () => {
        builds += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return builds;
      });
    expect(await Promise.all([slow(), slow()])).toEqual([1, 1]);
    await expect(
      cachedResult(connection, 'bad', async () => {
        throw new Error('413');
      }),
    ).rejects.toThrow('413');
    expect(await cachedResult(connection, 'bad', async () => 'ok')).toBe('ok');
    expect(await cachedResult({}, 'k', async () => 'other database')).toBe(
      'other database',
    );
  });

  it('keeps at most sixteen results per connection, the oldest dropped first', async () => {
    const connection = {};
    let builds = 0;
    for (let index = 0; index < 17; index += 1)
      await cachedResult(connection, `k${index}`, async () => ++builds);
    expect(builds).toBe(17);
    await cachedResult(connection, 'k16', async () => ++builds);
    expect(builds).toBe(17);
    await cachedResult(connection, 'k0', async () => ++builds);
    expect(builds).toBe(18);
  });
});
