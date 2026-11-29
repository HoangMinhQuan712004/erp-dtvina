import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { DUNNING_COLUMNS, DUNNING_COMMON, DUNNING_STATIC } from './config.js';

/** Phiếu nhắc nợ, under the module's Chứng từ group: the list, the add form and the record's drawer. */
export const DUNNING_ROUTE = screenRoute(
  DUNNING_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.DUNNING_SCREEN,
          columns: DUNNING_COLUMNS,
          common: DUNNING_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: screens.DUNNING_SCREEN }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, { config: screens.DUNNING_SCREEN }),
    })),
);
