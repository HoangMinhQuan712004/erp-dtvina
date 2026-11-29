import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  REVALUATION_COLUMNS,
  REVALUATION_COMMON,
  REVALUATION_STATIC,
} from './config.js';

/** Đánh giá lại tỷ giá, under the module's Chứng từ group: the list, the add form and the record's drawer. */
export const REVALUATION_ROUTE = screenRoute(
  REVALUATION_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.REVALUATION_SCREEN,
          columns: REVALUATION_COLUMNS,
          common: REVALUATION_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.REVALUATION_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.REVALUATION_SCREEN,
        }),
    })),
);
