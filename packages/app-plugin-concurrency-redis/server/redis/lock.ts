import {
  ConcurrentAbortError,
  ConcurrentAcquireError,
  ConcurrentConfigurationError,
  type AcquireOptions,
  type ConcurrentOptions,
  type Lease,
  type Lock,
} from '@nocobase/concurrency';

import type { LocalGate } from './gate.js';

/** The same option and millisecond checks the local Mutex applies, so a call valid on one backend is valid on both. */
function optionsObject(value: unknown, field: string): void {
  if (value === undefined) return;
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null) ||
    Reflect.ownKeys(value).some((key) => key !== field)
  )
    throw new ConcurrentConfigurationError('Invalid concurrency options.');
}
function milliseconds(value: unknown, zero: boolean): void {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < (zero ? 0 : 1) ||
    value > 2147483647
  )
    throw new ConcurrentConfigurationError(
      'Expected an integer millisecond value within the supported timer range.',
    );
}
export function validateLockCreation(
  name: unknown,
  options: ConcurrentOptions | undefined,
): void {
  if (typeof name !== 'string' || !name.length)
    throw new ConcurrentConfigurationError(
      'Resource name must be a non-empty string.',
    );
  optionsObject(options, 'ttl');
  const override = options?.ttl;
  if (override !== undefined) milliseconds(override, false);
}

/** One native acquisition: resolves a releaser, undefined for an explicit busy answer, or rejects. */
export type NativeAcquire = (
  timeoutMs: number | undefined,
  signal: AbortSignal,
) => Promise<(() => Promise<void>) | undefined>;

export interface RedisLockContext {
  readonly shutdownSignal: AbortSignal;
  /** Runs one request through the shared `startAcquire` and tracks its completion. */
  request(options: {
    signal: AbortSignal;
    acquire: (
      signal: AbortSignal,
    ) => Promise<(() => Promise<void>) | undefined>;
  }): Promise<Lease | undefined>;
}

function request(
  acquire: NativeAcquire,
  context: RedisLockContext,
  timeout: number | undefined,
  options: AcquireOptions | undefined,
): Promise<Lease | undefined> {
  optionsObject(options, 'signal');
  // Read once: a getter that changes later must not change which signal cancels this request.
  const originalSignal = options?.signal;
  if (originalSignal !== undefined && !(originalSignal instanceof AbortSignal))
    throw new ConcurrentConfigurationError('Expected an AbortSignal.');
  if (timeout !== undefined) milliseconds(timeout, true);
  const signal = originalSignal
    ? AbortSignal.any([originalSignal, context.shutdownSignal])
    : context.shutdownSignal;
  return context.request({ signal, acquire: () => acquire(timeout, signal) });
}

export function createRedisLock(
  acquire: NativeAcquire,
  context: RedisLockContext,
): Lock {
  return {
    async lock(options) {
      const lease = await request(acquire, context, undefined, options);
      if (!lease)
        throw new ConcurrentAcquireError(
          'Ordinary acquisition returned no lease.',
        );
      return lease;
    },
    async tryLock(timeoutMs = 0, options) {
      return request(acquire, context, timeoutMs, options);
    },
  };
}

export const POLL_INITIAL_MS = 5;
export const POLL_MAX_MS = 100;

/** Full-jitter exponential backoff between busy answers, capped so a cross-process handoff waits at most ~100 ms. */
export function pollDelay(attempt: number): number {
  const ceiling = Math.min(POLL_MAX_MS, POLL_INITIAL_MS * 2 ** attempt);
  return Math.max(1, Math.round(ceiling / 2 + (Math.random() * ceiling) / 2));
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new ConcurrentAbortError('Concurrency acquisition was aborted.'));
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      reject(new ConcurrentAbortError('Concurrency acquisition was aborted.'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Takes the local slot with the same budget rules as the local Mutex: none waits, zero tries once, positive waits. */
export async function enterGate(
  gate: LocalGate,
  timeout: number | undefined,
  signal: AbortSignal,
): Promise<boolean> {
  if (timeout === 0) {
    if (signal.aborted)
      throw new ConcurrentAbortError('Concurrency acquisition was aborted.');
    return gate.tryAcquire();
  }
  return gate.acquire(signal, timeout);
}
