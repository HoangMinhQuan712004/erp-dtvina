import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { JOBS_SETTINGS } from '../providers/background-jobs.js';
import { CHECK_KEYS, LEVELS } from '../system-status/checks.js';
import { RANGE_KEYS, SERIES_KEYS } from '../system-status/series.js';
import { systemStatusServiceToken } from '../system-status/service.js';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const StatusSchema = z
  .object({
    level: z.enum(LEVELS).meta({ description: 'The worst of the checks.' }),
    problems: z
      .number()
      .int()
      .meta({ description: 'How many checks are not `ok`.' }),
    checkedAt: z.string(),
    checks: z
      .array(
        z.object({
          key: z.enum(CHECK_KEYS),
          level: z.enum(LEVELS),
          code: z
            .string()
            .meta({ description: 'Which sentence describes the finding.' }),
          params: z
            .record(z.string(), z.union([z.string(), z.number()]))
            .optional()
            .meta({ description: 'Counts and ISO times of the sentence.' }),
          since: z.string().optional().meta({
            description:
              'When the check last changed to this level; only for a check that is not `ok`, and only once the ten minute job has seen it.',
          }),
        }),
      )
      .meta({ description: 'Broken first.' }),
  })
  .meta({ ref: 'SystemStatus' });

const Point = z.tuple([z.number(), z.number()]).meta({
  description: '[start of the stretch in epoch milliseconds, the number].',
});
const Episode = z.object({
  from: z.number(),
  to: z.number(),
  level: z.enum(LEVELS),
});
const byseries = <T extends z.ZodType>(item: T) =>
  z.object(
    Object.fromEntries(SERIES_KEYS.map((key) => [key, item])) as Record<
      (typeof SERIES_KEYS)[number],
      T
    >,
  );

const SeriesSchema = z
  .object({
    range: z.enum(RANGE_KEYS),
    from: z.string(),
    to: z.string(),
    stepMs: z.number().int().meta({ description: 'Length of one point.' }),
    firstAt: z.string().nullable().meta({
      description: 'When the first number was taken; null before any.',
    }),
    series: byseries(z.array(Point).max(200)).meta({
      description:
        'The numbers of each row of the chart, at most 200 points each; a stretch with no number has no point.',
    }),
    episodes: byseries(z.array(Episode)).meta({
      description:
        'The stretches of each row that were worth a look or broken.',
    }),
  })
  .meta({ ref: 'SystemStatusSeries' });

const OverviewSchema = z
  .object({
    figures: z.object({
      emailSent: z.number().int().optional(),
      emailFailed: z.number().int().optional(),
      dbSizeMb: z.number().optional(),
      dbConnectionsUsed: z.number().int().optional(),
      dbConnectionsMax: z.number().int().optional(),
      jobsDone: z.number().int().optional(),
      jobsFailed: z.number().int().optional(),
      ramUsedBytes: z.number().optional(),
      ramTotalBytes: z.number().optional(),
      diskFreeBytes: z.number().optional(),
      diskTotalBytes: z.number().optional(),
    }),
    alerts: z.object({
      recipients: z.array(z.object({ id: z.string(), name: z.string() })),
      lastAlertAt: z.string().nullable(),
      afterRuns: z.number().int(),
    }),
    server: z.object({
      version: z.string(),
      uptimeSeconds: z.number().int(),
      processes: z.number().int().optional(),
      checkEveryMinutes: z.number().int(),
    }),
  })
  .meta({ ref: 'SystemStatusOverview' });

const ErrorRoutesSchema = z
  .array(
    z.object({
      method: z.string(),
      route: z.string(),
      count: z.number().int(),
      lastAt: z.number().meta({ description: 'Epoch milliseconds.' }),
      status: z.number().int(),
      sample: z.string().optional(),
    }),
  )
  .meta({ ref: 'SystemStatusErrorRoutes' });

const SeriesQuery = z.object({ range: z.enum(RANGE_KEYS).optional() }).strict();

const Query = z
  .object({ refresh: z.enum(['true', 'false']).optional() })
  .strict();

/**
 * `/api/systemStatus`: System settings › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5). Read with the
 * permission of the background jobs page. Never returns an error message, an address or a bucket name.
 */
export const systemStatusRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    router.use('/systemStatus', auth.required(), authz.middleware());
    router.use('/systemStatus/series', auth.required(), authz.middleware());
    router.use('/systemStatus/overview', auth.required(), authz.middleware());
    router.use('/systemStatus/errors', auth.required(), authz.middleware());
    const mayRead = async (context: Context, next: () => Promise<void>) => {
      await authzOf(context).require({
        resource: { type: 'settings', id: JOBS_SETTINGS.id },
        action: 'read',
      });
      await next();
    };

    router.get(
      '/systemStatus',
      async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: JOBS_SETTINGS.id },
          action: 'read',
        });
        await next();
      },
      describeRoute({
        tags: ['SystemStatus'],
        summary: 'Check whether backups, email, jobs, files, AI and disk work',
        description:
          'Runs the checks, each with 3 seconds to answer, and remembers the result for 30 seconds; `refresh=true` asks for a new run.',
        operationId: 'systemStatusGet',
        responses: {
          '200': dataResponse(StatusSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', Query),
      async (context) => {
        const { refresh } = context.req.valid('query');
        const data = await app.container
          .resolve(systemStatusServiceToken)
          .read({ refresh: refresh === 'true' });
        return context.json({ data });
      },
    );

    router.get(
      '/systemStatus/series',
      async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: JOBS_SETTINGS.id },
          action: 'read',
        });
        await next();
      },
      describeRoute({
        tags: ['SystemStatus'],
        summary: 'The numbers behind the chart of System status',
        description:
          'Every row of the chart over `range` (24h, 7d, 30d or 90d; default 7d), merged into at most 200 points each, with the stretches that were not good. Read with the permission of the system status page.',
        operationId: 'systemStatusSeries',
        responses: {
          '200': dataResponse(SeriesSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', SeriesQuery),
      async (context) => {
        const { range } = context.req.valid('query');
        const data = await app.container
          .resolve(systemStatusServiceToken)
          .series(range ?? '7d');
        return context.json({ data });
      },
    );

    router.get(
      '/systemStatus/overview',
      mayRead,
      describeRoute({
        tags: ['SystemStatus'],
        summary: 'The numbers beside the rows of System status',
        description:
          'Mails sent, database connections and jobs done in 24 hours, who is told when a check breaks and when they were last told, the version, the time the process has run and the processes working on jobs. A number nobody can read is left out.',
        operationId: 'systemStatusOverview',
        responses: {
          '200': dataResponse(OverviewSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const data = await app.container
          .resolve(systemStatusServiceToken)
          .overview();
        return context.json({ data });
      },
    );

    router.get(
      '/systemStatus/errors',
      mayRead,
      describeRoute({
        tags: ['SystemStatus'],
        summary: 'The routes that answered a server error in the last 24 hours',
        description:
          'One row per method and route pattern (never the path with ids), most failures first, with the time of the last one and a short sample of what went wrong. Kept in Redis for 25 hours, shared by every process.',
        operationId: 'systemStatusErrors',
        responses: {
          '200': dataResponse(ErrorRoutesSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const data = await app.container
          .resolve(systemStatusServiceToken)
          .errorRoutes();
        return context.json({ data });
      },
    );

    return router;
  });
