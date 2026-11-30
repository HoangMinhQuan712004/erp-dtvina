import { RefreshCw } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';

/** Chạy thuê bao (process_subscription.json): the document that runs the subscriptions as of a posting date when it is approved. */
export const PROCESS_SUBSCRIPTION_KEY = 'processSubscription';
export const PROCESS_SUBSCRIPTION_PATH = '/process-subscriptions';

export const PROCESS_SUBSCRIPTION_STATIC: ScreenStatic = {
  key: PROCESS_SUBSCRIPTION_KEY,
  icon: RefreshCw,
  path: PROCESS_SUBSCRIPTION_PATH,
  routeName: 'accountingProcessSubscriptions',
  titleKey: 'accounting.processSubscription.title',
  text: {
    new: 'accounting.processSubscription.new',
    newTitle: 'accounting.processSubscription.newTitle',
    created: 'accounting.processSubscription.created',
    createFailed: 'accounting.processSubscription.createFailed',
    infoTab: 'accounting.processSubscription.infoTab',
    cancelNote: 'accounting.processSubscription.cancelNote',
  },
};

export const PROCESS_SUBSCRIPTION_COLUMNS = [
  'number',
  'status',
  'postingDate',
  'subscription',
  'createdAt',
] as const;
export const PROCESS_SUBSCRIPTION_COMMON = ['postingDate', 'ownerId'] as const;
