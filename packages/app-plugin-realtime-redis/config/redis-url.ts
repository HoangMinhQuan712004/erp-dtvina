
/**
 * The shared Redis address every backend without a `connection` of its own falls back to: `REDIS_URL`, written
 * `redis://[user]:password@host:port/db` (or `rediss://` for TLS). A backend that declares `connection` keeps it and
 * never reads this. The same function is copied into each app-plugin-*-redis package, which cannot import one another.
 */
export interface RedisUrlConnection {
  readonly host: string;
  readonly port?: number;
  readonly username?: string;
  readonly password?: string;
  readonly db?: number;
  readonly tls?: boolean;
}

/** `REDIS_URL` from `env`, or undefined when it is unset or blank. */
export function redisUrlFromEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  const value = env.REDIS_URL?.trim();
  return value ? value : undefined;
}

/** Splits a `redis://` or `rediss://` URL; throws a TypeError that never repeats the URL (it holds the password). */
export function parseRedisUrl(url: string): RedisUrlConnection {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError('REDIS_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:')
    throw new TypeError('REDIS_URL must start with redis:// or rediss://.');
  if (!parsed.hostname) throw new TypeError('REDIS_URL has no host.');
  const db = parsed.pathname.replace(/^\//u, '');
  if (db !== '' && !/^\d+$/u.test(db))
    throw new TypeError('REDIS_URL database must be a number.');
  return {
    host: parsed.hostname,
    ...(parsed.port ? { port: Number(parsed.port) } : {}),
    ...(parsed.username
      ? { username: decodeURIComponent(parsed.username) }
      : {}),
    ...(parsed.password
      ? { password: decodeURIComponent(parsed.password) }
      : {}),
    ...(db ? { db: Number(db) } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: true } : {}),
  };
}

/** The connection of a backend entry: its own when declared, else the one `REDIS_URL` describes, else undefined. */
export function connectionOrRedisUrl<T>(
  declared: T | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): T | RedisUrlConnection | undefined {
  if (declared !== undefined) return declared;
  const url = redisUrlFromEnvironment(env);
  return url === undefined ? undefined : parseRedisUrl(url);
}
