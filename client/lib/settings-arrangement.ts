import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import {
  Building2,
  HeartPulse,
  History,
  Printer,
  Sparkles,
} from 'lucide-react';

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
  'generalManufacturingSettings',
  'manufacturingFixedOverheads',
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
  generalManufacturingSettings: 'generalSettings.manufacturing.tab',
  manufacturingFixedOverheads: 'manufacturingScreens.fixedOverheads.nav',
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
  // Kế toán switched off takes the tabs of Thiết lập kế toán away; the company stays as its own entry.
  const noAccounting = !ACCOUNTING_SETTINGS_TABS.some((name) =>
    find(routes, name),
  );
  return categories.map((category) => ({
    ...category,
    modules: category.modules
      .filter(
        (module) =>
          !(noAccounting && module.route.name === 'accountingSettings'),
      )
      .map((module) => arranged(module, mayOpen))
      .sort((a, b) => rank(a) - rank(b)),
  }));
}

/**
 * Application change (owner, 2026-12-12; docs/design/cai-dat-gon.md, mục 1): what System settings shows is eleven flat
 * rows in three blocks, in its column, in the rail's gear, the tablet's drawer, the phone's sheet and on its page. They
 * are a view over the catalog above, which Ctrl K and the role editor keep reading as it is.
 *
 * A row is one or several settings pages: `pages` are all the route names whose screens light the row, and a row of
 * several shows them as the tabs of a common strip (`#lib/page-tabs`). The shape is a law, checked by
 * `tests/client/settings-rows.test.ts`: at most `MAX_SETTINGS_ROWS` rows, and a settings page no row lists fails it
 * ("thiết lập của phân hệ thuộc cột phân hệ"). To add a settings page, put its route name in the `pages` of the row it
 * belongs to; never add a row without taking one away.
 */
export type SettingsGroupKey = 'people' | 'work' | 'system';

export interface SettingsEntry {
  /** The page it opens, carrying the name and icon it is listed under. */
  readonly route: AppClientRegisteredRoute;
  /** The first registered module or page the row has, whose routes count as being on this entry. */
  readonly module: AppClientRegisteredRoute;
  /** The other registered modules or pages of the row, whose routes count as being on it too. */
  readonly also: readonly AppClientRegisteredRoute[];
  /** The row's key: the name of its first page, which also names its description. */
  readonly key: string;
  readonly tone: Tone;
  /** Translation key of the one line under the name on the settings page. */
  readonly description: string;
  /** Translation key naming the row in a breadcrumb, when the row is several pages. */
  readonly crumb?: string;
}

export interface SettingsGroup {
  readonly key: SettingsGroupKey;
  /** Translation key. */
  readonly title: string;
  readonly entries: readonly SettingsEntry[];
}

/** The most rows the column may hold (docs/design/cai-dat-gon.md: eleven, with one to spare, never more than twelve). */
export const MAX_SETTINGS_ROWS = 12;

interface RowDefinition {
  /** The row's first page. */
  readonly key: string;
  readonly block: SettingsGroupKey;
  readonly tone: Tone;
  /** Route names whose screens light the row, the first openable one being where it leads. */
  readonly pages: readonly string[];
  /** Pages that light the row but are no menu entry (a catalog the owner took off the menu; Ctrl K still finds it). */
  readonly hidden?: readonly string[];
  /** A name and icon of the row's own, where the first page's would not fit several pages. */
  readonly title?: string;
  readonly icon?: AppClientRouteIcon;
}

export const SETTINGS_ROWS: readonly RowDefinition[] = [
  {
    key: 'accountingCompany',
    block: 'people',
    tone: 'blue',
    pages: ['accountingCompany', 'generalSystemSettings'],
    hidden: ['accountingCountries'],
  },
  {
    // Right under Công ty (docs/design/tat-phan-he.md, Q17): the twelfth row.
    key: 'settingsFeatures',
    block: 'people',
    tone: 'blue',
    pages: ['settingsFeatures'],
  },
  {
    key: 'settingsOrganization',
    block: 'people',
    tone: 'teal',
    pages: ['settingsOrganization'],
  },
  {
    key: 'settingsUsers',
    block: 'people',
    tone: 'green',
    pages: ['settingsUsers'],
  },
  {
    key: 'settingsPermissions',
    block: 'people',
    tone: 'violet',
    pages: ['settingsPermissions'],
  },
  {
    key: 'processManagement',
    block: 'work',
    tone: 'orange',
    pages: ['processManagement'],
  },
  {
    key: 'numberingSettings',
    block: 'work',
    tone: 'cyan',
    pages: ['numberingSettings'],
  },
  {
    key: 'printAdmin',
    block: 'work',
    tone: 'slate',
    // The tabs of the print strip, in order (`#lib/page-tabs`); the module group itself is listed to carry its tabs.
    pages: [
      'printAdmin',
      'accountingLetterHeads',
      'accountingTermsAndConditions',
      'accountingPrintHeadings',
    ],
    hidden: ['accountingLanguages'],
    title: 'settingsHome.rows.print',
    icon: Printer,
  },
  {
    key: 'notificationManagement',
    block: 'work',
    tone: 'amber',
    pages: ['notificationManagement'],
  },
  {
    key: 'auditManagement',
    block: 'work',
    tone: 'rose',
    pages: ['auditManagement', 'excelAdmin'],
    title: 'settingsHome.rows.audit',
    icon: History,
  },
  {
    key: 'agents',
    block: 'system',
    tone: 'magenta',
    pages: ['agents', 'models', 'runtimes', 'skills', 'usage'],
    title: 'settingsHome.rows.ai',
    icon: Sparkles,
  },
  {
    key: 'systemStatus',
    block: 'system',
    tone: 'lime',
    // The seven technical screens open from the status page (docs/design/cai-dat-gon.md, mục 5) and light this row.
    pages: [
      'systemStatus',
      'authenticationSettings',
      'apiKeysSystem',
      'schedules',
      'backgroundJobs',
      'fileStorage',
      'databaseExplorer',
      'plugins',
    ],
    title: 'settingsHome.rows.status',
    icon: HeartPulse,
  },
];

const BLOCKS: readonly SettingsGroupKey[] = ['people', 'work', 'system'];

/** The row a matched route trail (route names from the root down) is on, if any. */
export function settingsRowOfNames(
  names: readonly string[],
): RowDefinition | undefined {
  return SETTINGS_ROWS.find((row) =>
    names.some(
      (name) => row.pages.includes(name) || row.hidden?.includes(name),
    ),
  );
}

/** Every page name some row lists: the pages the column can show. */
export function listedSettingsPages(): ReadonlySet<string> {
  return new Set(
    SETTINGS_ROWS.flatMap((row) => [...row.pages, ...(row.hidden ?? [])]),
  );
}

/**
 * Whether a settings module is a subsystem's own settings: its subsystem's column lists it, so System settings does not
 * list it a second time.
 */
export function inSubsystem(module: SettingsModule): boolean {
  return MODULE_OF_ROUTE.has(module.target.name);
}

/**
 * The rows the viewer may open, in three blocks: the catalog's modules and the business pages shown beside them
 * (`SETTINGS_REGION`, found with `pageOf`) gathered under the rows of `SETTINGS_ROWS`. A row with no page the viewer may
 * open is left out. A page no row lists is shown nowhere here (the test of the rows fails first).
 */
export function settingsGroups(
  catalog: readonly SettingsCategory[],
  pageOf: (name: string) => AppClientRegisteredRoute | undefined,
): SettingsGroup[] {
  const found = new Map<
    string,
    { route: AppClientRegisteredRoute; module: AppClientRegisteredRoute }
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
  const entries = SETTINGS_ROWS.flatMap(
    (row): (SettingsEntry & { block: SettingsGroupKey })[] => {
      const members = row.pages.flatMap((name) => found.get(name) ?? []);
      // The hidden pages light the row for whoever may open one, but are never what the row leads to.
      const extra = (row.hidden ?? []).flatMap((name) => found.get(name) ?? []);
      const first = members[0];
      if (!first) return [];
      const navigation = first.route.navigation;
      return [
        {
          block: row.block,
          key: row.key,
          route: {
            ...first.route,
            navigation:
              navigation && (row.title || row.icon)
                ? {
                    ...navigation,
                    ...(row.title ? { title: row.title } : {}),
                    ...(row.icon ? { icon: row.icon } : {}),
                  }
                : navigation,
          },
          module: first.module,
          also: [...members.slice(1), ...extra].map((member) => member.module),
          tone: row.tone,
          description: `settingsHome.descriptions.${row.key}`,
          ...(row.title ? { crumb: row.title } : {}),
        },
      ];
    },
  );
  return BLOCKS.flatMap((key) => {
    const rows = entries.filter((entry) => entry.block === key);
    return rows.length
      ? [{ key, title: `settingsHome.groups.${key}`, entries: rows }]
      : [];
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
