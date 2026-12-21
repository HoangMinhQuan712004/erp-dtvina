import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Undo2 } from 'lucide-react';

import { registerCreateMenuEntry } from '#lib/create-menu';

import { newReturnPath } from './model.js';

const RETURNABLE = ['approved', 'active', 'completed'];

/**
 * "Trả lại hàng bán": the return notes and the return invoices in one list (docs/design/ban-hang-fields/dot-4-tra-hang.md 6). A row
 * opens its own document in that document's drawer; the add drawer takes `?returnType=&returnOf=`. The page opens for whoever may
 * view the delivery note; the `stock` switch closes the delivery note's returns with it (features/manifest.ts).
 */
export const SALES_RETURN_ROUTE: AppClientRouteDefinition = {
  name: 'salesReturns',
  path: 'returns',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.deliveryNote' },
    action: 'view',
  },
  navigation: { title: 'sales.returns.title', icon: Undo2 },
  breadcrumb: { title: 'sales.returns.title' },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.ReturnListPage,
    })),
  children: [
    {
      name: 'salesReturnsNew',
      path: 'new',
      presentation: { kind: 'drawer', title: 'sales.returns.newTitle' },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.ReturnCreatePage,
        })),
    },
  ],
};

// "Tạo ▾ → Trả hàng" on a delivery note the goods left with, (the sales invoice drawer has its own menu item).
registerCreateMenuEntry({
  key: 'returnNote',
  from: 'deliveryNote',
  creates: 'deliveryNote',
  feature: 'stock',
  label: 'sales.returns.make',
  visible: (record) =>
    RETURNABLE.includes(String(record.status)) &&
    record.isReturn !== true &&
    Number(record.progressReturned ?? 0) < 100,
  to: (record) => newReturnPath('deliveryNote', String(record.id)),
});
