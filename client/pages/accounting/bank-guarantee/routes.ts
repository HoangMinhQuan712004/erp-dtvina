import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  GUARANTEE_COLUMNS,
  GUARANTEE_COMMON,
  GUARANTEE_STATIC,
} from './config.js';

/** Bảo lãnh ngân hàng, under the module's Chứng từ group: the list, the add form and the record's drawer. */
export const GUARANTEE_ROUTE = screenRoute(
  GUARANTEE_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.GUARANTEE_SCREEN,
          columns: GUARANTEE_COLUMNS,
          common: GUARANTEE_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.GUARANTEE_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.GUARANTEE_SCREEN,
        }),
    })),
);
