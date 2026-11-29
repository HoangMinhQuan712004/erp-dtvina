import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { MERGE_COLUMNS } from './config.js';
import { LEDGER_MERGE_SCREEN } from './screens.js';

/** Gộp tài khoản, among the module's catalogs (it is set up once and rarely, like them). */
export const LEDGER_MERGE_ROUTE = screenRoute(
  LEDGER_MERGE_SCREEN,
  () =>
    import('../doc-screen/list-page.js').then((page) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: LEDGER_MERGE_SCREEN,
          columns: MERGE_COLUMNS,
          common: ['account', 'status'],
        }),
    })),
  () =>
    import('../doc-screen/record-screen.js').then((page) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: LEDGER_MERGE_SCREEN }),
    })),
  () =>
    import('../doc-screen/create-screen.js').then((page) => ({
      default: () =>
        createElement(page.DocCreateScreen, { config: LEDGER_MERGE_SCREEN }),
    })),
);
