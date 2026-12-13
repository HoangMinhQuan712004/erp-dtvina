// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  KEEP_DAYS,
  MemoryApiKeyUsage,
  RedisApiKeyUsage,
  dayOf,
  type RedisLike,
} from '../../server/security/api-key-usage.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 12, 10);

/** A Redis that keeps counters and the expiry asked for each, as the real one would. */
class FakeRedis implements RedisLike {
  values = new Map<string, number>();
  ttl = new Map<string, number>();
  multi() {
    const ops: (() => void)[] = [];
    return {
      incr: (key: string) =>
        ops.push(() => this.values.set(key, (this.values.get(key) ?? 0) + 1)),
      expire: (key: string, seconds: number) =>
        ops.push(() => this.ttl.set(key, seconds)),
      exec: () => {
        ops.forEach((op) => op());
        return Promise.resolve([]);
      },
    };
  }
  mget(...keys: string[]) {
    return Promise.resolve(
      keys.map((key) =>
        this.values.has(key) ? String(this.values.get(key)) : null,
      ),
    );
  }
  quit() {
    return Promise.resolve('OK');
  }
}

describe('the per-day counter of API key calls', () => {
  it('counts per key and per day in memory', async () => {
    const usage = new MemoryApiKeyUsage();
    usage.hit('a', T0);
    usage.hit('a', T0 + 1000);
    usage.hit('a', T0 - DAY);
    usage.hit('b', T0);
    expect(await usage.counts(['a', 'b', 'c'], 3, T0)).toEqual({
      a: [2, 1, 0],
      b: [1, 0, 0],
      c: [0, 0, 0],
    });
  });

  it('adds with INCR to a day key that expires after eight days, and reads them together', async () => {
    const redis = new FakeRedis();
    const usage = new RedisApiKeyUsage(redis, 'erp2:api-key-usage');
    usage.hit('a', T0);
    usage.hit('a', T0);
    usage.hit('a', T0 - 6 * DAY);
    // A second process with its own object adds to the same Redis keys.
    new RedisApiKeyUsage(redis, 'erp2:api-key-usage').hit('a', T0);
    const key = `erp2:api-key-usage:a:${dayOf(T0)}`;
    expect(redis.values.get(key)).toBe(3);
    expect(redis.ttl.get(key)).toBe(KEEP_DAYS * 86_400);
    expect((await usage.counts(['a'], 7, T0)).a).toEqual([3, 0, 0, 0, 0, 0, 1]);
    expect(await usage.counts([], 7, T0)).toEqual({});
  });

  it('never throws when Redis refuses', () => {
    const errors: Error[] = [];
    const broken = {
      multi: () => {
        throw new Error('down');
      },
    } as unknown as RedisLike;
    expect(() =>
      new RedisApiKeyUsage(broken, 'x', (e) => errors.push(e)).hit('a'),
    ).not.toThrow();
    expect(errors).toHaveLength(1);
  });

  it('reads zeros, not an error, when Redis is not connected', async () => {
    const errors: Error[] = [];
    const broken = {
      mget: () =>
        Promise.reject(
          new Error(
            "Stream isn't writeable and enableOfflineQueue options is false",
          ),
        ),
    } as unknown as RedisLike;
    const usage = new RedisApiKeyUsage(broken, 'x', (e) => errors.push(e));
    expect(await usage.counts(['a', 'b'], 7, T0)).toEqual({
      a: [0, 0, 0, 0, 0, 0, 0],
      b: [0, 0, 0, 0, 0, 0, 0],
    });
    expect(errors).toHaveLength(1);
  });
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const post = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

test('a key’s calls are counted and shown only to its owner', async ({
  testApp,
}) => {
  expect((await testApp.request('/me/apiKeyUsage?ids=x')).status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch(
    '/auth/api-key/create',
    post({ name: 'power-bi' }),
  );
  expect(created.status).toBe(200);
  const key = (await created.json()) as { id: string; key: string };
  for (let i = 0; i < 3; i++)
    expect(
      (
        await testApp.request('/authorization/permissions', {
          headers: { 'x-api-key': key.key },
        })
      ).status,
    ).toBe(200);

  const mine = await admin.fetch(`/me/apiKeyUsage?ids=${key.id},missing`);
  expect(mine.status).toBe(200);
  const data = (
    (await mine.json()) as {
      data: Record<string, { days: number[]; total: number }>;
    }
  ).data;
  expect(Object.keys(data)).toEqual([key.id]);
  expect(data[key.id].total).toBe(3);
  expect(data[key.id].days).toHaveLength(7);

  // Another person asking for the same key gets nothing about it.
  expect(
    (
      await admin.fetch(
        '/users',
        post({
          name: 'Lan',
          username: 'lan',
          email: 'lan@example.test',
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);
  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  const theirs = await lan.fetch(`/me/apiKeyUsage?ids=${key.id}`);
  expect(theirs.status).toBe(200);
  expect(((await theirs.json()) as { data: unknown }).data).toEqual({});
  // Bad input is refused.
  expect((await admin.fetch('/me/apiKeyUsage')).status).toBe(400);
});
