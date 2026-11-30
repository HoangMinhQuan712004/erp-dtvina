import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { UNRECONCILE_COLUMNS, UNRECONCILE_STATIC } from './config.js';

/** Gỡ đối trừ, under the module's tools next to the reconciliation: the list and a record's drawer (ERPNext: Reconciliation card). */
export const UNRECONCILE_ROUTE = screenRoute(
  UNRECONCILE_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.UNRECONCILE_SCREEN,
          columns: UNRECONCILE_COLUMNS,
          common: ['voucherType', 'ownerId'],
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.UNRECONCILE_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.UNRECONCILE_SCREEN,
        }),
    })),
);
