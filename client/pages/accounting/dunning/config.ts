import { BellRing } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { DUNNING_KEY, DUNNING_PATH } from './model.js';

/** Where the dunning lives and how it is called: the route reads this and nothing heavier (the screen loads when opened). */
export const DUNNING_STATIC: ScreenStatic = {
  key: DUNNING_KEY,
  icon: BellRing,
  path: DUNNING_PATH,
  routeName: 'accountingDunnings',
  titleKey: 'accounting.dunning.title',
  text: {
    new: 'accounting.dunningScreen.new',
    newTitle: 'accounting.dunningScreen.newTitle',
    created: 'accounting.dunningScreen.created',
    createFailed: 'accounting.dunningScreen.createFailed',
    infoTab: 'accounting.dunningScreen.infoTab',
    cancelNote: 'accounting.dunningScreen.cancelNote',
  },
};

/** The columns of the list: the number, the two states, the customer, the date and what it asks. */
export const DUNNING_COLUMNS = [
  'number',
  'status',
  'dunningStatus',
  'customer',
  'postingDate',
  'grandTotal',
  'createdAt',
] as const;
export const DUNNING_COMMON = ['postingDate', 'customer', 'ownerId'] as const;
