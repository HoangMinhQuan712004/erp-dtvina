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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { aiSetupServiceToken } from '../agents/setup-status.js';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const SetupSchema = z
  .object({
    connected: z.boolean().meta({
      description:
        'A runner was heard from in the last ten minutes, or a model service is enabled.',
    }),
    agentReady: z.boolean().meta({
      description:
        'People can chat without choosing an agent: the team default agent is enabled, or a model service answers.',
    }),
    assistantGranted: z.boolean().meta({
      description:
        'A role other than the administrator’s holds "Dùng trợ lý AI" and someone receives it.',
    }),
  })
  .meta({ ref: 'AiAssistantSetup' });

const ActivitySchema = z
  .object({
    recent: z.array(
      z.object({
        id: z.string(),
        at: z.string().meta({ description: 'When the run was queued (ISO).' }),
        person: z.string().nullable().meta({ description: 'Who woke it.' }),
        agentId: z.string(),
        agentName: z.string().nullable(),
        status: z.string(),
        durationMs: z.number().nullable(),
      }),
    ),
    runsByAgent: z.record(z.string(), z.number()),
    days: z.number(),
  })
  .meta({ ref: 'AiAssistantActivity' });

const CostSchema = z.record(z.string(), z.number()).nullable();
const MonthSchema = z.object({
  from: z.string(),
  to: z.string(),
  runs: z.number().int(),
  failedRuns: z.number().int(),
  failuresByReason: z.record(z.string(), z.number()),
  cost: CostSchema,
  askers: z.number().int(),
  runDurationP50Ms: z.number().nullable(),
  daily: z.array(z.number().int()),
  costByAgent: z.array(z.object({ agentId: z.string(), cost: CostSchema })),
});
const FiguresSchema = z
  .object({
    month: MonthSchema,
    previous: MonthSchema,
    eligible: z.number().int(),
    queuedByAgent: z.record(z.string(), z.number()),
    runsByAgent: z.record(z.string(), z.number()),
    askers: z.object({
      top: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          runs: z.number().int(),
          unit: z.string().optional(),
        }),
      ),
      otherPeople: z.number().int(),
      otherRuns: z.number().int(),
    }),
  })
  .meta({ ref: 'AiAssistantFigures' });

/**
 * `/api/aiAssistant/setup`: the "Bắt đầu" band of System settings › AI (docs/design/lam-lai-ai.md, mục 2.2). Read with
 * the permission of the Agent page (`agents.agents` read). Three flags only: never a name, an address or a count.
 */
export const aiAssistantRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    router.use('/aiAssistant/*', auth.required(), authz.middleware());

    router.get(
      '/aiAssistant/setup',
      async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: 'agents.agents' },
          action: 'read',
        });
        await next();
      },
      describeRoute({
        tags: ['AI assistant'],
        summary: 'How far the AI assistant set-up has got',
        description:
          'Three yes/no answers for the "Bắt đầu" band: something to answer with is connected, an agent is ready to talk to, and some role may use the assistant.',
        operationId: 'aiAssistantSetupGet',
        responses: {
          '200': dataResponse(SetupSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const data = await app.container.resolve(aiSetupServiceToken).read();
        return context.json({ data });
      },
    );

    router.get(
      '/aiAssistant/activity',
      async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: 'agents.agents' },
          action: 'read',
        });
        await next();
      },
      describeRoute({
        tags: ['AI assistant'],
        summary: 'Recent AI runs and each agent’s runs in 30 days',
        description:
          'The latest runs (when, who, which agent, how long, how it ended) and the number of runs of each agent in the last 30 days, for the Overview tab. It never carries what was asked or answered.',
        operationId: 'aiAssistantActivityGet',
        responses: {
          '200': dataResponse(ActivitySchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const data = await app.container
          .resolve(aiSetupServiceToken)
          .activity();
        return context.json({ data });
      },
    );

    router.get(
      '/aiAssistant/figures',
      async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id: 'agents.agents' },
          action: 'read',
        });
        await next();
      },
      describeRoute({
        tags: ['AI assistant'],
        summary:
          'This month and last month of AI runs, the people who may ask, the runs waiting',
        description:
          'Counts for the Overview tab: runs, failed runs by reason, cost per currency, people who asked and the middle run time for the calendar month so far and the one before, the people who receive a role with "Dùng trợ lý AI", and the runs waiting for a runner by agent. Never what was asked or answered.',
        operationId: 'aiAssistantFiguresGet',
        responses: {
          '200': dataResponse(FiguresSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const user = (context.var as { auth?: { user?: { id?: unknown } } })
          .auth?.user;
        const data = await app.container
          .resolve(aiSetupServiceToken)
          .figures(typeof user?.id === 'string' ? user.id : '');
        return context.json({ data });
      },
    );

    return router;
  });
