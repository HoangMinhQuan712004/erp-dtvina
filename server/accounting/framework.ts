/**
 * The accounting regime of the company: Circular 99/2025/TT-BTC or Circular 133/2016/TT-BTC (docs/design/accounting-fields/tt133.md 7).
 * It is read from the key of the chart of accounts the company loaded (`companies.chartOfAccounts`), never stored: loading the other chart
 * is how the regime changes, and the loader already refuses while the ledger has entries. Everything that depends on the regime (the
 * statement templates seeded, the menu, the print templates, the AI report names) asks this one function and never reads the chart key
 * itself. Any other value, null included (a chart loaded from a file), is `tt99`: what the application did before the second regime.
 */
export type AccountingFramework = 'tt99' | 'tt133';

export const FRAMEWORKS: readonly AccountingFramework[] = ['tt99', 'tt133'];

/** The chart of accounts key each regime ships. */
export const FRAMEWORK_CHART_KEY: Readonly<
  Record<AccountingFramework, string>
> = { tt99: 'vn_tt99_2025', tt133: 'vn_tt133_2016' };

export function accountingFramework(
  chartKey: string | null | undefined,
): AccountingFramework {
  return chartKey === FRAMEWORK_CHART_KEY.tt133 ? 'tt133' : 'tt99';
}
