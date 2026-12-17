import { createElement } from 'react';

import { screenRoute, type ScreenStatic } from '../doc-screen/routes.js';
import {
  REQUEST_COLUMNS,
  REQUEST_COMMON,
  PURCHASE_REQUEST_STATIC,
  REQUEST_STATIC,
} from './config.js';

/** Yêu cầu thanh toán, under the module's Chứng từ group: the list, the add form and the record's drawer. */
const requestRoute = (
  config: ScreenStatic,
  pick: 'REQUEST_SCREEN' | 'PURCHASE_REQUEST_SCREEN',
) =>
  screenRoute(
    config,
    () =>
      Promise.all([
        import('../doc-screen/list-page.js'),
        import('./screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.ScreenListPage, {
            config: screens[pick],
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
          createElement(page.DocRecordScreen, { config: screens[pick] }),
      })),
    () =>
      Promise.all([
        import('../doc-screen/create-screen.js'),
        import('./screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.DocCreateScreen, { config: screens[pick] }),
      })),
  );
export const REQUEST_ROUTE = requestRoute(REQUEST_STATIC, 'REQUEST_SCREEN');
export const PURCHASE_REQUEST_ROUTE = requestRoute(
  PURCHASE_REQUEST_STATIC,
  'PURCHASE_REQUEST_SCREEN',
);
