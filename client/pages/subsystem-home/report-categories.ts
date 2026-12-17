/** What "Tất cả báo cáo" lists, by kind: the route names, written without their `accounting` prefix. */
const CATEGORIES: readonly (readonly [string, string])[] = [
  [
    'financial',
    'Tt99B01 Tt99B02 Tt99B03 Tt99B01Klt Tt99B02Klt Tt99B03Klt Tt133B01a Tt133B01b Tt133B01Klt Tt133B01Sn Tt133B02 Tt133B02Sn Tt133B03 Tt133F01 FinancialNotes',
  ],
  ['interim', 'Tt99B01a Tt99B02a Tt99B03a Tt99B01b Tt99B02b Tt99B03b'],
  ['books', 'DayBook GeneralLedger TrialBalance AuditBooks'],
  [
    'parties',
    'AgingReceivable AgingPayable PartyLedger PartySummary ForeignPartyBook ForeignPaymentBook',
  ],
  ['assets', 'AssetRegister AssetDepreciationLedger AssetBalances'],
  [
    'taxBudgetBank',
    'VatReturn TaxStatement BudgetVariance BankReconciliationStatement',
  ],
  [
    'management',
    'BalanceSheet ProfitAndLoss CashFlow Ratios GrossNet Profitability DimensionBalance',
  ],
  ['setup', 'ReportRuns AutoEmail FinancialReportTemplates'],
];

export const REPORT_CATEGORIES: readonly (readonly [
  string,
  readonly string[],
])[] = CATEGORIES.map(([key, names]) => [
  key,
  names.split(' ').map((name) => `accounting${name}`),
]);
