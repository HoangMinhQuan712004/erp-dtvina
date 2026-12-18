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
  /**
   * Application change (docs/design/lam-lai-5-module.md, "Phần chung"): a page in this strip draws no head block of its own
   * (icon tile, title, description): the breadcrumb and the tab already name it. Its primary action moves to the right
   * of the content's toolbar (`SettingsModulePage`). Set for the settings modules the owner circled on 2026-12-12.
   */
  readonly headless?: boolean;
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
    // "Hỏi và so sánh giá" (docs/design/mua-hang-ui.md): the requests for quotation and the quotations they get.
    key: 'quotes',
    title: 'pageTabs.quotes.title',
    tabs: [
      { page: 'purchasingRfqs', title: 'pageTabs.quotes.rfq' },
      { page: 'purchasingQuotations', title: 'pageTabs.quotes.quotation' },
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
    headless: true,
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
    // Quy trình duyệt (lam-lai-5-module.md): its three tabs were drawn by the module page under a big head; now the common strip.
    key: 'process',
    headless: true,
    title: 'pageTabs.process.title',
    tabs: [
      { page: 'processDefinitions', title: 'pageTabs.process.types' },
      { page: 'processDelegations', title: 'pageTabs.process.delegations' },
      { page: 'processRuns', title: 'pageTabs.process.runs' },
    ],
  },
  {
    key: 'audit',
    title: 'pageTabs.audit.title',
    tabs: [
      { page: 'auditEvents', title: 'pageTabs.audit.events' },
      { page: 'excelAdminHistory', title: 'pageTabs.audit.excel' },
      { page: 'auditRetention', title: 'pageTabs.audit.retention' },
    ],
  },
  {
    // Tình trạng hệ thống (tinh-trang-2.md, mục 1): the status page and the seven technical screens that used to sit in a
    // block under it. A viewer sees the tabs he may open.
    key: 'system',
    headless: true,
    title: 'pageTabs.system.title',
    tabs: [
      { page: 'systemStatus', title: 'pageTabs.system.status' },
      { page: 'backgroundJobs', title: 'pageTabs.system.jobs' },
      { page: 'schedules', title: 'pageTabs.system.schedules' },
      { page: 'fileStorage', title: 'pageTabs.system.storage' },
      {
        page: 'authenticationSettings',
        title: 'pageTabs.system.authentication',
      },
      { page: 'apiKeysSystem', title: 'pageTabs.system.apiKeys' },
      { page: 'databaseExplorer', title: 'pageTabs.system.database' },
      { page: 'plugins', title: 'pageTabs.system.plugins' },
    ],
  },
  {
    key: 'ai',
    headless: true,
    title: 'pageTabs.ai.title',
    tabs: [
      // Four tabs (docs/design/lam-lai-ai-2.md): Model services moved into "Nơi chạy"; `/settings/models` redirects there.
      // Usage opens grouped by person, the question being "who used how much".
      { page: 'agents', title: 'pageTabs.ai.agents' },
      { page: 'runtimes', title: 'pageTabs.ai.runtimes' },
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
