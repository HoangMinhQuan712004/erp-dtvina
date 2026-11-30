import type { ScreenConfig } from '../doc-screen/types.js';
import { today } from '../invoices/draft.js';
import { PROCESS_SUBSCRIPTION_STATIC } from './process-config.js';
import { ProcessSubscriptionFields } from './process-fields.js';

/** Chạy thuê bao: approved to run the subscriptions as of its posting date; the new document starts from today. */
export const PROCESS_SUBSCRIPTION_SCREEN: ScreenConfig = {
  ...PROCESS_SUBSCRIPTION_STATIC,
  approvable: true,
  Fields: ProcessSubscriptionFields,
  initial: () => ({ postingDate: today() }),
};
