import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  PROCESS_SUBSCRIPTION_COLUMNS,
  PROCESS_SUBSCRIPTION_COMMON,
  PROCESS_SUBSCRIPTION_STATIC,
} from './process-config.js';

/**
 * "Chạy thuê bao" in the module's automation group: the Process Subscription document (list, add form, record drawer), as ERPNext
 * has it; the daily job makes one and approves it.
 */
export const PROCESS_SUBSCRIPTION_ROUTE = screenRoute(
  PROCESS_SUBSCRIPTION_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.PROCESS_SUBSCRIPTION_SCREEN,
          columns: PROCESS_SUBSCRIPTION_COLUMNS,
          common: PROCESS_SUBSCRIPTION_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.PROCESS_SUBSCRIPTION_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.PROCESS_SUBSCRIPTION_SCREEN,
        }),
    })),
);
