import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { apiKeyUsageOf } from '../security/api-key-usage.js';

const Query = z
  .object({
    ids: z
      .string()
      .min(1)
      .max(2000)
      .transform((value) => [
        ...new Set(
          value
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ])
      .pipe(z.array(z.string().max(64)).min(1).max(50)),
  })
  .strict();

const Usage = z.record(
  z.string(),
  z.object({
    /** Calls per day, today first, seven entries. */
    days: z.array(z.number()),
    total: z.number(),
  }),
);

const DAYS = 7;

const userOf = (context: Context): string => {
  const id = (context.var as { auth?: { user?: { id?: unknown } } }).auth?.user
    ?.id;
  if (typeof id !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'apiKeyUsage',
      message: 'Sign in to see your keys.',
    });
  return id;
};

/**
 * `/api/me/apiKeyUsage?ids=a,b`: the calls the caller's own keys made in the last 7 days
 * (docs/design/vong-3-in-an-ca-nhan.md). An id of a key that is not the caller's is left out of the answer, the same as
 * an id that does not exist, so one person cannot learn how much another person's key is used. The count comes from the
 * per-day Redis counter (`server/security/api-key-usage.ts`), never from a database row per call.
 */
export const apiKeyUsageRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    router.use('/me/apiKeyUsage', auth.required());

    router.get(
      '/me/apiKeyUsage',
      describeRoute({
        tags: ['API keys'],
        summary: "Calls the caller's own keys made in the last 7 days",
        description:
          "Query `ids`: up to 50 key ids, comma separated. Keys that are not the caller's are left out. Each entry has `days` (today first) and `total`.",
        operationId: 'getMyApiKeyUsage',
        responses: {
          '200': dataResponse(Usage),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', Query),
      async (context) => {
        const me = userOf(context);
        const { ids } = context.req.valid('query');
        const owned = await database
          .connection()
          .query.selectFrom('apikey')
          .select(['id'])
          .where('referenceId', '=', me)
          .where('id', 'in', ids)
          .execute<{ id: string }>();
        const counted = await apiKeyUsageOf(app).counts(
          owned.map((row) => row.id),
          DAYS,
        );
        return context.json({
          data: Object.fromEntries(
            Object.entries(counted).map(([id, days]) => [
              id,
              { days, total: days.reduce((sum, n) => sum + n, 0) },
            ]),
          ),
        });
      },
    );

    return router;
  });
