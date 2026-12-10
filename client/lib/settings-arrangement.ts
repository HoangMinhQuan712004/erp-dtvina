import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { Building2 } from 'lucide-react';

import { withTone } from './module-tone.js';
import type {
  SettingsCategory,
  SettingsModule,
} from './navigation-transform.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, L6 and màn 7): what the four groups of System settings hold, in
 * what order. Which group a page is in stays its route's `parent`; this arranges the catalog the settings home, the
 * settings sidebar and Ctrl K all read (`buildSettingsCatalog`).
 */
export const SETTINGS_CATEGORY = {
  /** Công ty và con người. */
  company: 'systemSettings.account',
  /** Dùng chung. */
  shared: 'systemSettings.automation',
  /** Thiết lập theo phân hệ. */
  modules: 'systemSettings.settingsBusiness',
  /** Kỹ thuật: the built-in fallback, so a page filed nowhere else lands here. */
  technical: 'systemSettings.other',
} as const;

/** Module route names in menu order. A module not listed follows the listed ones, so none is ever lost. */
const ORDER: readonly string[] = [
  'accountingCompany',
  'settingsOrganization',
  'settingsUsers',
  'settingsPermissions',
  'processManagement',
  'schedules',
  'numberingSettings',
  'printAdmin',
  'notificationManagement',
  'excelAdmin',
  'auditManagement',
  'generalSystemSettings',
  'accountingSettings',
  'generalBuyingSettings',
  'generalSellingSettings',
  'generalStockSettings',
  'agents',
  'models',
  'runtimes',
  'skills',
  'usage',
  'authenticationSettings',
  'apiKeysSystem',
  'backgroundJobs',
  'fileStorage',
  'databaseExplorer',
  'plugins',
];

/** Under the heading "Thiết lập theo phân hệ" an entry is named by its module alone. */
const MODULE_NAMES: Readonly<Record<string, string>> = {
  generalBuyingSettings: 'generalSettings.buying.tab',
  generalSellingSettings: 'generalSettings.selling.tab',
  generalStockSettings: 'generalSettings.stock.tab',
};

const rank = (module: SettingsModule): number => {
  const at = ORDER.indexOf(module.route.name);
  return at < 0 ? ORDER.length : at;
};

function find(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = find(route.children ?? [], name);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * The Công ty entry: the company is a tab of the Kế toán settings, which people look for among the company and its
 * people. A shortcut to that page, with its own name and icon; the route, its address and its permission are the tab's.
 */
function companyShortcut(
  routes: readonly AppClientRegisteredRoute[],
  mayOpen: (route: AppClientRegisteredRoute) => boolean,
): SettingsModule | undefined {
  const page = find(routes, 'accountingCompany');
  if (!page || !mayOpen(page)) return undefined;
  return {
    route: {
      ...page,
      navigation: withTone({
        title: 'settingsHome.company',
        description: 'settingsHome.companyDescription',
        icon: Building2,
        tone: 'green',
      }),
    },
    target: page,
  };
}

function arranged(
  module: SettingsModule,
  company: boolean,
  mayOpen: (route: AppClientRegisteredRoute) => boolean,
): SettingsModule {
  const title = MODULE_NAMES[module.route.name];
  if (title && module.route.navigation)
    return {
      ...module,
      route: {
        ...module.route,
        navigation: { ...module.route.navigation, title },
      },
    };
  // With Công ty listed on its own, Kế toán opens its next tab, so the two entries are never marked as one.
  if (company && module.route.name === 'accountingSettings') {
    const settings = module.route.children?.find(
      (child) => child.name === 'accountingAccountsSettings',
    );
    if (settings && mayOpen(settings)) return { ...module, target: settings };
  }
  return module;
}

export function arrangeSettingsCatalog(
  catalog: readonly SettingsCategory[],
  routes: readonly AppClientRegisteredRoute[],
  mayOpen: (route: AppClientRegisteredRoute) => boolean,
): SettingsCategory[] {
  const company = companyShortcut(routes, mayOpen);
  let categories = [...catalog];
  if (company) {
    const at = categories.findIndex(
      (category) => category.route.name === SETTINGS_CATEGORY.company,
    );
    const declared = find(routes, SETTINGS_CATEGORY.company);
    if (at >= 0)
      categories[at] = {
        ...categories[at],
        modules: [company, ...categories[at].modules],
      };
    // A viewer of the accounting settings alone still finds the company under its own heading.
    else if (declared)
      categories = [{ route: declared, modules: [company] }, ...categories];
  }
  return categories.map((category) => ({
    ...category,
    modules: category.modules
      .map((module) => arranged(module, Boolean(company), mayOpen))
      .sort((a, b) => rank(a) - rank(b)),
  }));
}
