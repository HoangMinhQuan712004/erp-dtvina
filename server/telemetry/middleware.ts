import { trace } from '@opentelemetry/api';
import type { Application } from '@nocobase/app-server/application';
import { loggingToken } from '@nocobase/app-server/logging';
import {
  defineHttpMiddleware,
  getRequestId,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

import { clientAddressOf } from '../security/client-address.js';
import {
  requestTelemetryStore,
  type RequestCaller,
  type RequestTelemetry,
} from './request-store.js';
import { installSqlTrace, sqlTraceEnabled } from './sql-trace.js';

/** A request slower than this is logged as a warning, to look up later (logging.md, "Yêu cầu chậm"). */
export const SLOW_REQUEST_MS = 1000;

/**
 * Requests that are long by nature: Excel import and export, file transfer, realtime connections. They are not
 * logged as slow, and the collector drops them from the p95 alert by the same `erp.long_running` attribute.
 */
const longRunning = [
  /^\/api\/realtime(?:\/|$)/u,
  /\/(?:export|import)s?(?:\/|$)/iu,
  /^\/api\/(?:files|attachments|storage)(?:\/|$)/u,
  /\/(?:download|upload)(?:\/|$)/iu,
  /\/commentFiles(?:\/|$)/u,
];

/** The route template Hono matched, such as `/api/users/:userId`; never the concrete path, which may carry ids. */
export function routeTemplate(context: Context): string {
  let concrete: string | undefined;
  let wildcard = '*';
  for (const { path } of context.req.matchedRoutes) {
    if (!path.endsWith('*')) concrete = path;
    else if (path.length > wildcard.length) wildcard = path;
  }
  return concrete ?? wildcard;
}

function callerOf(context: Context): RequestCaller | undefined {
  const auth = (context.var as Record<string, unknown>).auth as
    | {
        user?: {
          id?: unknown;
          name?: unknown;
          username?: unknown;
          email?: unknown;
        };
        session?: { id?: unknown };
      }
    | null
    | undefined;
  if (!auth?.user) return undefined;
  return {
    userId: typeof auth.user.id === 'string' ? auth.user.id : undefined,
    userName: typeof auth.user.name === 'string' ? auth.user.name : undefined,
    account:
      typeof auth.user.username === 'string' && auth.user.username
        ? auth.user.username
        : typeof auth.user.email === 'string'
          ? auth.user.email
          : undefined,
    sessionId:
      typeof auth.session?.id === 'string' ? auth.session.id : undefined,
    apiKey: Boolean(context.req.header('x-api-key')),
  };
}

/**
 * One id across log, trace and audit (logging.md, "Một mã cho cả ba nơi"): when a trace is active its id becomes the
 * request id, which `getRequestId` then returns everywhere, the `x-request-id` header and every error body included.
 * It also names the server span after the route template, tags it with the caller's ids, and warns about slow requests.
 * Registered before the request logger so the logger and every handler see the same id.
 */
export const requestTelemetryMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/telemetry/request',
  register(router, app) {
    const logger = app.container.resolve(loggingToken).getLogger('request');
    router.use('*', async (context: Context, next: Next) => {
      const span = trace.getActiveSpan();
      const traceId = span?.spanContext().traceId;
      if (traceId && !/^0+$/u.test(traceId)) context.set('requestId', traceId);
      const startedAt = performance.now();
      const store: RequestTelemetry = {
        caller: () => callerOf(context),
        requestId: getRequestId(context),
        ip: clientAddressOf(context),
        userAgent: context.req.header('user-agent')?.slice(0, 1024),
        ...(context.req.method === 'GET' ? { reading: true as const } : {}),
      };
      // Measuring aid (sql-trace.ts), off unless PERF_SQL_TRACE=1.
      if (sqlTraceEnabled) {
        store.sqlTrace = { count: 0, ms: 0, slowestMs: 0 };
        await installSqlTrace(app);
      }
      await requestTelemetryStore.run(store, async () => {
        await next();
        if (store.sqlTrace) {
          context.header('x-sql-count', String(store.sqlTrace.count));
          context.header('x-sql-ms', String(Math.round(store.sqlTrace.ms)));
          context.header(
            'x-sql-slowest-ms',
            String(Math.round(store.sqlTrace.slowestMs)),
          );
          if (store.sqlTrace.slowest)
            context.header(
              'x-sql-slowest',
              encodeURIComponent(store.sqlTrace.slowest.slice(0, 600)),
            );
        }
        after(context, span, startedAt);
      });
    });

    function after(
      context: Context,
      span: ReturnType<typeof trace.getActiveSpan>,
      startedAt: number,
    ): void {
      const path = context.req.path;
      if (path !== '/api' && !path.startsWith('/api/')) return;
      const route = routeTemplate(context);
      const durationMs = Math.round(performance.now() - startedAt);
      const caller = callerOf(context);
      const isLong = longRunning.some((pattern) => pattern.test(path));
      if (span) {
        span.updateName(`${context.req.method} ${route}`);
        span.setAttribute('http.route', route);
        if (caller?.userId) span.setAttribute('enduser.id', caller.userId);
        if (caller?.sessionId)
          span.setAttribute('session.id', caller.sessionId);
        if (caller?.apiKey) span.setAttribute('erp.api_key', true);
        if (isLong) span.setAttribute('erp.long_running', true);
      }
      if (durationMs > SLOW_REQUEST_MS && !isLong)
        logger.warn(
          { req: { method: context.req.method, path: route }, durationMs },
          `${context.req.method} ${route} slow`,
        );
    }
  },
});
