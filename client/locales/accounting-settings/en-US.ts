/** English words of the rebuilt Company and Settings tabs of System settings › Accounting; see `vi-VN.ts`. */

export const company = {
  groups: {
    general: {
      title: 'General',
      short: 'General',
      description: 'The name, tax ID and address printed on documents.',
    },
    contact: {
      title: 'Contact printed in the header',
      short: 'Contact',
      description: 'How to reach the company, printed with its address.',
    },
    print: {
      title: 'Printing',
      short: 'Printing',
      description: 'The logo and letter heads used when printing.',
    },
    credit: {
      title: 'Receivables and payables',
      short: 'Receivables',
      description:
        'The accounts for what customers owe and what is owed to suppliers.',
    },
    income: {
      title: 'Income and expense',
      short: 'Income and expense',
      description:
        'Used when the item and its group name no account of their own.',
    },
    money: {
      title: 'Money',
      short: 'Money',
      description: 'The accounts filled in on receipts and payments.',
    },
    rounding: {
      title: 'Rounding',
      short: 'Rounding',
      description: 'Where the small differences from rounding go.',
    },
    foreign: {
      title: 'Foreign currency',
      short: 'Foreign currency',
      description: 'Where gains and losses go when exchange rates change.',
    },
    importTax: {
      title: 'Taxes on imported goods',
      short: 'Import taxes',
      description:
        'The accounts for the taxes on a purchase invoice of imported goods.',
    },
    deferred: {
      title: 'Deferred over periods',
      short: 'Deferred',
      description:
        'Used when the item and its group name no holding account of their own.',
    },
    assets: {
      title: 'Fixed assets',
      short: 'Fixed assets',
      description:
        'The accounts used to buy, depreciate and dispose of assets.',
    },
  },
  labels: {
    companyLogo: 'Logo',
    address: 'Address',
    importDutyAccount: 'Import duty account',
    importExciseAccount: 'Excise tax account',
    importEnvironmentTaxAccount: 'Environment tax account',
    importVatAccount: 'Import VAT payable account',
    importVatDeductibleAccount: 'Deductible VAT account',
    importVatAssetAccount: 'Deductible VAT account for fixed assets',
    defaultDeferredRevenueAccount: 'Deferred revenue account',
    defaultDeferredExpenseAccount: 'Deferred expense account',
    accumulatedDepreciationAccount: 'Accumulated depreciation account',
    depreciationExpenseAccount: 'Depreciation expense account',
    depreciationCostCenter: 'Depreciation cost centre',
    capitalWorkInProgressAccount: 'Capital work in progress account',
    assetReceivedButNotBilled: 'Asset received but not billed account',
    disposalGainAccount: 'Disposal income account',
    disposalLossAccount: 'Disposal expense account',
    exceptionBudgetApproverRole: 'Exception budget approver role',
    exchangeGainAccount: 'Exchange gain account',
    exchangeLossAccount: 'Exchange loss account',
    unrealizedExchangeGainLossAccount: 'Unrealized exchange gain/loss account',
    defaultFinanceBook: 'Default finance book',
    autoExchangeRateRevaluation:
      'Create exchange rate revaluations automatically',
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
  },
  hints: {
    companyName: 'Printed on every document.',
    taxId: 'Printed on invoices and tax reports.',
    address: 'Printed under the company name at the top of a print.',
    country: 'The country the company is registered in.',
    defaultCurrency:
      'The currency of the books. Documents in another currency are converted to it.',
    phoneNo: 'Phone number shown on prints.',
    email: 'Email shown on prints.',
    website: 'Website shown on prints.',
    companyLogo:
      'PNG, JPG or GIF, transparent background, 300 KB at most',
    brandColor:
      'The accent colour of the application (buttons, selection outlines, tags) for this company. Shades and contrast are worked out for you.',
    defaultLetterHead: 'New invoices take this letter head.',
    defaultLetterHeadReport: 'Printed reports carry this letter head.',
    defaultReceivableAccount:
      'A sales invoice records what the customer owes here.',
    defaultPayableAccount:
      'A purchase invoice records what is owed to the supplier here.',
    defaultIncomeAccount: 'A sales invoice records income here.',
    defaultExpenseAccount:
      'Item lines of a purchase invoice record their expense here.',
    defaultDiscountAccount: 'The reduction given for early payment goes here.',
    writeOffAccount:
      'Small amounts still missing when money is received or paid. For a bad debt, book a provision, then remove it with a journal entry.',
    bankChargesAccount: 'Bank fees taken from a transfer go here.',
    costCenter: 'A document with no cost center counts against this one.',
    defaultCashAccount: 'Cash receipts and payments start with this account.',
    defaultBankAccount: 'Bank receipts and payments start with this account.',
    roundOffAccount: 'The few units by which debit and credit differ go here.',
    roundOffCostCenter: 'The cost center that bears the rounding difference.',
    roundOffForOpening: 'Rounding differences from opening balances go here.',
    exchangeGainAccount:
      'Gains from a change in exchange rate on receipts and payments go here.',
    exchangeLossAccount:
      'Losses from a change in exchange rate on receipts and payments go here.',
    unrealizedExchangeGainLossAccount:
      'The difference found when foreign balances are revalued at period end goes here.',
    importDutyAccount:
      'A purchase invoice of imported goods records import duty payable here.',
    importExciseAccount:
      'A purchase invoice of imported goods records excise tax payable here.',
    importEnvironmentTaxAccount:
      'A purchase invoice of imported goods records environmental tax payable here.',
    importVatAccount:
      'A purchase invoice of imported goods records import VAT payable here.',
    importVatDeductibleAccount: 'Deductible VAT on imported goods goes here.',
    importVatAssetAccount:
      'Used instead of the row above when the imported goods are fixed assets.',
    defaultDeferredRevenueAccount:
      'Money received ahead for a service stays here and moves into income over time.',
    defaultDeferredExpenseAccount:
      'Money paid ahead for a service stays here and moves into expense over time.',
    accumulatedDepreciationAccount:
      'Depreciation adds up here when the asset category names no account.',
    depreciationExpenseAccount:
      'Monthly depreciation expense goes here when the asset category names no account.',
    depreciationCostCenter:
      'The cost center that bears depreciation when the asset names none.',
    capitalWorkInProgressAccount:
      'Construction and installation cost stays here until the asset is put to use.',
    assetReceivedButNotBilled: 'Used when an asset arrived before its invoice.',
    disposalGainAccount:
      'What an asset is sold or disposed of for is recorded as income here.',
    disposalLossAccount:
      'The remaining value of an asset sold or disposed of is recorded as expense here.',
    creditLimit:
      'Used when the customer has no limit of their own. Empty means no limit.',
    paymentTerms: 'The payment schedule invoices start with.',
    exceptionBudgetApproverRole:
      'People with this role can still approve a document that goes over a budget set to "Stop"; they only get a warning.',
    reconciliationTakesEffectOn:
      'The date of the entry when money is matched to an invoice.',
    autoExchangeRateRevaluation:
      'At the end of each period the system revalues foreign balances by itself.',
    autoErrFrequency: 'How often it runs: daily, weekly or monthly.',
    submitErrJv: 'The journal of an automatic revaluation is approved at once.',
    defaultFinanceBook: 'Reports take this book when the viewer picks none.',
    defaultSellingTerms: 'New sales invoices take these terms.',
    defaultBuyingTerms: 'New purchase invoices take these terms.',
  },
  placeholders: {
    taxId: 'For example 0109876543',
    address: 'House number, street, ward, province or city',
    phoneNo: 'For example 024 3888 6688',
    email: 'For example accounts@company.com',
    website: 'For example company.com',
  },
  currencyName: 'Vietnamese dong',
  logoTooBig: 'The image is too big: 300 KB at most.',
  logoSet: 'A logo is set',
  logoChange: 'Replace image',
  logoPick: 'Upload logo',
  logoRemove: 'Remove',
  brandSuggest: 'Suggested from the logo',
  brandNone:
    'The logo has no standout colour. Type a colour code, or leave it empty for the default.',
  brandCode: 'Colour code',
  brandInvalid: 'A colour code is # and 6 characters, like #6d28d9.',
  brandAdjusted:
    'This colour was too light, so it was darkened to {{to}} to keep white text on buttons readable (contrast {{ratio}} to 1; the minimum is 4.5).',
  brandButton: 'Primary button',
  brandChip: 'Tag',
  brandReset: 'Use the default colour',
  brandUnset: 'Not set: the Superb default colour is used.',
  brandPreview: 'Preview',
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
};

/** Kế toán, Tài khoản mặc định (docs/design/thiet-lap-cong-ty.md, 2). */
export const defaultAccounts = {
  tab: 'Default accounts',
  footerIndex: '{{count}} fields. Posted documents stay as they are.',
};

export const settings = {
  groupDescriptions: {
    budget: 'Who may approve a document that goes over budget.',
    reports:
      'The default finance book, how the ledger is written and how reports read.',
    currency:
      'Old exchange rates, gains and losses, and period-end revaluation.',
    reconcile:
      'The date of a reconciliation and automatic reconciliation in the background.',
    credit: 'Credit limit, payment terms and who may go over the limit.',
    paymentRequest:
      'What happens when a payment request is made from an invoice.',
    deferred:
      'How revenue and expense paid in advance are booked into their periods.',
    assets:
      'How the monthly depreciation job runs and who is told when it fails.',
    subscription:
      'When a subscription counts as unpaid and how a mid-period plan change is charged.',
    bank: 'Match bank transactions with ledger vouchers: party matching, rules and transfers.',
    invoicing:
      'Checks when an invoice is made or cancelled and when it is posted.',
    taxes: 'How tax is added to documents and how it is rounded.',
  },
  groupShort: {
    budget: 'Budget',
    reconcile: 'Reconciliation',
    paymentRequest: 'Payment requests',
    deferred: 'Deferral',
    assets: 'Fixed assets',
    currency: 'Foreign currency',
    subscription: 'Subscriptions',
    bank: 'Bank reconciliation',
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
  revealOverdue:
    'Shown because “Block sales invoices for overdue customers” is on.',
  ageing: {
    label: 'Default ageing ranges',
    hint: 'Day limits that split the age groups, used in the ageing reports.',
    mark: 'Limit {{n}}',
    add: '+ Limit',
    remove: 'Remove limit {{n}}',
    first: '0 to {{to}}',
    between: '{{from}} to {{to}}',
    over: 'over {{from}} days',
    invalid:
      'The limits are whole numbers of days, such as 30, 60, 90, 120. Limit {{n}} is not a whole number.',
    empty: 'Enter at least one limit.',
  },
  deferredBasis: {
    days: {
      label: 'Days',
      description:
        'Each month takes the share of the service days that fall in it.',
    },
    months: {
      label: 'Months',
      description:
        'Each month takes an equal share by the months of the service.',
    },
  },
  postingDate: {
    invoice: {
      label: 'Invoice date',
      description: 'The gain or loss journal takes the invoice date.',
    },
    payment: {
      label: 'Payment date',
      description: 'The gain or loss journal takes the payment date.',
    },
    reconciliationDate: {
      label: 'Reconciliation date',
      description: 'The gain or loss journal takes the reconciliation date.',
    },
  },
  revealStale: 'Shown because "Allow stale exchange rates" is off.',
  revealSubmitJournal: 'Shown because “Book through a journal entry” is on.',
  remarksUnit: 'characters',
  secondsUnit: 'seconds',
  minutesUnit: 'minutes',
  queueUnit: 'documents',
  daysUnit: 'days',
  monthsUnit: 'months',
  immutable: {
    title: 'Turn on the immutable ledger?',
    body: 'From now on cancelling a document keeps its old entries and adds reversing entries on the cancel date. Turning it off later does not change the entries already written, but the ledger then no longer keeps every trace for documents cancelled afterwards.',
    keep: 'Not now',
    ok: 'Turn on',
  },
  labels: {
    fetchPaymentScheduleInPaymentRequest:
      'Fetch payment schedule in payment request',
    createPrInDraftStatus: 'Create payment requests in Draft status',
    allowStale: 'Allow stale exchange rates',
    staleDays: 'Stale days',
    exchangeGainLossPostingDate: 'Posting date of exchange gain or loss',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'Allow multi-currency invoices against a single party account',
    subscriptionGracePeriod: 'Grace days after the due date',
    subscriptionCancelAfterGrace:
      'Cancel a subscription after the grace period',
    automaticallyProcessDeferredAccountingEntry:
      'Book due periods on their own',
    bookDeferredEntriesBasedOn: 'Split the amount by',
    bookDeferredEntriesViaJournalEntry: 'Book through a journal entry',
    submitJournalEntries: 'Approve deferral journal entries',
    bookAssetDepreciationEntryAutomatically:
      'Book depreciation automatically each month',
    calculateDeprUsingTotalDays: 'Calculate depreciation by total days',
    roleToNotifyOnDepreciationFailure: 'Role told when depreciation fails',
    subscriptionProrate: 'Prorate when the plan changes',
    previewMode: 'Check the entries when saving a draft',
  },
  rowHints: {
    fetchPaymentScheduleInPaymentRequest:
      'When an invoice still has payment schedule rows nobody has asked for, "Payment request" first asks which rows to request.',
    createPrInDraftStatus:
      'A payment request made from an invoice is saved as a draft at once. Off, its form opens unsaved.',
    allowStale:
      'When on, a voucher takes the latest saved rate on or before its date, however old.',
    staleDays:
      'A rate older than this many days is ignored. The external rate source, if on, is asked again.',
    exchangeGainLossPostingDate: 'Applies to normal payments only.',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'Allows an invoice in a foreign currency against a party account in the company currency.',
    subscriptionGracePeriod:
      'A subscription becomes unpaid when its invoice is overdue by more than this many days, 0 to 365.',
    subscriptionCancelAfterGrace:
      'When on, an unpaid subscription past the grace period is cancelled instead of staying unpaid.',
    automaticallyProcessDeferredAccountingEntry:
      'On: at the end of each month the system books the month just ended. Off: an accountant makes a “Process deferral” document.',
    bookDeferredEntriesBasedOn:
      'How the amount of an invoice is split over the months of its service.',
    bookDeferredEntriesViaJournalEntry:
      'On: each period is a journal entry. Off: it goes straight to the ledger under the invoice.',
    submitJournalEntries:
      'On: the deferral journal entries are approved at once. Off: they stay drafts for review.',
    bookAssetDepreciationEntryAutomatically:
      'On: at the end of each month the system books the depreciation of every asset card. Off: the accountant books it by hand.',
    calculateDeprUsingTotalDays:
      'On: each period takes its share by the real days of the period. Off: the months are equal.',
    roleToNotifyOnDepreciationFailure:
      'People holding this role are told when the automatic depreciation fails.',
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
      'Day limits that split the age groups, used in the ageing reports.',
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
    normalOperatingCycleMonths:
      'The number of months that decides short-term and long-term on the balance sheet when the business cycle is longer than 12 months; 12 keeps the one-year limit.',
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
    deleteLinkedLedgerEntries:
      'Deleting a cancelled document also deletes its general ledger, payment ledger and advance entries. Off, the cancelled entries stay. Not possible while the ledger is immutable.',
  },
};

export const refusals = {
  ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID:
    'This template was switched off or deleted in the Payment terms templates catalog, so it cannot be saved. Choose another or clear it.',
};

export const search = {
  keywords: {
    address: 'address, office, contact',
    defaultSellingTerms: 'selling terms, sales conditions',
    defaultBuyingTerms: 'buying terms, purchase conditions',
    country: 'country, nation',
    phoneNo: 'phone, contact',
    email: 'email, contact',
    website: 'website, web, contact',
    companyLogo: 'logo, image',
    brandColor: 'brand colour, accent, theme',
    fetchPaymentScheduleInPaymentRequest:
      'payment request, payment schedule, instalment, terms',
    createPrInDraftStatus: 'payment request, draft, save',
    exchangeGainAccount: 'exchange, gain, 515, foreign currency',
    exchangeLossAccount: 'exchange, loss, 635, foreign currency',
    unrealizedExchangeGainLossAccount: 'exchange, revaluation, unrealized, 413',
    defaultFinanceBook: 'finance book, default book',
    autoExchangeRateRevaluation: 'exchange, revaluation, automatic, period end',
    autoErrFrequency: 'exchange, revaluation, frequency',
    submitErrJv: 'exchange, revaluation, approve',
    allowStale: 'exchange rate, stale, foreign currency',
    staleDays: 'exchange rate, stale, days',
    exchangeGainLossPostingDate: 'exchange rate, gain, loss, posting date',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount:
      'foreign currency, party account, receivable',
    subscriptionGracePeriod: 'subscription, grace, unpaid, overdue, days',
    subscriptionCancelAfterGrace: 'subscription, auto cancel, grace, unpaid',
    automaticallyProcessDeferredAccountingEntry:
      'deferral, deferred revenue, prepaid expense, automatic',
    bookDeferredEntriesBasedOn: 'deferral, days, months, split',
    bookDeferredEntriesViaJournalEntry: 'deferral, journal entry',
    submitJournalEntries: 'deferral, journal entry, approve',
    bookAssetDepreciationEntryAutomatically:
      'depreciation, automatic, monthly, asset',
    calculateDeprUsingTotalDays: 'depreciation, days, total days, by day',
    roleToNotifyOnDepreciationFailure: 'depreciation, failure, notify, role',
    defaultDeferredRevenueAccount: 'deferral, deferred revenue, 3387',
    defaultDeferredExpenseAccount: 'deferral, prepaid expense, 242, 142',
    accumulatedDepreciationAccount:
      'depreciation, accumulated depreciation, 214, fixed asset',
    depreciationExpenseAccount:
      'depreciation, depreciation expense, 6274, 6414, 642',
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
    reconciliationTakesEffectOn: 'reconcile, match, effective date',
    taxSource: 'tax, VAT, tax template',
    roundRowWiseTax: 'rounding, tax, VAT',
    bookTaxDiscountLoss: 'tax, discount, early payment',
    creditController: 'debt, credit limit, override',
    enableOverdueBillingThreshold: 'debt, overdue, block sales',
    roleAllowedToBypassOverdueBilling: 'debt, overdue, block sales',
    enableImmutableLedger: 'immutable ledger, reversal, cancel',
    deleteLinkedLedgerEntries: 'delete, cancelled, ledger entries',
    ignoreAccountClosingBalance:
      'closing, closing balance, report, trial balance',
    enableAccountingDimensions:
      'accounting dimensions, department, project, voucher',
    disableIncludeDimensions: 'accounting dimensions, ledger, columns',
    pcvJobTimeout: 'closing, background job, timeout, seconds',
    normalOperatingCycleMonths:
      'normal operating cycle, short term, long term, balance sheet, months',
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
    accountingDefaultAccounts: 'Default accounts',
    generalSellingSettings: 'Selling settings',
    generalBuyingSettings: 'Buying settings',
    accountingCompany: 'Company',
    accountingAccountsSettings: 'Posting rules',
    accountingChartLoader: 'Load a chart of accounts',
    accountingClosing: 'Closing',
  },
  groups: {
    terms: 'Terms',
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
