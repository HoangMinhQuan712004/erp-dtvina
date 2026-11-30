/** English words of the rebuilt Company and Settings tabs of System settings › Accounting; see `vi-VN.ts`. */

const accountChange =
  'Only documents made after you save use the new account. Documents already posted and old balances stay on the old account. Customers, suppliers and item groups that have their own setting are not affected.';

export const company = {
  groups: {
    deferred: {
      title: 'Deferral over periods',
      short: 'Deferral',
      description: 'The holding accounts used when the item and its group name none.',
    },
    assets: {
      title: 'Fixed assets',
      short: 'Fixed assets',
      description: 'The depreciation, disposal and work-in-progress accounts of the fixed assets.',
    },
    budget: {
      title: 'Budget',
      short: 'Budget',
      description: 'The role that may approve a voucher going over a budget.',
    },
    foreign: {
      title: 'Foreign currency',
      short: 'Foreign currency',
      description: 'Accounts for exchange gain and loss, automatic revaluation and the default finance book.',
    },
    general: {
      title: 'General',
      short: 'General',
      description:
        'Name and tax code printed on documents; the currency and the default cost centre.',
    },
    credit: {
      title: 'Credit',
      short: 'Credit',
      description:
        'The accounts and limit used when a customer or supplier has none of its own.',
    },
    income: {
      title: 'Income and expense',
      short: 'Income, expense',
      description:
        'The accounts used when an item or item group does not set its own.',
    },
    money: {
      title: 'Money',
      short: 'Money',
      description:
        'The accounts filled in on payments and on money received or paid.',
    },
    rounding: {
      title: 'Rounding',
      short: 'Rounding',
      description:
        'Where the odd amount goes when total debit and total credit differ by a rounding cent.',
    },
    advance: {
      title: 'Advances and matching',
      short: 'Advances',
      description:
        'How money paid in advance is booked, and the date it is matched against an invoice.',
    },
  },
  labels: {
    defaultDeferredRevenueAccount: 'Deferred revenue account',
    defaultDeferredExpenseAccount: 'Deferred expense account',
    accumulatedDepreciationAccount: 'Accumulated depreciation account',
    depreciationExpenseAccount: 'Depreciation expense account',
    depreciationCostCenter: 'Depreciation cost centre',
    capitalWorkInProgressAccount: 'Capital work in progress account',
    assetReceivedButNotBilled: 'Asset received but not billed account',
    disposalGainAccount: 'Disposal income account (711)',
    disposalLossAccount: 'Disposal expense account (811)',
    exceptionBudgetApproverRole: 'Exception budget approver role',
    exchangeGainAccount: 'Exchange gain account',
    exchangeLossAccount: 'Exchange loss account',
    unrealizedExchangeGainLossAccount: 'Unrealized exchange gain/loss account',
    defaultFinanceBook: 'Default finance book',
    autoExchangeRateRevaluation: 'Create exchange rate revaluations automatically',
    autoErrFrequency: 'Frequency',
    submitErrJv: 'Approve revaluation journals',
    costCenter: 'Cost centre',
    defaultReceivableAccount: 'Receivable account',
    defaultPayableAccount: 'Payable account',
    creditLimit: 'Credit limit',
    paymentTerms: 'Payment terms template',
    defaultIncomeAccount: 'Income account',
    defaultExpenseAccount: 'Cost of goods sold account',
    defaultDiscountAccount: 'Payment discount account',
    defaultCashAccount: 'Cash account',
    defaultBankAccount: 'Bank account',
    defaultAdvanceReceivedAccount: 'Advances received from buyers account',
    defaultAdvancePaidAccount: 'Advances paid to suppliers account',
  },
  hints: {
    defaultDeferredRevenueAccount: 'Holds money taken before the service is given, until it is released to revenue.',
    defaultDeferredExpenseAccount: 'Holds money paid before the service is used, until it is released to expense.',
    accumulatedDepreciationAccount: 'Taken by an asset category that names none (214).',
    depreciationExpenseAccount: 'Taken by an asset category that names none (6274, 6414…).',
    depreciationCostCenter: 'Bears the depreciation when the asset card names none.',
    capitalWorkInProgressAccount: 'Holds the cost of building or fitting an asset not yet in use (241).',
    assetReceivedButNotBilled: 'Holds the value of an asset received before its bill.',
    disposalGainAccount: 'Takes the proceeds of selling or disposing of an asset.',
    disposalLossAccount: 'Takes the remaining value of an asset when it is sold or disposed of.',
    exceptionBudgetApproverRole: 'People with this role can still approve a voucher that goes over a budget set to Stop; they only get a warning.',
    exchangeGainAccount: 'Income or Expense root. Takes the gain when a payment settles at a different rate than the invoice.',
    exchangeLossAccount: 'Income or Expense root. Takes the loss when a payment settles at a different rate than the invoice.',
    unrealizedExchangeGainLossAccount: 'Income or Expense root. Takes the difference when balances are revalued at period end.',
    defaultFinanceBook: 'Reports use this book when the viewer has chosen none.',
    autoExchangeRateRevaluation: 'At the end of each period the system makes a revaluation of the foreign currency balances.',
    autoErrFrequency: 'How often it makes one: daily, weekly or monthly.',
    submitErrJv: 'When on, the journals of an automatic revaluation are approved at once.',
    companyName: 'Printed on every document.',
    taxId: 'Printed on invoices and tax reports.',
    defaultCurrency: 'The currency of the books. Vouchers in another currency are converted to it.',
    costCenter: 'Used when a document names no cost centre.',
    defaultReceivableAccount:
      'A ledger account of type Receivable, root Asset.',
    defaultPayableAccount: 'A ledger account of type Payable, root Liability.',
    creditLimit:
      'Used when a customer has no limit of its own. Empty means no limit.',
    paymentTerms: 'The default payment schedule of an invoice.',
    defaultIncomeAccount: 'A ledger account under the root Income.',
    defaultExpenseAccount: 'A ledger account under the root Expense.',
    defaultDiscountAccount:
      'Root Expense. The discount given when a customer pays early.',
    writeOffAccount:
      'Root Expense. Where a debt that will not be collected goes.',
    bankChargesAccount: 'Root Expense. Fees the bank takes on a transfer.',
    defaultCashAccount: 'A ledger account of type Cash.',
    defaultBankAccount: 'A ledger account of type Bank.',
    roundOffAccount: 'Root Income or Expense.',
    roundOffCostCenter: 'The cost centre that carries the rounding.',
    roundOffForOpening: 'Type Round Off for Opening, root Liability.',
    bookAdvancePaymentsInSeparatePartyAccount:
      'On: advances are not taken straight off receivable or payable but wait in their own account until matched.',
    defaultAdvanceReceivedAccount: 'Type Receivable, root Liability.',
    defaultAdvancePaidAccount: 'Type Payable, root Asset.',
    reconcileOnAdvancePaymentDate:
      'Match on the date of the advance, not the invoice date.',
    reconciliationTakesEffectOn:
      'The date the entry gets when an advance is matched to an invoice.',
  },
  revealAdvance: 'Shown because “Book advances in their own account” is on.',
  currencyName: 'Vietnamese dong',
  frequency: { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' },
  financeBookNoun: 'finance book',
  unit: 'VND',
  types: {
    receivable: 'Receivable',
    payable: 'Payable',
    cash: 'Cash',
    bank: 'Bank',
    roundOffForOpening: 'Round Off for Opening',
    accumulatedDepreciation: 'Accumulated Depreciation',
    depreciation: 'Depreciation',
    capitalWorkInProgress: 'Capital Work in Progress',
    assetReceivedButNotBilled: 'Asset Received But Not Billed',
  },
  roots: {
    asset: 'Asset',
    liability: 'Liability',
    equity: 'Equity',
    income: 'Income',
    expense: 'Expense',
  },
  byType: 'of type {{names}}',
  byRoot: 'under the root {{names}}',
  savedAccount:
    'Documents made from now on use {{account}}. Posted documents stay as they were.',
  filterNote: '{{what}}, ledger accounts only',
  footerNote: 'Group accounts cannot be chosen.',
  noChoices:
    'The system has no account {{what}} yet, so this field cannot be set.',
  noChoicesOpen: 'Open the chart of accounts',
  noChoicesAfter: 'and give {{how}} to one account.',
  noCostCenters:
    'The system has no cost centre yet, so this field cannot be set.',
  noCostCentersOpen: 'Open the Cost centres catalog',
  noTemplates:
    'No payment terms template is in use yet, so this field cannot be set.',
  noTemplatesOpen: 'Open the Payment terms templates catalog',
  justFilled: 'Just filled',
  unset: 'Not set',
  footerIndex:
    '{{count}} fields. The closing date is on the Closing tab, the chart template on the Chart tab.',
};

export const settings = {
  groupDescriptions: {
    deferred: 'How revenue and expense paid in advance are booked into their periods.',
    assets: 'How the monthly depreciation job runs and who is told when it fails.',
    currency: 'Stale rates and the date of exchange gain or loss.',
    subscription:
      'When a subscription counts as unpaid and how a mid-period plan change is charged.',
    bank: 'Match bank transactions with ledger vouchers: party matching, rules and transfers.',
    invoicing:
      'Checks when an invoice is made or cancelled and when it is posted.',
    taxes: 'How tax is added to documents and how it is rounded.',
    credit:
      'Who may go over the credit limit, and whether overdue customers are blocked.',
    reports: 'How the ledger is written and how reports read it.',
    reconcile: 'Match payments and invoices in the background.',
  },
  groupShort: {
    deferred: 'Deferral',
    assets: 'Fixed assets',
    currency: 'Foreign currency',
    subscription: 'Subscriptions',
    bank: 'Bank reconciliation',
    reconcile: 'Auto reconcile',
    invoicing: 'Invoices, payments',
    taxes: 'Taxes',
    credit: 'Limit, overdue',
    reports: 'Ledger, reports',
  },
  footerIndex: '{{count}} fields. They apply to every accounting document.',
  taxSource: {
    label: 'Add taxes to documents automatically',
    hint: 'Choose one source. Both cannot be on at once.',
    item: {
      label: 'From the item’s tax template',
      description: 'Each item carries its own tax rate.',
    },
    charges: {
      label: 'From the sales or purchase tax template',
      description: 'One tax template for the whole document.',
    },
    none: {
      label: 'Do not add',
      description: 'The person making the document enters the tax lines.',
    },
  },
  roundingMethod: {
    label: 'How amounts are rounded',
    hint: 'How tax, discounts and odd amounts are rounded.',
    bankers: {
      label: 'To the nearest even number',
      description: 'An exact half rounds to the even digit: 2.5 becomes 2.',
    },
    commercial: {
      label: 'Commercial rounding',
      description: 'An exact half always rounds up: 2.5 becomes 3.',
    },
  },
  revealOverdue:
    'Shown because “Block sales invoices for overdue customers” is on.',
  ageing: {
    label: 'Default ageing ranges',
    hint: 'Day limits in increasing order, used in the ageing reports.',
    mark: 'Limit {{n}}',
    add: '+ Limit',
    remove: 'Remove limit {{n}}',
    first: '0 to {{to}}',
    between: '{{from}} to {{to}}',
    over: 'over {{from}} days',
    invalid:
      'The limits are days in increasing order, such as 30, 60, 90, 120. Limit {{n}} is not larger than the one before.',
    empty: 'Enter at least one limit.',
  },
  deferredBasis: {
    days: { label: 'Days', description: 'Each month takes the share of the service days that fall in it.' },
    months: { label: 'Months', description: 'Each month takes an equal share by the months of the service.' },
  },
  postingDate: {
    invoice: { label: 'Invoice date', description: 'The gain or loss journal takes the invoice date.' },
    payment: { label: 'Payment date', description: 'The gain or loss journal takes the payment date.' },
    reconciliationDate: { label: 'Reconciliation date', description: 'The gain or loss journal takes the reconciliation date.' },
  },
  revealStale: 'Shown because "Allow stale exchange rates" is off.',
  revealSubmitJournal: 'Shown because “Book through a journal entry” is on.',
  remarksUnit: 'characters',
  secondsUnit: 'seconds',
  minutesUnit: 'minutes',
  queueUnit: 'documents',
  daysUnit: 'days',
  immutable: {
    title: 'Turn on the immutable ledger?',
    body: 'From now on cancelling a document keeps its old entries and adds reversing entries on the cancel date. Turning it off later does not change the entries already written, but the ledger then no longer keeps every trace for documents cancelled afterwards.',
    keep: 'Not now',
    ok: 'Turn on',
  },
  labels: {
    allowStale: 'Allow stale exchange rates',
    staleDays: 'Stale days',
    exchangeGainLossPostingDate: 'Posting date of exchange gain or loss',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'Allow multi-currency invoices against a single party account',
    subscriptionGracePeriod: 'Grace days after the due date',
    subscriptionCancelAfterGrace:
      'Cancel a subscription after the grace period',
    automaticallyProcessDeferredAccountingEntry: 'Book due periods on their own',
    bookDeferredEntriesBasedOn: 'Split the amount by',
    bookDeferredEntriesViaJournalEntry: 'Book through a journal entry',
    submitJournalEntries: 'Approve deferral journal entries',
    bookAssetDepreciationEntryAutomatically: 'Book depreciation automatically each month',
    calculateDeprUsingTotalDays: 'Calculate depreciation by total days',
    roleToNotifyOnDepreciationFailure: 'Role told when depreciation fails',
    subscriptionProrate: 'Prorate when the plan changes',
    previewMode: 'Check the entries when saving a draft',
  },
  rowHints: {
    allowStale: 'When on, a voucher takes the latest saved rate on or before its date, however old.',
    staleDays: 'A rate older than this many days is ignored. The external rate source, if on, is asked again.',
    exchangeGainLossPostingDate: 'Applies to normal payments only.',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'Allows an invoice in a foreign currency against a party account in the company currency.',
    subscriptionGracePeriod:
      'A subscription becomes unpaid when its invoice is overdue by more than this many days, 0 to 365.',
    subscriptionCancelAfterGrace:
      'When on, an unpaid subscription past the grace period is cancelled instead of staying unpaid.',
    automaticallyProcessDeferredAccountingEntry: 'On: at the end of each month the system books the month just ended. Off: an accountant makes a “Process deferral” document.',
    bookDeferredEntriesBasedOn: 'How the amount of an invoice is split over the months of its service.',
    bookDeferredEntriesViaJournalEntry: 'On: each period is a journal entry. Off: it goes straight to the ledger under the invoice.',
    submitJournalEntries: 'On: the deferral journal entries are approved at once. Off: they stay drafts for review.',
    bookAssetDepreciationEntryAutomatically: 'On: at the end of each month the system books the depreciation of every asset card. Off: the accountant books it by hand.',
    calculateDeprUsingTotalDays: 'On: each period takes its share by the real days of the period. Off: the months are equal.',
    roleToNotifyOnDepreciationFailure: 'People holding this role are told when the automatic depreciation fails.',
    subscriptionProrate:
      'When a plan changes mid-period, the new plan is charged for the days left in the period.',
    previewMode:
      'Saving a draft builds the entries as a trial and reports errors at once; nothing is posted.',
    roundRowWiseTax: 'Round each row’s tax first, then add them up.',
    bookTaxDiscountLoss:
      'The reduction on early payment is split, with its tax part shown apart.',
    creditController:
      'People with this role may issue an invoice over the limit.',
    roleAllowedToBypassOverdueBilling:
      'People with this role can still issue the invoice.',
    showBalanceInCoa: 'The chart of accounts gets a balance column.',
    mergeSimilarAccountHeads: 'Applies to journal entries and payments only.',
    defaultAgeingRange:
      'Day limits in increasing order, used in the ageing reports.',
    generalLedgerRemarksLength: '0 means no limit.',
    receivablePayableRemarksLength: '0 means no limit.',
    ignoreAccountClosingBalance:
      'Reports read the whole ledger instead of the closing balances of the period closing voucher.',
    enableAccountingDimensions:
      'Vouchers show the dimension and project cells only while this is on; the ledger always keeps the dimensions already posted.',
    disableIncludeDimensions:
      'The general ledger opens without dimension columns; each person can turn them back on.',
    pcvJobTimeout:
      'A day that has not finished after this many seconds is taken again by another process.',
    autoReconcilePayments:
      'When on, an approved reconciliation document matches payments and invoices in the background. Hand matching of the same party is blocked while one runs.',
    autoReconciliationJobTrigger:
      'How often the system starts waiting reconciliation documents, from 1 to 59 minutes.',
    reconciliationQueueSize:
      'How many reconciliation documents may start at one check, from 5 to 100.',
    enablePartyMatching:
      'When on, the suggestions of a bank transaction rank the vouchers of the party the bank names higher.',
    enableFuzzyMatching:
      'When on, the party named in the statement is also looked up by a similar name, not only the exact one.',
    automaticallyRunRulesOnUnreconciledTransactions:
      'When on, the transaction rules run by themselves on the unmatched transactions of an imported statement.',
    transferMatchDays:
      'A transfer between two of your bank accounts is matched when the other side is within this many days, from 0 to 365.',
    repostAllowedTypes:
      'Only these types can be chosen in a repost and have their dimensions changed after approval.',
    checkSupplierInvoiceUniqueness:
      'Refuse a purchase invoice whose number the same supplier already has.',
    unlinkPaymentOnCancellationOfInvoice:
      'Cancelling an invoice unlinks the payments matched to it.',
    confirmBeforeResettingPostingDate:
      'Ask before a document changes its posting date to today by itself.',
    enableDiscountsAndMargin: 'Allow a discount and a margin on each item row.',
    enableDiscountAccounting:
      'A sales invoice books its discounts to the discount accounts instead of lowering the income.',
    enableOverdueBillingThreshold:
      'A customer who owes more than the threshold overdue cannot be invoiced.',
    ignoreIsOpeningCheckForReporting:
      'Reports ignore the “opening” flag of old entries.',
    enableImmutableLedger:
      'Cancelling a document keeps the old entries and adds reversing ones.',
  },
};

export const refusals = {
  ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID:
    'This template was switched off or deleted in the Payment terms templates catalog, so it cannot be saved. Choose another or clear it.',
};

export const search = {
  keywords: {
    exchangeGainAccount: 'exchange, gain, 515, foreign currency',
    exchangeLossAccount: 'exchange, loss, 635, foreign currency',
    unrealizedExchangeGainLossAccount: 'exchange, revaluation, unrealized, 4131',
    defaultFinanceBook: 'finance book, default book',
    autoExchangeRateRevaluation: 'exchange, revaluation, automatic, period end',
    autoErrFrequency: 'exchange, revaluation, frequency',
    submitErrJv: 'exchange, revaluation, approve',
    allowStale: 'exchange rate, stale, foreign currency',
    staleDays: 'exchange rate, stale, days',
    exchangeGainLossPostingDate: 'exchange rate, gain, loss, posting date',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: 'foreign currency, party account, receivable',
    subscriptionGracePeriod: 'subscription, grace, unpaid, overdue, days',
    subscriptionCancelAfterGrace: 'subscription, auto cancel, grace, unpaid',
    automaticallyProcessDeferredAccountingEntry: 'deferral, deferred revenue, prepaid expense, automatic',
    bookDeferredEntriesBasedOn: 'deferral, days, months, split',
    bookDeferredEntriesViaJournalEntry: 'deferral, journal entry',
    submitJournalEntries: 'deferral, journal entry, approve',
    bookAssetDepreciationEntryAutomatically: 'depreciation, automatic, monthly, asset',
    calculateDeprUsingTotalDays: 'depreciation, days, total days, by day',
    roleToNotifyOnDepreciationFailure: 'depreciation, failure, notify, role',
    defaultDeferredRevenueAccount: 'deferral, deferred revenue, 3387',
    defaultDeferredExpenseAccount: 'deferral, prepaid expense, 242, 142',
    accumulatedDepreciationAccount: 'depreciation, accumulated depreciation, 214, fixed asset',
    depreciationExpenseAccount: 'depreciation, depreciation expense, 6274, 6414, 642',
    depreciationCostCenter: 'depreciation, cost centre',
    capitalWorkInProgressAccount: 'capital work in progress, 241, asset',
    assetReceivedButNotBilled: 'asset received but not billed, fixed asset',
    disposalGainAccount: 'disposal, sale, other income, 711',
    disposalLossAccount: 'disposal, sale, other expense, 811',
    subscriptionProrate: 'subscription, plan change, prorate, mid-period',
    defaultReceivableAccount: 'debt, receivable, customer owes, 131',
    defaultPayableAccount: 'debt, payable, owed to supplier, 331',
    creditLimit: 'debt, credit limit',
    paymentTerms: 'debt, terms, due, instalments',
    defaultIncomeAccount: 'revenue, sales, 511',
    defaultExpenseAccount: 'cost of goods, expense, 632',
    defaultDiscountAccount: 'discount',
    writeOffAccount: 'write off, bad debt',
    bankChargesAccount: 'bank fee, transfer fee',
    defaultCashAccount: 'cash, till, 111',
    defaultBankAccount: 'bank, deposit, 112',
    roundOffAccount: 'rounding, odd amount',
    roundOffCostCenter: 'rounding, odd amount',
    roundOffForOpening: 'rounding, opening balance',
    bookAdvancePaymentsInSeparatePartyAccount: 'advance, prepayment, deposit',
    defaultAdvanceReceivedAccount: 'advance, prepayment, deposit',
    defaultAdvancePaidAccount: 'advance, prepayment, deposit',
    reconcileOnAdvancePaymentDate: 'reconcile, match, advance',
    reconciliationTakesEffectOn: 'reconcile, match, effective date',
    taxSource: 'tax, VAT, tax template',
    roundRowWiseTax: 'rounding, tax, VAT',
    bookTaxDiscountLoss: 'tax, discount, early payment',
    roundingMethod: 'rounding, bankers, commercial',
    creditController: 'debt, credit limit, override',
    enableOverdueBillingThreshold: 'debt, overdue, block sales',
    roleAllowedToBypassOverdueBilling: 'debt, overdue, block sales',
    enableImmutableLedger: 'immutable ledger, reversal, cancel',
    ignoreAccountClosingBalance:
      'closing, closing balance, report, trial balance',
    enableAccountingDimensions:
      'accounting dimensions, department, project, voucher',
    disableIncludeDimensions: 'accounting dimensions, ledger, columns',
    pcvJobTimeout: 'closing, background job, timeout, seconds',
    autoReconcilePayments:
      'automatic reconciliation, match payments, background',
    autoReconciliationJobTrigger: 'automatic reconciliation, interval, minutes',
    reconciliationQueueSize: 'automatic reconciliation, queue, batch',
    enablePartyMatching: 'bank, party, match, suggest',
    enableFuzzyMatching: 'bank, similar name, fuzzy',
    automaticallyRunRulesOnUnreconciledTransactions:
      'bank, rules, automatic, statement',
    transferMatchDays: 'bank, transfer, days, match',
    repostAllowedTypes:
      'repost, repost allowed types, document type, dimension, edit after approval',
    defaultAgeingRange: 'ageing, debt, overdue, report',
    accountsFrozenTillDate: 'lock period, close books, freeze',
    roleAllowedForFrozenEntries: 'lock period, close books, chief accountant',
    chartTemplate: 'chart, chart of accounts, load, template, Circular',
  },
  tabs: {
    accountingCompany: 'Company',
    accountingAccountsSettings: 'Settings',
    accountingChartLoader: 'Chart of accounts',
    accountingClosing: 'Closing',
  },
  groups: {
    chart: 'Chart template',
    closing: 'Closed period',
  },
  chartTemplate: 'Chart of accounts template',
  chartTemplateHint:
    'Choose a template or a file to load the chart again while the books have no entries.',
  palette: {
    group: 'Settings',
    where: 'Accounting › {{tab}}, {{group}}',
  },
};

export const explain = {
  exchangeGainAccount: {
    use: 'When a foreign currency payment settles at a rate better than the invoice, the gain is booked to this account.',
    example: 'Invoice of 100 USD on 11/11 at 25,000; paid on 21/11 at 26,000: the gain of 100,000 is credited to 515.',
  },
  exchangeLossAccount: {
    use: 'When a foreign currency payment settles at a rate worse than the invoice, the loss is booked to this account.',
    example: 'Invoice of 100 USD at 25,000; paid at 24,000: the loss of 100,000 is debited to 635.',
  },
  unrealizedExchangeGainLossAccount: {
    use: 'When foreign currency balances are revalued at period end, the unrealized difference is booked to this account.',
    example: '100 USD still receivable, the closing rate goes from 25,000 to 26,000: the 100,000 difference is booked here.',
  },
  defaultFinanceBook: {
    use: 'The finance book reports use when the viewer has chosen none.',
    change: 'Reports opened from now filter by this book. Entries already booked do not change.',
    example: 'Set "Tax book": the General Ledger opens with the tax book entries and entries with no book.',
  },
  autoExchangeRateRevaluation: {
    use: 'At the end of each period the system makes the exchange rate revaluation for foreign currency balances, at the frequency below.',
    change: 'From the next period the system makes it; revaluations already made do not change.',
    example: 'On, monthly: at the end of November the system makes a revaluation dated 30/11.',
  },
  autoErrFrequency: {
    use: 'How often the revaluation makes itself: daily, weekly or monthly.',
    change: 'Applies from the next period. One revaluation per period.',
    example: 'Weekly: one revaluation a week, dated the last day of the week just ended.',
  },
  submitErrJv: {
    use: 'When on, the journals of an automatic revaluation are approved at once; off, they wait as drafts for the accountant.',
    change: 'Applies to the next automatic revaluation. Journals already made do not change.',
    example: 'Off: the revaluation journals stay drafts until the chief accountant approves them.',
  },
  allowStale: {
    use: 'When on, a foreign currency voucher takes the latest saved rate on or before its date, however old.',
    change: 'Applies to vouchers made from now. A saved voucher keeps its rate.',
    example: 'Off, 7 days: a rate saved 10 days ago is ignored and the person must type the rate.',
  },
  staleDays: {
    use: 'A saved rate older than this many days is ignored while "Allow stale exchange rates" is off.',
    change: 'Applies to vouchers made from now.',
    example: 'Set 3: with no rate on 20/11, the rate of 15/11 counts as stale.',
  },
  exchangeGainLossPostingDate: {
    use: 'The date of the gain or loss journal when a payment settles: the invoice date, the payment date or the reconciliation date. Normal payments only.',
    change: 'Applies to gain or loss journals made from now.',
    example: 'Payment date: paid on 21/11, the gain or loss journal is dated 21/11.',
  },
  allowMultiCurrencyInvoicesAgainstSinglePartyAccount: {
    use: 'Allows a foreign currency invoice against a receivable or payable account in the company currency of the party.',
    change: 'Applies to invoices made from now. Saved invoices do not change.',
    example: 'On: an invoice of 100 USD posts to the customer\'s VND account 131.',
  },
  accountChange,
  costCenter: {
    use: 'Every income and expense is booked to a cost centre (a department, shop or project) so you know whose money it is. This field is where it goes when the person making the document does not choose.',
    change:
      'Only documents made after you save use the new cost centre. Posted documents stay.',
    example:
      'A sales invoice of 11,000,000 with no cost centre is counted under “Main”.',
  },
  defaultReceivableAccount: {
    use: 'Holds the money customers still owe after each sales invoice. The receivables report reads from this account.',
    example:
      'Sell 11,000,000 to An Phat Co., not yet paid: Debit 131 (receivable) 11,000,000, Credit 511 and 3331.',
  },
  defaultPayableAccount: {
    use: 'Holds the money you still owe suppliers after each purchase invoice. The payables report reads from this account.',
    example:
      'Buy 5,500,000 from Binh Minh Co., not yet paid: Debit 156 and 1331, Credit 331 (payable) 5,500,000.',
  },
  creditLimit: {
    use: 'The most a customer may owe. A customer with no limit of its own gets this one; empty means no limit.',
    change:
      'Applies to invoices made after you save, for customers with no limit of their own. Customers with their own limit and invoices already made do not change.',
    example:
      'Limit 500,000,000: a customer owing 480,000,000 invoiced another 40,000,000 goes over; only a role that may override can issue it.',
  },
  paymentTerms: {
    use: 'The payment schedule filled in when an invoice is made: how much is due at once and the rest after how many days.',
    change:
      'Invoices made after you save start with the new template. Customers and suppliers with their own template and invoices already made do not change.',
    example:
      'The template “50% on order, 50% after 30 days”: an invoice of 10,000,000 has two instalments, 5,000,000 at once and 5,000,000 after 30 days.',
  },
  defaultIncomeAccount: {
    use: 'Holds sales and services income when an item or item group sets no income account of its own.',
    example:
      'Sell 10,000,000 plus tax 1,000,000: Credit 511 (income) 10,000,000, Credit 3331 1,000,000.',
  },
  defaultExpenseAccount: {
    use: 'Holds the cost of goods sold when an item or item group sets no cost account of its own.',
    example:
      'Ship goods that cost 6,000,000: Debit 632 (cost of goods) 6,000,000, Credit 156 (goods) 6,000,000.',
  },
  defaultDiscountAccount: {
    use: 'Holds the reduction given when a customer pays before the due date and gets a payment discount.',
    example:
      'Invoice 10,000,000, early payment earns 100,000 off: Debit 635 (discount) 100,000, Credit 131 100,000.',
  },
  writeOffAccount: {
    use: 'Holds the small difference when a customer is let off the last odd part of a debt (write-off).',
    example:
      'A customer pays 9,999,000 on an invoice of 10,000,000 and 1,000 is dropped: Debit 811 (write-off) 1,000, Credit 131 1,000.',
  },
  bankChargesAccount: {
    use: 'Holds the fee the bank takes when money is sent or received; filled in on the fee line of a payment.',
    example:
      'Pay a supplier 5,500,000 and the bank takes 22,000: Debit 6427 (bank fees) 22,000, Credit 112 22,000.',
  },
  defaultCashAccount: {
    use: 'The cash fund: filled in when the mode of payment is cash.',
    example:
      'A customer pays 3,000,000 in cash: Debit 111 (cash) 3,000,000, Credit 131 3,000,000.',
  },
  defaultBankAccount: {
    use: 'The bank deposit account: filled in when the mode of payment is a transfer.',
    example:
      'A customer transfers 11,000,000: Debit 112 (bank deposit) 11,000,000, Credit 131 11,000,000.',
  },
  roundOffAccount: {
    use: 'When total debit and total credit of an entry differ by a rounding cent, the odd amount goes to this account so the entry balances.',
    example:
      'Tax rounding leaves the credit side 2 short: 2 is booked to this account and the entry balances.',
  },
  roundOffCostCenter: {
    use: 'The cost centre that carries the rounding above, so reports by cost centre still agree.',
    change:
      'Only the rounding line of documents made after you save uses the new one. Posted documents stay.',
    example: 'The odd 2 of an invoice is counted under the cost centre “Main”.',
  },
  roundOffForOpening: {
    use: 'When opening balances are entered, total debit and total credit may not be equal yet; the difference goes to this account so the ledger balances from the start.',
    example:
      'Opening debit 100,000,000 and credit 99,990,000: the 10,000 difference goes to the opening round-off account.',
  },
  bookAdvancePaymentsInSeparatePartyAccount: {
    use: 'On: money a customer pays in advance, or you pay a supplier in advance, waits in its own account until it is matched to an invoice. Off: it is taken straight off receivable or payable.',
    change:
      'Only advances booked after you save follow the new way. Those already booked stay; turning it off and on again does not change entries already made.',
    example:
      'A customer leaves a deposit of 20,000,000 with no invoice yet: on, Debit 112, Credit the advances account 20,000,000; off, Credit 131 directly.',
  },
  defaultAdvanceReceivedAccount: {
    use: 'Holds money customers pay as deposit or in advance until it is matched to a sales invoice. Used only when advances are booked in their own account.',
    example:
      'An Phat pays 20,000,000 in advance: Debit 112 20,000,000, Credit the “advances received” account 20,000,000.',
  },
  defaultAdvancePaidAccount: {
    use: 'Holds money you pay suppliers in advance until it is matched to a purchase invoice. Used only when advances are booked in their own account.',
    example:
      'Pay Binh Minh 10,000,000 in advance: Debit the “advances paid” account 10,000,000, Credit 112 10,000,000.',
  },
  reconcileOnAdvancePaymentDate: {
    use: 'When an advance is matched to an invoice, the matching entry takes the date of the advance instead of the invoice date.',
    change:
      'Only matchings made after you save. Matchings already made keep their date.',
    example:
      'Advance on 05/10, invoice on 20/10: on, the matching is dated 05/10; off, it follows “When matching takes effect”.',
  },
  reconciliationTakesEffectOn: {
    use: 'The date of the entry when an advance is matched to an invoice: the advance date, the older of invoice and advance, or the day the matching is made.',
    change: 'Only matchings made after you save. Matchings already made stay.',
    example:
      'Advance 05/10, invoice 20/10, matching made 28/11: “oldest date” books 05/10, “matching date” books 28/11.',
  },
  checkSupplierInvoiceUniqueness: {
    use: 'Stops two purchase invoices with the same invoice number from one supplier, so one invoice is not booked twice.',
    change:
      'Only purchase invoices saved after you turn it on are checked. Duplicates already entered are not removed.',
    example:
      'Binh Minh already has invoice 0001234; entering another purchase invoice 0001234 from them is refused.',
  },
  unlinkPaymentOnCancellationOfInvoice: {
    use: 'When an invoice is cancelled, the payments matched to it are unlinked so they can be matched to another invoice.',
    change:
      'Only invoices cancelled after you save. Off, each payment must be unlinked by hand before cancelling.',
    example:
      'A customer paid 5,000,000 on invoice A. Cancel A: the 5,000,000 becomes unmatched money again.',
  },
  confirmBeforeResettingPostingDate: {
    use: 'Some documents change their posting date to today by themselves. On, the system asks first so the date is not changed by mistake.',
    change:
      'Takes effect the next time a document is edited; old documents do not change.',
    example:
      'An invoice made on 20/10, today 28/11: the system asks whether to change the posting date to 28/11.',
  },
  enableDiscountsAndMargin: {
    use: 'On, each item row of a document gets a discount and a margin field. Turn it off to keep forms short if you do not use them.',
    change:
      'Only changes the entry form from now on. Discounts already entered are kept.',
    example:
      'An item row of 2,000,000 with a 10% discount: the row amount is 1,800,000.',
  },
  enableDiscountAccounting: {
    use: 'On, a discount is not taken off the income of a sales invoice: the income keeps the full amount and the discount is debited to the discount account of the item row or of the invoice. A row or an invoice with no discount account keeps the old way.',
    change:
      'Only invoices approved from now on. Approved invoices keep their entries until their discount account is edited.',
    example:
      'An item row of 1,000,000 with 100,000 discount and a discount account: Cr income 1,000,000, Dr discount account 100,000 (instead of Cr income 900,000).',
  },
  previewMode: {
    use: 'On, saving a draft builds the entries as a trial and reports errors at once (a missing account, debit not equal to credit…), but nothing is posted.',
    change:
      'Only changes the check made on saving a draft. No entry is posted or edited.',
    example:
      'Saving a draft sales invoice with no income account: reported at once instead of when it is posted.',
  },
  taxSource: {
    use: 'When a document is made, the system can add tax lines by itself: from the tax template of each item, from one sales or purchase tax template for the whole document, or leave it to the person making the document.',
    change:
      'Only documents made after you save add tax from the new source. Documents already made keep their tax lines.',
    example:
      'Item A taxed 8%, item B 10%: “from the item’s template” gives each row its own tax; “from the sales template” puts one 10% tax on the whole document.',
  },
  roundRowWiseTax: {
    use: 'On, each row’s tax is rounded and then added; off, tax is added and the total is rounded.',
    change:
      'Only documents whose tax is calculated after you save. Posted documents stay.',
    example:
      'Two tax rows of 1,234.5 each: rounding each gives 1,235 + 1,235 = 2,470; adding first gives 2,469.',
  },
  bookTaxDiscountLoss: {
    use: 'When a customer pays early and gets a reduction, the reduction includes tax. On, it is split into discount and tax part instead of booking it all as discount.',
    change: 'Only entries posted after you save. Entries already posted stay.',
    example:
      'A reduction of 110,000 with 10,000 of tax: on, 100,000 is discount and 10,000 tax; off, 110,000 is discount.',
  },
  creditController: {
    use: 'People with this role may issue a sales invoice even when the customer is over the credit limit. Others are blocked.',
    change:
      'Takes effect the next time an invoice is made; invoices already made do not change.',
    example:
      'A customer over the limit of 500,000,000: the “Chief accountant” role can invoice, a salesperson cannot.',
  },
  enableOverdueBillingThreshold: {
    use: 'On, a customer with an overdue debt cannot be invoiced again, except by a role allowed to bypass.',
    change:
      'Takes effect the next time an invoice is made; invoices already made do not change.',
    example:
      'An Phat owes 8,000,000, 45 days overdue: a new sales invoice for them is blocked.',
  },
  roleAllowedToBypassOverdueBilling: {
    use: 'People with this role can still issue a sales invoice to a customer with an overdue debt, while the block is on.',
    change: 'Takes effect the next time an invoice is made.',
    example:
      'The “Director” role can invoice an overdue customer; other staff are blocked.',
  },
  showBalanceInCoa: {
    use: 'On, the chart of accounts gets a column with each account’s current balance, so you can check without opening a report.',
    change: 'Only changes how the chart is shown, not any figure.',
    example: 'The chart shows “111 Cash, 45,000,000” right on the row.',
  },
  mergeSimilarAccountHeads: {
    use: 'When posting, rows of the same account are merged into one, so the ledger is shorter. Applies to journal entries and payments only.',
    change: 'Only entries posted after you save. Posted entries stay.',
    example:
      'An entry with two rows of Debit 111 at 1,000,000 each: on, the ledger gets one row Debit 111 2,000,000.',
  },
  ignoreIsOpeningCheckForReporting: {
    use: 'For old data: reports ignore the “opening” flag of entries entered before and treat them as ordinary entries.',
    change: 'Only changes how reports read data; no entry is edited.',
    example:
      'The entry of the opening balance has the “opening” flag: on, reports still count it as an ordinary entry of the period.',
  },
  enableImmutableLedger: {
    use: 'Immutable ledger: cancelling a document does not delete its old entries but adds reversing entries on the cancel date, so every trace stays in the ledger.',
    change:
      'Immutable ledger: once on, cancelling a document keeps the old entries and adds reversing ones on the cancel date; turning it off again does not change entries already posted.',
    example:
      'Cancel on 28/11 an invoice dated 20/10: the ledger keeps the entry of 20/10 and adds a reversing entry on 28/11.',
  },
  roundingMethod: {
    use: 'The rule for rounding odd amounts in tax, discounts and document totals: to the nearest even number (the bank way) or commercial (a half goes up).',
    change:
      'Only documents calculated after you save. Posted documents keep their amounts.',
    example:
      'The number 2.5: the bank way gives 2, commercial gives 3; the number 3.5 gives 4 either way.',
  },
  defaultAgeingRange: {
    use: 'Splits debt by age in the receivables report: debt not over 30 days, 31 to 60 days… The limits are days, in increasing order.',
    change:
      'Only changes the columns of the ageing report from now on. No debt changes.',
    example:
      'Limits 30, 60, 90, 120: a debt 45 days overdue falls in the “31 to 60” column.',
  },
  generalLedgerRemarksLength: {
    use: 'How many characters of the remark show on each ledger row; a longer remark is cut when shown. 0 means no limit.',
    change:
      'Only changes how the ledger is shown; the remark is still saved in full.',
    example:
      'Set 50: a remark of 120 characters shows its first 50 in the ledger.',
  },
  receivablePayableRemarksLength: {
    use: 'How many characters of the remark show on each row of the receivable and payable ledger; a longer remark is cut when shown. 0 means no limit.',
    change:
      'Only changes how that ledger is shown; the remark is still saved in full.',
    example: 'Set 0: the ledger shows the whole remark, however long.',
  },
  ignoreAccountClosingBalance: {
    use: 'Balance reports normally read the closing balances of the latest period closing voucher and add what came after. When on, they read the whole general ledger.',
    change:
      'Only changes how reports read the data: slower on a large ledger, no entry or balance is edited.',
    example:
      'Closed to 31/12: when on, the trial balance works the opening out again from every entry before 01/01.',
  },
  enableAccountingDimensions: {
    use: 'Accounting dimensions (department, region...) are extra columns on vouchers. When on, voucher forms show the dimension and project cells.',
    change:
      'Only shows or hides the input cells; dimensions already on vouchers and in the ledger stay.',
    example:
      'On: a sales invoice gets an "Accounting dimensions" group to pick a department and a project.',
  },
  disableIncludeDimensions: {
    use: 'The general ledger starts without dimension and project columns.',
    change: "Only changes the report's default, not any figure.",
    example:
      'On: the ledger opens compact; the "Show dimension columns" switch in the filter turns them on.',
  },
  pcvJobTimeout: {
    use: 'Each day of the closing period is a background job. A job still running after this many seconds is taken to be dead and is taken again.',
    change:
      'Applies to later runs only. Too small and a slow day is run twice.',
    example:
      'Set 3600: a day running for over 1 hour is taken again by another process.',
  },
  autoReconcilePayments: {
    use: 'Payments and invoices are matched without anyone pressing the Reconcile button, on the documents that someone approved.',
    change:
      'Takes effect at the next check. A document already running keeps going; turning it off stops new starts.',
    example:
      'On: an approved reconciliation document for one customer starts by itself within the interval.',
  },
  autoReconciliationJobTrigger: {
    use: 'The system looks for approved reconciliation documents that are still waiting and starts them.',
    change: 'Applies from the next check.',
    example: 'Set 15: waiting documents start within 15 minutes of approval.',
  },
  reconciliationQueueSize: {
    use: 'At most this many waiting documents start at each check; the rest wait for the next one.',
    change:
      'Applies from the next check. A large number loads the server more.',
    example: 'Set 5: 12 waiting documents start over three checks.',
  },
  enablePartyMatching: {
    use: "The suggestions of a bank transaction put the vouchers of the same party first, so a payment from the bank's named customer is on top.",
    change: 'Applies to the next suggestion. Nothing already matched changes.',
    example:
      "On: a deposit from a customer named in the statement shows that customer's receipts first.",
  },
  enableFuzzyMatching: {
    use: 'The party the statement names is compared with the customers and suppliers by a similar name when no exact one is found.',
    change:
      'Applies to the next suggestion. More vouchers may be offered, so check the party.',
    example: "On: 'CTY ABC' in the statement can bring up 'Cong ty ABC'.",
  },
  automaticallyRunRulesOnUnreconciledTransactions: {
    use: 'Right after a statement is imported the rules run by themselves on its unmatched transactions.',
    change:
      'Applies to the next import. Turn it off to run the rules by hand with Chạy quy tắc.',
    example:
      "On: a statement line saying 'phi duy tri tai khoan' is matched to a bank charge without a click.",
  },
  subscriptionGracePeriod: {
    use: 'How many days a subscription invoice may be overdue before the subscription becomes unpaid.',
    change:
      'Takes effect at the next subscription scan. Existing statuses do not change at once.',
    example:
      'Set 3: an invoice due on the 10th keeps the subscription active until the end of the 13th.',
  },
  subscriptionCancelAfterGrace: {
    use: 'A subscription that stays unpaid past the grace period is cancelled instead of staying unpaid.',
    change:
      'Takes effect at the next scan. A cancelled subscription can be restarted.',
    example:
      'On: a subscription unpaid beyond 3 grace days is cancelled and makes no invoice next period.',
  },
  exceptionBudgetApproverRole: {
    use: 'People with this role can still approve a voucher that goes over a budget set to Stop; everyone else is blocked.',
    change: 'Applies at once to vouchers approved from now on. Approved vouchers do not change.',
    example: 'Choose Chief accountant: an office-cost budget set to Stop has 5,000,000 left, and a 6,000,000 invoice can still be approved by the chief accountant, with a warning.',
  },
  defaultDeferredRevenueAccount: {
    use: 'The liability account that holds money taken before the service is given, until it is released to revenue. A sales invoice row with deferral on takes it when its item and group name no account.',
    example: 'A 12-month service sold for 36,000,000: Cr 3387 (deferred revenue) 36,000,000; each month Dr 3387, Cr 511 for 3,000,000.',
  },
  defaultDeferredExpenseAccount: {
    use: 'The asset account that holds money paid before the service is used, until it is released to expense. A purchase invoice row with deferral on takes it when its item and group name no account.',
    example: 'A 12-month insurance bought for 12,000,000: Dr 242 (prepaid expense) 12,000,000; each month Dr 642, Cr 242 for 1,000,000.',
  },
  accumulatedDepreciationAccount: {
    use: 'The company\'s accumulated depreciation account (214). An asset category that names none uses this one.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'November depreciation of a cutter, 1,000,000: Cr 214 1,000,000.',
  },
  depreciationExpenseAccount: {
    use: 'The company\'s depreciation expense account (6274, 6414, 642), used when the asset category names none.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'Depreciation of 1,000,000 on a workshop machine: Dr 6274 1,000,000.',
  },
  depreciationCostCenter: {
    use: 'The cost centre that bears the depreciation when the asset card names none.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'A card with no cost centre: its depreciation goes to this centre.',
  },
  capitalWorkInProgressAccount: {
    use: 'The capital work in progress account (241), holding the cost of an asset not yet in use.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'A machine of 60,000,000 not yet fitted: Dr 241 60,000,000; once fitted it moves to 211.',
  },
  assetReceivedButNotBilled: {
    use: 'Holds the value of an asset received before its purchase bill.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'The machine arrives first and the bill later: its value sits in this account until the bill.',
  },
  disposalGainAccount: {
    use: 'The other-income account (711) taking the proceeds of selling or disposing of an asset. ERPNext has one disposal gain/loss account; Circular 99 asks for 711 and 811 apart.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'A machine with 10,000,000 left sold for 12,000,000: Cr 711 12,000,000.',
  },
  disposalLossAccount: {
    use: 'The other-expense account (811) taking the remaining value of an asset when it is sold or disposed of.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'A machine with 10,000,000 left sold for 12,000,000: Dr 811 10,000,000.',
  },
  bookAssetDepreciationEntryAutomatically: {
    use: 'On: at the end of each month the system books the depreciation due on every asset card. Off: the accountant books each period from the schedule.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'On: on 1 December the system books November\'s depreciation of every card.',
  },
  calculateDeprUsingTotalDays: {
    use: 'On: each period takes its share by the real days of the period. Off: the periods are equal.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'An asset of 36,000,000 over 36 months: off, 1,000,000 each month; on, a 31-day month takes more than a 30-day month.',
  },
  roleToNotifyOnDepreciationFailure: {
    use: 'The role told when the automatic depreciation fails on an asset card.',
    change: 'Applies to asset cards made from now on. Existing cards do not change.',
    example: 'Choose Chief accountant: they are told when card TS-2026-00005 cannot book its depreciation.',
  },
  automaticallyProcessDeferredAccountingEntry: {
    use: 'On: at the end of each month the system makes a “Process deferral” document for the month just ended and books the periods that are due. Off: periods are booked only when an accountant makes that document or presses “Run now”.',
    change: 'Applies from the next sweep. Periods already booked do not change.',
    example: 'On: on 1 December the system books November for every invoice that still has an open period.',
  },
  bookDeferredEntriesBasedOn: {
    use: 'How a row of an invoice is split over the months of its service: by the service days that fall in each month, or equally by months.',
    change: 'Applies to periods booked from now on. Booked periods do not change.',
    example: '36,000,000 from 1 Jan to 31 Dec: by days January takes 3,057,534 (31 of 365 days); by months each month takes 3,000,000.',
  },
  bookDeferredEntriesViaJournalEntry: {
    use: 'On: each period becomes a journal entry listed with the others. Off: it goes straight to the ledger, linked to the invoice.',
    change: 'Applies to periods booked from now on. Booked periods keep their way.',
    example: 'On: January of an invoice is a journal entry Dr 3387, Cr 511 that an accountant can open.',
  },
  submitJournalEntries: {
    use: 'Only there while “Book through a journal entry” is on. On: the journal entries are approved at once. Off: they stay drafts for an accountant to review and approve.',
    change: 'Applies to entries made from now on. Entries already made do not change.',
    example: 'Off: the January entry stays a draft and the revenue is not in reports until it is approved.',
  },
  subscriptionProrate: {
    use: 'When a subscription changes plan mid-period, the new plan is charged for the rest of the period, not the whole one.',
    change:
      'Takes effect at the next plan change. Invoices already made do not change.',
    example:
      'On: changing plan with half the period left bills half the new plan price.',
  },
  transferMatchDays: {
    use: 'A transfer is the same amount leaving one bank account and arriving at another. The other side is looked for within this many days.',
    change:
      'Applies to the next lookup. A larger number can offer a wrong pair.',
    example:
      'Set 3: a transfer out on the 1st finds the matching deposit up to the 4th.',
  },
  repostAllowedTypes: {
    use: 'The document types a repost may name. A type that is not listed cannot be reposted, and its dimensions cannot be changed after approval.',
    change:
      'Applies from the next save or approval. A repost already approved is not changed.',
    example:
      'Choose Sales Invoice and Journal Entry: a repost can name only those two types.',
  },
};
