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

export const featuresMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/features',
  register(router, app) {
    router.use('/api/*', async (context: Context, next: Next) => {
      const path = context.req.path.replace(/^.*?\/api\//u, '');
      const closed = await app.container.resolve(featuresServiceToken).closed();
      if (!isPathClosed(closed, path)) return next();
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
