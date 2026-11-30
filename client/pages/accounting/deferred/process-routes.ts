import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { History } from 'lucide-react';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  PROCESS_DEFERRED_COLUMNS,
  PROCESS_DEFERRED_COMMON,
  PROCESS_DEFERRED_STATIC,
} from './process-config.js';

/** Chạy phân bổ, in the module's automation group: the list, the add form and the record's drawer. */
export const PROCESS_DEFERRED_ROUTE = screenRoute(
  PROCESS_DEFERRED_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.PROCESS_DEFERRED_SCREEN,
          columns: PROCESS_DEFERRED_COLUMNS,
          common: PROCESS_DEFERRED_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.PROCESS_DEFERRED_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./process-screen.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.PROCESS_DEFERRED_SCREEN,
        }),
    })),
);

const runsTitle = 'accounting.deferred.runs.title';

/**
 * "Nhật ký phân bổ" beside Chạy phân bổ: the latest runs of the deferral job and "Chạy ngay". It opens for whoever may view the
 * run document's type, as the server's `deferredRuns` list needs.
 */
export const DEFERRED_RUNS_ROUTE: AppClientRouteDefinition = {
  name: 'accountingDeferredRuns',
  path: 'deferred-runs',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.processDeferredAccounting' },
    action: 'view',
  },
  navigation: { title: runsTitle, icon: History },
  breadcrumb: { title: runsTitle },
  componentLoader: () =>
    import('./deferred-runs-page.js').then((page) => ({
      default: page.DeferredRunsPage,
    })),
};
