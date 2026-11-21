import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import { loggingToken } from '@nocobase/app-server/logging';
import {
  ApiError,
  apiBodyLimitMiddleware,
  apiErrorResponse,
  apiValidator,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono } from 'hono';
import { z } from 'zod';

/** The largest report accepted; a stack trace of a bundled client fits well within it. */
export const CLIENT_ERROR_BODY_LIMIT = 16 * 1024;
/** Reports per signed-in user per minute, counted in this process (the application runs on one server). */
export const CLIENT_ERROR_RATE_LIMIT = 30;
const WINDOW_MS = 60_000;

const text = (max: number) => z.string().max(max);

/**
 * One browser error. The client strips query strings from the page, sends each distinct error once per session, and
 * never sends field values; the server still truncates and logs only these fields (logging.md, "Lỗi trên trình duyệt").
 */
export const ClientErrorReport = z
  .object({
    kind: z.enum(['error', 'unhandledrejection', 'render']),
    message: text(2000),
    name: text(200).optional(),
    stack: text(8000).optional(),
    source: text(500).optional(),
    page: text(500),
    appVersion: text(100).optional(),
    fingerprint: text(128),
  })
  .strict();

export function createClientErrorRateLimiter(
  max = CLIENT_ERROR_RATE_LIMIT,
  now: () => number = Date.now,
): (userId: string) => boolean {
  const windows = new Map<string, { start: number; count: number }>();
  return (userId) => {
    const time = now();
    if (windows.size > 10_000)
      for (const [key, window] of windows)
        if (time - window.start >= WINDOW_MS) windows.delete(key);
    const window = windows.get(userId);
    if (!window || time - window.start >= WINDOW_MS) {
      windows.set(userId, { start: time, count: 1 });
      return true;
    }
    window.count += 1;
    return window.count <= max;
  };
}

export const clientErrorRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const logger = app.container.resolve(loggingToken).getLogger('client');
    const allow = createClientErrorRateLimiter();

    router.use(
      '/clientErrors',
      apiBodyLimitMiddleware(CLIENT_ERROR_BODY_LIMIT),
      auth.required(),
    );
    router.post(
      '/clientErrors',
      describeRoute({
        tags: ['Telemetry'],
        summary: 'Report an error raised in the browser',
        description:
          'Logged under the `client` source with the page, the application version and the reporting user id. Requires a session; limited to 16 KB and 30 reports per user per minute.',
        operationId: 'reportClientError',
        responses: {
          '204': emptyResponse('The report was logged.'),
          '401': apiErrorResponse(401),
          '413': apiErrorResponse(413),
          '429': apiErrorResponse(429),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', ClientErrorReport),
      (context) => {
        const session = (context.var as { auth?: { user?: { id?: string } } })
          .auth;
        const userId = session?.user?.id ?? 'unknown';
        if (!allow(userId))
          throw new ApiError({
            status: 'RESOURCE_EXHAUSTED',
            reason: 'CLIENT_ERROR_RATE_LIMITED',
            domain: 'telemetry',
            message: 'Too many browser error reports; try again in a minute.',
          });
        const report = context.req.valid('json');
        logger.warn(
          {
            client: {
              kind: report.kind,
              name: report.name,
              message: report.message,
              stack: report.stack,
              source: report.source,
              page: report.page.split(/[?#]/u)[0],
              appVersion: report.appVersion,
              fingerprint: report.fingerprint,
              userId,
            },
          },
          `browser ${report.kind}: ${report.message.slice(0, 200)}`,
        );
        return context.body(null, 204);
      },
    );
    return router;
  });
