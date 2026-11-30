import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  ASSET_COLUMNS,
  ASSET_COMMON,
  ASSET_STATIC,
  MOVEMENT_COLUMNS,
  MOVEMENT_COMMON,
  MOVEMENT_STATIC,
} from './config.js';

type Screen = 'ASSET_SCREEN' | 'MOVEMENT_SCREEN';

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
      Promise.all([import('../doc-screen/list-page.js'), import('./screens.js')]).then(
        ([page, screens]) => ({
          default: () =>
            createElement(page.ScreenListPage, {
              config: screens[screen],
              columns,
              common,
            }),
        }),
      ),
    () =>
      Promise.all([import('../doc-screen/record-screen.js'), import('./screens.js')]).then(
        ([page, screens]) => ({
          default: () =>
            createElement(page.DocRecordScreen, { config: screens[screen] }),
        }),
      ),
    () =>
      Promise.all([import('../doc-screen/create-screen.js'), import('./screens.js')]).then(
        ([page, screens]) => ({
          default: () =>
            createElement(page.DocCreateScreen, { config: screens[screen] }),
        }),
      ),
  );
}

/** Thẻ tài sản, in the group "Tài sản cố định" of the Kế toán module. */
export const ASSET_ROUTE = route(ASSET_STATIC, 'ASSET_SCREEN', ASSET_COLUMNS, ASSET_COMMON);
/** Điều chuyển tài sản. */
export const MOVEMENT_ROUTE = route(
  MOVEMENT_STATIC,
  'MOVEMENT_SCREEN',
  MOVEMENT_COLUMNS,
  MOVEMENT_COMMON,
);
