import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

/** A Hono middleware over a plain Context, the shape this guard composes. */
type Middleware = (context: Context, next: Next) => Promise<Response | void>;

/** The header names the API Keys plugin reads a key from (its default configuration). */
const API_KEY_HEADERS = ['x-api-key'];

/** Key management endpoints that create or change a key. Listing and reading one's own keys stay open. */
const KEY_WRITES = new Set([
  '/api/auth/api-key/create',
  '/api/auth/api-key/update',
]);

const denied = (reason: string, message: string) =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason,
    domain: 'security',
    message,
  });

function carriesApiKey(context: Context): boolean {
  return API_KEY_HEADERS.some((name) => Boolean(context.req.header(name)));
}

async function run(
  middleware: Middleware,
  context: Context,
): Promise<Response | 'next'> {
  let passed = false;
  const response = await middleware(context, async () => {
    passed = true;
  });
  return passed ? 'next' : (response ?? context.res);
}

/**
 * docs/design/platform.md, "Bảo mật":
 *
 * - Only an unrestricted administrator creates or changes API keys. The API Keys plugin lets every signed-in user
 *   manage their own keys; this application issues keys to integrations only, from an administrator's account.
 * - An API key never turns into a sign-in session. `/list-sessions` returns session tokens, which `bearer()` (enabled
 *   for CLI device sign-in) accepts as a full session, so a request carrying a key is refused there, as the API Keys
 *   Skill recommends. The check reads the header, because it runs before Better Auth resolves the key.
 */
export const apiKeyGuardMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/security/api-keys',
  register(router, app) {
    router.use('/api/auth/*', async (context: Context, next: Next) => {
      const path = context.req.path;
      if (path === '/api/auth/list-sessions' && carriesApiKey(context))
        return apiErrorHandler(
          denied(
            'API_KEY_SESSION_LIST_FORBIDDEN',
            'An API key cannot list sign-in sessions.',
          ),
          context,
        );
      if (context.req.method !== 'POST' || !KEY_WRITES.has(path)) return next();

      const authenticated = await run(
        app.container.resolve(authenticationToken).required(),
        context,
      );
      if (authenticated !== 'next') return authenticated;
      const authorized = await run(
        app.container.resolve(authorizationToken).middleware() as Middleware,
        context,
      );
      if (authorized !== 'next') return authorized;
      const { authz } = context.var as unknown as {
        authz: { snapshot(): Promise<{ unrestricted: boolean }> };
      };
      const snapshot = await authz.snapshot();
      if (!snapshot.unrestricted)
        return apiErrorHandler(
          denied(
            'API_KEY_ADMIN_ONLY',
            'Only an administrator can create or change API keys.',
          ),
          context,
        );
      return next();
    });
  },
});
