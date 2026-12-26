import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

const PLUGIN_PATH = '/authorization/permissionSets/grantableOptions';

/**
 * Application change (.agents/rules/performance.md): the Authorization plugin describes every collection on each call
 * of its `grantableOptions` (7.5 s on SQLite, 3.4 s on PostgreSQL), and its "new system API key" screen asks it. The
 * application's own route answers the same question from a catalogue kept per process (`server/routes/permissions.ts`),
 * so the plugin's path is answered by it, with the caller's own headers: it checks the sign-in and cuts the catalogue
 * to what the caller holds. Remove this when the plugin keeps its catalogue itself.
 */
export const grantableOptionsMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/permissions/grantable-options',
  register(router, app) {
    router.use('/api/authorization/*', async (context: Context, next: Next) => {
      if (
        context.req.method !== 'GET' ||
        !context.req.path.endsWith(PLUGIN_PATH)
      )
        return next();
      const url = new URL(context.req.url);
      url.pathname = url.pathname.replace(
        PLUGIN_PATH,
        '/erp/permissions/grantableOptions',
      );
      return app.fetch(new Request(url, { headers: context.req.raw.headers }));
    });
  },
});
