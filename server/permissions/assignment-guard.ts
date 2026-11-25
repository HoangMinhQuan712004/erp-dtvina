import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

type Middleware = (context: Context, next: Next) => Promise<Response | void>;

const ASSIGN = /^\/api\/authorization\/permissionSets\/([^/]+)\/assignments$/u;

async function passes(
  middleware: Middleware,
  context: Context,
): Promise<boolean> {
  let passed = false;
  await middleware(context, async () => {
    passed = true;
  });
  return passed;
}

/**
 * Application change (2026-11-25): the Authorization plugin's `POST /api/authorization/permissionSets/:key/assignments`
 * inserts without checking, so assigning a role the subject already holds (every new account already holds `member`)
 * reaches the unique index and answers 500. This answers 409 `ASSIGNMENT_EXISTS` instead. It runs only after the
 * caller is signed in and allowed, so a caller the plugin would refuse learns nothing about who holds what; every
 * other case (bad body, unknown role, no permission) is left to the plugin's own answer. The Phân quyền page does not
 * use this route (it uses `PUT /api/erp/permissions/roles/:key/assignments`, which compares with what is stored).
 * Remove this when the plugin answers a repeated assignment itself.
 */
export const assignmentGuardMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/permissions/assignment-guard',
  register(router, app) {
    router.use('/api/authorization/*', async (context: Context, next: Next) => {
      const match =
        context.req.method === 'POST' ? ASSIGN.exec(context.req.path) : null;
      if (!match) return next();
      if (
        !(await passes(
          app.container.resolve(authenticationToken).required() as Middleware,
          context,
        )) ||
        !(await passes(
          app.container.resolve(authorizationToken).middleware() as Middleware,
          context,
        ))
      )
        return next();
      let subject: { type?: unknown; id?: unknown } | undefined;
      try {
        const body: unknown = await context.req.raw.clone().json();
        subject = (body as { subject?: typeof subject })?.subject;
      } catch {
        return next();
      }
      if (typeof subject?.type !== 'string' || typeof subject.id !== 'string')
        return next();
      const key = decodeURIComponent(match[1]);
      const held = await app.container
        .resolve(authorizationToken)
        .permissionSets.listAssignments(key);
      if (
        held.some(
          (row) =>
            row.subject.type === subject.type && row.subject.id === subject.id,
        )
      )
        return apiErrorHandler(
          new ApiError({
            status: 'ALREADY_EXISTS',
            reason: 'ASSIGNMENT_EXISTS',
            domain: 'authorization',
            message: `This subject already holds the role ${key}.`,
          }),
          context,
        );
      return next();
    });
  },
});
