import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  CAPITALIZATION_COLUMNS,
  CAPITALIZATION_COMMON,
  CAPITALIZATION_STATIC,
  REPAIR_COLUMNS,
  REPAIR_COMMON,
  REPAIR_STATIC,
  VALUE_ADJUSTMENT_COLUMNS,
  VALUE_ADJUSTMENT_COMMON,
  VALUE_ADJUSTMENT_STATIC,
} from './adjust-config.js';

type Screen =
  | 'VALUE_ADJUSTMENT_SCREEN'
  | 'REPAIR_SCREEN'
  | 'CAPITALIZATION_SCREEN';

/** The three lazy loaders of a screen: its list, its record's drawer and its add drawer (as `routes.ts` of the other asset screens). */
function route(
  config: typeof REPAIR_STATIC,
  screen: Screen,
  columns: readonly string[],
  common: readonly string[],
): AppClientRouteDefinition {
  return screenRoute(
    config,
    () =>
      Promise.all([
        import('../doc-screen/list-page.js'),
        import('./adjust-screens.js'),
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
        import('./adjust-screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.DocRecordScreen, { config: screens[screen] }),
      })),
    () =>
      Promise.all([
        import('../doc-screen/create-screen.js'),
        import('./adjust-screens.js'),
      ]).then(([page, screens]) => ({
        default: () =>
          createElement(page.DocCreateScreen, { config: screens[screen] }),
      })),
  );
}

/** Đánh giá lại tài sản, in the group "Tài sản cố định" of the Kế toán module. */
export const VALUE_ADJUSTMENT_ROUTE = route(
  VALUE_ADJUSTMENT_STATIC,
  'VALUE_ADJUSTMENT_SCREEN',
  VALUE_ADJUSTMENT_COLUMNS,
  VALUE_ADJUSTMENT_COMMON,
);
/** Sửa chữa tài sản. */
export const REPAIR_ROUTE = route(
  REPAIR_STATIC,
  'REPAIR_SCREEN',
  REPAIR_COLUMNS,
  REPAIR_COMMON,
);
/** Vốn hoá tài sản. */
export const CAPITALIZATION_ROUTE = route(
  CAPITALIZATION_STATIC,
  'CAPITALIZATION_SCREEN',
  CAPITALIZATION_COLUMNS,
  CAPITALIZATION_COMMON,
);
