import {
  jobsRedisInspectorToken,
  JobsRedisInspectorError,
  type BackendStatus,
  type FailedJobView,
  type RedisBackendView,
} from '@erp2/app-plugin-jobs-redis/server';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  listResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import type { JobsConfig } from '@nocobase/jobs';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import { JOBS_SETTINGS } from '../providers/background-jobs.js';

const SETTINGS = { type: 'settings', id: JOBS_SETTINGS.id } as const;
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

// http-api.md: a job that is no longer failed is a state that forbids the retry (400 FAILED_PRECONDITION).
const STATUS = {
  'backend-not-found': 'NOT_FOUND',
  'queue-not-found': 'NOT_FOUND',
  'job-not-found': 'NOT_FOUND',
  'job-not-failed': 'FAILED_PRECONDITION',
  'redis-unavailable': 'UNAVAILABLE',
} as const satisfies Record<JobsRedisInspectorError['reason'], string>;

async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof JobsRedisInspectorError)
      throw new ApiError({
        status: STATUS[error.reason],
        reason: error.reason.toUpperCase().replaceAll('-', '_'),
        domain: 'backgroundJobs',
        message: error.message,
      });
    throw error;
  }
}

const BackendSchema = z
  .object({
    name: z.string(),
    isDefault: z.boolean(),
    namespace: z.string(),
    target: z
      .string()
      .meta({ description: '`host:port/db`, never credentials.' }),
    concurrency: z.number(),
    attempts: z.number(),
  })
  .meta({ ref: 'BackgroundJobsBackend' }) satisfies z.ZodType<RedisBackendView>;

const OverviewSchema = z.object({
  defaultName: z.string().nullable().meta({
    description: '`jobs.default`; null when unset (built-in memory).',
  }),
  defaultAdapter: z
    .string()
    .meta({ description: 'The adapter background work runs on by default.' }),
  inspectable: z
    .boolean()
    .meta({ description: 'Whether the Redis inspector is registered.' }),
  backends: z.array(BackendSchema),
});

const Counts = z.object({
  waiting: z.number(),
  active: z.number(),
  delayed: z.number(),
  prioritized: z.number(),
  failed: z.number(),
  completed: z.number(),
});
const StatusSchema = BackendSchema.extend({
  queues: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(['jobs', 'schedule']),
      scope: z.string(),
      openedAt: z.string(),
      counts: Counts,
      oldestWaitingAt: z.string().optional().meta({
        description:
          'When the oldest waiting job was queued; absent when none waits.',
      }),
      workers: z.array(
        z.object({
          process: z.string(),
          address: z.string(),
          ageSeconds: z.number(),
          idleSeconds: z.number(),
        }),
      ),
      schedules: z
        .array(
          z.object({
            jobName: z.string(),
            cron: z.string().optional(),
            every: z.number().optional(),
            tz: z.string().optional(),
            limit: z.number().optional(),
            iterationCount: z.number().optional(),
            nextRunAt: z.string().optional(),
            lastRun: z
              .object({
                jobId: z.string(),
                outcome: z.enum(['completed', 'failed']),
                scheduledAt: z.string(),
                finishedAt: z.string(),
                error: z.string().optional(),
              })
              .optional(),
            history: z
              .array(
                z.object({
                  outcome: z.enum(['completed', 'failed']),
                  scheduledAt: z.string(),
                  finishedAt: z.string(),
                }),
              )
              .optional()
              .meta({ description: 'The last 14 firings, newest first.' }),
          }),
        )
        .optional(),
    }),
  ),
  doneByQueue: z.record(z.string(), z.number()).meta({
    description: 'Jobs finished in the last 24 hours by queue name.',
  }),
  doneByHour: z.array(z.object({ at: z.number(), count: z.number() })).meta({
    description: 'Jobs finished in each of the last 24 hours, oldest first.',
  }),
}) satisfies z.ZodType<BackendStatus>;

const FailedJobSchema = z.object({
  id: z.string(),
  jobName: z.string(),
  failedReason: z.string(),
  stack: z.array(z.string()),
  attemptsMade: z.number(),
  enqueuedAt: z.string(),
  processedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  requestedBy: z.string().optional().meta({
    description:
      'The id of the person whose request queued the job; absent for work nobody asked for.',
  }),
}) satisfies z.ZodType<FailedJobView>;
const FailedJobWithName = FailedJobSchema.extend({
  requestedByName: z.string().nullable().meta({
    description:
      'The name of that person; null when nobody asked or the account is gone.',
  }),
});

const BackendParams = z.object({ backend: z.string().min(1).max(64) }).strict();
const JobParams = BackendParams.extend({
  jobId: z.string().min(1).max(200),
}).strict();
const FailedQuery = z
  .object({
    queue: z.string().min(1).max(300),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
const RetryInput = z.object({ queue: z.string().min(1).max(300) }).strict();

const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '503': apiErrorResponse(503),
  '500': apiErrorResponse(500),
};

/**
 * `/api/backgroundJobs`: System settings › Việc nền (docs/design/redis-plugins.md). Reads the Redis jobs backend
 * through the inspector of `@erp2/app-plugin-jobs-redis`; reading needs `settings:jobs.backend` read, retrying a
 * failed job its retry, and each retry is written to the audit trail.
 */
/**
 * The readable name of a queue for the audit trail: ordinary task queues are `jobs/<base64url(JSON [scope])>`,
 * schedule queues are the scope itself.
 */
function queueScope(queue: string): string {
  if (!queue.startsWith('jobs/')) return queue;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(queue.slice('jobs/'.length), 'base64url').toString('utf8'),
    );
    return Array.isArray(parsed) && typeof parsed[0] === 'string'
      ? parsed[0]
      : queue;
  } catch {
    return queue;
  }
}

export const backgroundJobsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const inspector = () =>
      app.container.has(jobsRedisInspectorToken)
        ? app.container.resolve(jobsRedisInspectorToken)
        : undefined;
    const required = () => {
      const found = inspector();
      if (!found)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'BACKEND_NOT_FOUND',
          domain: 'backgroundJobs',
          message: 'The Redis jobs plugin is not registered.',
        });
      return found;
    };
    const allowed = (action: (typeof JOBS_SETTINGS.actions)[number]) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({ resource: SETTINGS, action });
        await next();
      });

    router.use('/backgroundJobs', auth.required(), authz.middleware());
    router.use('/backgroundJobs/*', auth.required(), authz.middleware());

    router.get(
      '/backgroundJobs',
      allowed('read'),
      describeRoute({
        tags: ['BackgroundJobs'],
        summary: 'Show which jobs backend background work runs on',
        description:
          'The selected `jobs.default` and its adapter, and every `jobs.backends` entry on the redis adapter. Connection credentials are never returned.',
        operationId: 'backgroundJobsGetOverview',
        responses: { '200': dataResponse(OverviewSchema), ...errors },
      }),
      (context) => {
        const jobs = app.config.get<JobsConfig>('jobs');
        const defaultName = jobs?.default ?? null;
        const defaultAdapter =
          (defaultName ? jobs?.backends?.[defaultName]?.adapter : undefined) ??
          'memory';
        const found = inspector();
        return context.json({
          data: {
            defaultName,
            defaultAdapter,
            inspectable: Boolean(found),
            backends: found ? [...found.listBackends().backends] : [],
          },
        });
      },
    );

    router.get(
      '/backgroundJobs/backends/:backend',
      allowed('read'),
      describeRoute({
        tags: ['BackgroundJobs'],
        summary:
          'Show the queues, workers and schedules of a Redis jobs backend',
        description:
          'Each queue an executor has opened, with its counts by state, the worker connections (`host:pid`) and, for schedule queues, every rule with its next and last run.',
        operationId: 'backgroundJobsGetBackend',
        responses: { '200': dataResponse(StatusSchema), ...errors },
      }),
      apiValidator('param', BackendParams),
      async (context) => {
        const { backend } = context.req.valid('param');
        const data = await translate(() => required().getBackend(backend));
        return context.json({ data });
      },
    );

    router.get(
      '/backgroundJobs/backends/:backend/failedJobs',
      allowed('read'),
      describeRoute({
        tags: ['BackgroundJobs'],
        summary: 'List the failed jobs of a queue',
        description:
          'Newest first, with the failure message, the first lines of the stack trace and the attempts made. Payloads are not returned.',
        operationId: 'backgroundJobsListFailedJobs',
        responses: { '200': listResponse(FailedJobWithName), ...errors },
      }),
      apiValidator('param', BackendParams),
      apiValidator('query', FailedQuery),
      async (context) => {
        const { backend } = context.req.valid('param');
        const { queue, offset, limit } = context.req.valid('query');
        const page = await translate(() =>
          required().listFailedJobs(backend, queue, { offset, limit }),
        );
        const ids = [
          ...new Set(page.items.flatMap((job) => job.requestedBy ?? [])),
        ];
        const names = new Map<string, string>();
        if (ids.length)
          for (const row of await app.container
            .resolve(databaseManagerToken)
            .connection()
            .query.selectFrom('user')
            .select(['id', 'name'])
            .where('id', 'in', ids)
            .execute<{ id: string; name: string }>())
            names.set(String(row.id), row.name);
        return context.json({
          data: page.items.map((job) => ({
            ...job,
            requestedByName: job.requestedBy
              ? (names.get(job.requestedBy) ?? null)
              : null,
          })),
          meta: { total: page.total, offset, limit },
        });
      },
    );

    router.post(
      '/backgroundJobs/backends/:backend/failedJobs/:jobId/discard',
      allowed('retry'),
      describeRoute({
        tags: ['BackgroundJobs'],
        summary: 'Skip a failed job for good',
        description:
          'Removes the failed job so it never runs again ("Bỏ qua"). Needs the same permission as retrying. 400 FAILED_PRECONDITION when the job is not failed any more. Written to the audit trail.',
        operationId: 'backgroundJobsDiscardFailedJob',
        responses: {
          '204': emptyResponse('Removed.'),
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('param', JobParams),
      apiValidator('json', RetryInput),
      async (context) => {
        const { backend, jobId } = context.req.valid('param');
        const { queue } = context.req.valid('json');
        await translate(() =>
          required().discardFailedJob(backend, queue, jobId),
        );
        if (app.container.has(auditServiceToken))
          await app.container.resolve(auditServiceToken).recordStandalone({
            category: 'admin',
            action: 'jobs.discard',
            objectType: 'jobs.backend',
            objectId: jobId.slice(0, 64),
            objectLabel: queueScope(queue),
            changes: { details: { backend, queue, jobId } },
          });
        return context.body(null, 204);
      },
    );

    router.post(
      '/backgroundJobs/backends/:backend/failedJobs/:jobId/retry',
      allowed('retry'),
      describeRoute({
        tags: ['BackgroundJobs'],
        summary: 'Retry a failed job',
        description:
          'Moves the failed job back to waiting so a worker runs it again. 400 FAILED_PRECONDITION when the job is not failed any more. Written to the audit trail.',
        operationId: 'backgroundJobsRetryFailedJob',
        responses: {
          '204': emptyResponse('Queued again.'),
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('param', JobParams),
      apiValidator('json', RetryInput),
      async (context) => {
        const { backend, jobId } = context.req.valid('param');
        const { queue } = context.req.valid('json');
        await translate(() => required().retryFailedJob(backend, queue, jobId));
        if (app.container.has(auditServiceToken))
          await app.container.resolve(auditServiceToken).recordStandalone({
            category: 'admin',
            action: 'jobs.retry',
            objectType: 'jobs.backend',
            // `audit_events.object_id` is 64 characters wide, and a queue name plus a job id is longer than that on PostgreSQL;
            // the queue is the label and the whole of it is in `details`.
            objectId: jobId.slice(0, 64),
            objectLabel: queueScope(queue),
            changes: { details: { backend, queue, jobId } },
          });
        return context.body(null, 204);
      },
    );

    return router;
  });
