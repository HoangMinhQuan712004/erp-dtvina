import { randomUUID } from 'node:crypto';
import net from 'node:net';
import {
  ConcurrencyServiceProvider,
  concurrencyServiceToken,
  encodeResourceKey,
  type AppConcurrencyConfig,
  type ConcurrencyService,
} from '@nocobase/app-plugin-concurrency/server';
import { ServiceContainer } from '@nocobase/service-provider';
import { Redis } from 'ioredis';

import '../../server/types.js';
import { ConcurrencyRedisProvider } from '../../server/providers/concurrency-redis.js';

/** The development server (erp2-redis); override with CONCURRENCY_REDIS_TEST_HOST / _PORT. */
export const REDIS_HOST: string =
  process.env.CONCURRENCY_REDIS_TEST_HOST ?? '127.0.0.1';
export const REDIS_PORT: number = Number(
  process.env.CONCURRENCY_REDIS_TEST_PORT ?? 6379,
);

/**
 * A server with `requirepass` takes its password from `CONCURRENCY_REDIS_PASSWORD`, the variable an application maps;
 * `CONCURRENCY_REDIS_TEST_TLS=1` connects over TLS (a private CA goes in `NODE_EXTRA_CA_CERTS`). `REDIS_AUTH` is for
 * the backend's configuration, `REDIS_CLIENT_AUTH` for a plain ioredis client.
 */
const password = process.env.CONCURRENCY_REDIS_PASSWORD || undefined;
const tls = process.env.CONCURRENCY_REDIS_TEST_TLS === '1';
export const REDIS_AUTH: { readonly password?: string; readonly tls?: true } = {
  ...(password ? { password } : {}),
  ...(tls ? { tls: true as const } : {}),
};
export const REDIS_CLIENT_AUTH: {
  readonly password?: string;
  readonly tls?: Record<string, never>;
} = {
  ...(password ? { password } : {}),
  ...(tls ? { tls: {} } : {}),
};

/** Every test namespace starts with this, so a leftover key is recognisable as a test's and nothing else is touched. */
export function testNamespace(label: string): string {
  return `nb-test-concurrency-redis:${label}:${randomUUID()}`;
}

export interface Harness {
  readonly service: ConcurrencyService;
  readonly container: ServiceContainer;
  start(): Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * Boots the real, published concurrency service with this plugin registered, exactly as an application does:
 * concurrency register, Redis register (adapter registration), concurrency boot (snapshot + validation), start.
 */
export async function startHarness(
  concurrency: AppConcurrencyConfig,
  options: { start?: boolean } = {},
): Promise<Harness> {
  const container = new ServiceContainer();
  const app = {
    container,
    appName: 'concurrency-redis-test',
    nodeEnv: 'test',
    config: {
      get: (key: string) => (key === 'concurrency' ? concurrency : undefined),
      subscribe: () => () => undefined,
    },
  };
  const owner = new ConcurrencyServiceProvider(app as never);
  const redis = new ConcurrencyRedisProvider(app);
  owner.register();
  redis.register();
  await owner.boot();
  if (options.start !== false) await owner.start();
  return {
    service: container.resolve(concurrencyServiceToken),
    container,
    start: () => owner.start(),
    shutdown: () => owner.shutdown(),
  };
}

export function redisEntry(
  namespace: string,
  extra: {
    ttl?: number;
    port?: number;
    host?: string;
    commandTimeout?: number;
  } = {},
) {
  return {
    adapter: 'redis' as const,
    namespace,
    ...(extra.ttl === undefined ? {} : { ttl: extra.ttl }),
    connection: {
      host: extra.host ?? REDIS_HOST,
      port: extra.port ?? REDIS_PORT,
      ...REDIS_AUTH,
      ...(extra.commandTimeout === undefined
        ? {}
        : { commandTimeout: extra.commandTimeout }),
    },
  };
}

/** A plain client for assertions; it deletes only the keys of names the test used. */
export class RedisProbe {
  public readonly client: Redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    ...REDIS_CLIENT_AUTH,
    lazyConnect: false,
  });
  private readonly used = new Set<string>();

  public key(namespace: string, name: string): string {
    const key = encodeResourceKey(namespace, name);
    this.used.add(key);
    return key;
  }

  public track(key: string): string {
    this.used.add(key);
    return key;
  }

  public async cleanup(): Promise<void> {
    if (this.used.size) await this.client.del(...this.used);
    this.used.clear();
    await this.client.quit();
  }
}

/**
 * A TCP relay in front of Redis that can drop every connection and refuse new ones, standing in for a Redis restart or
 * network partition without touching the shared development server.
 */
export class RedisRelay {
  private readonly sockets = new Set<net.Socket>();
  private refusing = false;
  private server: net.Server | undefined;
  public port = 0;

  public async listen(): Promise<void> {
    this.server = net.createServer((socket) => {
      if (this.refusing) {
        socket.destroy();
        return;
      }
      const upstream = net.connect(REDIS_PORT, REDIS_HOST);
      for (const end of [socket, upstream]) {
        this.sockets.add(end);
        end.on('close', () => this.sockets.delete(end));
        end.on('error', () => end.destroy());
      }
      socket.on('close', () => upstream.destroy());
      upstream.on('close', () => socket.destroy());
      socket.pipe(upstream).pipe(socket);
    });
    await new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', resolve),
    );
    this.port = (this.server!.address() as net.AddressInfo).port;
  }

  /** Drops every open connection and refuses new ones until restore(). */
  public cut(): void {
    this.refusing = true;
    for (const socket of this.sockets) socket.destroy();
  }

  public restore(): void {
    this.refusing = false;
  }

  public async close(): Promise<void> {
    this.cut();
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }
}

export const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
