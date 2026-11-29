import { PiggyBank } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { BUDGET_KEY, BUDGET_PATH } from './model.js';

export const BUDGET_STATIC: ScreenStatic = {
  key: BUDGET_KEY,
  icon: PiggyBank,
  path: BUDGET_PATH,
  routeName: 'accountingBudgets',
  titleKey: 'accounting.budget.title',
  text: {
    new: 'accounting.budgetScreen.new',
    newTitle: 'accounting.budgetScreen.newTitle',
    created: 'accounting.budgetScreen.created',
    createFailed: 'accounting.budgetScreen.createFailed',
    infoTab: 'accounting.budgetScreen.infoTab',
    cancelNote: 'accounting.budgetScreen.cancelNote',
  },
};

export const BUDGET_COLUMNS = [
  'number',
  'status',
  'budgetAgainst',
  'costCenter',
  'project',
  'account',
  'budgetAmount',
  'fromFiscalYear',
  'toFiscalYear',
  'createdAt',
] as const;
export const BUDGET_COMMON = ['budgetAgainst', 'account', 'fromFiscalYear', 'ownerId'] as const;
