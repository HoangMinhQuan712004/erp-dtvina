import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { userManagementServiceToken } from '@nocobase/app-plugin-users/server';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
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
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import {
  UserAdminError,
  userAdminServiceToken,
  type UserActor,
} from '../users/admin.js';
import { guardError } from '../users/account-guard.js';
import { neverSignedIn } from '../users/list-columns.js';
import {
  FAILURE_WINDOW_MS,
  LOCKED_CODE,
  MANY_FAILURES,
  SUMMARY_LIMIT,
  loginLockServiceToken,
} from '../users/login-lock.js';
import { countUsers } from '../users/sorted-list.js';

/**
 * What the Xác thực page (System settings) needs from the server beyond the Authentication plugin's read-only routes
 * (xac-thuc/brief-dung.md, đợt 1): one summary of the people who need help signing in, the unlock of a locked account
 * and the reset link an administrator sends in the person's place. Each route checks its own `user` action; mounting
 * under `/api` authenticates nothing.
 */
const USERS = { type: 'user', id: '*' };

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;
const requires = (action: string) =>
  createMiddleware(async (context, next) => {
    await authzOf(context).require({ resource: USERS, action });
    await next();
  });

const UserParams = z.object({ userId: z.string().min(1).max(64) }).strict();
const Person = z.object({
  id: z.string(),
  name: z.string(),
  username: z.string().nullable(),
  email: z.string(),
  failedCount: z.number(),
  lastFailedAt: z.string().nullable(),
  blockedUntil: z.string().nullable(),
  initialPasswordSetAt: z.string().nullable(),
});
const People = z.object({ total: z.number(), items: z.array(Person) });
const Summary = z.object({
  blocked: People,
  manyFailures: People,
  initialPassword: People,
  invitations: z
    .object({ pending: z.number(), expired: z.number() })
    .nullable(),
  neverSignedIn: z.number(),
  disabled: z.number(),
  limits: z.object({
    allowConsecutiveLoginAttempts: z.number(),
    allowLoginAfterFail: z.number(),
    manyFailures: z.number(),
    windowHours: z.number(),
    listLimit: z.number(),
  }),
});
const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

export const authSupportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = app.container.resolve(databaseManagerToken);
    const lock = () => app.container.resolve(loginLockServiceToken);
    const admin = () => app.container.resolve(userAdminServiceToken);
    const audit = () =>
      app.container.has(auditServiceToken)
        ? app.container.resolve(auditServiceToken)
        : undefined;

    router.use('/erp/authentication/*', auth.required(), authz.middleware());
    router.use(
      '/erp/users/:userId/unlock',
      auth.required(),
      authz.middleware(),
    );
    router.use(
      '/erp/users/:userId/sendResetLink',
      auth.required(),
      authz.middleware(),
    );

    const actorOf = async (context: Context): Promise<UserActor> => {
      const access = authzOf(context);
      return {
        id: access.identity.principal.id,
        unrestricted: (await access.snapshot()).unrestricted,
      };
    };

    /** The person the route acts on; a deleted account or a service account is not found. */
    const personOf = async (userId: string) => {
      const row = await database
        .connection()
        .query.selectFrom('user')
        .select(['id', 'name', 'email', 'kind', 'disabledAt', 'deletedAt'])
        .where('id', '=', userId)
        .executeTakeFirst<{
          id: string;
          name: string;
          email: string;
          kind: string;
          disabledAt: unknown;
          deletedAt: unknown;
        }>();
      if (!row || row.deletedAt || row.kind !== 'person')
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'USER_NOT_FOUND',
          domain: 'users',
          message: 'No such account.',
        });
      return row;
    };

    const guarded = async (
      action: 'update' | 'reset-password',
      target: string,
      actor: UserActor,
    ) => {
      try {
        await admin().assertAllowed(action, target, actor);
      } catch (error) {
        if (error instanceof UserAdminError) {
          if (error.reason === 'USER_NOT_FOUND')
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: error.reason,
              domain: 'users',
              message: error.message,
            });
          if (error.reason === 'USER_IN_USE') throw error;
          throw guardError(error.reason, error.message);
        }
        throw error;
      }
    };

    router.get(
      '/erp/authentication/summary',
      requires('read'),
      describeRoute({
        tags: ['Authentication'],
        summary: 'Who needs help signing in, for the Xác thực page',
        description: `\`blocked\` (locked now, with \`blockedUntil\`), \`manyFailures\` (${MANY_FAILURES} or more wrong passwords in the last 24 hours and not locked), \`initialPassword\` (still the password an administrator set); each at most ${SUMMARY_LIMIT} rows with the full \`total\`. \`invitations\` counts the open invitations (null without \`user\` invite), \`neverSignedIn\` and \`disabled\` count people, and \`limits\` are the two lock settings of config.yml (\`loginLock\`). A fixed number of queries whatever the number of people. Requires \`user\` read.`,
        operationId: 'getErpAuthenticationSummary',
        responses: { '200': dataResponse(Summary), ...errors },
      }),
      async (context) => {
        const connection = database.connection();
        const canInvite = await authzOf(context)
          .can({ resource: USERS, action: 'invite' })
          .catch(() => false);
        const [blocked, manyFailures, initialPassword, never, disabled, open] =
          await Promise.all([
            lock().blocked(),
            lock().manyFailures(),
            lock().initialPassword(),
            countUsers(connection, { where: [neverSignedIn] }),
            countUsers(connection, { status: 'disabled' }),
            canInvite
              ? app.container
                  .resolve(userManagementServiceToken)
                  .listInvitations()
              : Promise.resolve(undefined),
          ]);
        const limits = lock().limits;
        return context.json({
          data: {
            blocked,
            manyFailures,
            initialPassword,
            invitations: open
              ? {
                  pending: open.filter((row) => row.status === 'pending')
                    .length,
                  expired: open.filter((row) => row.status === 'expired')
                    .length,
                }
              : null,
            neverSignedIn: never,
            disabled,
            limits: {
              allowConsecutiveLoginAttempts:
                limits.allowConsecutiveLoginAttempts,
              allowLoginAfterFail: limits.allowLoginAfterFail,
              manyFailures: MANY_FAILURES,
              windowHours: FAILURE_WINDOW_MS / 3_600_000,
              listLimit: SUMMARY_LIMIT,
            },
          },
        });
      },
    );

    router.post(
      '/erp/users/:userId/unlock',
      requires('update'),
      describeRoute({
        tags: ['Authentication'],
        summary: 'Let a locked account sign in again',
        description: `Clears the wrong-password counter and the lock (\`${LOCKED_CODE}\` on sign-in); writes \`user.unlock\` to the audit trail when something was locked or counted. \`unlocked\` is false when there was nothing to clear. The guards of the Users page apply (only a system administrator unlocks one). Requires \`user\` update.`,
        operationId: 'unlockErpUser',
        responses: {
          '200': dataResponse(
            z.object({ userId: z.string(), unlocked: z.boolean() }),
          ),
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      async (context) => {
        const { userId } = context.req.valid('param');
        const person = await personOf(userId);
        const actor = await actorOf(context);
        await guarded('update', userId, actor);
        const before = await lock().stateOfUser(userId);
        const unlocked = await lock().clearFailures(userId);
        if (unlocked)
          await audit()?.recordStandalone({
            category: 'admin',
            action: 'user.unlock',
            actor: { type: 'user', id: actor.id },
            objectType: 'user',
            objectId: userId,
            objectLabel: person.name,
            changes: {
              details: {
                failedCount: before?.failedCount ?? 0,
                wasBlocked: Boolean(
                  before?.blockedUntil &&
                  before.blockedUntil.getTime() > Date.now(),
                ),
              },
            },
          });
        return context.json({ data: { userId, unlocked } });
      },
    );

    router.post(
      '/erp/users/:userId/sendResetLink',
      requires('reset-password'),
      describeRoute({
        tags: ['Authentication'],
        summary: 'Send the person a link to choose a new password',
        description:
          "Runs the Authentication plugin's own forgotten-password flow for this account, as if the person had asked, and writes `user.sendResetLink` to the audit trail. 400 `PASSWORD_RESET_UNAVAILABLE` with `metadata.conditions` (`enabled`, `sender`, `origin`, each `yes` or `missing`) when that flow cannot run; 400 `ACCOUNT_DISABLED` for a disabled account. The plugin answers the same whatever happens to the mail, so a 200 means the request was handed over, not that the mail arrived. Requires `user` reset-password.",
        operationId: 'sendErpUserResetLink',
        responses: {
          '200': dataResponse(
            z.object({ userId: z.string(), requested: z.boolean() }),
          ),
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('param', UserParams),
      async (context) => {
        const { userId } = context.req.valid('param');
        const person = await personOf(userId);
        const actor = await actorOf(context);
        await guarded('reset-password', userId, actor);
        if (person.disabledAt)
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'ACCOUNT_DISABLED',
            domain: 'users',
            message: 'This account is disabled; enable it first.',
          });
        const diagnosis = auth.passwordResetDiagnosis();
        if (!diagnosis.available) {
          const conditions = [
            {
              key: 'enabled',
              state:
                diagnosis.enabled && !diagnosis.disabled ? 'yes' : 'missing',
            },
            { key: 'sender', state: diagnosis.sender ? 'yes' : 'missing' },
            {
              key: 'origin',
              state: diagnosis.publicOrigin ? 'yes' : 'missing',
            },
            ...(diagnosis.passwordSignIn
              ? []
              : [{ key: 'passwordSignIn', state: 'missing' }]),
          ];
          const missing = conditions
            .filter((condition) => condition.state === 'missing')
            .map((condition) => condition.key);
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'PASSWORD_RESET_UNAVAILABLE',
            domain: 'users',
            message: `Forgotten-password mail cannot run yet; missing: ${missing.join(', ')}.`,
            metadata: { conditions },
          });
        }
        const identity = app.config.get<AppIdentityConfig>('app');
        const origin = identity?.publicOrigin;
        // The request goes where the plugin's own route would receive it: this request's address with the path of
        // Better Auth's endpoint, so any base path in front of /api is kept.
        const target = new URL(context.req.url);
        target.pathname = target.pathname.replace(
          /\/api\/erp\/users\/[^/]+\/sendResetLink$/u,
          '/api/auth/request-password-reset',
        );
        target.search = '';
        const response = await auth.handler(
          new Request(target, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: origin ?? target.origin,
            },
            body: JSON.stringify({
              email: person.email,
              redirectTo: `${origin ?? target.origin}${identity?.publicBasePath ?? ''}/reset-password`,
            }),
          }),
        );
        if (!response.ok)
          throw new ApiError({
            status: 'FAILED_PRECONDITION',
            reason: 'PASSWORD_RESET_REFUSED',
            domain: 'users',
            message: 'The password reset flow refused the request.',
          });
        await audit()?.recordStandalone({
          category: 'admin',
          action: 'user.sendResetLink',
          actor: { type: 'user', id: actor.id },
          objectType: 'user',
          objectId: userId,
          objectLabel: person.name,
        });
        return context.json({ data: { userId, requested: true } });
      },
    );

    return router;
  });
