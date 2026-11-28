import { useCallback, useMemo } from 'react';

import {
  parseConditions,
  serializeConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table/filter-model';
import { usePageSearchParams } from '#hooks/use-page-search';
import { writeListQuery } from '#hooks/use-table-url-state';

import type {
  DataTableQuickTabs,
  DataTableSavedViews,
  DataTableToggle,
  QuickTab,
  QuickTabsDeclaration,
  ToggleDeclaration,
} from './model.js';

const CONDITIONS_KEY = 'filter';

interface Options {
  readonly tabs?: QuickTabsDeclaration;
  readonly toggles?: readonly ToggleDeclaration[];
  /** The fields the conditions on the URL are read with. */
  readonly fields?: readonly DataTableFilterField[];
}

/** The keys the toolbar owns on the URL, besides the conditions. */
const keysOf = (options: Options): string[] => [
  ...(options.tabs ? [options.tabs.param ?? 'tab'] : []),
  ...(options.toggles ?? []).map((toggle) => toggle.param),
];

/**
 * The quick tab, the toggle chips and the saved-filter query of a list, on the URL (`?tab=unpaid&cancelled=1&filter=…`):
 * opening a link or going Back shows exactly what was there, and any change goes back to page 1 (docs/design/
 * accounting-ui.md, "Lọc ghi trên URL"). The conditions themselves stay with `useTableFilterUrlState`.
 */
export function useToolbarUrlState(options: Options) {
  const { tabs, toggles = [], fields } = options;
  const [params, setParams] = usePageSearchParams();
  const tabParam = tabs?.param ?? 'tab';
  const first = tabs?.tabs[0]?.value;
  const rawTab = params.get(tabParam);
  const tab: QuickTab | undefined = tabs
    ? (tabs.tabs.find((item) => item.value === rawTab) ?? tabs.tabs[0])
    : undefined;
  const togglesKey = toggles.map((toggle) => toggle.param).join(',');
  const toggleValues = toggles.map((toggle) => {
    const raw = params.get(toggle.param);
    return raw === '1' ? true : raw === '0' ? false : toggle.defaultOn === true;
  });
  const toggleValuesKey = toggleValues.join(',');
  const tabValue = tab?.value;
  const keys = keysOf(options).join(',');

  const setTab = useCallback(
    (value: string) =>
      writeListQuery(setParams, (query) => {
        if (value === first) query.delete(tabParam);
        else query.set(tabParam, value);
        query.delete('page');
      }),
    [setParams, first, tabParam],
  );
  const setToggle = useCallback(
    (toggle: ToggleDeclaration, on: boolean) =>
      writeListQuery(setParams, (query) => {
        if (on === (toggle.defaultOn === true)) query.delete(toggle.param);
        else query.set(toggle.param, on ? '1' : '0');
        query.delete('page');
      }),
    [setParams],
  );

  const conditionsRaw = params.get(CONDITIONS_KEY);
  /** The tab, the toggles and the conditions as one canonical query string; empty at the default. */
  const query = useMemo(() => {
    const result = new URLSearchParams();
    if (tabs && rawTab && rawTab !== first && tabValue === rawTab)
      result.set(tabParam, rawTab);
    toggles.forEach((toggle, index) => {
      if (toggleValues[index] !== (toggle.defaultOn === true))
        result.set(toggle.param, toggleValues[index] ? '1' : '0');
    });
    const conditions = serializeConditions(
      parseConditions(conditionsRaw, fields),
    );
    if (conditions) result.set(CONDITIONS_KEY, conditions);
    return result.toString();
    // `togglesKey` and the values stand for `toggles`, which the host builds anew on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rawTab,
    first,
    tabValue,
    tabParam,
    togglesKey,
    toggleValuesKey,
    conditionsRaw,
    fields,
  ]);

  const apply = useCallback(
    (saved: string) =>
      writeListQuery(setParams, (query) => {
        for (const key of [
          ...keys.split(',').filter(Boolean),
          CONDITIONS_KEY,
          'page',
        ])
          query.delete(key);
        for (const [key, value] of new URLSearchParams(saved))
          query.set(key, value);
      }),
    [setParams, keys],
  );
  const reset = useCallback(() => apply(''), [apply]);

  const quickTabs: DataTableQuickTabs | undefined =
    tabs && tab
      ? {
          label: tabs.label,
          tabs: tabs.tabs,
          value: tab.value,
          onChange: setTab,
        }
      : undefined;
  const toggleChips: DataTableToggle[] = toggles.map((toggle, index) => ({
    key: toggle.key,
    label: toggle.label,
    title: toggle.title,
    on: toggleValues[index],
    onChange: (on) => setToggle(toggle, on),
  }));
  const savedViews: DataTableSavedViews = { query, apply, reset };
  const defaults = toggles.map((toggle) => toggle.defaultOn === true);
  return {
    /** The chosen tab; the first when the URL names none. */
    tab,
    quickTabs,
    toggles: toggleChips,
    /** Stable: sets one declared toggle (for a button elsewhere on the page). */
    setToggle,
    /** A tab other than the first, or a toggle away from its default. */
    narrowed:
      (tab !== undefined && tab.value !== first) ||
      toggleValues.some((value, index) => value !== defaults[index]),
    savedViews,
  };
}

export type ToolbarUrlState = ReturnType<typeof useToolbarUrlState>;

/** The conditions a tab and the toggles ask of the server, besides the person's own. */
export function tabConditions(
  tab: QuickTab | undefined,
): readonly FilterCondition[] {
  return tab?.conditions ?? [];
}
