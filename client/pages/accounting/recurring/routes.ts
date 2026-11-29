import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { History } from 'lucide-react';

const title = 'accounting.recurring.runs.title';

/**
 * "Nhật ký chạy thuê bao" in the module's automation group: the run log of the subscription job. The grant is the
 * subscription type's view, as the log route of the server needs (`GET /accounting/subscriptions/runs`).
 */
export const SUBSCRIPTION_RUNS_ROUTE: AppClientRouteDefinition = {
  name: 'accountingSubscriptionRuns',
  path: 'subscription-runs',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.subscription' },
    action: 'view',
  },
  navigation: { title, icon: History },
  breadcrumb: { title },
  componentLoader: () =>
    import('./subscription-runs-page.js').then((page) => ({
      default: page.SubscriptionRunsPage,
    })),
};
