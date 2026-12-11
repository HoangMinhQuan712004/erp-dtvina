/**
 * Application change (docs/design/cai-dat-gon.md, "Dải tab chung"): pages of different route trees shown as the tabs of
 * one place. This is the one list; the App layout draws the strip above the page's title (`#components/page-tabs`), and
 * a settings module whose page is in one draws no strip of its own. Only route names: paths, ids and permissions stay.
 */
export interface PageTab {
  /** The route name the tab opens. */
  readonly page: string;
  /** Translation key of the tab. */
  readonly title: string;
}

export interface PageTabsDefinition {
  readonly key: string;
  /** Translation key naming the strip. */
  readonly title: string;
  /** In order. */
  readonly tabs: readonly PageTab[];
}

export const PAGE_TABS: readonly PageTabsDefinition[] = [
  {
    key: 'exchangeRates',
    title: 'pageTabs.exchangeRates.title',
    tabs: [
      {
        page: 'accountingCurrencyExchanges',
        title: 'pageTabs.exchangeRates.table',
      },
      { page: 'accountingExchangeRates', title: 'pageTabs.exchangeRates.source' },
    ],
  },
  {
    key: 'inbox',
    title: 'pageTabs.inbox.title',
    tabs: [
      { page: 'inbox', title: 'pageTabs.inbox.inbox' },
      { page: 'todos', title: 'pageTabs.inbox.todos' },
    ],
  },
];

/**
 * The strip a matched route trail is on, given its route names from the root down, and which of its tabs; a record's
 * drawer over a tab's page is still on that tab.
 */
export function pageTabsOf(
  names: readonly string[],
): { strip: PageTabsDefinition; page: string } | undefined {
  for (let index = names.length - 1; index >= 0; index -= 1)
    for (const strip of PAGE_TABS)
      if (strip.tabs.some((tab) => tab.page === names[index]))
        return { strip, page: names[index] };
  return undefined;
}
