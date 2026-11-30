/** B14 words (server part): the letters, journal entry template, auto repeat and subscription; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_MAIL_NOT_CONFIGURED: 'No email channel is configured for notifications.',
  ACCOUNTING_MAIL_SWITCHED_OFF: 'The email of this notice is switched off in System settings › Notifications.',
  ACCOUNTING_MAIL_RECIPIENT: 'Enter at least one valid email address.',
  ACCOUNTING_DUNNING_MAIL_STATE: 'Approve the dunning before sending it.',
  ACCOUNTING_PAYREQ_MAIL_STATE: 'Payment Link couldn\'t be sent: the request must be approved, inward, and not initiated or paid.',
  ACCOUNTING_JET_PARTY_TYPE: 'Party type is only for a receivable or payable account.',
  ACCOUNTING_JET_PARTY: 'Choose the party type before the party.',
  ACCOUNTING_AR_DOCTYPE: 'This kind of document cannot be repeated.',
  ACCOUNTING_AR_REFERENCE: 'Choose a document that exists.',
  ACCOUNTING_AR_ALREADY_REPEATING: 'This document is already repeated by another auto repeat.',
  ACCOUNTING_AR_END_BEFORE_START: 'The end date cannot be before the start date.',
  ACCOUNTING_AR_END_TODAY: 'The end date cannot be today.',
  ACCOUNTING_AR_END_START_SAME: 'The end date cannot be the start date.',
  ACCOUNTING_AR_RECIPIENTS_MISSING: 'Enter the recipients to notify by email.',
  ACCOUNTING_AR_RECIPIENT_INVALID: 'One of the recipients is not an email address.',
  ACCOUNTING_AR_DAY_REPEATED: 'A day of the week is listed twice.',
  ACCOUNTING_AR_NEXT_AFTER_END: 'The next schedule date is after the end date.',
  ACCOUNTING_AR_REPEAT_DAY: 'The day of the month must be from 1 to 31.',
  ACCOUNTING_SUBPLAN_INTERVAL_COUNT: 'The billing interval count must be at least 1.',
  ACCOUNTING_SUBPLAN_PRICE: 'The price of the plan cannot be negative, and a price list plan needs a price list.',
  ACCOUNTING_SUB_PARTY: 'The party must be a customer or a supplier that exists.',
  ACCOUNTING_SUB_PLANS: 'Add at least one plan.',
  ACCOUNTING_SUB_PLAN_REPEATED: 'A plan is listed twice.',
  ACCOUNTING_SUB_BILLING_CYCLE: 'All plans must have the same billing interval and count.',
  ACCOUNTING_SUB_TRIAL_ORDER: 'The trial end cannot be before the trial start.',
  ACCOUNTING_SUB_TRIAL_END_REQUIRED: 'Enter the trial end when there is a trial start.',
  ACCOUNTING_SUB_TRIAL_AFTER_START: 'The trial cannot start after the subscription starts.',
  ACCOUNTING_SUB_END_DATE: 'The end date must be after the first billing period.',
  ACCOUNTING_SUB_CALENDAR_END: 'Following calendar months needs an end date.',
  ACCOUNTING_SUB_CALENDAR_MONTH: 'Following calendar months needs a monthly billing interval.',
  ACCOUNTING_SUB_CURRENCY: 'The currency of the party\'s billing must be the currency of the plans.',
  ACCOUNTING_SUB_DAYS: 'Days before the period cannot be negative.',
  ACCOUNTING_SUB_LOCKED: 'A subscription with invoices cannot change its plans or its start date.',
  ACCOUNTING_SUB_ALREADY_CANCELLED: 'The subscription is already cancelled.',
  ACCOUNTING_SUB_NOT_CANCELLED: 'Only a cancelled subscription can be restarted.',
  ACCOUNTING_SUB_BUSY: 'The subscription is being processed. Try again in a moment.',
  ACCOUNTING_SUB_FUTURE: 'The next period has not started yet.',
};

export const notices = {
  category: 'Accounting',
  contributor: 'Accounting',
  languagePolicy: 'Written in the application\'s default language for every recipient.',
  dunningLetter: {
    name: 'Dunning letter',
    trigger: 'A person sends an approved dunning to the customer',
    recipients: 'The addresses typed in the send dialog (the contact email of the dunning by default)',
    rule: 'Email only. The letter text of the dunning type, the overdue payments and the totals; nothing is sent until a person asks.',
    title: '{{type}} {{number}}',
    body: 'Dear {{customerName}},\n\n{{bodyText}}\n\nOverdue payments (invoice | level | due date | days | outstanding | interest):\n{{overduePayments}}\n\nTotal outstanding: {{totalOutstanding}}\nDunning fee: {{dunningFee}}\nInterest: {{totalInterest}}\nGrand total: {{grandTotal}}\n\n{{closingText}}',
  },
  paymentRequest: {
    name: 'Payment request email',
    trigger: 'A person sends (or sends again) an approved payment request',
    recipients: 'The email of the payment request',
    rule: 'Email only. The subject and message of the payment request; nothing is sent until a person asks.',
    title: '{{subject}}',
    body: '{{message}}',
    defaultSubject: 'Payment request for {{invoiceNumber}}',
    defaultMessage:
      'Dear {{partyName}}, please pay {{amount}} {{currency}} for {{invoiceNumber}}.',
  },
  autoRepeatCreated: {
    name: 'Auto repeat created a document',
    trigger: 'An auto repeat that notifies by email has created its next document',
    recipients: 'The recipients of the auto repeat',
    rule: 'Email only, and only when the auto repeat notifies by email.',
    title: 'New {{doctype}}: {{number}}',
    body: '{{message}}\n\n{{doctype}} {{number}} was created by the auto repeat {{autoRepeat}}.',
  },
  autoRepeatFailed: {
    name: 'Auto repeat failed',
    trigger: 'An auto repeat could not create its document and was switched off',
    recipients: 'The person who made the auto repeat',
    rule: 'Inbox, and email when the person has an address. The auto repeat is switched off until someone fixes it.',
    title: 'Auto repeat {{autoRepeat}} failed',
    body: 'The {{doctype}} {{reference}} could not be repeated and the auto repeat was switched off: {{error}}',
  },
  variables: {
    type: 'Dunning type',
    number: 'Document number',
    postingDate: 'Posting date',
    customerName: 'Customer name',
    addressDisplay: 'Customer address',
    bodyText: 'Opening text of the letter',
    closingText: 'Closing text of the letter',
    overduePayments: 'The overdue payments, one per line',
    totalOutstanding: 'Total outstanding',
    dunningFee: 'Dunning fee',
    totalInterest: 'Total interest',
    grandTotal: 'Grand total',
    subject: 'Subject',
    invoiceType: 'Kind of invoice',
    invoiceNumber: 'Invoice number',
    partyName: 'Party name',
    message: 'Message',
    doctype: 'Kind of document',
    autoRepeat: 'Auto repeat',
    reference: 'Source document',
    error: 'Why it failed',
  },
};

/** The catalog type names of the B14 screens (`catalogs.types`). */
export const catalogTypes = {
  journalEntryTemplate: 'Journal entry template',
  autoRepeat: 'Auto repeat',
  subscriptionPlan: 'Subscription plan',
  subscription: 'Subscription',
};

export const paymentEntryFields = {
  autoRepeat: 'Auto repeat',
};

export const paymentRequestLines = {
  subscriptionPlans: 'Subscription plans',
};

export const invoiceFields = {
  subscription: 'Subscription',
  fromDate: 'Billing period from',
  toDate: 'Billing period to',
};

export const journalEntryFields = {
  fromTemplate: 'From template',
  autoRepeat: 'Auto repeat',
};

export const journalEntryTemplate = {
  fields: {
    voucherType: 'Entry type',
    isOpening: 'Is opening entry',
    multiCurrency: 'Multi currency',
    account: 'Account',
    partyType: 'Party type',
    party: 'Party',
    costCenter: 'Cost centre',
  },
  options: {
    voucherType: {
      journalEntry: 'Journal entry',
      interCompanyJournalEntry: 'Inter company journal entry',
      bankEntry: 'Bank entry',
      cashEntry: 'Cash entry',
      creditCardEntry: 'Credit card entry',
      debitNote: 'Debit note',
      creditNote: 'Credit note',
      contraEntry: 'Contra entry',
      exciseEntry: 'Excise entry',
      writeOffEntry: 'Write off entry',
      openingEntry: 'Opening entry',
      depreciationEntry: 'Depreciation entry',
      exchangeRateRevaluation: 'Exchange rate revaluation',
    },
    partyType: {
      customer: 'Customer',
      supplier: 'Supplier',
    },
  },
  lines: {
    accounts: 'Accounts',
  },
};

export const autoRepeat = {
  fields: {
    referenceDoctype: 'Document type',
    referenceDocument: 'Document',
    startDate: 'Start date',
    endDate: 'End date',
    disabled: 'Disabled',
    frequency: 'Frequency',
    repeatOnDay: 'Repeat on day of the month',
    nextScheduleDate: 'Next date',
    notifyByEmail: 'Notify by email',
    recipients: 'Recipients',
    template: 'Email template',
    subject: 'Subject',
    message: 'Message',
    printFormat: 'Print format',
    repeatStatus: 'Status',
    repeatOnLastDay: 'Repeat on the last day of the month',
    submitOnCreation: 'Submit on creation',
    attachPrint: 'Attach print',
    lastError: 'Last error',
    day: 'Day',
    user: 'Assignee',
    generateSeparateDocumentsForEachAssignee: 'Generate separate documents for each assignee',
  },
  options: {
    referenceDoctype: {
      journalEntry: 'Journal entry',
      paymentEntry: 'Payment entry',
    },
    frequency: {
      daily: 'Daily',
      weekly: 'Weekly',
      fortnightly: 'Fortnightly',
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      halfYearly: 'Half-yearly',
      yearly: 'Yearly',
    },
    repeatStatus: {
      active: 'Active',
      disabled: 'Disabled',
      completed: 'Completed',
    },
    day: {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    },
  },
  lines: {
    repeatOnDays: 'Repeat on days',
    assignee: 'Assignee',
  },
};

export const subscriptionPlan = {
  fields: {
    currency: 'Currency',
    item: 'Item',
    priceDetermination: 'Price determination',
    cost: 'Cost',
    priceList: 'Price list',
    billingInterval: 'Billing interval',
    billingIntervalCount: 'Billing interval count',
    costCenter: 'Cost centre',
  },
  options: {
    priceDetermination: {
      fixedRate: 'Fixed rate',
      basedOnPriceList: 'Based on price list',
      monthlyRate: 'Monthly rate',
    },
    billingInterval: {
      day: 'Day',
      week: 'Week',
      month: 'Month',
      year: 'Year',
    },
  },
};

export const subscription = {
  fields: {
    partyType: 'Party type',
    party: 'Party',
    startDate: 'Start date',
    endDate: 'End date',
    trialPeriodStart: 'Trial period start',
    trialPeriodEnd: 'Trial period end',
    subscriptionStatus: 'Status',
    cancelationDate: 'Cancelation date',
    cancelAtPeriodEnd: 'Cancel at the end of the period',
    currentInvoiceStart: 'Current invoice start',
    currentInvoiceEnd: 'Current invoice end',
    nextBillingPeriodStart: 'Next billing period start',
    nextBillingPeriodEnd: 'Next billing period end',
    daysUntilDue: 'Days until due',
    generateInvoiceAt: 'Generate invoice',
    numberOfDays: 'Days before the period',
    generateNewInvoicesPastDueDate: 'Generate new invoices past the due date',
    submitInvoice: 'Submit the invoice',
    followCalendarMonths: 'Follow calendar months',
    costCenter: 'Cost centre',
    salesTaxTemplate: 'Sales taxes and charges template',
    purchaseTaxTemplate: 'Purchase taxes and charges template',
    applyAdditionalDiscount: 'Apply additional discount on',
    additionalDiscountPercentage: 'Additional discount (%)',
    additionalDiscountAmount: 'Additional discount amount',
    plan: 'Plan',
    qty: 'Quantity',
  },
  options: {
    partyType: {
      customer: 'Customer',
      supplier: 'Supplier',
    },
    subscriptionStatus: {
      trialing: 'Trialing',
      active: 'Active',
      gracePeriod: 'Grace period',
      cancelled: 'Cancelled',
      unpaid: 'Unpaid',
      completed: 'Completed',
      refunded: 'Refunded',
    },
    generateInvoiceAt: {
      endOfPeriod: 'Postpaid (bill at period end)',
      beginningOfPeriod: 'Prepaid (bill at period start)',
      daysBefore: 'Bill N days before period start',
    },
    applyAdditionalDiscount: {
      grandTotal: 'Grand total',
      netTotal: 'Net total',
    },
  },
  lines: {
    plans: 'Plans',
  },
};
