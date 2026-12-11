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
        }),
      )
      .meta({ description: 'Broken first.' }),
  })
  .meta({ ref: 'SystemStatus' });

const Query = z.object({ refresh: z.enum(['true', 'false']).optional() }).strict();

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

    return router;
  });
