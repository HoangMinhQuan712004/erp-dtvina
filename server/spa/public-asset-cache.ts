import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { joinBasePath } from '@nocobase/app-server/support';
import type { Context, MiddlewareHandler, Next } from 'hono';

/**
 * The files of `public/assets/`, which Vite copies into the build under their own names, without a content hash:
 * favicons, logos, the icons a web push notice and the installed app show, and the web manifest. A test keeps this list
 * equal to the folder (`tests/server/public-asset-cache.test.ts`).
 */
export const PUBLIC_ASSET_FILES: ReadonlySet<string> = new Set([
  'apple-touch-icon.png',
  'badge-96.png',
  'favicon.ico',
  'favicon.svg',
  'icon-192.png',
  'icon-512.png',
  'logo-dark.png',
  'logo-mark-dark.png',
  'logo-mark.png',
  'logo.png',
  'manifest.json',
]);

/** One day: a new logo or icon reaches everyone within a day of a deployment (perf-client.md S1). */
export const PUBLIC_ASSET_CACHE_CONTROL = 'public, max-age=86400';

/**
 * perf-client.md S1. A build serves everything under `<base>/assets/` with `registerSpaRoutes`, which marks every file
 * `immutable` for a year: right for Vite's hashed chunks, wrong for the files above, whose names never change, so a
 * browser kept an old logo or push icon for up to a year. This handler gives only those files a one-day cache and only
 * when the build answered with its one-year header; hashed chunks, the page and the Vite dev server's own headers are
 * left as they are. It is written here, not in Caddy, so it ships and is tested with the application and holds behind
 * whichever proxy fronts it.
 */
export function publicAssetCache(basePath: string): MiddlewareHandler {
  const prefix = `${joinBasePath(basePath, '/assets')}/`;
  return async (context: Context, next: Next) => {
    await next();
    if (!context.req.path.startsWith(prefix)) return;
    const name = context.req.path.slice(prefix.length);
    if (!PUBLIC_ASSET_FILES.has(name)) return;
    if (!context.res.headers.get('cache-control')?.includes('immutable'))
      return;
    context.header('cache-control', PUBLIC_ASSET_CACHE_CONTROL);
  };
}

export const publicAssetCacheMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/spa/public-asset-cache',
  register(router, app) {
    const basePath =
      app.config.get<AppIdentityConfig>('app')?.internalBasePath ?? '';
    router.use(joinBasePath(basePath, '/assets/*'), publicAssetCache(basePath));
  },
});
