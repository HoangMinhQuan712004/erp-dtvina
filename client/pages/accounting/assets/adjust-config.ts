import { Hammer, Layers, Scale } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import {
  CAPITALIZATION_KEY,
  CAPITALIZATION_PATH,
  REPAIR_KEY,
  REPAIR_PATH,
  VALUE_ADJUSTMENT_KEY,
  VALUE_ADJUSTMENT_PATH,
} from './adjust-model.js';

const words = (scope: string): ScreenStatic['text'] => ({
  new: `accounting.${scope}.new`,
  newTitle: `accounting.${scope}.newTitle`,
  created: `accounting.${scope}.created`,
  createFailed: `accounting.${scope}.createFailed`,
  infoTab: `accounting.${scope}.infoTab`,
});

export const VALUE_ADJUSTMENT_STATIC: ScreenStatic = {
  key: VALUE_ADJUSTMENT_KEY,
  icon: Scale,
  path: VALUE_ADJUSTMENT_PATH,
  routeName: 'accountingAssetValueAdjustments',
  titleKey: 'accounting.assetValueAdjustment.title',
  text: words('assetValueAdjustmentScreen'),
};
export const VALUE_ADJUSTMENT_COLUMNS = [
  'number',
  'asset',
  'date',
  'currentAssetValue',
  'newAssetValue',
  'differenceAmount',
  'status',
] as const;
export const VALUE_ADJUSTMENT_COMMON = ['date', 'ownerId'] as const;

export const REPAIR_STATIC: ScreenStatic = {
  key: REPAIR_KEY,
  icon: Hammer,
  path: REPAIR_PATH,
  routeName: 'accountingAssetRepairs',
  titleKey: 'accounting.assetRepair.title',
  text: {
    ...words('assetRepairScreen'),
    infoTabBooksOff: 'assetsOwn.repair.infoTab',
  },
};
export const REPAIR_COLUMNS = [
  'number',
  'asset',
  'repairStatus',
  'failureDate',
  'completionDate',
  'totalRepairCost',
  'status',
] as const;
export const REPAIR_COMMON = ['repairStatus', 'failureDate', 'ownerId'] as const;

export const CAPITALIZATION_STATIC: ScreenStatic = {
  key: CAPITALIZATION_KEY,
  icon: Layers,
  path: CAPITALIZATION_PATH,
  routeName: 'accountingAssetCapitalizations',
  titleKey: 'accounting.assetCapitalization.title',
  text: words('assetCapitalizationScreen'),
};
export const CAPITALIZATION_COLUMNS = [
  'number',
  'targetAsset',
  'postingDate',
  'totalValue',
  'status',
] as const;
export const CAPITALIZATION_COMMON = ['postingDate', 'ownerId'] as const;
