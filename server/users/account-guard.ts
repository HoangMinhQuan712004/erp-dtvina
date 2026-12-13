import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

import {
  userAdminServiceToken,
  type UserAdminAction,
  type UserGuardReason,
} from './admin.js';
import { transferApprovalsOnLock } from './lock.js';

type Middleware = (context: Context, next: Next) => Promise<Response | void>;

/** The Users plugin's account routes and the action each one is (its own `user` record actions). */
const ROUTES: readonly {
  method: string;
  pattern: RegExp;
  action: UserAdminAction;
}[] = [
  {
    method: 'POST',
    pattern: /^\/api\/users\/([^/]+)\/disable$/u,
    action: 'disable',
  },
  {
    method: 'POST',
    pattern: /^\/api\/users\/([^/]+)\/enable$/u,
    action: 'enable',
  },
  {
    method: 'POST',
    pattern: /^\/api\/users\/([^/]+)\/resetPassword$/u,
    action: 'reset-password',
  },
  {
    method: 'POST',
    pattern: /^\/api\/users\/([^/]+)\/revokeSessions$/u,
    action: 'revoke-sessions',
  },
  { method: 'PATCH', pattern: /^\/api\/users\/([^/]+)$/u, action: 'update' },
  {
    method: 'PUT',
    pattern: /^\/api\/users\/([^/]+)\/roleScopes\/[^/]+$/u,
    action: 'assign-role',
  },
  { method: 'DELETE', pattern: /^\/api\/users\/([^/]+)$/u, action: 'delete' },
];

/** The answer to a guard's refusal, the same from this guard and from `/api/erp/users/*`. */
export function guardError(reason: UserGuardReason, message: string): ApiError {
  return new ApiError({
    status:
      reason === 'PROTECTED_ACCOUNT'
        ? 'PERMISSION_DENIED'
        : 'FAILED_PRECONDITION',
    reason,
    domain: 'users',
    message,
  });
}

async function run(
  middleware: Middleware,
  context: Context,
): Promise<'next' | 'stop'> {
  let passed = false;
  await middleware(context, async () => {
    passed = true;
  });
  return passed ? 'next' : 'stop';
}

/**
 * Application change (UX review 2026-11-21, F23 and F18): the account guards of `server/users/admin.ts` also stand in
 * front of the Users plugin's own routes, so no client reaches around them: nobody disables or deletes their own
 * account, the last enabled system administrator stays, and only a system administrator changes a system
 * administrator's account. The plugin's extension for this is a user role scope (`assertCanAdminister`), but every
 * registered scope also shows as a role field on the user form, so the guard sits here instead.
 *
 * The guard answers only after the caller is known to hold the action itself; otherwise the plugin's own 401 or 403
 * comes first, so a caller without the permission learns nothing about the target.
 */
export const accountGuardMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/users/account-guard',
  register(router, app) {
    router.use('/api/users/*', async (context: Context, next: Next) => {
      const method = context.req.method;
      const path = context.req.path;
      const route = ROUTES.find(
        (entry) => entry.method === method && entry.pattern.test(path),
      );
      if (!route) return next();
      const userId = decodeURIComponent(route.pattern.exec(path)![1]);
      // Not signed in, or without the permission: the plugin's own route answers 401 or 403.
      const authenticated = await run(
        app.container.resolve(authenticationToken).required() as Middleware,
        context,
      );
      if (authenticated !== 'next') return next();
      const authorized = await run(
        app.container.resolve(authorizationToken).middleware() as Middleware,
        context,
      );
      if (authorized !== 'next') return next();
      const { authz } = context.var as unknown as {
        authz: {
          can(request: {
            resource: { type: string; id: string };
            action: string;
          }): Promise<boolean>;
          snapshot(): Promise<{ unrestricted: boolean }>;
          identity: { principal: { id: string } };
        };
      };
      const permitted = await authz
        .can({ resource: { type: 'user', id: userId }, action: route.action })
        .catch(() => false);
      if (!permitted) return next();
      const service = app.container.resolve(userAdminServiceToken);
      const actor = {
        id: authz.identity.principal.id,
        unrestricted: (await authz.snapshot()).unrestricted,
      };
      const reason = await service.guardReason(route.action, userId, actor);
      if (reason)
        return apiErrorHandler(
          guardError(reason, `Refused: ${reason}.`),
          context,
        );
      await next();
      // The plugin's own disable also moves the approvals waiting for the account (the same move as the lock dialog's),
      // so no way of locking an account leaves its tasks stranded (brief "Đã chốt sau đợt 1"). Idempotent: a task that
      // already moved is not pending any more.
      if (route.action === 'disable' && context.res.status < 300)
        await transferApprovalsOnLock(
          app,
          { id: userId, name: userId },
          actor.id,
        ).catch(() => undefined);
    });
  },
});
