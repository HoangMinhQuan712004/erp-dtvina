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
  cliRoute,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { ReportError } from '../accounting/reports/shared.js';
import { AI_REPORT_ACTION, AI_REPORTS } from '../ai-reports/catalog.js';
import { AI_REPORT_WORDS } from '../ai-reports/catalog-words.js';
import {
  AiReportError,
  aiReportReaderToken,
  type AiReportActor,
} from '../ai-reports/service.js';

const tags = ['AI reports'];
const DOMAIN = 'accounting';
const anyData = z.record(z.string(), z.unknown());
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
// A person (session or API key) or an agent's run: the command line of an agent on a runner calls these with its run token.
const security: Record<string, string[]>[] = [
  { cookieAuth: [] },
  { apiKeyAuth: [] },
  { runToken: [] },
];

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const pascal = (key: string): string =>
  key
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

function actorOf(context: Context): AiReportActor {
  const authz = authzOf(context);
  const user = (
    context.var as {
      auth?: { user?: { username?: string | null; email?: string } };
    }
  ).auth?.user;
  const account = user?.username || user?.email;
  return {
    userId: authz.identity.principal.id,
    ...(account ? { account } : {}),
    channel: 'cli',
    can: (request) => authz.can(request),
  };
}

/** The reader's refusals as the standard API errors. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (caught) {
    if (caught instanceof AiReportError)
      throw new ApiError({
        status:
          caught.status === 403
            ? 'PERMISSION_DENIED'
            : caught.status === 404
              ? 'NOT_FOUND'
              : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
      });
    if (caught instanceof ReportError)
      throw new ApiError({
        status:
          caught.status === 404
            ? 'NOT_FOUND'
            : caught.status === 409
              ? 'FAILED_PRECONDITION'
              : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
        ...(caught.status === 409 ? { httpStatus: 409 } : {}),
        ...(caught.metadata ? { metadata: caught.metadata } : {}),
      });
    throw caught;
  }
}

/**
 * `POST /api/ai/reports/<report>`: the accounting reports as commands of the application's command line
 * (`erp2 report <report>`), for an AI agent on a runner and for the person who asks. Each is a read, sent as POST because the
 * filters hold lists. Every route installs `auth.required({ scopedKeys: true })` (a run's credential is a scoped key), lets the reader check `accounting.reports` view for the asker, and
 * answers what the chat tools answer: the figures of the screens, cut to 200 rows, with the source and an audit row
 * (`.agents/rules/agents.md`, "AI đọc dữ liệu"). Hidden from the manifest of anyone without that permission (`x-cli.action`).
 */
export const aiReportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    for (const entry of AI_REPORTS) {
      const words = AI_REPORT_WORDS[entry.key];
      router.post(
        `/ai/reports/${entry.key}`,
        // A run on a runner calls with its run credential, which the authentication plugin counts as a scoped key; plain
        // `auth.required()` refuses those with 403 SCOPED_KEY_FORBIDDEN (seen 2026-12-09, the first run on the VPS runner).
        // Accepting them is safe here: `authz.middleware()` carries the key's scope and the reader checks `accounting.reports`
        // view for every call, so a key reads only what both its holder and its scope allow.
        auth.required({ scopedKeys: true }),
        authz.middleware(),
        describeRoute({
          tags,
          summary: words.title,
          description: `${words.description} Needs \`accounting.reports\` view.`,
          operationId: `aiReport${pascal(entry.key)}`,
          security,
          ...cliRoute({
            command: `report ${entry.key}`,
            action: AI_REPORT_ACTION,
            identities: ['person', 'run'],
          }),
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('json', entry.input),
        async (context) => {
          const data = await translate(() =>
            app.container
              .resolve(aiReportReaderToken)
              .read(
                actorOf(context),
                entry.key,
                (context.req.valid as (target: 'json') => unknown)('json'),
              ),
          );
          return context.json({ data });
        },
      );
    }
    return router;
  });
