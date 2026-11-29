import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { REQUEST_COLUMNS, REQUEST_COMMON, REQUEST_STATIC } from './config.js';

/** Yêu cầu thanh toán, under the module's Chứng từ group: the list, the add form and the record's drawer. */
export const REQUEST_ROUTE = screenRoute(
  REQUEST_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.REQUEST_SCREEN,
          columns: REQUEST_COLUMNS,
          common: REQUEST_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: screens.REQUEST_SCREEN }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, { config: screens.REQUEST_SCREEN }),
    })),
);
