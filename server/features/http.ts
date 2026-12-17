/** The second layer: a path of something switched off answers 404, to everyone, before any route sees it. */
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorHandler,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import type { Context, Next } from 'hono';

import { isPathClosed } from './closed.js';
import { featuresServiceToken } from './service.js';

/**
 * A report that stays open asked for in a foreign currency: a statement in another currency, ageing in the party's own,
 * or an export of the books of a foreign currency.
 */
async function asksForeign(context: Context, path: string): Promise<boolean> {
  if (!/^(accounting|purchasing)\//u.test(path)) return false;
  let asked: Record<string, unknown> = context.req.query();
  if (/^accounting\/reports\/(export|columns)$/u.test(path)) {
    const body = await context.req
      .json<{ report?: unknown; filters?: Record<string, unknown> }>()
      .catch(() => undefined);
    if (typeof body?.report === 'string' && body.report.startsWith('foreign'))
      return true;
    asked = body?.filters ?? {};
  }
  const { presentationCurrency, inPartyCurrency } = asked;
  return (
    (typeof presentationCurrency === 'string' &&
      presentationCurrency !== '' &&
      presentationCurrency !== 'VND') ||
    inPartyCurrency === true ||
    inPartyCurrency === 'true' ||
    inPartyCurrency === '1'
  );
}

export const featuresMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/features',
  register(router, app) {
    router.use('/api/*', async (context: Context, next: Next) => {
      const path = context.req.path.replace(/^.*?\/api\//u, '');
      const closed = await app.container.resolve(featuresServiceToken).closed();
      if (
        !isPathClosed(closed, path) &&
        !(closed.has('foreignCurrency') && (await asksForeign(context, path)))
      )
        return next();
      return apiErrorHandler(
        new ApiError({
          status: 'NOT_FOUND',
          reason: 'FEATURE_OFF',
          domain: 'features',
          message: 'There is nothing here: this part is switched off.',
        }),
        context,
      );
    });
  },
});
