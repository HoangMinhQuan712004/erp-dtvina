import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Who a request acts for, filled in by the telemetry middleware once authentication has run. The pino log hook in
 * `instrument.ts` reads it so every log line of the request carries the caller's ids, and never names or emails.
 */
export interface RequestTelemetry {
  /** Reads the caller lazily: authentication runs inside each route, after this store is created. */
  caller?: () => RequestCaller | undefined;
  /** The request id, equal to the trace id when tracing is on (logging.md, "Một mã cho cả ba nơi"). */
  readonly requestId?: string;
  /** The client address, behind trusted proxies only (audit.md, "IP và thiết bị"). */
  readonly ip?: string;
  readonly userAgent?: string;
  /** A `GET`: it writes nothing, so it may be handed shared values (providers/collection-read-cache.ts). */
  readonly reading?: true;
  /**
   * Values a service computes once per request, such as the organisation snapshot that several permission checks of
   * one request read (build-plan.md, phase 5). Created on first use.
   */
  memo?: Map<string, unknown>;
  /** Present only while `PERF_SQL_TRACE=1` (sql-trace.ts): the request's statement count and database time. */
  sqlTrace?: { count: number; ms: number; slowestMs: number; slowest?: string };
}

/** Runs `compute` once per request for `key` and shares its promise; outside a request it runs every time. */
export function memoizePerRequest<T>(
  key: string,
  compute: () => Promise<T>,
): Promise<T> {
  const store = requestTelemetryStore.getStore();
  if (!store) return compute();
  store.memo ??= new Map();
  const existing = store.memo.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const value = compute();
  store.memo.set(key, value);
  // A failed read is not kept, so a later check in the same request tries again.
  value.catch(() => store.memo?.delete(key));
  return value;
}

export interface RequestCaller {
  readonly userId?: string;
  /** The caller's display name, from the session; the audit trail keeps it as it reads at write time. */
  readonly userName?: string;
  /** The username, or the email when there is none: the account the audit trail shows under the name. */
  readonly account?: string;
  readonly sessionId?: string;
  readonly apiKey?: boolean;
}

export const requestTelemetryStore: AsyncLocalStorage<RequestTelemetry> =
  new AsyncLocalStorage<RequestTelemetry>();

/** The log fields for the current request's caller; empty outside a request or before authentication. */
export function callerLogFields(): Record<string, string | boolean> {
  const caller = requestTelemetryStore.getStore()?.caller?.();
  if (!caller) return {};
  const fields: Record<string, string | boolean> = {};
  if (caller.userId) fields.user_id = caller.userId;
  if (caller.sessionId) fields.session_id = caller.sessionId;
  if (caller.apiKey) fields.api_key = true;
  return fields;
}
