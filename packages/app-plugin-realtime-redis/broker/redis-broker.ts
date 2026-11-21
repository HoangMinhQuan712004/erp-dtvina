// Derived from the open-source NocoBase Redis realtime broker, removed from @nocobase/realtime in
// nocobase/nocobase commit f28f1e85f8 (2026-10-30): packages/libs/realtime/src/server/redis-broker.ts at f28f1e85f8^.
// Adapted to the current RealtimeBroker contract of @nocobase/realtime 1.x. Channel and envelopes are unchanged.
// Changes from that source: bounded, jittered reconnect delays instead of ioredis' linear default, and one
// connection-error report per outage instead of one per reconnect attempt.
import { Redis, type RedisOptions } from 'ioredis';
import {
  REALTIME_MAX_MESSAGE_BYTES,
  validateRealtimeTopic,
} from '@nocobase/realtime/protocol';
import type {
  RealtimeBroker,
  RealtimeBrokerCallbacks,
  RealtimeBrokerControl,
  RealtimeBrokerEvent,
  RealtimeBrokerState,
} from '@nocobase/realtime/server';

/** Connection options handed to ioredis. Offline queues and automatic resend are always turned off. */
export type RedisRealtimeConnectionOptions = Omit<
  RedisOptions,
  | 'lazyConnect'
  | 'enableOfflineQueue'
  | 'maxRetriesPerRequest'
  | 'autoResubscribe'
  | 'autoResendUnfulfilledCommands'
  | 'retryStrategy'
  | 'keyPrefix'
>;

export interface RedisRealtimeBrokerOptions {
  /** Every process that should see each other's events uses the same namespace and Redis endpoint. */
  readonly namespace: string;
  readonly connection?: RedisRealtimeConnectionOptions;
  /** How long `setup()` waits for both connections and the subscription. Defaults to 5000 ms. */
  readonly setupTimeoutMs?: number;
  /** Upper bound of the jittered reconnect delay. Defaults to 2000 ms. */
  readonly maxReconnectDelayMs?: number;
  /** Receives connection and decoding problems. Never receives connection options or credentials. */
  readonly onError?: (error: unknown) => void;
}

/** The Pub/Sub channel of a namespace; unchanged from the open-source broker so replicas interoperate. */
export function redisRealtimeChannel(namespace: string): string {
  return `nocobase:realtime:${namespace}`;
}

const DEFAULT_SETUP_TIMEOUT_MS = 5_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RECONNECT_DELAY_MS = 2_000;
const MAX_ENVELOPE_BYTES = REALTIME_MAX_MESSAGE_BYTES * 2;

/** Redis Pub/Sub is transient. A successful publish is admission, not delivery. */
export function createRedisRealtimeBroker(
  options: RedisRealtimeBrokerOptions,
): RealtimeBroker {
  if (typeof options.namespace !== 'string' || !options.namespace.trim())
    throw new TypeError('Realtime namespace is required.');
  const namespace = options.namespace;
  const channel = redisRealtimeChannel(namespace);
  const maxReconnectDelay =
    options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS;
  let publisher: Redis | undefined;
  let subscriber: Redis | undefined;
  let listener: ((event: RealtimeBrokerEvent) => Promise<void>) | undefined;
  let callbacks: RealtimeBrokerCallbacks | undefined;
  let subscribed = false;
  let generation = 0;
  let closed = false;
  let everReady = false;
  // One report per outage: ioredis emits an error on every failed reconnect attempt.
  let outageReported = false;
  let state: RealtimeBrokerState = 'connecting';
  const waiters = new Set<{ resolve(): void; reject(error: Error): void }>();

  function report(error: unknown): void {
    try {
      options.onError?.(error);
    } catch {
      /* Logging must not break recovery. */
    }
  }
  function reportConnectionError(error: unknown): void {
    if (closed || outageReported) return;
    outageReported = true;
    report(error);
  }
  function notify(callback: (() => void) | undefined): void {
    try {
      callback?.();
    } catch (error) {
      report(error);
    }
  }
  function update(): void {
    const next: RealtimeBrokerState = closed
      ? 'closed'
      : subscribed && publisher?.status === 'ready'
        ? 'ready'
        : everReady
          ? 'recovering'
          : 'connecting';
    if (next === state) return;
    state = next;
    notify(() => callbacks?.onStateChange(state));
    if (state === 'ready') {
      const recovered = everReady;
      everReady = true;
      outageReported = false;
      for (const waiter of [...waiters]) waiter.resolve();
      // The core answers this with a resync, so open browsers reauthorize and reread what they missed.
      if (recovered) notify(() => callbacks?.onRecovery());
    }
  }
  function retryDelay(times: number): number {
    // Exponential with full jitter, so replicas do not reconnect in lockstep after a Redis restart.
    const ceiling = Math.min(maxReconnectDelay, 50 * 2 ** Math.min(times, 16));
    return Math.max(10, Math.round(Math.random() * ceiling));
  }
  function createConnections(): void {
    const connection: RedisOptions = {
      ...options.connection,
      commandTimeout:
        options.connection?.commandTimeout ?? DEFAULT_COMMAND_TIMEOUT_MS,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      autoResubscribe: false,
      autoResendUnfulfilledCommands: false,
      retryStrategy: retryDelay,
    };
    publisher = new Redis(connection);
    subscriber = new Redis(connection);
    publisher.on('ready', update);
    publisher.on('close', update);
    subscriber.on('close', () => {
      generation += 1;
      subscribed = false;
      update();
    });
    subscriber.on('ready', () => {
      const current = ++generation;
      const client = subscriber!;
      void client.subscribe(channel).then(
        () => {
          if (closed || current !== generation) return;
          subscribed = true;
          update();
        },
        (error: unknown) => {
          report(error);
          if (!closed && current === generation) client.disconnect(true);
        },
      );
    });
    subscriber.on('message', (receivedChannel: string, data: string) => {
      if (closed || receivedChannel !== channel || !subscribed) return;
      try {
        const message = parseEnvelope(data, namespace);
        if (!message) return;
        if (message.type === 'control')
          notify(() => callbacks?.onControl(message.control));
        else void listener?.(message.event).catch(report);
      } catch (error) {
        report(error);
      }
    });
    for (const client of [publisher, subscriber]) {
      client.on('error', reportConnectionError);
      // A failed first attempt keeps reconnecting through retryStrategy; setup() bounds the wait.
      void client.connect().catch(reportConnectionError);
    }
  }
  async function publish(value: Envelope): Promise<void> {
    if (closed || state !== 'ready' || !publisher)
      throw new Error('Realtime Redis broker is not ready.');
    const envelopeNamespace =
      value.type === 'event' ? value.event.namespace : value.control.namespace;
    if (envelopeNamespace !== namespace)
      throw new Error('Realtime Redis namespace mismatch.');
    const encoded = JSON.stringify(value);
    if (new TextEncoder().encode(encoded).byteLength > MAX_ENVELOPE_BYTES)
      throw new Error('Realtime Redis message is too large.');
    // Deliberately do not retry: a lost reply does not prove Redis rejected it.
    await publisher.publish(channel, encoded);
  }
  return {
    setup(receive, hooks) {
      if (closed)
        return Promise.reject(new Error('Realtime Redis broker is closed.'));
      listener = receive;
      callbacks = hooks;
      notify(() => callbacks?.onStateChange(state));
      if (!publisher) createConnections();
      if (state === 'ready') return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => waiter.reject(new Error('Realtime Redis setup timed out.')),
          options.setupTimeoutMs ?? DEFAULT_SETUP_TIMEOUT_MS,
        );
        const waiter = {
          resolve() {
            clearTimeout(timer);
            waiters.delete(waiter);
            resolve();
          },
          reject(error: Error) {
            clearTimeout(timer);
            waiters.delete(waiter);
            reject(error);
          },
        };
        waiters.add(waiter);
      });
    },
    publish: (event) => publish({ type: 'event', event }),
    publishControl: (control) => publish({ type: 'control', control }),
    shutdown() {
      closed = true;
      generation += 1;
      update();
      for (const waiter of [...waiters])
        waiter.reject(new Error('Realtime Redis broker is closed.'));
      publisher?.disconnect();
      subscriber?.disconnect();
      listener = undefined;
      callbacks = undefined;
      return Promise.resolve();
    },
  };
}

type Envelope =
  | { type: 'event'; event: RealtimeBrokerEvent }
  | { type: 'control'; control: RealtimeBrokerControl };

/** Accepts only envelopes of this namespace; anything malformed is dropped rather than delivered. */
function parseEnvelope(data: string, namespace: string): Envelope | undefined {
  if (new TextEncoder().encode(data).byteLength > MAX_ENVELOPE_BYTES) return;
  const value: unknown = JSON.parse(data);
  if (!record(value)) return;
  const body =
    value.type === 'event'
      ? value.event
      : value.type === 'control'
        ? value.control
        : undefined;
  if (!record(body) || body.namespace !== namespace || !identifier(body.origin))
    return;
  if (value.type === 'control') {
    if (
      (body.kind !== 'disconnect-user' && body.kind !== 'disconnect-session') ||
      !identifier(body.subjectId)
    )
      return;
    return {
      type: 'control',
      control: {
        origin: body.origin,
        namespace,
        kind: body.kind,
        subjectId: body.subjectId,
      },
    };
  }
  if (
    !identifier(body.eventId) ||
    typeof body.topic !== 'string' ||
    typeof body.publishedAt !== 'string' ||
    !Number.isFinite(Date.parse(body.publishedAt)) ||
    !Object.hasOwn(body, 'payload') ||
    (body.userId !== undefined && !identifier(body.userId))
  )
    return;
  validateRealtimeTopic(body.topic);
  return {
    type: 'event',
    event: {
      eventId: body.eventId,
      origin: body.origin,
      namespace,
      topic: body.topic,
      publishedAt: body.publishedAt,
      payload: body.payload,
      userId: body.userId,
    },
  };
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}
