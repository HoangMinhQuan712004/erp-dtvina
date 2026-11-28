import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Scale } from 'lucide-react';

const title = 'accountingReconciliation.title';

/**
 * "Đối trừ công nợ" under the accounting module (docs/design/accounting-ui.md 7.3, 9): a tool page, not a document. It needs the
 * settings item `accounting.reconciliation` (reconcile) and nothing else; the server checks the same item on every request.
 */
export const RECONCILIATION_ROUTE: AppClientRouteDefinition = {
  name: 'accountingReconciliation',
  path: 'reconciliation',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'reconcile',
  },
  navigation: { title, icon: Scale },
  breadcrumb: { title },
  componentLoader: () =>
    import('./page.js').then((page) => ({ default: page.ReconciliationPage })),
};
