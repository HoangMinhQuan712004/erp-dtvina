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

/**
 * The set of statements a fiscal year is reported in (docs/design/accounting-fields/bctc-bo-sung.md 1): the circulars judge the going
 * concern assumption "at the time of the report" (TT133 Điều 74, TT99 Điều 24), so it is kept per fiscal year
 * (`fiscalYears.statementBasis`). `micro` is Circular 133 only (Điều 71 khoản 3); Circular 99 has no micro set.
 */
export const STATEMENT_BASES = [
  'goingConcern',
  'notGoingConcern',
  'micro',
] as const;
export type StatementBasis = (typeof STATEMENT_BASES)[number];

export function isStatementBasis(value: unknown): value is StatementBasis {
  return (STATEMENT_BASES as readonly unknown[]).includes(value);
}

/** Whether a regime has the set of a basis at all (Circular 99 has no micro set). */
export function basisAllowed(
  framework: AccountingFramework,
  basis: StatementBasis,
): boolean {
  return framework === 'tt133' || basis !== 'micro';
}

/**
 * The statements of the annual set for a regime and a basis, by the keys the routes use (TT133 Điều 71, TT99 Điều 17): `b01a`/`b01b`
 * (a choice of the same report), `b01klt`, `b01sn`, `b02`, `b02sn`, `b03`, `f01`, `b09`. B03 is "khuyến khích" in Circular 133 and
 * mandatory in Circular 99; both are in the set. F01 is only in the going-concern set of Circular 133 (Điều 71 khoản 1).
 */
/**
 * A report or template key that names a circular (`tt99.b01`, `tt133b09dnn`) of the other one: no picker offers it. A key that names
 * neither is offered to both.
 */
export function ofOtherFramework(
  key: string,
  framework: AccountingFramework,
): boolean {
  const named = /^tt(?:99|133)(?!\d)/u.exec(key)?.[0];
  return named !== undefined && named !== framework;
}

export function statementForms(
  framework: AccountingFramework,
  basis: StatementBasis,
): readonly string[] {
  if (framework === 'tt133') {
    if (basis === 'micro') return ['b01sn', 'b02sn', 'b09'];
    if (basis === 'notGoingConcern') return ['b01klt', 'b02', 'b03', 'b09'];
    return ['b01a', 'b01b', 'b02', 'b03', 'f01', 'b09'];
  }
  if (basis === 'notGoingConcern') return ['b01klt', 'b02klt', 'b03klt', 'b09'];
  // The interim statements (Điều 17 khoản 3) belong to a going concern, like the annual set they are read from.
  return [
    'b01',
    'b02',
    'b03',
    'b09',
    'b01a',
    'b02a',
    'b03a',
    'b01b',
    'b02b',
    'b03b',
  ];
}
