import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from './company-today.js';
import { isStatementBasis, type StatementBasis } from './framework.js';

/**
 * The basis a statement is reported on (docs/design/accounting-fields/bctc-bo-sung.md 1): the circulars judge the going concern
 * assumption at the time of the report (TT133 Điều 74, TT99 Điều 24), so the basis is kept on the fiscal year and a statement of a
 * period uses the basis of the year that holds the period's last day. Dates are `YYYY-MM-DD` text, so the comparisons are text.
 * A day no fiscal year holds, and a year saved before the column existed, are on the default basis: going concern.
 */
const DEFAULT_BASIS: StatementBasis = 'goingConcern';

const asBasis = (value: unknown): StatementBasis =>
  isStatementBasis(value) ? value : DEFAULT_BASIS;

export async function statementBasisAt(
  connection: DatabaseConnection,
  date: string,
): Promise<StatementBasis> {
  const found = await connection.query
    .selectFrom('fiscalYears')
    .select(['statementBasis'])
    .where('yearStartDate', '<=', date)
    .where('yearEndDate', '>=', date)
    .executeTakeFirst<{ statementBasis: string | null }>();
  return asBasis(found?.statementBasis);
}

export interface BasisFilters {
  readonly toFiscalYear?: string | undefined;
  readonly periodEndDate?: string | undefined;
  readonly asAt?: string | undefined;
}

/** The basis of the period a statement asks for: its last fiscal year, else its last day, else today. */
export async function statementBasisOf(
  connection: DatabaseConnection,
  filters: BasisFilters,
  today: string = companyToday(),
): Promise<StatementBasis> {
  if (filters.toFiscalYear) {
    const year = await connection.query
      .selectFrom('fiscalYears')
      .select(['statementBasis'])
      .where('id', '=', filters.toFiscalYear)
      .executeTakeFirst<{ statementBasis: string | null }>();
    if (year) return asBasis(year.statementBasis);
  }
  return statementBasisAt(
    connection,
    filters.periodEndDate ?? filters.asAt ?? today,
  );
}
