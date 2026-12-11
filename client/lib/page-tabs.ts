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
  /** Query string the tab opens with (no leading `?`), such as the usage page grouped by person. */
  readonly search?: string;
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
      {
        page: 'accountingExchangeRates',
        title: 'pageTabs.exchangeRates.source',
      },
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
  {
    key: 'print',
    title: 'pageTabs.print.title',
    tabs: [
      { page: 'printTemplates', title: 'pageTabs.print.templates' },
      { page: 'accountingLetterHeads', title: 'pageTabs.print.letterHeads' },
      {
        page: 'accountingTermsAndConditions',
        title: 'pageTabs.print.terms',
      },
      { page: 'accountingPrintHeadings', title: 'pageTabs.print.headings' },
      { page: 'printTags', title: 'pageTabs.print.tags' },
      { page: 'printLog', title: 'pageTabs.print.log' },
    ],
  },
  {
    key: 'audit',
    title: 'pageTabs.audit.title',
    tabs: [
      { page: 'auditEvents', title: 'pageTabs.audit.events' },
      { page: 'excelAdminHistory', title: 'pageTabs.audit.excel' },
      { page: 'auditRetention', title: 'pageTabs.audit.retention' },
      { page: 'excelAdminSettings', title: 'pageTabs.audit.excelSettings' },
    ],
  },
  {
    key: 'ai',
    title: 'pageTabs.ai.title',
    tabs: [
      // Runner before Model services: the owner's main way is a runner signed in to a Claude or ChatGPT plan; the other is
      // an API key paid per token (docs/design/lam-lai-ai.md, mục 2.1). Usage opens grouped by person, the question
      // being "who used how much".
      { page: 'agents', title: 'pageTabs.ai.agents' },
      { page: 'runtimes', title: 'pageTabs.ai.runtimes' },
      { page: 'models', title: 'pageTabs.ai.models' },
      { page: 'skills', title: 'pageTabs.ai.skills' },
      { page: 'usage', title: 'pageTabs.ai.usage', search: 'groupBy=person' },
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
