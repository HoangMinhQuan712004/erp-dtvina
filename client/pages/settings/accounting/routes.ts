import {
  BookOpenCheck,
  Building2,
  Coins,
  FileSpreadsheet,
  LockKeyhole,
  SlidersHorizontal,
} from 'lucide-react';
import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

import { registerAccountingSettingsIndex } from './search-index.js';

// The settings of this module are searchable from Ctrl K on every page, so the catalogue is known from start-up.
registerAccountingSettingsIndex();

const SETTINGS_READ = {
  resource: { type: 'settings', id: 'accounting.settings' },
  action: 'read',
} as const;

/**
 * System settings → Kế toán (docs/design/system-settings.md; .agents/rules/accounting.md): a module of five tabs under
 * the settings item `accounting.settings`: the company, Accounts Settings, the source of exchange rates (Tỷ giá), the chart of accounts loader and the closing of
 * the books (Khoá sổ). The accounts,
 * cost centres and fiscal years are catalogs in the Kế toán module of the sidebar, not here.
 */
const accountingSettingsRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    parent: 'settingsBusiness',
    name: 'accountingSettings',
    navigation: withTone({
      title: 'accounting.title',
      description: 'accounting.description',
      icon: BookOpenCheck,
      tone: 'green',
    }),
    breadcrumb: { title: 'accounting.title' },
    children: [
      {
        name: 'accountingCompany',
        path: '/accounting/company',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'accounting.company.tab', icon: Building2 },
        breadcrumb: { title: 'accounting.company.tab' },
        componentLoader: () => import('./company.js'),
      },
      {
        name: 'accountingAccountsSettings',
        path: '/accounting/settings',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: {
          title: 'accounting.settings.tab',
          icon: SlidersHorizontal,
        },
        breadcrumb: { title: 'accounting.settings.tab' },
        componentLoader: () => import('./settings.js'),
      },
      {
        name: 'accountingExchangeRates',
        path: '/accounting/exchange-rates',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'accounting.fx.tab', icon: Coins },
        breadcrumb: { title: 'accounting.fx.tab' },
        componentLoader: () => import('./fx-source.js'),
      },
      {
        name: 'accountingChartLoader',
        path: '/accounting/chart',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'accounting.chart.tab', icon: FileSpreadsheet },
        breadcrumb: { title: 'accounting.chart.tab' },
        componentLoader: () => import('./chart.js'),
      },
      {
        name: 'accountingClosing',
        path: '/accounting/closing',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'accounting.closing.tab', icon: LockKeyhole },
        breadcrumb: { title: 'accounting.closing.tab' },
        componentLoader: () => import('./closing.js'),
      },
    ],
  },
]);

export default accountingSettingsRoutes;
