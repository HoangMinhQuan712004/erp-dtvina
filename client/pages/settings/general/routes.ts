import { Boxes, Calculator, Settings2, ShoppingBag, ShoppingCart } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

// The settings are the same item as Accounts Settings: whoever may read or save those reads and saves these (no grant is made).
const SETTINGS_READ = {
  resource: { type: 'settings', id: 'accounting.settings' },
  action: 'read',
} as const;

/**
 * System settings → Cài đặt chung: System Settings, Selling Settings, Buying Settings and Stock Settings of ERPNext/Frappe
 * (docs/design/catalogs.md, "Cài đặt"), four tabs under the settings item `accounting.settings`.
 */
const generalSettingsRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: 'settingsBusiness',
    kind: 'module',
    name: 'generalSettings',
    navigation: withTone({
      title: 'generalSettings.title',
      description: 'generalSettings.description',
      icon: Settings2,
      tone: 'blue',
    }),
    breadcrumb: { title: 'generalSettings.title' },
    children: [
      {
        name: 'generalSystemSettings',
        path: '/general/system',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'generalSettings.system.tab', icon: Calculator },
        breadcrumb: { title: 'generalSettings.system.tab' },
        componentLoader: () => import('./system.js'),
      },
      {
        name: 'generalSellingSettings',
        path: '/general/selling',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'generalSettings.selling.tab', icon: ShoppingBag },
        breadcrumb: { title: 'generalSettings.selling.tab' },
        componentLoader: () => import('./selling.js'),
      },
      {
        name: 'generalBuyingSettings',
        path: '/general/buying',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'generalSettings.buying.tab', icon: ShoppingCart },
        breadcrumb: { title: 'generalSettings.buying.tab' },
        componentLoader: () => import('./buying.js'),
      },
      {
        name: 'generalStockSettings',
        path: '/general/stock',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'generalSettings.stock.tab', icon: Boxes },
        breadcrumb: { title: 'generalSettings.stock.tab' },
        componentLoader: () => import('./stock.js'),
      },
    ],
  },
]);

export default generalSettingsRoutes;
