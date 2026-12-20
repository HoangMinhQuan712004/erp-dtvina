import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Factory, ListTree } from 'lucide-react';
import { lazy } from 'react';

import { registerCreateMenuEntry } from '#lib/create-menu';

import { BOM_KEY } from './bom/model.js';
import { WORK_ORDER_KEY } from './work-order/model.js';

/**
 * Định mức (BOM) under the Sản xuất module: the list, the add drawer and the record's drawer as the list's children
 * (docs/design/san-xuat-ui.md). The page opens for whoever may view the type; the switch `manufacturing` closes it
 * (features/manifest.ts). Later dots add their documents next to it, each when its screen is real.
 */
export const BOM_ROUTE: AppClientRouteDefinition = {
  name: 'manufacturingBoms',
  path: 'boms',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${BOM_KEY}` },
    action: 'view',
  },
  navigation: { title: 'manufacturingScreens.bom.menu', icon: ListTree },
  breadcrumb: { title: 'manufacturingScreens.bom.menu' },
  componentLoader: () =>
    import('./bom/list-page.js').then((page) => ({
      default: page.BomListPage,
    })),
  children: [
    {
      name: 'manufacturingBomsNew',
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.bom.newTitle',
      },
      componentLoader: () =>
        import('./bom/create.js').then((page) => ({
          default: page.BomCreatePage,
        })),
    },
    {
      name: 'manufacturingBomsRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'manufacturingScreens.bom.title' },
      componentLoader: () =>
        import('./bom/record-drawer.js').then((page) => ({
          default: page.BomRecordPage,
        })),
    },
  ],
};

/**
 * Lệnh sản xuất (dot 2): the list, the add drawer and the record's drawer as the list's children. It stands first in the
 * module's column, as in the mock (san-xuat-mau).
 */
export const WORK_ORDER_ROUTE: AppClientRouteDefinition = {
  name: 'manufacturingWorkOrders',
  path: 'work-orders',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${WORK_ORDER_KEY}` },
    action: 'view',
  },
  navigation: { title: 'manufacturingScreens.workOrder.menu', icon: Factory },
  breadcrumb: { title: 'manufacturingScreens.workOrder.menu' },
  componentLoader: () =>
    import('./work-order/list-page.js').then((page) => ({
      default: page.WorkOrderListPage,
    })),
  children: [
    {
      name: 'manufacturingWorkOrdersNew',
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.workOrder.newTitle',
      },
      componentLoader: () =>
        import('./work-order/create.js').then((page) => ({
          default: page.WorkOrderCreatePage,
        })),
    },
    {
      name: 'manufacturingWorkOrdersRecord',
      path: ':id',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.workOrder.title',
      },
      componentLoader: () =>
        import('./work-order/record-drawer.js').then((page) => ({
          default: page.WorkOrderRecordPage,
        })),
    },
  ],
};

// "Tạo ▾ → Lệnh sản xuất / Yêu cầu nguyên liệu" on a confirmed sales order (the extension point is `#lib/create-menu`, sales.md).
const confirmed = (record: Readonly<Record<string, unknown>>): boolean =>
  ['approved', 'active'].includes(String(record.status));
for (const [key, creates, kind, dialog] of [
  [
    'workOrder',
    WORK_ORDER_KEY,
    'workOrder',
    lazy(() =>
      import('./from-order/menu-dialogs.js').then((m) => ({
        default: m.WorkOrderMenuDialog,
      })),
    ),
  ],
  [
    'rawMaterial',
    'materialRequest',
    'rawMaterial',
    lazy(() =>
      import('./from-order/menu-dialogs.js').then((m) => ({
        default: m.RawMaterialMenuDialog,
      })),
    ),
  ],
] as const)
  registerCreateMenuEntry({
    key,
    from: 'salesOrder',
    creates,
    feature: 'manufacturing',
    label: `manufacturingScreens.fromOrder.${kind}.title`,
    visible: (record) => confirmed(record) && record.skipDeliveryNote !== true,
    // The dialog opens over the order's drawer (the person keeps the order in view).
    dialog,
  });
