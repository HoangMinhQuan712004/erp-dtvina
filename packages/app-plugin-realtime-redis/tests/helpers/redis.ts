import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { vi } from 'vitest';

/**
 * The Redis the integration project runs against; `scripts/test-redis.mjs` supplies it. A server with `requirepass`
 * takes its password from `REALTIME_REDIS_PASSWORD`, the variable the plugin's configuration maps; `REDIS_TEST_TLS=1`
 * connects over TLS (a private CA goes in `NODE_EXTRA_CA_CERTS`).
 */
export const redisTarget: {
  readonly host: string;
  readonly port: number;
  readonly password?: string;
  readonly tls?: Record<string, never>;
} = {
  host: process.env.REDIS_TEST_HOST ?? '127.0.0.1',
  port: Number(process.env.REDIS_TEST_PORT),
  ...(process.env.REALTIME_REDIS_PASSWORD
    ? { password: process.env.REALTIME_REDIS_PASSWORD }
    : {}),
  ...(process.env.REDIS_TEST_TLS === '1' ? { tls: {} } : {}),
};

/** Set only for a disposable server: cases that pause or restart Redis run only then. */
export const disposableContainer: string | undefined =
  process.env.REDIS_TEST_CONTAINER || undefined;

export function testNamespace(label: string): string {
  return `erp2-test-realtime-${label}-${randomUUID()}`;
}

export interface FakeSocket {
  readonly readyState: number;
  readonly send: ReturnType<typeof vi.fn<(data: string) => void>>;
  readonly close: ReturnType<
    typeof vi.fn<(code?: number, reason?: string) => void>
  >;
  readonly messages: () => unknown[];
}

export function socket(): FakeSocket {
  const send = vi.fn<(data: string) => void>();
  return {
    readyState: 1,
    send,
    close: vi.fn<(code?: number, reason?: string) => void>(),
    messages: () =>
      send.mock.calls.map(([data]) => JSON.parse(data) as unknown),
  };
}

export function events(
  ws: FakeSocket,
): Array<{ topic: string; payload: unknown }> {
  return ws
    .messages()
    .filter(
      (
        message,
      ): message is { type: 'event'; topic: string; payload: unknown } =>
        (message as { type?: string }).type === 'event',
    )
    .map(({ topic, payload }) => ({ topic, payload }));
}

/** An administrative connection for the test itself. */
export function admin(): Redis {
  return new Redis({ ...redisTarget, lazyConnect: false });
}

/** Kills only the connections named `connectionName`, so a shared server's other clients are untouched. */
export async function killNamedClients(
  client: Redis,
  connectionName: string,
): Promise<number> {
  const list = (await client.client('LIST')) as string;
  const ids = list
    .split('\n')
    .filter((line) => line.includes(` name=${connectionName} `))
    .map((line) => /(?:^|\s)id=(\d+)/u.exec(line)?.[1])
    .filter((id): id is string => id !== undefined);
  for (const id of ids) await client.client('KILL', 'ID', id);
  return ids.length;
}

export function stopContainer(): void {
  if (!disposableContainer) throw new Error('No disposable Redis container.');
  execFileSync('docker', ['stop', '-t', '0', disposableContainer], {
    stdio: 'ignore',
  });
}

export function startContainer(): void {
  if (!disposableContainer) throw new Error('No disposable Redis container.');
  execFileSync('docker', ['start', disposableContainer], { stdio: 'ignore' });
}
