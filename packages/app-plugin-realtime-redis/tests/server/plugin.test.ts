import { realtimeBrokerRegistryToken } from '@nocobase/app-server/realtime';
import { ServiceContainer } from '@nocobase/service-provider';
import { describe, expect, it } from 'vitest';

import {
  defineRealtimeRedisConfig,
  realtimeRedisBrokerIssues,
  resolveRealtimeRedisBrokerOptions,
} from '../../config/index.js';
import plugin, { RealtimeRedisProvider } from '../../server/index.js';
import { createRealtimeInstance } from '../helpers/instance.js';

describe('@erp2/app-plugin-realtime-redis', () => {
  it('declares a Server plugin with only its provider', () => {
    expect(plugin).toMatchObject({
      packageName: '@erp2/app-plugin-realtime-redis',
      serviceProviders: [RealtimeRedisProvider],
    });
  });

  it('registers the redis factory without connecting, and leaves memory selected by default', async () => {
    const instance = createRealtimeInstance({});
    // Registering again under the same name fails: the plugin's factory is in the host registry.
    expect(() =>
      instance.container
        .resolve(realtimeBrokerRegistryToken)
        .register('redis', () => {
          throw new Error('unused');
        }),
    ).toThrow(/already registered/);
    await instance.realtime.setup();
    expect(instance.realtime.diagnostics().brokerState).toBe('ready');
    await instance.close();
  });

  it('refuses to load without the host realtime provider', () => {
    const provider = new RealtimeRedisProvider({
      container: new ServiceContainer(),
    });
    expect(() => provider.register()).toThrow(/RealtimeProvider/);
  });

  it('fails when the selected broker options are invalid, naming the path and never the value', () => {
    const instance = createRealtimeInstance({
      broker: {
        adapter: 'redis',
        connection: {
          host: 'redis',
          port: 70_000,
          password: 42,
          keyPrefix: 'x',
        },
      },
    });
    let message = '';
    try {
      void instance.realtime;
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('realtime.broker.connection.port');
    expect(message).toContain('realtime.broker.connection.password');
    expect(message).toContain('realtime.broker.connection.keyPrefix');
    expect(message).not.toContain('42');
  });

  it('never falls back to memory when redis is selected but unreachable', async () => {
    const instance = createRealtimeInstance({
      broker: {
        adapter: 'redis',
        connection: { host: '127.0.0.1', port: 1 },
        setupTimeoutMs: 200,
      },
    });
    await expect(instance.realtime.setup()).rejects.toThrow(/timed out/);
    expect(instance.realtime.diagnostics().brokerState).not.toBe('ready');
    await instance.close();
  });
});

describe('realtime Redis configuration', () => {
  it('accepts a complete Redis broker section and ignores other adapters', () => {
    expect(
      realtimeRedisBrokerIssues({
        adapter: 'redis',
        setupTimeoutMs: 5000,
        maxReconnectDelayMs: 2000,
        connection: {
          host: '127.0.0.1',
          port: 6379,
          db: 0,
          username: 'default',
          password: '',
          tls: { servername: 'redis.internal' },
          connectionName: 'erp2-realtime',
          commandTimeout: 5000,
          connectTimeout: 10000,
          family: 4,
        },
      }),
    ).toEqual([]);
    expect(
      realtimeRedisBrokerIssues({ adapter: 'inMemory', anything: 1 }),
    ).toEqual([]);
  });

  it('reports unknown fields, wrong types and host with a socket path', () => {
    expect(
      realtimeRedisBrokerIssues({
        adapter: 'redis',
        namespace: 'x',
        setupTimeoutMs: 0,
        connection: { host: 'h', path: '/tmp/redis.sock', tls: { cert: 'x' } },
      }).map(({ path }) => path),
    ).toEqual([
      'broker.namespace',
      'broker.setupTimeoutMs',
      'broker.connection.tls',
      'broker.connection.path',
    ]);
  });

  it('turns tls true into ioredis TLS options', () => {
    expect(
      resolveRealtimeRedisBrokerOptions({
        adapter: 'redis',
        connection: { host: 'h', tls: true },
      }).connection,
    ).toEqual({ host: 'h', tls: {} });
  });

  it('validates the merged section with the host rules and the Redis rules, and maps the password variable', async () => {
    const factory = defineRealtimeRedisConfig();
    const issues: string[] = [];
    const context = {
      error: (path: string) => issues.push(path),
      warning: () => undefined,
      isUserProvided: () => true,
    };
    for (const validate of factory.rules?.validators ?? [])
      await (
        validate as unknown as (value: unknown, ctx: typeof context) => unknown
      )(
        { redis: {}, broker: { adapter: 'redis', connection: { port: 'x' } } },
        context,
      );
    expect(issues).toEqual(['redis', 'broker.connection.port']);
    expect(factory.rules?.env?.REALTIME_REDIS_PASSWORD).toMatchObject({
      path: 'broker.connection.password',
      secret: true,
    });
  });
});
