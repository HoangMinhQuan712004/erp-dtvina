import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import { Building2, FileText, Settings2, Sparkles, Wrench } from 'lucide-react';

import type { Tone } from '#components/tone';

import { MODULE_OF_ROUTE, SETTINGS_REGION } from './module-map.js';
import { withTone } from './module-tone.js';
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
 * The Công ty entry: the company's route sits in the Kế toán settings module, but it is a page of System settings
 * alone (docs/design/cai-dat-gon.md, "Công ty"). A shortcut to that page, with its own name and icon; the route, its
 * address and its permission stay.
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

/** The two tabs of Thiết lập kế toán, in order. */
const ACCOUNTING_SETTINGS_TABS = [
  'accountingDefaultAccounts',
  'accountingAccountsSettings',
];

function arranged(
  module: SettingsModule,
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
  // The company is a page of its own, so Kế toán opens its first tab.
  if (module.route.name === 'accountingSettings') {
    const tab = ACCOUNTING_SETTINGS_TABS.flatMap(
      (name) =>
        module.route.children?.find((child) => child.name === name) ?? [],
    ).find(mayOpen);
    if (tab) return { ...module, target: tab };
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
      .map((module) => arranged(module, mayOpen))
      .sort((a, b) => rank(a) - rank(b)),
  }));
}

/**
 * Application change (owner, 2026-12-11; docs/design/quy-hoach-erp.md, L6 and màn 7): the five groups System settings
 * shows, in its column, its panel on the rail, the drawer, the phone's sheet and its page. They are a view over the
 * catalog above, which Ctrl K and the role editor keep reading as it is.
 */
export type SettingsGroupKey =
  'company' | 'documents' | 'shared' | 'ai' | 'technical';

export interface SettingsEntry {
  /** The page it opens, carrying the name and icon it is listed under. */
  readonly route: AppClientRegisteredRoute;
  /** The registered module or page whose routes all count as being on this entry. */
  readonly module: AppClientRegisteredRoute;
  /** A second page that counts as being on this entry. */
  readonly also?: AppClientRegisteredRoute;
  readonly tone: Tone;
  /** Translation key of the one line under the name on the settings page; none for a page nobody listed yet. */
  readonly description?: string;
  /** Translation key of a caption above this entry inside its group. */
  readonly heading?: string;
}

export interface SettingsGroup {
  readonly key: SettingsGroupKey;
  /** Translation key. */
  readonly title: string;
  readonly icon: AppClientRouteIcon;
  /** The one tone of the group: its icons on the settings page, and the title tile of its pages. */
  readonly tone: Tone;
  readonly entries: readonly SettingsEntry[];
}

/** The pages of the groups, in order. A settings page not listed goes last in the technical group, so none is lost. */
const LISTED: Readonly<Record<SettingsGroupKey, readonly string[]>> = {
  company: [
    'accountingCompany',
    'settingsOrganization',
    'settingsUsers',
    'settingsPermissions',
  ],
  documents: [
    'processManagement',
    'numberingSettings',
    'accountingTermsAndConditions',
    'printAdmin',
    'accountingLetterHeads',
    'accountingPrintHeadings',
    'accountingLanguages',
  ],
  shared: [
    'generalSystemSettings',
    'accountingCountries',
    'notificationManagement',
    'excelAdmin',
    'auditManagement',
  ],
  ai: ['agents', 'models', 'runtimes', 'skills', 'usage'],
  technical: [
    'authenticationSettings',
    'apiKeysSystem',
    'schedules',
    'backgroundJobs',
    'fileStorage',
    'databaseExplorer',
    'plugins',
  ],
};

/** Captions inside a group's panel, by the page each stands above. */
const HEADINGS: Readonly<Record<string, string>> = {
  authenticationSettings: 'settingsHome.technical.security',
  schedules: 'settingsHome.technical.infrastructure',
};

const GROUPS: readonly Omit<SettingsGroup, 'entries'>[] = [
  {
    key: 'company',
    title: 'settingsHome.groups.company',
    icon: Building2,
    tone: 'green',
  },
  {
    key: 'documents',
    title: 'settingsHome.groups.documents',
    icon: FileText,
    tone: 'rose',
  },
  {
    key: 'shared',
    title: 'settingsHome.groups.shared',
    icon: Settings2,
    tone: 'blue',
  },
  {
    key: 'ai',
    title: 'settingsHome.groups.ai',
    icon: Sparkles,
    tone: 'violet',
  },
  {
    key: 'technical',
    title: 'settingsHome.groups.technical',
    icon: Wrench,
    tone: 'slate',
  },
];

/**
 * Whether a settings module is a subsystem's own settings: its subsystem's column lists it, so System settings does not
 * list it a second time.
 */
export function inSubsystem(module: SettingsModule): boolean {
  return MODULE_OF_ROUTE.has(module.target.name);
}

/**
 * The groups the viewer may open: the catalog's modules and the business pages shown beside them (`SETTINGS_REGION`,
 * found with `pageOf`). A group with nothing in it is left out.
 */
export function settingsGroups(
  catalog: readonly SettingsCategory[],
  pageOf: (name: string) => AppClientRegisteredRoute | undefined,
): SettingsGroup[] {
  const found = new Map<
    string,
    Pick<SettingsEntry, 'route' | 'module' | 'also'>
  >();
  for (const category of catalog)
    for (const module of category.modules) {
      if (inSubsystem(module)) continue;
      found.set(module.route.name, {
        route: { ...module.target, navigation: module.route.navigation },
        module: module.route,
      });
    }
  for (const name of Object.values(SETTINGS_REGION).flat()) {
    const route = pageOf(name);
    if (route) found.set(name, { route, module: route });
  }
  // The number settings are a group of the company's page (docs/design/cai-dat-gon.md, "Công ty"); their own page is
  // listed only for someone who may not open the company.
  const numbers = found.get('generalSystemSettings');
  const company = found.get('accountingCompany');
  if (numbers && company) {
    found.delete('generalSystemSettings');
    // Its old address still marks the company's row while it forwards there.
    found.set('accountingCompany', {
      ...company,
      also: numbers.module,
    });
  }
  const listed = new Set(Object.values(LISTED).flat());
  const unlisted = [...found.keys()].filter((name) => !listed.has(name));
  return GROUPS.flatMap((group) => {
    const names =
      group.key === 'technical'
        ? [...LISTED.technical, ...unlisted]
        : LISTED[group.key];
    const entries = names.flatMap((name): SettingsEntry[] => {
      const entry = found.get(name);
      if (!entry) return [];
      return [
        {
          ...entry,
          tone: group.tone,
          ...(listed.has(name)
            ? { description: `settingsHome.descriptions.${name}` }
            : {}),
          ...(HEADINGS[name] ? { heading: HEADINGS[name] } : {}),
        },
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
