import {
  defineAppRoutes,
  type AppClientRouteContribution,
  type AppClientRouteDefinition,
} from '@nocobase/app-client/plugins';
import { createElement, type ComponentType, type ReactElement } from 'react';

import { withTone } from '#lib/module-tone';

import {
  PURCHASE_INVOICE_ROUTE,
  SALES_INVOICE_ROUTE,
} from '../accounting/invoices/routes.js';
import {
  MATERIAL_REQUEST_ROUTE,
  PURCHASE_ORDER_ROUTE,
  PURCHASE_PAYABLES_ROUTE,
  PURCHASE_PAYMENT_ROUTE,
  PURCHASE_REQUEST_ROUTE,
  PURCHASE_RECEIPT_ROUTE,
  PURCHASE_LANDED_ROUTE,
  PURCHASE_RETURN_ROUTE,
} from '../purchasing/routes.js';
import {
  BOM_ROUTE,
  CONSUMPTION_ROUTE,
  COSTING_ROUTE,
  ENTRY_ROUTE,
  JOB_CARD_ROUTE,
  TRANSFER_ROUTE,
  WORK_ORDER_ROUTE,
} from '../manufacturing/routes.js';
import { QUOTATION_ROUTE, RFQ_ROUTE } from '../purchasing/quote/routes.js';
import { JOURNAL_ROUTE } from '../accounting/journal/routes.js';
import {
  STOCK_QUALITY_REPORT_ROUTE,
  STOCK_QUALITY_ROUTE,
} from '../stock/quality/routes.js';
import { STOCK_REPORT_ROUTES } from '../stock/reports/routes.js';
import { PURCHASE_REPORT_ROUTES } from '../purchasing/reports/routes.js';
import {
  SALES_RECEIPTS_ROUTE,
  SALES_RECEIVABLES_ROUTE,
} from '../sales/receipts-routes.js';
import { SALES_RETURN_ROUTE } from '../sales/return/routes.js';
import {
  SALES_DELIVERY_ROUTE,
  SALES_ORDER_ROUTE,
  SALES_QUOTATION_ROUTE,
} from '../sales/selling/routes.js';
import { SALES_REPORT_ROUTES } from '../sales/reports-routes.js';
import { ASSET_TABS, MANUFACTURING_TABS, PURCHASING_TABS, SALES_TABS, STOCK_TABS } from '../reports/routes.js';
import {
  STOCK_PERIODS_ROUTE,
  STOCK_MARGINS_ROUTE,
} from '../stock/valuation-routes.js';
import {
  STOCK_COUNT_ROUTE,
  STOCK_ENTRY_ROUTE,
} from '../stock/voucher-routes.js';
import { PAYMENT_ROUTE } from '../accounting/payments/routes.js';
import { ALLOCATION_ROUTE } from '../accounting/allocation/routes.js';
import { CLOSING_ROUTE } from '../accounting/closing/routes.js';
import { LEDGER_MERGE_ROUTE } from '../accounting/ledger-merge/routes.js';
import {
  REPOST_ACCOUNTING_ROUTE,
  REPOST_PAYMENT_ROUTE,
} from '../accounting/repost/routes.js';
import {
  BANK_CLEARANCE_ROUTE,
  BANK_REPORT_ROUTE,
  BANK_RECONCILIATION_ROUTE,
  BANK_TRANSACTIONS_ROUTE,
  BANK_STATEMENT_ROUTE,
} from '../accounting/bank/routes.js';
import { AUTO_ROUTE } from '../accounting/auto-reconcile/routes.js';
import { UNRECONCILE_ROUTE } from '../accounting/unreconcile/routes.js';
import { DUNNING_ROUTE } from '../accounting/dunning/routes.js';
import { REQUEST_ROUTE } from '../accounting/payment-request/routes.js';
import { GUARANTEE_ROUTE } from '../accounting/bank-guarantee/routes.js';
import {
  BUDGET_ROUTE,
  BUDGET_VARIANCE_ROUTE,
} from '../accounting/budget/routes.js';
import {
  ASSET_ROUTE,
  MOVEMENT_ROUTE,
  SHIFT_ROUTE,
} from '../accounting/assets/routes.js';
import {
  CAPITALIZATION_ROUTE,
  REPAIR_ROUTE,
  VALUE_ADJUSTMENT_ROUTE,
} from '../accounting/assets/adjust-routes.js';
import { ASSET_REPORT_GROUP } from '../accounting/asset-reports/routes.js';
import { ASSETS_OWN_REPORT_GROUP } from '../assets/reports/routes.js';
import { MAINTENANCE_LOG_ROUTE } from '../accounting/maintenance/routes.js';
import { REVALUATION_ROUTE } from '../accounting/revaluation/routes.js';
import { OPENING_ROUTE } from '../accounting/opening/routes.js';
import { RECONCILIATION_ROUTE } from '../accounting/reconciliation/routes.js';
import { PROCESS_SUBSCRIPTION_ROUTE } from '../accounting/recurring/routes.js';
import { PROCESS_DEFERRED_ROUTE } from '../accounting/deferred/process-routes.js';
import { ACCOUNTING_REPORT_GROUPS } from '../accounting/reports/routes.js';

import { CATALOG_CONFIGS, type CatalogConfig } from './config.js';
import {
  ASSET_MAINTENANCE_PLACE,
  AUTO_REPEAT_PLACE,
  CATALOG_MODULES,
  catalogModule,
  MAINTENANCE_TEAM_PLACE,
  SUBSCRIPTION_PLACE,
  FINANCIAL_NOTE_PLACE,
  type CatalogModule,
  type CatalogPlace,
} from './modules.js';

type Loader = () => Promise<{ default: () => ReactElement }>;

/**
 * One loader per route: the shared page bound to its place (a catalog, a module) is made once, so a re-render never
 * remounts it.
 */
function bound<P extends object>(
  load: () => Promise<ComponentType<P>>,
  props: P,
): Loader {
  let loaded: ReturnType<Loader> | undefined;
  return () =>
    (loaded ??= load().then((Page) => ({
      default: function CatalogRoutePage() {
        return createElement(Page as ComponentType<object>, props);
      },
    })));
}

/**
 * A catalog under one module: the list page, and the add form and the record's drawer as its children, which inherit
 * its check. The page opens for whoever may view the catalog's records: ticking Xem in a role's matrix is all it takes
 * (owner decision 2026-11-25), so there is no separate page grant an administrator could forget. The server still
 * checks every request on its own.
 */
export function catalogRoutes(
  place: CatalogPlace,
  config: CatalogConfig,
): AppClientRouteDefinition {
  const title = `catalogs.${config.key}.title`;
  return {
    name: place.name,
    path: place.path,
    auth: 'required',
    authz: {
      resource: { type: 'composite', id: `doc.${config.key}` },
      action: 'view',
    },
    navigation: { title, icon: config.icon },
    breadcrumb: { title },
    componentLoader: bound(
      () => import('./list-page.js').then((page) => page.CatalogListPage),
      { place },
    ),
    children: [
      {
        name: `${place.name}New`,
        path: 'new',
        presentation: {
          kind: config.createAs,
          title: `catalogs.${config.key}.newTitle`,
        },
        componentLoader: bound(
          () => import('./create.js').then((page) => page.CatalogCreatePage),
          { place },
        ),
      },
      {
        name: `${place.name}Record`,
        path: ':id',
        presentation: { kind: 'drawer', title },
        componentLoader: bound(
          () =>
            import('./record-drawer.js').then((page) => page.CatalogRecordPage),
          { place },
        ),
      },
    ],
  };
}

/**
 * The Thuyết minh (B09) joins the financial statements in the menu, in the group both circulars see (each circular has a B09). It is a
 * catalog (a record with a log, comments and files), so its route is built here: `accounting/reports/routes.ts` is imported by this
 * module and cannot import it back.
 */
function withFinancialNotes(
  route: AppClientRouteDefinition,
): AppClientRouteDefinition {
  const children = route.children?.map(withFinancialNotes);
  if (route.name !== 'accountingFinancialReports')
    return children ? { ...route, children } : route;
  return {
    ...route,
    children: [
      ...(children ?? []),
      catalogRoutes(FINANCIAL_NOTE_PLACE, CATALOG_CONFIGS.financialNote!),
    ],
  };
}

/** A module: its home page, and its catalogs grouped under headings that need no grant of their own. */
function catalogMenu(module: CatalogModule): AppClientRouteDefinition[] {
  const pages = module.groups
    // The catalogs of the assets are pages of Tài sản now (`FIXED_ASSET_CHILDREN`), whatever the Kế toán switch says.
    .filter((group) => group.name !== 'accountingAssets')
    .flatMap((group) =>
      group.places.flatMap((place) => {
        const config = CATALOG_CONFIGS[place.key];
        // A `pending` catalog has no page yet (see `CatalogConfig.pending`).
        return config && !config.pending ? [catalogRoutes(place, config)] : [];
      }),
    );
  if (!pages.length) return [];
  if (module.key === 'stock') return pages;
  return [
    {
      name: `${module.key}Catalogs`,
      navigation: { title: 'catalogList.groups.catalogs' },
      // The cost centre allocation is a document, not a catalog, but it is set up once like one: it sits with them.
      children:
        module.key === 'accounting'
          ? [...pages, ALLOCATION_ROUTE, LEDGER_MERGE_ROUTE]
          : pages,
    },
  ];
}

/**
 * Application change (docs/design/tai-san-khong-ke-toan.md, 3.1): the pages of Tài sản are children of its own route
 * `/fixed-assets` (`subsystem-home/routes.ts`), not of `/accounting`, whose home is replaced by a redirect when Kế toán is
 * off. Route names are unchanged, so the page grants stored under them still apply.
 */
export const FIXED_ASSET_CHILDREN: readonly AppClientRouteDefinition[] = [
  {
    name: 'accountingFixedAssets',
    navigation: { title: 'catalogs.groups.accountingAssets' },
    children: [
      ASSET_ROUTE,
      MOVEMENT_ROUTE,
      // U-B20-3: the value adjustment, the repair and the capitalisation of a card (each also opens from the card's menu).
      VALUE_ADJUSTMENT_ROUTE,
      REPAIR_ROUTE,
      CAPITALIZATION_ROUTE,
      // U-B20-2: the shift allocation.
      SHIFT_ROUTE,
      // F100: the team, the maintenance of a card and its log (ERPNext's Maintenance card).
      catalogRoutes(MAINTENANCE_TEAM_PLACE, CATALOG_CONFIGS.maintenanceTeam!),
      catalogRoutes(ASSET_MAINTENANCE_PLACE, CATALOG_CONFIGS.assetMaintenance!),
      MAINTENANCE_LOG_ROUTE,
    ],
  },
  ASSET_REPORT_GROUP,
  ASSETS_OWN_REPORT_GROUP,
  ...ASSET_TABS,
  ...catalogModule('accounting')
    .groups.filter((group) => group.name === 'accountingAssets')
    .flatMap((group) =>
      group.places.flatMap((place) => {
        const config = CATALOG_CONFIGS[place.key];
        return config && !config.pending ? [catalogRoutes(place, config)] : [];
      }),
    ),
];

function moduleRoute(module: CatalogModule): AppClientRouteDefinition {
  const title = `catalogs.modules.${module.key}.title`;
  return {
    name: module.key,
    path: `/${module.key}`,
    auth: 'required',
    // The home shows only what the viewer's roles read, and a child page renders after this one passes (page.md).
    authz: 'skip',
    navigation: withTone({ title, icon: module.icon, tone: module.tone }),
    breadcrumb: { title },
    componentLoader: bound(
      () => import('./home.js').then((page) => page.CatalogModulePage),
      { module: module.key },
    ),
    children: [
      // The accounting documents of the module (docs/design/accounting-ui.md 4): a heading of their own above the catalogs.
      ...(module.key === 'accounting'
        ? [
            {
              name: 'accountingDocuments',
              navigation: { title: 'catalogs.groups.accountingDocuments' },
              children: [
                JOURNAL_ROUTE,
                PAYMENT_ROUTE,
                DUNNING_ROUTE,
                REQUEST_ROUTE,
                REVALUATION_ROUTE,
                GUARANTEE_ROUTE,
                // ERPNext lists the subscription with the invoicing documents (Accounting workspace, "Invoicing & Payments").
                catalogRoutes(
                  SUBSCRIPTION_PLACE,
                  CATALOG_CONFIGS.subscription!,
                ),
              ],
            },
            // The banking and the tools of the module, grouped as ERPNext's Accounting workspace groups them (Banking,
            // Accounts Setup/Tools): a name that does not end in "Documents", so the shell keeps both collapsible
            // (.agents/rules/shell.md, "Nhóm Kế toán").
            {
              name: 'accountingBankWork',
              navigation: { title: 'catalogs.groups.accountingBankWork' },
              children: [
                BANK_TRANSACTIONS_ROUTE,
                BANK_RECONCILIATION_ROUTE,
                BANK_STATEMENT_ROUTE,
                BANK_CLEARANCE_ROUTE,
                // ERPNext's Banking card holds the bank reconciliation statement too.
                BANK_REPORT_ROUTE,
              ],
            },
            {
              name: 'accountingTools',
              navigation: { title: 'catalogs.groups.accountingTools' },
              children: [
                RECONCILIATION_ROUTE,
                // ERPNext's Reconciliation card lists Unreconcile Payment beside the reconciliation tool.
                UNRECONCILE_ROUTE,
                AUTO_ROUTE,
                REPOST_ACCOUNTING_ROUTE,
                REPOST_PAYMENT_ROUTE,
                OPENING_ROUTE,
                CLOSING_ROUTE,
              ],
            },
            // What runs on its own: the auto repeats (Frappe lists them among its automation tools) and the
            // Process Subscription document. Its own collapsible group because "Công cụ" already holds six entries (shell.md, "Nhóm Kế toán").
            {
              name: 'accountingAutomation',
              navigation: { title: 'catalogs.groups.accountingAutomation' },
              children: [
                catalogRoutes(AUTO_REPEAT_PLACE, CATALOG_CONFIGS.autoRepeat!),
                PROCESS_SUBSCRIPTION_ROUTE,
                // B19: the document that books the deferred periods (shell.md, "Nhóm Kế toán").
                PROCESS_DEFERRED_ROUTE,
              ],
            },
            // ERPNext sets Budget and Budget Variance side by side under Budgeting: the budget and its report in one group
            // (.agents/rules/shell.md, "Nhóm Kế toán").
            {
              name: 'accountingBudgeting',
              navigation: { title: 'catalogs.groups.accountingBudgeting' },
              children: [BUDGET_ROUTE, BUDGET_VARIANCE_ROUTE],
            },
            // The reports of the module (docs/design/accounting-ui.md 8, 9): a heading of their own under the documents.
            ...ACCOUNTING_REPORT_GROUPS.map(withFinancialNotes),
          ]
        : []),
      // Phiếu kho and Kiểm kê, the first entries of the Kho menu (docs/design/kho-ui.md, mục 1 và 2).
      ...(module.key === 'stock'
        ? [
            STOCK_ENTRY_ROUTE,
            STOCK_COUNT_ROUTE,
            STOCK_QUALITY_ROUTE,
            ...STOCK_TABS,
            ...STOCK_REPORT_ROUTES,
            STOCK_QUALITY_REPORT_ROUTE,
            STOCK_PERIODS_ROUTE,
            STOCK_MARGINS_ROUTE,
          ]
        : []),
      // The invoices of the sales and the purchasing modules (docs/design/accounting-ui.md 5, 9).
      ...(module.key === 'sales'
        ? [
            {
              name: 'salesDocuments',
              navigation: { title: 'catalogs.groups.salesDocuments' },
              // Báo giá, Đơn bán, then the delivery note and what follows.
              children: [
                SALES_QUOTATION_ROUTE,
                SALES_ORDER_ROUTE,
                SALES_DELIVERY_ROUTE,
                SALES_INVOICE_ROUTE,
                SALES_RETURN_ROUTE,
                SALES_RECEIPTS_ROUTE,
                SALES_RECEIVABLES_ROUTE,
              ],
            },
            // The receivable reports of Bán hàng, open with Kế toán off (`sales.reports`).
            ...SALES_TABS, ...SALES_REPORT_ROUTES,
          ]
        : []),
      // Sản xuất, dot 1: the documents of the module; each dot adds its own when the screen is real.
      ...(module.key === 'manufacturing'
        ? // Flat entries as in the mock (san-xuat-mau): the documents stand in the menu beside Lệnh, Phiếu công đoạn…
          [
            ...MANUFACTURING_TABS,
            WORK_ORDER_ROUTE,
            JOB_CARD_ROUTE,
            TRANSFER_ROUTE,
            ENTRY_ROUTE,
            CONSUMPTION_ROUTE,
            COSTING_ROUTE,
            BOM_ROUTE,
          ]
        : []),
      ...(module.key === 'purchasing'
        ? [
            {
              name: 'purchasingDocuments',
              navigation: { title: 'catalogs.groups.purchasingDocuments' },
              children: [
                MATERIAL_REQUEST_ROUTE,
                RFQ_ROUTE,
                QUOTATION_ROUTE,
                PURCHASE_ORDER_ROUTE,
                PURCHASE_RECEIPT_ROUTE,
                PURCHASE_INVOICE_ROUTE,
                PURCHASE_LANDED_ROUTE,
                PURCHASE_RETURN_ROUTE,
                PURCHASE_PAYMENT_ROUTE,
                PURCHASE_REQUEST_ROUTE,
                PURCHASE_PAYABLES_ROUTE,
              ],
            },
            // The reports of Mua hàng (MH4f): their home and the six reports, in the menu's "Báo cáo" group.
            ...PURCHASING_TABS, ...PURCHASE_REPORT_ROUTES,
          ]
        : []),
      // The catalogs (docs/design/accounting-ui.md, "Làm lại 4", "Thanh bên"): one "Danh mục" group per module that has
      // documents (the `modules.ts` groups remain the headings of the module home); a module with only catalogs (Kho)
      // is a flat list with no heading. The shell keeps the group collapsible and opens it by `defaultOpen`.
      ...catalogMenu(module),
    ],
  };
}

const catalogModuleRoutes: AppClientRouteContribution = defineAppRoutes(
  CATALOG_MODULES.map(moduleRoute),
);

export default catalogModuleRoutes;
