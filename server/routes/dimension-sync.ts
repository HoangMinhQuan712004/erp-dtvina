import type { Application } from '@nocobase/app-server/application';
import {
  defineApiRoutes,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';

import { syncDimensionFields } from '../accounting/dimension-schema.js';
import { documentRegistryToken } from '../documents/registry.js';

/**
 * Makes this process see the accounting dimensions another process made or deleted since its last request: the voucher types get
 * (or lose) the cell of each dimension whose column exists everywhere (`dimension-schema.ts`, `.agents/rules/accounting.md`,
 * "Chiều kế toán"). It answers nothing and authenticates nothing: it reads the dimension table at most once a second per process
 * and goes on, and a failed read never refuses a request (the types stay as they were). Mounted first, so every `/api` route that
 * follows meets the types of the day.
 */
export const dimensionSyncRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    router.use('*', async (_context, next) => {
      try {
        await syncDimensionFields(
          app.container.resolve(databaseManagerToken).connection(),
          app.container.resolve(documentRegistryToken),
        );
      } catch {
        // The types stay as they were; the next request tries again.
      }
      await next();
    });
    return router;
  });
