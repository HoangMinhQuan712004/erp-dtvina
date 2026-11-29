/**
 * The vocabulary of a report template (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.1 to 6.3; ERPNext
 * `financial_report_template` and `financial_report_row`). The stored keys are the camelCase of ERPNext's options.
 */
export const REPORT_TYPES = [
  'profitAndLoss',
  'balanceSheet',
  'cashFlow',
  'customFinancialStatement',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const DATA_SOURCES = [
  'accountData',
  'calculatedAmount',
  'customSource',
  'blankLine',
  'columnBreak',
  'sectionBreak',
] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

/** Rows that carry no value of their own. */
export const LAYOUT_SOURCES: readonly DataSource[] = [
  'blankLine',
  'columnBreak',
  'sectionBreak',
];

export const BALANCE_TYPES = [
  'openingBalance',
  'closingBalance',
  'periodMovement',
] as const;
export type BalanceType = (typeof BALANCE_TYPES)[number];

export const VALUE_TYPES = ['currency', 'float', 'int', 'percent'] as const;
export type ValueType = (typeof VALUE_TYPES)[number];

/** `column_layout`: `period` columns are periods; `asAt` columns are balances at a date. */
export const COLUMN_LAYOUTS = ['period', 'asAt'] as const;
export type ColumnLayout = (typeof COLUMN_LAYOUTS)[number];

export const COMPARE_WITH = [
  'none',
  'openingOfYear',
  'priorYear',
  'previousPeriod',
] as const;
export type CompareWith = (typeof COMPARE_WITH)[number];

export const NEGATIVE_STYLES = ['minus', 'parentheses'] as const;
export type NegativeStyle = (typeof NEGATIVE_STYLES)[number];

/** A row of a template as it is declared (a seed), or read from the table. */
export interface TemplateRowSeed {
  readonly referenceCode: string;
  readonly displayName: string;
  readonly indentationLevel: number;
  readonly dataSource: DataSource;
  readonly balanceType?: BalanceType;
  readonly boldText: boolean;
  readonly italicText: boolean;
  readonly hiddenCalculation: boolean;
  readonly hideWhenEmpty: boolean;
  readonly reverseSign: boolean;
  readonly calculationFormula?: string;
  readonly includeInCharts?: boolean;
  readonly color?: string;
  readonly fieldtype?: ValueType;
  readonly advancedFiltering?: boolean;
}

export interface TemplateSeed {
  readonly templateName: string;
  readonly reportType: ReportType;
  readonly columnLayout: ColumnLayout;
  readonly compareDefault: CompareWith;
  readonly negativeStyle: NegativeStyle;
  /** `B01`, `B02`, `B03I`, `B03D`: what the routes of the statutory statements call the template. */
  readonly key: string;
  readonly rows: readonly TemplateRowSeed[];
}
