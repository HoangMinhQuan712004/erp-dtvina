import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';

/** Deletes the key only while it still holds this acquisition's token. */
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
/** Extends the key only while it still holds this acquisition's token; never recreates a missing key. */
const EXTEND = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;

export interface LockCommands {
  /** `SET key token NX PX ttl`: true only when this call created the key. */
  acquire(key: string, token: string, ttlMs: number): Promise<boolean>;
  /** Compare-and-delete: true when this token's key was deleted, false when it was no longer ours. */
  release(key: string, token: string): Promise<boolean>;
  /** Compare-and-pexpire: true when this token's key was extended, false when it was no longer ours. */
  extend(key: string, token: string, ttlMs: number): Promise<boolean>;
}

interface ScriptedRedis extends Redis {
  nbConcurrencyRelease(key: string, token: string): Promise<number>;
  nbConcurrencyExtend(key: string, token: string, ttl: number): Promise<number>;
}

/** Scripts run by EVALSHA with an EVAL fallback, so a restarted server with an empty script cache still works. */
export function createLockCommands(client: Redis): LockCommands {
  client.defineCommand('nbConcurrencyRelease', {
    numberOfKeys: 1,
    lua: RELEASE,
  });
  client.defineCommand('nbConcurrencyExtend', {
    numberOfKeys: 1,
    lua: EXTEND,
  });
  const scripted = client as ScriptedRedis;
  return {
    async acquire(key, token, ttlMs) {
      return (await client.set(key, token, 'PX', ttlMs, 'NX')) === 'OK';
    },
    async release(key, token) {
      return (await scripted.nbConcurrencyRelease(key, token)) === 1;
    },
    async extend(key, token, ttlMs) {
      return (await scripted.nbConcurrencyExtend(key, token, ttlMs)) === 1;
    },
  };
}

/** 128 random bits per acquisition: a holder can only ever release or extend the key it set itself. */
export function createLockToken(): string {
  return randomBytes(16).toString('base64url');
}
