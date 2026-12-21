import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  Calculator,
  ClipboardList,
  Factory,
  ListTree,
  PackageCheck,
  PackageMinus,
  PackageX,
} from 'lucide-react';
import { lazy } from 'react';

import { registerCreateMenuEntry } from '#lib/create-menu';

import { BOM_KEY } from './bom/model.js';
import { CONSUMPTION_KEY, ENTRY_KEY, TRANSFER_KEY } from './paper/model.js';
import { COSTING_KEY } from './costing/model.js';
import { JOB_CARD_KEY } from './job-card/model.js';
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

/**
 * Phiếu công đoạn (dot 4): the list, the add drawer and the record's drawer. The server makes the cards when an order with operations is approved;
 * "Thêm phiếu" (from the order's "Tạo") adds one by hand for one operation; the shop floor starts, pauses and ends a run on the card (mock cong-doan-*).
 */
export const JOB_CARD_ROUTE: AppClientRouteDefinition = {
  name: 'manufacturingJobCards',
  path: 'job-cards',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${JOB_CARD_KEY}` },
    action: 'view',
  },
  navigation: {
    title: 'manufacturingScreens.jobCard.menu',
    icon: ClipboardList,
  },
  breadcrumb: { title: 'manufacturingScreens.jobCard.menu' },
  componentLoader: () =>
    import('./job-card/list-page.js').then((page) => ({
      default: page.JobCardListPage,
    })),
  children: [
    {
      name: 'manufacturingJobCardsNew',
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.jobCard.create.title',
      },
      componentLoader: () =>
        import('./job-card/create.js').then((page) => ({
          default: page.JobCardCreatePage,
        })),
    },
    {
      name: 'manufacturingJobCardsRecord',
      path: ':id',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.jobCard.title',
      },
      componentLoader: () =>
        import('./job-card/record-drawer.js').then((page) => ({
          default: page.JobCardRecordPage,
        })),
    },
  ],
};

/** Giá thành kỳ (dot 6): the list, the add drawer and the record's drawer. The lines come from "Chạy giá thành" (`POST /manufacturing/costings/:id/run`). */
export const COSTING_ROUTE: AppClientRouteDefinition = {
  name: 'manufacturingCostings',
  path: 'costings',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${COSTING_KEY}` },
    action: 'view',
  },
  navigation: { title: 'manufacturingScreens.costing.menu', icon: Calculator },
  breadcrumb: { title: 'manufacturingScreens.costing.menu' },
  componentLoader: () =>
    import('./costing/list-page.js').then((page) => ({
      default: page.CostingListPage,
    })),
  children: [
    {
      name: 'manufacturingCostingsNew',
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.costing.new',
      },
      componentLoader: () =>
        import('./costing/create.js').then((page) => ({
          default: page.CostingCreatePage,
        })),
    },
    {
      name: 'manufacturingCostingsRecord',
      path: ':id',
      presentation: {
        kind: 'drawer',
        title: 'manufacturingScreens.costing.title',
      },
      componentLoader: () =>
        import('./costing/record-drawer.js').then((page) => ({
          default: page.CostingRecordPage,
        })),
    },
  ],
};

/**
 * Phiếu xuất nguyên liệu (dot 3) and Phiếu nhập thành phẩm (dot 5): the list, the add drawer and the record's drawer. A paper is made from a
 * work order ("Tạo ▾" and "Xuất nguyên liệu" on its drawer, `?source=workOrder:<id>`), so the lists have no add button of their own.
 */
function paperRoute(
  name: string,
  path: string,
  type: typeof TRANSFER_KEY | typeof ENTRY_KEY | typeof CONSUMPTION_KEY,
  icon: typeof PackageMinus,
): AppClientRouteDefinition {
  const menu = `manufacturingScreens.paper.menu.${type}`;
  return {
    name,
    path,
    auth: 'required',
    authz: {
      resource: { type: 'composite', id: `doc.${type}` },
      action: 'view',
    },
    navigation: { title: menu, icon },
    breadcrumb: { title: menu },
    componentLoader: () =>
      import('./paper/list-page.js').then((page) => ({
        default: () => page.PaperListPage({ type }),
      })),
    children: [
      {
        name: `${name}New`,
        path: 'new',
        presentation: {
          kind: 'drawer',
          title: `manufacturingScreens.paper.new.${type === ENTRY_KEY ? 'entry' : type === CONSUMPTION_KEY ? 'consumption' : 'transfer'}`,
        },
        componentLoader: () =>
          import('./paper/create.js').then((page) => ({
            default: () => page.PaperCreatePage({ fixedType: type }),
          })),
      },
      {
        name: `${name}Record`,
        path: ':id',
        presentation: {
          kind: 'drawer',
          title: `manufacturingScreens.paper.title.${type}`,
        },
        componentLoader: () =>
          import('./paper/record-drawer.js').then((page) => ({
            default: () => page.PaperRecordPage({ type }),
          })),
      },
    ],
  };
}

export const TRANSFER_ROUTE = paperRoute(
  'manufacturingTransfers',
  'transfers',
  TRANSFER_KEY,
  PackageMinus,
);
export const ENTRY_ROUTE = paperRoute(
  'manufacturingEntries',
  'entries',
  ENTRY_KEY,
  PackageCheck,
);
/** Phiếu tiêu hao: used only while "Tiêu hao nguyên liệu" is on (the order's "Tạo" offers it then; the server refuses it otherwise). */
export const CONSUMPTION_ROUTE = paperRoute(
  'manufacturingConsumptions',
  'consumptions',
  CONSUMPTION_KEY,
  PackageX,
);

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
