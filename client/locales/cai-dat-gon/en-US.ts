/** The words of docs/design/cai-dat-gon.md: the common tab strips and the pages that left the accounting settings. */
export const pageTabs = {
  exchangeRates: {
    title: 'Exchange rates',
    table: 'Rate table',
    source: 'Automatic',
  },
  inbox: {
    title: 'Inbox and my tasks',
    inbox: 'Inbox',
    todos: 'My tasks',
  },
  print: {
    title: 'Printing',
    templates: 'Templates',
    letterHeads: 'Letter heads',
    terms: 'Terms',
    headings: 'Print headings',
    tags: 'Data tags',
    log: 'Log',
  },
  audit: {
    title: 'Audit log',
    events: 'Activity',
    excel: 'Excel imports and exports',
    retention: 'Retention',
    excelSettings: 'Excel limits',
  },
  ai: {
    title: 'AI',
    agents: 'Agents',
    models: 'Models',
    runtimes: 'Runners',
    skills: 'Skills',
    usage: 'Usage',
  },
};

export const ownPages = {
  company: {
    description: 'Name, address, tax ID, logo and how amounts are shown.',
    numbers: {
      title: 'Number display',
      description: 'How amounts and quantities show on screen and in print.',
    },
  },
  closing: 'Stops posting and editing documents dated in the locked period.',
  loadChart: 'Load a template or your own file into the chart of accounts.',
  exchangeRates: 'Fetch a rate automatically when a day has none typed in.',
  excelHistory: 'My exports and imports',
};
