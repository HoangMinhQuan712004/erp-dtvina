import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';

/** The most sessions one person's list returns; older ones have long expired in practice. */
const LIMIT = 100;

const Session = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  expiresAt: z.string(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  /** True for the session that made this request. */
  current: z.boolean(),
});

interface Who {
  readonly userId: string;
  readonly sessionId: string | undefined;
}

const whoOf = (context: Context): Who => {
  const auth = (
    context.var as {
      auth?: { user?: { id?: unknown }; session?: { id?: unknown } };
    }
  ).auth;
  const userId = auth?.user?.id;
  if (typeof userId !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'meSessions',
      message: 'Sign in to see your sessions.',
    });
  return {
    userId,
    sessionId:
      typeof auth?.session?.id === 'string' ? auth.session.id : undefined,
  };
};

const iso = (value: unknown) =>
  (value instanceof Date ? value : new Date(String(value))).toISOString();

interface SessionRow {
  id: string;
  token: string;
  createdAt: unknown;
  updatedAt: unknown;
  expiresAt: unknown;
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * `/api/me/sessions`: the sign-in sessions of the caller (docs/design/vong-3-in-an-ca-nhan.md, "Tài khoản và bảo mật").
 * No route takes a user id, so a session of another person can neither be listed nor ended: asking to end one answers
 * 404 exactly as for a session that does not exist. The token never leaves the server. Ending goes through Better Auth's
 * internal adapter, which also clears the session copies it caches. An administrator ends someone else's sessions at
 * `POST /api/users/:userId/revokeSessions`, not here.
 */
export const meSessionsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    const audit = () => {
      try {
        return app.container.resolve(auditServiceToken);
      } catch {
        return undefined;
      }
    };
    router.use('/me/sessions', auth.required());
    router.use('/me/sessions/*', auth.required());

    const rows = (userId: string): Promise<SessionRow[]> =>
      database
        .connection()
        .query.selectFrom('session')
        .select([
          'id',
          'token',
          'createdAt',
          'updatedAt',
          'expiresAt',
          'ipAddress',
          'userAgent',
        ])
        .where('userId', '=', userId)
        .where('expiresAt', '>', new Date())
        .orderBy('updatedAt', 'desc')
        .limit(LIMIT)
        .execute<SessionRow>();

    const end = async (tokens: readonly string[]) => {
      const context = (await auth.administrationContext()) as unknown as {
        internalAdapter: { deleteSession(token: string): Promise<void> };
      };
      for (const token of tokens)
        await context.internalAdapter.deleteSession(token);
    };

    const record = (who: Who, action: string, count: number) =>
      audit()
        ?.recordStandalone({
          category: 'security',
          action,
          actor: { type: 'user', id: who.userId },
          objectType: 'user',
          objectId: who.userId,
          changes: { details: { sessions: count } },
        })
        .catch(() => undefined);

    router.get(
      '/me/sessions',
      describeRoute({
        tags: ['Account'],
        summary: "The caller's active sign-in sessions",
        description:
          'Unexpired sessions of the signed-in person, latest activity first, at most 100: `id`, `createdAt`, `updatedAt` (last activity), `expiresAt`, `ipAddress`, `userAgent` and `current` (the session making this request). Never the token.',
        operationId: 'listMySessions',
        responses: {
          '200': dataResponse(z.array(Session)),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const who = whoOf(context);
        return context.json({
          data: (await rows(who.userId)).map((row) => ({
            id: row.id,
            createdAt: iso(row.createdAt),
            updatedAt: iso(row.updatedAt),
            expiresAt: iso(row.expiresAt),
            ipAddress: row.ipAddress ?? null,
            userAgent: row.userAgent ?? null,
            current: row.id === who.sessionId,
          })),
        });
      },
    );

    router.post(
      '/me/sessions/revokeOthers',
      describeRoute({
        tags: ['Account'],
        summary: 'End every session of the caller except the current one',
        operationId: 'revokeMyOtherSessions',
        responses: {
          '200': dataResponse(z.object({ revoked: z.number() })),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const who = whoOf(context);
        const others = (await rows(who.userId)).filter(
          (row) => row.id !== who.sessionId,
        );
        await end(others.map((row) => row.token));
        if (others.length)
          await record(who, 'auth.otherSessionsRevoke', others.length);
        return context.json({ data: { revoked: others.length } });
      },
    );

    router.post(
      '/me/sessions/:sessionId/revoke',
      describeRoute({
        tags: ['Account'],
        summary: 'End one session of the caller',
        description:
          "Answers 404 for a session that is not the caller's, the same as for one that does not exist. Ending the current session signs the caller out.",
        operationId: 'revokeMySession',
        responses: {
          '204': emptyResponse('Ended.'),
          '401': apiErrorResponse(401),
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const who = whoOf(context);
        const id = context.req.param('sessionId') ?? '';
        const target = (await rows(who.userId)).find((row) => row.id === id);
        if (!target)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'SESSION_NOT_FOUND',
            domain: 'meSessions',
            message: 'No such session.',
          });
        await end([target.token]);
        await record(who, 'auth.sessionRevoke', 1);
        return context.body(null, 204);
      },
    );

    return router;
  });
