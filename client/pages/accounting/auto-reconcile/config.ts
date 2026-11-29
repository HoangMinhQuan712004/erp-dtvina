import { GitCompareArrows } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { AUTO_KEY, AUTO_PATH } from './model.js';

export const AUTO_STATIC: ScreenStatic = {
  key: AUTO_KEY,
  icon: GitCompareArrows,
  path: AUTO_PATH,
  routeName: 'accountingAutoReconciliations',
  titleKey: 'accounting.processPaymentReconciliation.title',
  text: {
    new: 'accounting.autoReconcileScreen.new',
    newTitle: 'accounting.autoReconcileScreen.newTitle',
    created: 'accounting.autoReconcileScreen.created',
    createFailed: 'accounting.autoReconcileScreen.createFailed',
    infoTab: 'accounting.autoReconcileScreen.infoTab',
    cancelNote: 'accounting.autoReconcileScreen.cancelNote',
  },
};

export const AUTO_COLUMNS = [
  'number',
  'status',
  'reconciliationStatus',
  'partyType',
  'party',
  'createdAt',
  'updatedAt',
] as const;
export const AUTO_COMMON = ['partyType', 'ownerId'] as const;
