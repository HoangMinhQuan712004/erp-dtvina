import { ShieldCheck } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { GUARANTEE_KEY, GUARANTEE_PATH } from './model.js';

export const GUARANTEE_STATIC: ScreenStatic = {
  key: GUARANTEE_KEY,
  icon: ShieldCheck,
  path: GUARANTEE_PATH,
  routeName: 'accountingBankGuarantees',
  titleKey: 'accounting.bankGuarantee.title',
  text: {
    new: 'accounting.guaranteeScreen.new',
    newTitle: 'accounting.guaranteeScreen.newTitle',
    created: 'accounting.guaranteeScreen.created',
    createFailed: 'accounting.guaranteeScreen.createFailed',
    infoTab: 'accounting.guaranteeScreen.infoTab',
    cancelNote: 'accounting.guaranteeScreen.cancelNote',
  },
};

export const GUARANTEE_COLUMNS = [
  'number',
  'status',
  'bgType',
  'bankGuaranteeNumber',
  'nameOfBeneficiary',
  'amount',
  'endDate',
  'createdAt',
] as const;
export const GUARANTEE_COMMON = ['bgType', 'endDate', 'ownerId'] as const;
