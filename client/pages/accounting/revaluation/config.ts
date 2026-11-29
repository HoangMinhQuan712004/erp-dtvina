import { Scale } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { REVALUATION_KEY, REVALUATION_PATH } from './model.js';

export const REVALUATION_STATIC: ScreenStatic = {
  key: REVALUATION_KEY,
  icon: Scale,
  path: REVALUATION_PATH,
  routeName: 'accountingRevaluations',
  titleKey: 'accounting.exchangeRateRevaluation.title',
  text: {
    new: 'accounting.revaluation.new',
    newTitle: 'accounting.revaluation.newTitle',
    created: 'accounting.revaluation.created',
    createFailed: 'accounting.revaluation.createFailed',
    infoTab: 'accounting.revaluation.infoTab',
    cancelNote: 'accounting.revaluation.cancelNote',
  },
};

export const REVALUATION_COLUMNS = [
  'number',
  'status',
  'postingDate',
  'totalGainLoss',
  'createdAt',
] as const;
export const REVALUATION_COMMON = ['postingDate', 'ownerId'] as const;
