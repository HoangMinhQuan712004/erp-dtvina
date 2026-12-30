import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BadgeCheck,
  Banknote,
  CalendarClock,
  ClipboardList,
  ClipboardCheck,
  Cog,
  Drill,
  Factory,
  History,
  Inbox,
  LayoutDashboard,
  ListTodo,
  Printer,
  Settings,
  ShoppingBasket,
  ShoppingCart,
  SlidersHorizontal,
  SquareKanban,
  TriangleAlert,
  Users,
  Wallet,
  Warehouse,
  Workflow,
} from 'lucide-react';

import { ROW_OF_UNLISTED } from '#lib/module-map';
import { SETTINGS_GROUP, SETTINGS_HOME } from '#lib/navigation-transform';

import { findRoute } from '../../../layouts/module-navigation.js';
import {
  buildSettingsCatalog,
  matchRouteTree,
  routeKey,
  type RouteNavigationItem,
} from '../../../routing/route-navigation.js';

/**
 * The menu of DT Vina, in the order of the demo the owner approved: names of pages and nothing else. Whether a page is there
 * and what it asks for are the core's to say (`linksOf` reads the menu it made for the person), so this menu, Ctrl+K and the
 * addresses never disagree. A page of the demo that is not built yet is not named here.
 */
export interface DtvMenuRow {
  readonly key: string;
  /** Route names: the row opens the first the person may open, and is lit on any of them. */
  readonly routes: readonly string[];
  /** In place of the page's own, where two rows of the group would be drawn alike or a page has none. */
  readonly icon?: AppClientRouteIcon;
  /** The same catalog has a row in another group, asked by the same right: alone, this one is no reason to show its group. */
  readonly twin?: boolean;
}

export interface DtvMenuGroup {
  readonly key: string;
  readonly icon: AppClientRouteIcon;
  readonly rows: readonly DtvMenuRow[];
}

/** `dtvMenu.rows.<key>` names the row. */
const row = (key: string, ...routes: readonly string[]): DtvMenuRow => ({
  key,
  routes,
});
const drawn = (icon: AppClientRouteIcon, one: DtvMenuRow): DtvMenuRow => ({
  ...one,
  icon,
});

export const DTV_MENU: readonly DtvMenuGroup[] = [
  {
    key: 'overview',
    icon: LayoutDashboard,
    rows: [
      row('home', 'home'),
      row('businessOverview', 'dtvOverview'),
      drawn(ListTodo, row('work', 'work')),
      drawn(Inbox, row('inbox', 'inbox')),
    ],
  },
  {
    key: 'crm',
    icon: Users,
    rows: [
      drawn(SquareKanban, row('sales', 'sales')),
      row('customers', 'salesCustomers'),
      row('activities', 'dtvActivities'),
      // The goods of `materials` below, at the address of Bán hàng.
      { ...row('products', 'salesItems'), twin: true },
      row('costings', 'dtvCostings'),
      row('quotations', 'salesQuotations'),
      row('contracts', 'dtvContracts'),
      row('orders', 'salesOrders'),
      row('priceLists', 'salesPriceLists'),
      row('customerGroups', 'salesCustomerGroups'),
      row(
        'salesReports',
        'reportSalesProfit',
        'reportSalesOrders',
        'reportSalesDebt',
      ),
    ],
  },
  {
    key: 'production',
    icon: Factory,
    rows: [
      drawn(SquareKanban, row('manufacturing', 'manufacturing')),
      drawn(ClipboardList, row('workOrders', 'manufacturingWorkOrders')),
      row('transfers', 'manufacturingTransfers'),
      row('entries', 'manufacturingEntries'),
      row('boms', 'manufacturingBoms'),
      row('operations', 'manufacturingOperations'),
      row('routings', 'manufacturingRoutings'),
      row('workstations', 'manufacturingWorkstations'),
      row(
        'productionReports',
        'reportMfgOpen',
        'reportMfgOutput',
        'reportMfgMaterial',
        'reportMfgMachine',
      ),
    ],
  },
  {
    // Without the core's overview of Tài sản: the list of machines is the way in.
    key: 'machines',
    icon: Drill,
    rows: [
      drawn(Cog, row('machines', 'accountingAssets', 'fixedAssetsHome')),
      row('repairs', 'accountingAssetRepairs'),
      row('maintenances', 'accountingAssetMaintenances'),
      row('maintenanceLogs', 'accountingMaintenanceLogs'),
      drawn(CalendarClock, row('maintenanceDue', 'assetsReportMaintenanceDue')),
      row('maintenanceTeams', 'accountingMaintenanceTeams'),
      row('machineReports', 'reportAssetsPlace'),
    ],
  },
  {
    key: 'quality',
    icon: BadgeCheck,
    rows: [
      drawn(ClipboardCheck, row('inspections', 'dtvInspections')),
      drawn(TriangleAlert, row('defects', 'dtvDefects')),
    ],
  },
  {
    key: 'stock',
    icon: Warehouse,
    rows: [
      drawn(SquareKanban, row('stock', 'stock')),
      row('goodsReceipts', 'dtvGoodsReceipts'),
      row('goodsIssues', 'dtvGoodsIssues'),
      row('materials', 'stockItems'),
      row('stockEntries', 'stockEntries'),
      row('counts', 'stockCounts'),
      row('warehouses', 'stockWarehouses'),
      // One catalog at two addresses: who sells and does not keep the warehouse has only the other.
      row('itemGroups', 'stockItemGroups', 'salesItemGroups'),
      row('itemAttributes', 'stockItemAttributes'),
      row('uoms', 'stockUoms'),
      row(
        'stockReports',
        'reportStockSummary',
        'reportStockLedger',
        'reportStockLow',
      ),
    ],
  },
  {
    key: 'buying',
    icon: ShoppingBasket,
    rows: [
      drawn(SquareKanban, row('purchasing', 'purchasing')),
      row('requests', 'materialRequests'),
      drawn(ShoppingCart, row('purchaseOrders', 'purchaseOrders')),
      row('suppliers', 'purchasingSuppliers'),
      row('supplierGroups', 'purchasingSupplierGroups'),
      row(
        'buyingReports',
        'reportBuyingMoney',
        'reportBuyingIncoming',
        'reportBuyingRequests',
        'reportBuyingPrices',
      ),
    ],
  },
  {
    key: 'finance',
    icon: Wallet,
    rows: [
      row('receivables', 'salesReceivables'),
      drawn(Banknote, row('payables', 'purchasingPayables')),
      drawn(ArrowDownToLine, row('moneyIn', 'salesReceipts')),
      drawn(ArrowUpFromLine, row('moneyOut', 'purchasingPayments')),
      row('cashBook', 'dtvCashBook'),
    ],
  },
  {
    key: 'system',
    icon: Settings,
    rows: [
      drawn(SlidersHorizontal, row('settings', SETTINGS_HOME)),
      // Named here because the page of System settings leaves some out, such as the roles while there is one person.
      row('users', 'settingsUsers'),
      row('roles', 'settingsPermissions'),
      drawn(Workflow, row('approvalFlows', 'processManagement')),
      row('numbering', 'numberingSettings'),
      drawn(Printer, row('printTemplates', 'printAdmin')),
      drawn(History, row('auditLog', 'auditManagement')),
      row('sellingSettings', 'generalSellingSettings'),
      row('buyingSettings', 'generalBuyingSettings'),
      row('stockSettings', 'generalStockSettings'),
      row('manufacturingSettings', 'generalManufacturingSettings'),
    ],
  },
];

export interface MenuLink {
  readonly key: string;
  readonly path: string;
  readonly icon?: AppClientRouteIcon;
}

/**
 * What the core's menu opens for the person, by route name, with the two pages its rail held apart and the modules of System
 * settings, which it folds into one entry: a module of several tabs opens the first the person may.
 */
export function linksOf(
  items: readonly RouteNavigationItem[],
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): ReadonlyMap<string, AppClientRegisteredRoute> {
  const found = new Map<string, AppClientRegisteredRoute>();
  const walk = (list: readonly RouteNavigationItem[]): void => {
    for (const item of list) {
      // A folded group of the core has an address of its own that is no page.
      if (item.route.componentLoader) found.set(item.route.name, item.route);
      walk(item.children);
    }
  };
  walk(items);
  for (const { modules } of buildSettingsCatalog(routes, denied))
    for (const { route, target } of modules) found.set(route.name, target);
  for (const name of ['work', 'inbox']) {
    const route = findRoute(routes, name);
    if (route && !denied.has(routeKey(route))) found.set(name, route);
  }
  return found;
}

/** The groups and rows with somewhere to go; a group with nothing for the person is not there. */
export function openMenu(
  links: ReadonlyMap<string, AppClientRegisteredRoute>,
): readonly {
  readonly group: DtvMenuGroup;
  readonly rows: readonly MenuLink[];
}[] {
  return DTV_MENU.flatMap((group) => {
    let own = false;
    const rows = group.rows.flatMap(
      ({ key, routes, icon, twin }): MenuLink[] => {
        const route = routes.map((name) => links.get(name)).find(Boolean);
        if (!route) return [];
        own ||= !twin;
        return [
          { key, path: route.path, icon: icon ?? route.navigation?.icon },
        ];
      },
    );
    return own ? [{ group, rows }] : [];
  });
}

const PLACE_OF = new Map(
  DTV_MENU.flatMap((group) =>
    group.rows.flatMap((one) =>
      one.routes.map(
        (name) => [name, { group: group.key, row: one.key }] as const,
      ),
    ),
  ),
);

/** The row the address belongs to: that of the page itself, or of the nearest page above it that has one. */
export function placeOf(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
): { readonly group: string; readonly row: string } | undefined {
  const names = (matchRouteTree(routes, pathname) ?? [])
    .map((match) => match.route.name)
    .reverse();
  for (const name of names) {
    const place =
      PLACE_OF.get(name) ?? PLACE_OF.get(ROW_OF_UNLISTED.get(name) ?? '');
    if (place) return place;
  }
  return names.includes(SETTINGS_GROUP)
    ? PLACE_OF.get(SETTINGS_HOME)
    : undefined;
}
