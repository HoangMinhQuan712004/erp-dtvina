import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

import { loginLockServiceToken } from './login-lock.js';

/**
 * "Password still the one an administrator set" (xac-thuc/brief-dung.md, đợt 1, item 5). The flag is set when an
 * administrator creates an account with a password or sets a new one, and cleared by the person's own change
 * (`loginLockPlugin` in `login-lock.ts`). The Users plugin's two routes that set a password are watched here, after
 * they answered with success; the application's own `POST /api/erp/users` sets the flag itself.
 */
const CREATE = { method: 'POST', pattern: /^\/api\/users$/u };
const RESET = {
  method: 'POST',
  pattern: /^\/api\/users\/([^/]+)\/resetPassword$/u,
};

type Principal = { identity?: { principal?: { id?: string } } };

export const actorIdOf = (context: Context): string | undefined => {
  const vars = context.var as unknown as {
    authz?: Principal;
    auth?: { user?: { id?: string } } | null;
  };
  return vars.authz?.identity?.principal?.id ?? vars.auth?.user?.id;
};

export const initialPasswordMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/users/initial-password',
  register(router, app) {
    router.use('/api/users/*', async (context: Context, next: Next) => {
      const method = context.req.method;
      const path = context.req.path;
      const create = method === CREATE.method && CREATE.pattern.test(path);
      const reset = method === RESET.method ? RESET.pattern.exec(path) : null;
      if (!create && !reset) return next();
      await next();
      if (context.res.status >= 300) return;
      const actor = actorIdOf(context);
      if (!actor) return;
      let userId: string | undefined;
      if (reset) userId = decodeURIComponent(reset[1]);
      else {
        const body = (await context.res
          .clone()
          .json()
          .catch(() => undefined)) as { data?: { id?: unknown } } | undefined;
        if (typeof body?.data?.id === 'string') userId = body.data.id;
      }
      if (!userId) return;
      try {
        await app.container
          .resolve(loginLockServiceToken)
          .markInitialPassword(userId, actor);
      } catch {
        // The account exists either way; the page just misses a reminder.
      }
    });
  },
});
