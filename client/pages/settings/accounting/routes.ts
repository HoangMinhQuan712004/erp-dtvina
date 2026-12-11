import {
  BookOpenCheck,
  Building2,
  Coins,
  FileSpreadsheet,
  ListChecks,
  LockKeyhole,
  Mail,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import {
  defineSystemSettingsRoutes,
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
 * System settings → Kế toán (docs/design/system-settings.md; .agents/rules/accounting.md): a module of tabs under
 * the settings item `accounting.settings`: the company, its default accounts, Accounts Settings, the source of exchange rates (Tỷ giá), the chart of accounts loader and the closing of
 * the books (Khoá sổ). The accounts,
 * cost centres and fiscal years are catalogs in the Kế toán module of the sidebar, not here.
 */
const accountingSettingsRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: 'settingsBusiness',
    kind: 'module',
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
        name: 'accountingDefaultAccounts',
        path: '/accounting/default-accounts',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: { title: 'accounting.defaultAccounts.tab', icon: Wallet },
        breadcrumb: { title: 'accounting.defaultAccounts.tab' },
        componentLoader: () => import('./default-accounts.js'),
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
      {
        // F112: Frappe's Auto Email Report list. Open to whoever may read the reports (a person sees their own).
        name: 'accountingAutoEmail',
        path: '/accounting/auto-email',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'accounting.reports' },
          action: 'view',
        },
        navigation: { title: 'accounting.autoEmail.tab', icon: Mail },
        breadcrumb: { title: 'accounting.autoEmail.tab' },
        componentLoader: () => import('./auto-email.js'),
      },
      {
        // Frappe's Submission Queue list (`core/doctype/submission_queue`): the background submits and cancels of documents of more
        // than 100 lines. A person sees their own requests; the manager of the accounting settings sees every one and unlocks.
        name: 'accountingSubmissionQueue',
        path: '/accounting/submission-queue',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'accounting.reports' },
          action: 'view',
        },
        navigation: {
          title: 'accounting.submissionQueue.tab',
          icon: ListChecks,
        },
        breadcrumb: { title: 'accounting.submissionQueue.tab' },
        componentLoader: () => import('./submission-queue.js'),
        children: [
          {
            name: 'accountingSubmissionQueueRequest',
            path: ':queueId',
            presentation: {
              kind: 'drawer',
              title: 'accounting.submissionQueue.title',
            },
            componentLoader: () => import('./submission-queue-detail.js'),
          },
        ],
      },
    ],
  },
]);

export default accountingSettingsRoutes;
