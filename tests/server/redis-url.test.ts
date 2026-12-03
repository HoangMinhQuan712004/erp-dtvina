import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseRedisUrl,
  redisQueueEntryIssues,
  resolveRedisQueueConnection,
} from '../../packages/app-plugin-queue-redis/config/index.ts';
import {
  realtimeRedisBrokerIssues,
  resolveRealtimeRedisBrokerOptions,
} from '../../packages/app-plugin-realtime-redis/config/index.ts';
import { resolveRedisJobsConfig } from '../../packages/app-plugin-jobs-redis/config/index.ts';
import { RedisConcurrencyImplementation } from '../../packages/app-plugin-concurrency-redis/server/redis/implementation.ts';

const URL_WITH_PASSWORD = 'redis://:p%40ss@redis:6379/3';

afterEach(() => vi.unstubAllEnvs());

describe('REDIS_URL, the one shared Redis address', () => {
  it('splits host, port, db and a percent-encoded password', () => {
    expect(parseRedisUrl(URL_WITH_PASSWORD)).toEqual({
      host: 'redis',
      port: 6379,
      password: 'p@ss',
      db: 3,
    });
    expect(parseRedisUrl('rediss://u:w@h')).toEqual({
      host: 'h',
      username: 'u',
      password: 'w',
      tls: true,
    });
  });

  it('rejects a bad URL without echoing it', () => {
    for (const bad of ['http://h', 'redis://', 'nonsense', 'redis://h/x'])
      expect(() => parseRedisUrl(bad)).toThrow(/REDIS_URL/u);
    expect(() => parseRedisUrl('redis://:secret@h/x')).not.toThrow(/secret/u);
  });

  it('queue: a backend without connection uses REDIS_URL, one with connection keeps it', () => {
    vi.stubEnv('REDIS_URL', URL_WITH_PASSWORD);
    expect(redisQueueEntryIssues({})).toEqual([]);
    expect(resolveRedisQueueConnection({})).toMatchObject({
      host: 'redis',
      password: 'p@ss',
    });
    expect(
      resolveRedisQueueConnection({ connection: { host: '127.0.0.1', port: 6479 } }),
    ).toEqual({ host: '127.0.0.1', port: 6479 });
  });

  it('queue: without REDIS_URL a missing connection is still an error', () => {
    vi.stubEnv('REDIS_URL', '');
    expect(redisQueueEntryIssues({}).map((issue) => issue.path)).toEqual([
      'connection',
    ]);
  });

  it('realtime: broker without connection uses REDIS_URL, with connection keeps it', () => {
    vi.stubEnv('REDIS_URL', URL_WITH_PASSWORD);
    expect(realtimeRedisBrokerIssues({ adapter: 'redis' })).toEqual([]);
    expect(
      resolveRealtimeRedisBrokerOptions({ adapter: 'redis' }).connection,
    ).toMatchObject({ host: 'redis', db: 3 });
    expect(
      resolveRealtimeRedisBrokerOptions({
        adapter: 'redis',
        connection: { host: '127.0.0.1', port: 6479 },
      }).connection,
    ).toEqual({ host: '127.0.0.1', port: 6479 });
  });

  it('jobs: a backend without connection uses REDIS_URL, with connection keeps it', () => {
    const base = {
      key: 'redis',
      scope: undefined,
      namespace: 'ns',
      concurrency: 1,
      attempts: 1,
    } as never;
    const env = { REDIS_URL: URL_WITH_PASSWORD };
    expect(
      resolveRedisJobsConfig({ adapter: 'redis' }, base, undefined, env)
        .connection,
    ).toMatchObject({ host: 'redis', port: 6379, password: 'p@ss', db: 3 });
    expect(
      resolveRedisJobsConfig(
        { adapter: 'redis', connection: { host: '127.0.0.1', port: 6479 } },
        base,
        undefined,
        env,
      ).connection,
    ).toEqual({ host: '127.0.0.1', port: 6479 });
    expect(() =>
      resolveRedisJobsConfig({ adapter: 'redis' }, base, undefined, {}),
    ).toThrow(/connection/u);
  });

  it('concurrency: an entry without connection uses REDIS_URL, without it the entry is invalid', () => {
    const implementation = new RedisConcurrencyImplementation();
    const entry = { key: 'redis', adapter: 'redis' } as never;
    vi.stubEnv('REDIS_URL', URL_WITH_PASSWORD);
    expect(() => implementation.validate(entry)).not.toThrow();
    expect(() =>
      implementation.validate({
        key: 'redis',
        adapter: 'redis',
        connection: { host: '127.0.0.1' },
      } as never),
    ).not.toThrow();
    vi.stubEnv('REDIS_URL', '');
    expect(() => implementation.validate(entry)).toThrow(/connection/u);
  });
});
