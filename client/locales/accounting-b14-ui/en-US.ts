/** B14 words (screens): journal entry template, auto repeat, subscription plan and subscription; wired in `catalogs` and `accounting.recurring`. */

export const catalogScreens = {
  journalEntryTemplate: {
    title: 'Journal entry templates',
    description:
      'Ready-made account rows for entries that repeat. On a journal entry, press "From template" to fill it fast.',
    new: 'Add template',
    newTitle: 'New journal entry template',
    emptyTitle: 'No journal entry templates yet',
    emptyText:
      'Add a template with the account rows you use often, then pick it on a journal entry.',
  },
  autoRepeat: {
    title: 'Auto repeat',
    description:
      'Makes a copy of an approved journal entry or payment on a schedule: daily, weekly, monthly, quarterly or yearly.',
    new: 'Add auto repeat',
    newTitle: 'New auto repeat',
    emptyTitle: 'No auto repeats yet',
    emptyText:
      'Open an approved journal entry or payment and choose "Repeat" in its menu to set a schedule.',
    groups: {
      schedule: 'Schedule',
      notification: 'Notification',
    },
  },
  subscriptionPlan: {
    title: 'Subscription plans',
    description:
      'The price and billing cycle of a service plan. A subscription picks one or more plans.',
    new: 'Add plan',
    newTitle: 'New subscription plan',
    emptyTitle: 'No subscription plans yet',
    emptyText:
      'Add a plan with a price and billing cycle, then pick it on a subscription.',
    groups: {
      dimensions: 'Dimensions',
    },
  },
  subscription: {
    title: 'Subscriptions',
    description:
      'A recurring-billing contract: every period it makes a sales or purchase invoice from the chosen plans.',
    new: 'Add subscription',
    newTitle: 'New subscription',
    emptyTitle: 'No subscriptions yet',
    emptyText:
      'Add a subscription for a customer or supplier and invoices are made each period.',
    groups: {
      period: 'Period',
      tax: 'Tax',
      discount: 'Discount',
      dimensions: 'Dimensions',
    },
  },
};

export const catalogGroups = {
  accountingTemplates: 'Templates',
  accountingAutomation: 'Automation',
};

export const recurring = {
  paymentRequest: {
    plans: 'Subscription plans',
    plan: 'Plan',
    qty: 'Quantity',
  },
  listLabel: 'List',
  template: {
    button: 'From template',
    kind: 'Journal entry template',
    title: 'Fill the entry from a template',
    pick: 'Template',
    noun: 'template',
    use: 'Use template',
    replace: 'Replace with template',
    held: 'This entry already has {{count}} account rows. Using a template replaces them with the template rows. You can undo it right after.',
    done: 'Filled {{count}} rows from the template',
    undo: 'Undo',
    failed: 'Could not fill from this template.',
  },
  repeatMenu: {
    add: 'Repeat',
    view: 'View auto repeat',
  },
  autoRepeat: {
    failedTitle: 'The last run failed',
    runNow: 'Create now',
    runMade: 'Made {{count}} documents',
    runNone: 'Not due yet, nothing to make.',
    runFailed: 'Could not make the document',
    runFailedText: 'See the reason in the "Runs" tab.',
    runError: 'Could not run this auto repeat.',
    scheduleStopped: 'Auto repeat is off',
    scheduleEmpty: 'No upcoming dates',
    scheduleStoppedText: 'Switch the auto repeat on to see its planned dates.',
    scheduleEmptyText: 'Check the start date, the end date and the frequency.',
    scheduleTab: 'Planned dates',
    runsTab: 'Runs',
    scheduleNumber: 'No.',
    scheduleDate: 'Date made',
    scheduleNoEnd: 'No end date, only the next dates are shown.',
    runDate: 'Date',
    runResult: 'Result',
    runDocumentColumn: 'Document',
    runDocument: 'Open document',
    runReason: 'Reason',
    runsEmpty: 'No runs yet',
    runsEmptyText: 'Automatic runs and presses of "Create now" show here.',
    runStatus: {
      created: 'Made',
      failed: 'Failed',
      claimed: 'In progress',
      skipped: 'Skipped',
    },
  },
  subscription: {
    to: 'to',
    currentPeriod: 'Current period',
    nextPeriod: 'Next period',
    actions: 'Actions',
    process: 'Fetch updates',
    forceFetch: 'Fetch updates now',
    cancel: 'Cancel subscription',
    restart: 'Restart',
    keep: 'Keep it',
    confirmEyebrow: 'Subscription',
    cancelAsk: 'Cancel this subscription?',
    cancelText:
      'The subscription stops making new invoices. Invoices already made stay. You can restart it later.',
    restartAsk: 'Restart this subscription?',
    restartText:
      'The subscription makes invoices again from the current period.',
    busy: 'The subscription is being processed, try again in a few minutes.',
    done: {
      process: 'Updates fetched',
      forceFetch: 'Updates fetched now',
      cancel: 'Subscription cancelled',
      restart: 'Subscription restarted',
    },
    failed: 'Could not do this.',
    invoicesTab: 'Invoices',
    invoiceNumber: 'Invoice',
    invoicePeriod: 'Period',
    invoiceDue: 'Due date',
    invoiceTotal: 'Total',
    invoiceOutstanding: 'Outstanding',
    invoiceStatus: 'Status',
    draftInvoice: 'Draft invoice',
    owes: 'Owes {{amount}}',
    invoicesEmpty: 'No invoices yet',
    invoicesEmptyText:
      "The subscription's invoices show here once a period is due.",
  },
  runs: {
    title: 'Subscription runs',
    description:
      'Each time the system scans subscriptions to make invoices: hourly on its own or by "Run all".',
    runAll: 'Run all',
    done: 'Looked at {{processed}} subscriptions, made {{invoices}} invoices',
    doneFailed: '{{count}} subscriptions failed',
    failed: 'Could not run.',
    trigger: {
      daily: 'Automatic',
      manual: 'Manual',
    },
    startedAt: 'Started',
    how: 'How',
    processed: 'Subscriptions looked at',
    invoicesMade: 'Invoices made',
    result: 'Result',
    error: 'Error',
    ok: 'Succeeded',
    failedCount: '{{count}} failed',
    summary:
      'looked at {{processed}} subscriptions, made {{invoices}} invoices',
    emptyTitle: 'No runs yet',
    emptyText: 'Subscription scans show here.',
  },
};
