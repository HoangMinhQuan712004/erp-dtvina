import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import { Building2, FileText, Settings2, Wrench } from 'lucide-react';

import type { Tone } from '#components/tone';

import { MODULE_OF_ROUTE, SETTINGS_REGION } from './module-map.js';
import { declaredTone, withTone } from './module-tone.js';
import type {
  SettingsCategory,
  SettingsModule,
} from './navigation-transform.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, L6): the settings catalog Ctrl K and the role editor read
 * (`buildSettingsCatalog`): which category a page is in stays its route's `parent`; this orders the modules, shortens
 * names and adds Công ty. What System settings itself shows is `settingsGroups`, below.
 */
export const SETTINGS_CATEGORY = {
  /** Công ty và người dùng. */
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

/**
 * Application change (owner, 2026-12-11; docs/design/quy-hoach-erp.md, L6 and màn 7): the four groups System settings
 * shows, in its column, its panel on the rail, the drawer, the phone's sheet and its page. They are a view over the
 * catalog above, which Ctrl K and the role editor keep reading as it is.
 */
export type SettingsGroupKey = 'company' | 'documents' | 'system' | 'technical';

export interface SettingsEntry {
  /** The page it opens, carrying the name and icon it is listed under. */
  readonly route: AppClientRegisteredRoute;
  /** The registered module or page whose routes all count as being on this entry. */
  readonly module: AppClientRegisteredRoute;
  readonly tone: Tone;
  /** Translation key of the one line under the name on the settings page; none for the technical pages. */
  readonly description?: string;
  /** Translation key of a caption above this entry inside its group. */
  readonly heading?: string;
}

export interface SettingsGroup {
  readonly key: SettingsGroupKey;
  /** Translation key. */
  readonly title: string;
  readonly icon: AppClientRouteIcon;
  readonly entries: readonly SettingsEntry[];
}

/** The pages of the first three groups, in order. Every other settings page is technical, so none is ever lost. */
const LISTED: Readonly<
  Record<Exclude<SettingsGroupKey, 'technical'>, readonly string[]>
> = {
  company: [
    'accountingCompany',
    'settingsOrganization',
    'settingsUsers',
    'settingsPermissions',
  ],
  documents: [
    'processManagement',
    'numberingSettings',
    'printAdmin',
    'accountingLetterHeads',
    'accountingPrintHeadings',
    'accountingTermsAndConditions',
  ],
  system: [
    'generalSystemSettings',
    'notificationManagement',
    'schedules',
    'excelAdmin',
    'auditManagement',
    'accountingLanguages',
    'accountingCountries',
  ],
};

const AI = ['agents', 'models', 'runtimes', 'skills', 'usage'];
const SECURITY = ['authenticationSettings', 'apiKeysSystem'];
const technicalList = (name: string): 0 | 1 | 2 =>
  AI.includes(name) ? 0 : SECURITY.includes(name) ? 1 : 2;
const TECHNICAL_HEADINGS = ['ai', 'security', 'infrastructure'] as const;

const GROUPS: readonly Omit<SettingsGroup, 'entries'>[] = [
  { key: 'company', title: 'settingsHome.groups.company', icon: Building2 },
  { key: 'documents', title: 'settingsHome.groups.documents', icon: FileText },
  { key: 'system', title: 'settingsHome.groups.system', icon: Settings2 },
  { key: 'technical', title: 'settingsHome.groups.technical', icon: Wrench },
];

/**
 * Whether a settings module is a subsystem's own settings: its subsystem's column lists it, so System settings does not
 * list it a second time. The company is the one page both list.
 */
export function inSubsystem(module: SettingsModule): boolean {
  return (
    module.route.name !== 'accountingCompany' &&
    MODULE_OF_ROUTE.has(module.target.name)
  );
}

/**
 * The groups the viewer may open: the catalog's modules and the business pages shown beside them (`SETTINGS_REGION`,
 * found with `pageOf`). A group with nothing in it is left out.
 */
export function settingsGroups(
  catalog: readonly SettingsCategory[],
  pageOf: (name: string) => AppClientRegisteredRoute | undefined,
): SettingsGroup[] {
  const found = new Map<string, Omit<SettingsEntry, 'description'>>();
  for (const category of catalog)
    for (const module of category.modules) {
      if (inSubsystem(module)) continue;
      const tone = declaredTone(module.route) ?? 'slate';
      found.set(module.route.name, {
        route: { ...module.target, navigation: module.route.navigation },
        module: module.route,
        tone,
      });
    }
  for (const [beside, names] of Object.entries(SETTINGS_REGION))
    for (const name of names) {
      const route = pageOf(name);
      if (!route) continue;
      // A business page declares no tone of its own: it takes the tone of the settings page it sits beside.
      const owner = catalog
        .flatMap((category) => category.modules)
        .find((module) => module.route.name === beside);
      found.set(name, {
        route,
        module: route,
        tone:
          declaredTone(route) ??
          (owner ? declaredTone(owner.route) : undefined) ??
          'slate',
      });
    }
  const listed = new Set(Object.values(LISTED).flat());
  const technical = [...found.keys()]
    .filter((name) => !listed.has(name))
    .sort((a, b) => technicalList(a) - technicalList(b));
  return GROUPS.flatMap((group) => {
    const names = group.key === 'technical' ? technical : LISTED[group.key];
    let list: number | undefined;
    const entries = names.flatMap((name): SettingsEntry[] => {
      const entry = found.get(name);
      if (!entry) return [];
      if (group.key !== 'technical')
        return [{ ...entry, description: `settingsHome.descriptions.${name}` }];
      const own = technicalList(name);
      const starts = own !== list;
      list = own;
      return [
        starts
          ? {
              ...entry,
              heading: `settingsHome.technical.${TECHNICAL_HEADINGS[own]}`,
            }
          : entry,
      ];
    });
    return entries.length ? [{ ...group, entries }] : [];
  });
}

/** The business pages shown in System settings the viewer may open, by name. */
export function settingsRegionPages(
  routes: readonly AppClientRegisteredRoute[],
  mayOpen: (route: AppClientRegisteredRoute) => boolean,
): (name: string) => AppClientRegisteredRoute | undefined {
  const region = Object.values(SETTINGS_REGION).flat();
  return (name) => {
    if (!region.includes(name)) return undefined;
    const route = find(routes, name);
    return route && mayOpen(route) ? route : undefined;
  };
}
