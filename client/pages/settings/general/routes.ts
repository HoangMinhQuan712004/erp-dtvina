import { Boxes, Settings2, ShoppingBag, ShoppingCart } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import type { Tone } from '#components/tone';
import { withTone } from '#lib/module-tone';

// Kho's and the number settings have a permission item of their own (server/routes/erp-settings.ts); Bán hàng's and Mua
// hàng's are the books' (those two need Kế toán).
const ITEMS = {
  system: 'erp.systemSettings',
  selling: 'accounting.settings',
  buying: 'accounting.settings',
  stock: 'stock.settings',
} as const;

/**
 * System Settings, Selling Settings, Buying Settings and Stock Settings of ERPNext/Frappe (docs/design/catalogs.md,
 * "Cài đặt"), each under the settings item `ITEMS` names.
 *
 * They were the four tabs of one module, Cài đặt chung, which mixed the system's settings with those of three business
 * modules (docs/design/quy-hoach-erp.md, L6). Each is now a page of its own: Định dạng số among the shared
 * settings, the other three under Thiết lập theo phân hệ and in their module's menu. Route names, paths and `authz`
 * are the ones they had. Their navigation title is the full one, for the module menus; System settings shows the short
 * module name under its own heading (`#lib/settings-arrangement`).
 */
const page = (
  name: string,
  group: 'system' | 'selling' | 'buying' | 'stock',
  parent: string,
  icon: typeof Settings2,
  tone: Tone,
) => ({
  parent,
  name,
  path: `/general/${group}`,
  auth: 'required' as const,
  authz: {
    resource: { type: 'settings', id: ITEMS[group] },
    action: 'read',
  } as const,
  navigation: withTone({
    title: `generalSettings.${group}.title`,
    description: `generalSettings.${group}.description`,
    icon,
    tone,
  }),
  breadcrumb: { title: `generalSettings.${group}.title` },
});

const generalSettingsRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      ...page(
        'generalSystemSettings',
        'system',
        SYSTEM_SETTINGS_CATEGORIES.automation,
        Settings2,
        'blue',
      ),
      componentLoader: () => import('./system.js'),
    },
    {
      ...page(
        'generalSellingSettings',
        'selling',
        'settingsBusiness',
        ShoppingBag,
        'orange',
      ),
      componentLoader: () => import('./selling.js'),
    },
    {
      ...page(
        'generalBuyingSettings',
        'buying',
        'settingsBusiness',
        ShoppingCart,
        'blue',
      ),
      componentLoader: () => import('./buying.js'),
    },
    {
      ...page(
        'generalStockSettings',
        'stock',
        'settingsBusiness',
        Boxes,
        'teal',
      ),
      componentLoader: () => import('./stock.js'),
    },
  ]);

export default generalSettingsRoutes;
