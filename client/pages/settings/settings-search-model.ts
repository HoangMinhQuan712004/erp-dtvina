import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import { Settings } from 'lucide-react';

import {
  openableSettings,
  searchSettings,
  type Translate,
} from '#components/settings-form';
import type { Tone } from '#components/tone';
import { MODULE_OF_ROUTE } from '#lib/module-map';
import { declaredTone } from '#lib/module-tone';
import type { SettingsCategory } from '#lib/navigation-transform';
import { matchesSearch } from '#lib/search-text';
import {
  inSubsystem,
  settingsRowOfNames,
  type SettingsGroup,
} from '#lib/settings-arrangement';
import { openState } from '#lib/subsystem';

import { routeKey } from '../../routing/route-navigation.js';

/** A page or one setting inside a page, as "Tìm thiết lập" lists it. */
export interface SettingHit {
  readonly key: string;
  readonly title: string;
  /** Where it is: the group or subsystem of a page, the page and part of a setting. */
  readonly where: string;
  readonly path: string;
  readonly state: ReturnType<typeof openState>;
  readonly icon: AppClientRouteIcon;
  readonly tone: Tone;
}

interface PageHit extends SettingHit {
  readonly description: string;
}

/** A navigation text of a route, translated in the namespace of the package that registered it. */
export function routeText(
  t: Translate,
  route: AppClientRegisteredRoute,
  field: 'title' | 'description' = 'title',
): string {
  const key = route.navigation?.[field];
  return key ? t(key, { ns: route.packageName, defaultValue: key }) : '';
}

/**
 * What the search of the settings page looks through: the pages of its five groups, the settings pages of the
 * subsystems (not listed on the page, still found by it), and the single settings the modules registered for Ctrl K.
 */
export function settingsSearchIndex(
  t: Translate,
  groups: readonly SettingsGroup[],
  catalog: readonly SettingsCategory[],
  denied: ReadonlySet<string>,
): (query: string) => SettingHit[] {
  const pages: PageHit[] = groups.flatMap((group) =>
    group.entries.map((entry) => ({
      key: routeKey(entry.route),
      title: routeText(t, entry.route),
      description: entry.description
        ? t(entry.description)
        : routeText(t, entry.module, 'description'),
      where: t(group.title),
      path: entry.route.path,
      state: openState(null),
      icon: entry.route.navigation?.icon ?? Settings,
      tone: entry.tone,
    })),
  );
  const listed = new Set(pages.map((page) => page.key));
  const modules = catalog.flatMap((category) => category.modules);
  // The tabs of a row of several pages (In ấn, Nhật ký, AI) and the technical screens are found by their own names too.
  const rows = new Map(
    groups.flatMap((group) =>
      group.entries.map((entry) => [entry.key, entry] as const),
    ),
  );
  for (const module of modules) {
    const row = settingsRowOfNames([module.route.name]);
    const entry = row && rows.get(row.key);
    if (!row?.title || !entry) continue;
    const tabs = module.route.componentLoader
      ? [module.target]
      : (module.route.children ?? []).filter(
          (tab) =>
            tab.componentLoader && tab.navigation && !denied.has(routeKey(tab)),
        );
    for (const tab of tabs) {
      if (listed.has(routeKey(tab))) continue;
      pages.push({
        key: routeKey(tab),
        title: routeText(t, tab),
        description: routeText(t, module.route, 'description'),
        where: routeText(t, entry.route),
        path: tab.path,
        state: openState(null),
        icon: tab.navigation?.icon ?? Settings,
        tone: entry.tone,
      });
    }
  }
  for (const module of modules.filter(inSubsystem)) {
    const owner = MODULE_OF_ROUTE.get(module.target.name);
    const tabs = module.route.componentLoader
      ? [module.target]
      : (module.route.children ?? []).filter(
          (tab) =>
            tab.componentLoader && tab.navigation && !denied.has(routeKey(tab)),
        );
    for (const tab of tabs) {
      if (listed.has(routeKey(tab))) continue;
      pages.push({
        key: routeKey(tab),
        title: routeText(t, tab),
        description: routeText(t, module.route, 'description'),
        where: owner ? t(owner.title) : '',
        path: tab.path,
        // From here it opens in its own subsystem.
        state: openState(null),
        icon: tab.navigation?.icon ?? Settings,
        tone: declaredTone(module.route) ?? owner?.tone ?? 'slate',
      });
    }
  }
  const fields = openableSettings(t, [
    ...pages.map((page) => page.path),
    ...modules.map((module) => module.target.path),
  ]);
  const subsystemOf = (tab: string): string | undefined => {
    const owner = MODULE_OF_ROUTE.get(tab);
    return owner ? t(owner.title) : undefined;
  };
  return (query) => {
    const named = pages.filter((page) => matchesSearch(page.title, query));
    const described = pages.filter(
      (page) =>
        !named.includes(page) &&
        matchesSearch(`${page.title} ${page.description}`, query),
    );
    const found = searchSettings(
      fields.map((item) => item.entry),
      {},
      query,
    );
    return [
      ...named,
      ...described,
      ...found.map((entry): SettingHit => {
        const path = fields.find((item) => item.entry === entry)!.path;
        return {
          key: `${path}#${entry.id}`,
          title: entry.label,
          // A tab such as "Cách hạch toán" says little alone: its subsystem leads. The company belongs to none.
          where: [subsystemOf(entry.tab), entry.tabLabel, entry.groupTitle]
            .filter(Boolean)
            .join(' › '),
          path: `${path}#${entry.id}`,
          state: openState(null),
          icon: entry.icon,
          tone: entry.tone,
        };
      }),
    ];
  };
}
