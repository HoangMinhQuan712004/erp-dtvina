import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { History } from 'lucide-react';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  ASSET_COLUMNS,
  ASSET_COMMON,
  ASSET_STATIC,
  MOVEMENT_COLUMNS,
  MOVEMENT_COMMON,
  MOVEMENT_STATIC,
  SHIFT_COLUMNS,
  SHIFT_COMMON,
  SHIFT_STATIC,
} from './config.js';

type Screen = 'ASSET_SCREEN' | 'MOVEMENT_SCREEN' | 'SHIFT_SCREEN';

/** The three lazy loaders of a screen: its list, its record's drawer and its add drawer. */
function route(
  config: typeof ASSET_STATIC,
  screen: Screen,
  columns: readonly string[],
  common: readonly string[],
): AppClientRouteDefinition {
  return screenRoute(
    config,
    () =>
      Promise.all([
        import('../doc-screen/list-page.js'),
        import('./screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.ScreenListPage, {
            config: screens[screen],
            columns,
            common,
          }),
      })),
    () =>
      Promise.all([
        import('../doc-screen/record-screen.js'),
        import('./screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.DocRecordScreen, { config: screens[screen] }),
      })),
    () =>
      Promise.all([
        import('../doc-screen/create-screen.js'),
        import('./screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.DocCreateScreen, { config: screens[screen] }),
      })),
  );
}

/** Thẻ tài sản, in the group "Tài sản cố định" of the Kế toán module. */
export const ASSET_ROUTE = route(
  ASSET_STATIC,
  'ASSET_SCREEN',
  ASSET_COLUMNS,
  ASSET_COMMON,
);
/** Điều chuyển tài sản. */
export const MOVEMENT_ROUTE = route(
  MOVEMENT_STATIC,
  'MOVEMENT_SCREEN',
  MOVEMENT_COLUMNS,
  MOVEMENT_COMMON,
);

/** Phân ca khấu hao (the shift allocation), in the same group. */
export const SHIFT_ROUTE = route(
  SHIFT_STATIC,
  'SHIFT_SCREEN',
  SHIFT_COLUMNS,
  SHIFT_COMMON,
);

const runsTitle = 'accounting.assetRuns.title';

/**
 * "Lần chạy khấu hao" beside the cards: the rows the depreciation job took, and "Quét ngay". It opens for whoever may view the cards, as
 * the server's `depreciationRuns` list needs; the failure notice of the job leads here.
 */
export const DEPRECIATION_RUNS_ROUTE: AppClientRouteDefinition = {
  name: 'accountingAssetDepreciationRuns',
  path: 'asset-depreciation-runs',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.asset' },
    action: 'view',
  },
  navigation: { title: runsTitle, icon: History },
  breadcrumb: { title: runsTitle },
  componentLoader: () =>
    import('./depreciation-runs-page.js').then((page) => ({
      default: page.DepreciationRunsPage,
    })),
};
