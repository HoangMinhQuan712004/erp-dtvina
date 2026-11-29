import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { AUTO_COLUMNS, AUTO_COMMON, AUTO_STATIC } from './config.js';

/** Đối trừ tự động, under the module's Chứng từ group: the list, the add form and the record's drawer. */
export const AUTO_ROUTE = screenRoute(
  AUTO_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.AUTO_SCREEN,
          columns: AUTO_COLUMNS,
          common: AUTO_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: screens.AUTO_SCREEN }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, { config: screens.AUTO_SCREEN }),
    })),
);
