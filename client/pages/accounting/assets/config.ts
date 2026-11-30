import { ArrowLeftRight, Factory } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { ASSET_KEY, ASSET_PATH, MOVEMENT_KEY, MOVEMENT_PATH } from './model.js';

export const ASSET_STATIC: ScreenStatic = {
  key: ASSET_KEY,
  icon: Factory,
  path: ASSET_PATH,
  routeName: 'accountingAssets',
  titleKey: 'accounting.asset.title',
  text: {
    new: 'accounting.assetScreen.new',
    newTitle: 'accounting.assetScreen.newTitle',
    created: 'accounting.assetScreen.created',
    createFailed: 'accounting.assetScreen.createFailed',
    infoTab: 'accounting.assetScreen.infoTab',
    cancelNote: 'accounting.assetScreen.cancelNote',
  },
};

export const ASSET_COLUMNS = [
  'number',
  'assetName',
  'assetStatus',
  'location',
  'assetCategory',
  'custodian',
  'purchaseDate',
  'totalAssetCost',
  'valueAfterDepreciation',
] as const;
export const ASSET_COMMON = ['assetCategory', 'location', 'assetStatus', 'ownerId'] as const;

export const MOVEMENT_STATIC: ScreenStatic = {
  key: MOVEMENT_KEY,
  icon: ArrowLeftRight,
  path: MOVEMENT_PATH,
  routeName: 'accountingAssetMovements',
  titleKey: 'accounting.assetMovement.title',
  text: {
    new: 'accounting.assetMovementScreen.new',
    newTitle: 'accounting.assetMovementScreen.newTitle',
    created: 'accounting.assetMovementScreen.created',
    createFailed: 'accounting.assetMovementScreen.createFailed',
    infoTab: 'accounting.assetMovementScreen.infoTab',
    cancelNote: 'accounting.assetMovementScreen.cancelNote',
  },
};

export const MOVEMENT_COLUMNS = [
  'number',
  'purpose',
  'transactionDate',
  'createdAt',
  'status',
] as const;
export const MOVEMENT_COMMON = ['purpose', 'transactionDate', 'ownerId'] as const;
