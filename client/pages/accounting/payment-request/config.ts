import { HandCoins } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { REQUEST_KEY, REQUEST_PATH } from './model.js';

export const REQUEST_STATIC: ScreenStatic = {
  key: REQUEST_KEY,
  icon: HandCoins,
  path: REQUEST_PATH,
  routeName: 'accountingPaymentRequests',
  titleKey: 'accounting.paymentRequest.title',
  text: {
    new: 'accounting.paymentRequestScreen.new',
    newTitle: 'accounting.paymentRequestScreen.newTitle',
    created: 'accounting.paymentRequestScreen.created',
    createFailed: 'accounting.paymentRequestScreen.createFailed',
    infoTab: 'accounting.paymentRequestScreen.infoTab',
  },
};

export const PURCHASE_REQUEST_STATIC: ScreenStatic = {
  ...REQUEST_STATIC,
  base: '/purchasing',
  routeName: 'purchasingPaymentRequests',
};

export const REQUEST_COLUMNS = [
  'number',
  'status',
  'paymentRequestStatus',
  'paymentRequestType',
  'partyName',
  'grandTotal',
  'outstandingAmount',
  'transactionDate',
  'createdAt',
] as const;
export const REQUEST_COMMON = [
  'transactionDate',
  'paymentRequestType',
  'ownerId',
] as const;
