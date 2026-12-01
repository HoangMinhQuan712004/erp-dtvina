import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { LOG_STATIC } from './config.js';
import { LOG_COLUMNS, LOG_COMMON } from './model.js';

/** Nhật ký bảo trì, in the group "Tài sản cố định" of the Kế toán module. */
export const MAINTENANCE_LOG_ROUTE: AppClientRouteDefinition = screenRoute(
  LOG_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.LOG_SCREEN,
          columns: LOG_COLUMNS,
          common: LOG_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: screens.LOG_SCREEN }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, { config: screens.LOG_SCREEN }),
    })),
);
