import {
  Building2,
  Calculator,
  CalendarClock,
  Factory,
  Coins,
  CreditCard,
  FileText,
  GitCompareArrows,
  HandCoins,
  Landmark,
  Hourglass,
  LineChart,
  Percent,
  Phone,
  PiggyBank,
  Ship,
  Repeat,
  ShieldAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { Tone } from '#components/tone';

/**
 * The groups and rows of the two form tabs of System settings › Kế toán (docs/design/accounting-ui.md, "Tab Công ty",
 * "Tab Thiết lập"). One list feeds the page, the index of groups, the settings search and the tests, so a row that is on
 * the page is in the search and the other way round. The id of a row is the field's name; the tax choice, which stands
 * for two flags, has the id `taxSource`.
 */
export interface FieldGroup {
  readonly id: string;
  readonly tone: Tone;
  readonly icon: LucideIcon;
  readonly rows: readonly string[];
}

export const COMPANY_GROUPS: readonly FieldGroup[] = [
  {
    id: 'general',
    tone: 'blue',
    icon: Building2,
    rows: [
      'companyName',
      'taxId',
      'country',
      'defaultCurrency',
      'reportingCurrency',
      'dateOfEstablishment',
      'costCenter',
      'companyDescription',
      'companyLogo',
      'defaultLetterHead',
      'defaultLetterHeadReport',
    ],
  },
  // company.json "Company Info" and "Registration Info".
  {
    id: 'contact',
    tone: 'cyan',
    icon: Phone,
    rows: ['phoneNo', 'email', 'website', 'registrationDetails'],
  },
  {
    id: 'credit',
    tone: 'orange',
    icon: CreditCard,
    rows: [
      'defaultReceivableAccount',
      'defaultPayableAccount',
      'creditLimit',
      'paymentTerms',
      'defaultSellingTerms',
      'defaultBuyingTerms',
    ],
  },
  {
    id: 'income',
    tone: 'green',
    icon: LineChart,
    rows: [
      'defaultIncomeAccount',
      'defaultExpenseAccount',
      'defaultDiscountAccount',
      'writeOffAccount',
      'bankChargesAccount',
    ],
  },
  {
    id: 'money',
    tone: 'cyan',
    icon: Wallet,
    rows: ['defaultCashAccount', 'defaultBankAccount'],
  },
  {
    id: 'rounding',
    tone: 'slate',
    icon: Calculator,
    rows: ['roundOffAccount', 'roundOffCostCenter', 'roundOffForOpening'],
  },
  {
    id: 'advance',
    tone: 'violet',
    icon: Hourglass,
    rows: [
      'bookAdvancePaymentsInSeparatePartyAccount',
      'defaultAdvanceReceivedAccount',
      'defaultAdvancePaidAccount',
      'reconcileOnAdvancePaymentDate',
      'reconciliationTakesEffectOn',
    ],
  },
  // B17 (company.json "Exchange Gain / Loss" and "Exchange Rate Revaluation Settings"; gd3-ngoai-te.md, 4).
  {
    id: 'foreign',
    tone: 'teal',
    icon: Coins,
    rows: [
      'exchangeGainAccount',
      'exchangeLossAccount',
      'unrealizedExchangeGainLossAccount',
      'defaultFinanceBook',
      'autoExchangeRateRevaluation',
      'autoErrFrequency',
      'submitErrJv',
    ],
  },
  // Imported goods (nhap-khau.md): where the taxes of the customs stage post.
  {
    id: 'importTax',
    tone: 'orange',
    icon: Ship,
    rows: [
      'importDutyAccount',
      'importExciseAccount',
      'importEnvironmentTaxAccount',
      'importVatAccount',
      'importVatDeductibleAccount',
      'importVatAssetAccount',
    ],
  },
  // B18 (company.json "Budget Detail"): who may go over a budget set to Stop.
  {
    id: 'budget',
    tone: 'amber',
    icon: PiggyBank,
    rows: ['exceptionBudgetApproverRole'],
  },
  // B19 (company.json "Deferred Accounting"): the holding accounts a deferred row takes when its item and group name none.
  {
    id: 'deferred',
    tone: 'magenta',
    icon: CalendarClock,
    rows: ['defaultDeferredRevenueAccount', 'defaultDeferredExpenseAccount'],
  },
  // B20-1 (company.json "Fixed Asset Depreciation Settings" and "Asset Accounts"; the one disposal account is 711 and 811 here).
  {
    id: 'assets',
    tone: 'lime',
    icon: Factory,
    rows: [
      'accumulatedDepreciationAccount',
      'depreciationExpenseAccount',
      'depreciationCostCenter',
      'capitalWorkInProgressAccount',
      'assetReceivedButNotBilled',
      'disposalGainAccount',
      'disposalLossAccount',
    ],
  },
];

export const SETTINGS_GROUPS: readonly FieldGroup[] = [
  {
    id: 'invoicing',
    tone: 'blue',
    icon: FileText,
    rows: [
      'checkSupplierInvoiceUniqueness',
      'unlinkPaymentOnCancellationOfInvoice',
      'confirmBeforeResettingPostingDate',
      'enableDiscountsAndMargin',
      'enableDiscountAccounting',
      'previewMode',
    ],
  },
  {
    id: 'taxes',
    tone: 'rose',
    icon: Percent,
    rows: ['taxSource', 'roundRowWiseTax', 'bookTaxDiscountLoss'],
  },
  {
    id: 'credit',
    tone: 'amber',
    icon: ShieldAlert,
    rows: [
      'creditController',
      'enableOverdueBillingThreshold',
      'roleAllowedToBypassOverdueBilling',
    ],
  },
  // add-e3 (accounts_settings.json "Payment Options" and "Payment Request"): what "Payment request" on an invoice does.
  {
    id: 'paymentRequest',
    tone: 'teal',
    icon: HandCoins,
    rows: ['fetchPaymentScheduleInPaymentRequest', 'createPrInDraftStatus'],
  },
  {
    id: 'reports',
    tone: 'violet',
    icon: Coins,
    rows: [
      'showBalanceInCoa',
      'mergeSimilarAccountHeads',
      'ignoreIsOpeningCheckForReporting',
      'enableImmutableLedger',
      'deleteLinkedLedgerEntries',
      'ignoreAccountClosingBalance',
      'enableAccountingDimensions',
      'disableIncludeDimensions',
      'pcvJobTimeout',
      'normalOperatingCycleMonths',
      'repostAllowedTypes',
      'defaultAgeingRange',
      'generalLedgerRemarksLength',
      'receivablePayableRemarksLength',
    ],
  },
  {
    id: 'reconcile',
    tone: 'cyan',
    icon: GitCompareArrows,
    rows: [
      'autoReconcilePayments',
      'autoReconciliationJobTrigger',
      'reconciliationQueueSize',
    ],
  },
  {
    id: 'bank',
    tone: 'blue',
    icon: Landmark,
    rows: [
      'enablePartyMatching',
      'enableFuzzyMatching',
      'automaticallyRunRulesOnUnreconciledTransactions',
      'transferMatchDays',
    ],
  },
  {
    id: 'subscription',
    tone: 'violet',
    icon: Repeat,
    rows: [
      'subscriptionGracePeriod',
      'subscriptionCancelAfterGrace',
      'subscriptionProrate',
    ],
  },
  // B17 (accounts_settings.json "Foreign Currency" fields; gd3-ngoai-te.md, 4).
  {
    id: 'currency',
    tone: 'teal',
    icon: Coins,
    rows: [
      'allowStale',
      'staleDays',
      'exchangeGainLossPostingDate',
      'allowMultiCurrencyInvoicesAgainstSinglePartyAccount',
    ],
  },
  // B19 (accounts_settings.json "Deferred Accounting Settings"): `submitJournalEntries` shows under its parent switch only.
  {
    id: 'deferred',
    tone: 'magenta',
    icon: CalendarClock,
    rows: [
      'automaticallyProcessDeferredAccountingEntry',
      'bookDeferredEntriesBasedOn',
      'bookDeferredEntriesViaJournalEntry',
      'submitJournalEntries',
    ],
  },
  // B20-1 (accounts_settings.json "Asset Settings"): the depreciation job's switches and the role told when it fails.
  {
    id: 'assets',
    tone: 'lime',
    icon: Factory,
    rows: [
      'bookAssetDepreciationEntryAutomatically',
      'calculateDeprUsingTotalDays',
      'roleToNotifyOnDepreciationFailure',
    ],
  },
];

/** The rows that name an account, a cost centre or a payment terms template, by the catalog they pick from. */
export const LINK_KINDS: Readonly<
  Record<string, 'account' | 'costCenter' | 'paymentTermsTemplate'>
> = {
  costCenter: 'costCenter',
  roundOffCostCenter: 'costCenter',
  paymentTerms: 'paymentTermsTemplate',
  defaultReceivableAccount: 'account',
  defaultPayableAccount: 'account',
  defaultIncomeAccount: 'account',
  defaultExpenseAccount: 'account',
  defaultDiscountAccount: 'account',
  writeOffAccount: 'account',
  bankChargesAccount: 'account',
  defaultCashAccount: 'account',
  defaultBankAccount: 'account',
  roundOffAccount: 'account',
  roundOffForOpening: 'account',
  defaultAdvanceReceivedAccount: 'account',
  defaultAdvancePaidAccount: 'account',
  exchangeGainAccount: 'account',
  exchangeLossAccount: 'account',
  unrealizedExchangeGainLossAccount: 'account',
  defaultDeferredRevenueAccount: 'account',
  defaultDeferredExpenseAccount: 'account',
  importDutyAccount: 'account',
  importExciseAccount: 'account',
  importEnvironmentTaxAccount: 'account',
  importVatAccount: 'account',
  importVatDeductibleAccount: 'account',
  importVatAssetAccount: 'account',
  accumulatedDepreciationAccount: 'account',
  depreciationExpenseAccount: 'account',
  capitalWorkInProgressAccount: 'account',
  assetReceivedButNotBilled: 'account',
  disposalGainAccount: 'account',
  disposalLossAccount: 'account',
  depreciationCostCenter: 'costCenter',
};

/** The ledger accounts a company field takes; the others take any ledger account. */
export const ACCOUNT_ROWS = Object.keys(LINK_KINDS).filter(
  (name) => LINK_KINDS[name] === 'account',
);
