// Derived from the open-source NocoBase queue package before the Redis backend was extracted, nocobase/nocobase
// commit 5ce4a7c307 (2026-10-28): packages/libs/queue/src/naming.ts at 5ce4a7c307^. Unchanged, so queues written by
// that implementation, or by any implementation keeping its rules, are reached again under the same keys.
import { createHash } from 'node:crypto';

export interface RedisQueueIdentity {
  /** BullMQ `prefix`: a hash tag keeps every key of the queue in one Cluster slot. */
  readonly prefix: string;
  /** BullMQ queue name. */
  readonly name: string;
}

/**
 * The physical BullMQ queue of a logical queue. Namespace and queue name decide it; the configuration key does not,
 * so renaming a backend entry or re-pointing `queue.default` keeps the same jobs.
 */
export function redisQueueIdentity(
  namespace: string,
  queue: string,
): RedisQueueIdentity {
  const digest = createHash('sha256')
    .update(JSON.stringify([namespace, queue]))
    .digest('hex');
  return {
    prefix: `nbq:{${digest}}`,
    name: `q-${Buffer.from(queue, 'utf8').toString('base64url')}`,
  };
}

/** What BullMQ stores in `job.data`; the message itself is opaque JSON text. */
export interface QueueMessageEnvelope {
  readonly version: 1;
  readonly payload: string;
}

export function encodeEnvelope(text: string): QueueMessageEnvelope {
  return { version: 1, payload: text };
}

/** Accepts only the envelope this backend writes. */
export function decodeEnvelope(data: unknown): string {
  if (
    typeof data !== 'object' ||
    data === null ||
    (data as { version?: unknown }).version !== 1 ||
    typeof (data as { payload?: unknown }).payload !== 'string'
  ) {
    throw new TypeError('The queued job does not hold a version 1 envelope.');
  }
  return (data as QueueMessageEnvelope).payload;
}
