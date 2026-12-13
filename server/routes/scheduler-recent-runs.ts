import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

/** The settings item of the scheduler plugin that guards its schedules and runs (`SCHEDULER_SETTINGS_ID`). */
const SETTINGS = { type: 'settings', id: 'scheduler.schedules' } as const;
const RUNS = 14;
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Strips = z.record(
  z.string(),
  z.array(
    z.object({
      status: z.string(),
      startedAt: z.string(),
      finishedAt: z.string().nullable(),
    }),
  ),
);

/**
 * `/api/schedulerRecentRuns`: the last 14 runs of every schedule, newest first, in one answer (System settings › Tác vụ
 * định kỳ draws a strip of squares per task from it). The scheduler plugin's own `occurrences` list is one page over all
 * schedules, so a task that runs every five minutes would fill it and leave the others' strips empty. Reading needs
 * the same `scheduler.schedules` read the plugin's own routes ask for.
 */
export const schedulerRecentRunsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    router.use('/schedulerRecentRuns', auth.required(), authz.middleware());

    router.get(
      '/schedulerRecentRuns',
      describeRoute({
        tags: ['Scheduler'],
        summary: 'The last 14 runs of every scheduled task',
        description:
          'An object keyed by schedule id; each value lists up to 14 runs, newest first, with `status`, `startedAt` and `finishedAt`.',
        operationId: 'schedulerRecentRuns',
        responses: {
          '200': dataResponse(Strips),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        await authzOf(context).require({ resource: SETTINGS, action: 'read' });
        const { query } = app.container
          .resolve(databaseManagerToken)
          .connection();
        const schedules = await query
          .selectFrom('schedule_definitions')
          .select(['id'])
          .execute<{ id: string }>();
        const data: Record<
          string,
          { status: string; startedAt: string; finishedAt: string | null }[]
        > = {};
        await Promise.all(
          schedules.map(async ({ id }) => {
            const runs = await query
              .selectFrom('schedule_occurrences')
              .select(['status', 'startedAt', 'finishedAt'])
              .where('scheduleId', '=', id)
              .orderBy('startedAt', 'desc')
              .limit(RUNS)
              .execute<{
                status: string;
                startedAt: Date | string;
                finishedAt: Date | string | null;
              }>();
            data[String(id)] = runs.map((run) => ({
              status: run.status,
              startedAt: new Date(run.startedAt).toISOString(),
              finishedAt: run.finishedAt
                ? new Date(run.finishedAt).toISOString()
                : null,
            }));
          }),
        );
        return context.json({ data });
      },
    );
    return router;
  });
