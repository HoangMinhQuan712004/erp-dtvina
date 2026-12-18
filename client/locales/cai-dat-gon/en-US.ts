/** The words of docs/design/cai-dat-gon.md: the common tab strips and the pages that left the accounting settings. */
export const pageTabs = {
  quotes: {
    title: 'Quotes',
    rfq: 'Requests for quotation',
    quotation: 'Quotations',
  },
  exchangeRates: {
    title: 'Exchange rates',
    table: 'Rate table',
    source: 'Automatic',
  },
  process: {
    title: 'Approvals',
    types: 'Approval flows',
    delegations: 'Delegations',
    runs: 'Runs',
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
  system: {
    title: 'System status',
    status: 'Status',
    jobs: 'Background jobs',
    schedules: 'Schedules',
    storage: 'File storage',
    authentication: 'Authentication',
    apiKeys: 'API keys',
    database: 'Database',
    plugins: 'Plugins',
  },
  ai: {
    title: 'AI',
    agents: 'Overview',
    models: 'Model services',
    runtimes: 'Where it runs',
    skills: 'Skills',
    usage: 'Usage',
    chat: {
      questionsHint:
        'Ask about the company figures. Pick a question to put it in the box, then send.',
      questions: {
        payable: 'How overdue are the payables?',
        profit: 'How are revenue and expenses this year?',
        position: 'What is the financial position now?',
        margin: 'What are gross and net profit this period?',
      },
      reading: 'Reading the report…',
      read: 'Read: {{source}}',
      truncated:
        'The result was long, so only the first part was taken. Ask again with a shorter period or more filters.',
      failed: 'Could not read the report.',
    },
    setup: {
      title: 'Get started with the AI assistant',
      done: 'Done',
      pending: 'Not yet',
      error: 'Could not read the set-up status.',
      retry: 'Try again',
      connect: {
        title: 'Connect a runner or a model service',
        description:
          'A runner is a machine with Claude Code or Codex installed. Or add a model service on the Model services tab.',
        action: 'Add runner',
      },
      agent: {
        title: 'Enable an agent and set the team default',
        description: 'Staff do not have to choose an agent every time.',
        action: 'Open Agents tab',
      },
      grant: {
        title: 'Give people the permission "Use the AI assistant"',
        description:
          'In Roles, Permissions, group AI assistant, then assign the role to people.',
        action: 'Open Roles',
      },
      try: {
        title: 'Ask one question',
        description: 'Click ✦ at the top of the page.',
        action: 'Open assistant',
      },
    },
    usageNote:
      'A runner signed in to a Claude or ChatGPT plan is not charged per token, so the cost column shows "—". Cost appears only for a model service with prices entered on the Prices tab.',
  },
};

export const ownPages = {
  company: {
    description: 'Name, address, tax ID, logo and how amounts are shown.',
    numbers: {
      title: 'How numbers show on every screen and print',
      description: 'How amounts and quantities show on screen and in print.',
    },
  },
  closing: 'Stops posting and editing documents dated in the locked period.',
  loadChart: 'Load a template or your own file into the chart of accounts.',
  exchangeRates: 'Fetch a rate automatically when a day has none typed in.',
  excelHistory: 'My exports and imports',
};
