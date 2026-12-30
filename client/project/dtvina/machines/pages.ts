import type { AppClientRouteComponentLoader } from '@nocobase/app-client/plugins';
import { createElement } from 'react';

import { REPAIR_COMMON } from '../../../pages/accounting/assets/adjust-config.js';
import {
  ASSET_COLUMNS,
  ASSET_COMMON,
} from '../../../pages/accounting/assets/config.js';

type Loader = AppClientRouteComponentLoader;
type Screen = 'MACHINE_SCREEN' | 'MACHINE_REPAIR_SCREEN';

const list =
  (
    screen: Screen,
    columns: readonly string[],
    common: readonly string[],
  ): Loader =>
  () =>
    Promise.all([
      import('../../../pages/accounting/doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens[screen],
          columns,
          common,
        }),
    }));
const record =
  (screen: Screen): Loader =>
  () =>
    Promise.all([
      import('../../../pages/accounting/doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, { config: screens[screen] }),
    }));

/** A repair is known by the name of its machine: the core's column says the number of the card. */
const REPAIR_COLUMNS = [
  'number',
  'assetName',
  'repairStatus',
  'failureDate',
  'completionDate',
  'totalRepairCost',
  'status',
] as const;

/** Our screens in the place of the core's, by the name of its page: same address, same right. */
export const MACHINE_PAGES: Readonly<Record<string, Loader | undefined>> = {
  accountingAssets: list('MACHINE_SCREEN', ASSET_COLUMNS, ASSET_COMMON),
  accountingAssetsRecord: record('MACHINE_SCREEN'),
  accountingAssetRepairs: list(
    'MACHINE_REPAIR_SCREEN',
    REPAIR_COLUMNS,
    REPAIR_COMMON,
  ),
  accountingAssetRepairsNew: () =>
    Promise.all([
      import('../../../pages/accounting/doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.MACHINE_REPAIR_SCREEN,
        }),
    })),
  accountingAssetRepairsRecord: record('MACHINE_REPAIR_SCREEN'),
};
