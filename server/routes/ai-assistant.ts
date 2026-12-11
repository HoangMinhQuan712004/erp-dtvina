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

    return router;
  });
