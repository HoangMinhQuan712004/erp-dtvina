import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../company.js';
import { accountingFramework, type AccountingFramework } from '../framework.js';
import {
  seedFramework,
  statutoryTemplateName,
  type StatutoryReport,
} from './template.js';

/**
 * The statutory statements of the regime the company keeps its books under (docs/design/accounting-fields/tt133.md 5): the regime is
 * read from the chart of accounts of the company (`accountingFramework`), its template set is added the first time one is asked for
 * (what exists is never changed) and the name of the template is the regime's own. Every server place that opens "the balance sheet"
 * without a screen of its own (the Excel export, the financial ratios, the AI reports, the print) goes through here.
 */
const seeded = new WeakMap<object, Set<AccountingFramework>>();

export async function companyFramework(
  connection: DatabaseConnection,
): Promise<AccountingFramework> {
  return accountingFramework((await readCompany(connection)).chartOfAccounts);
}

export async function ensureFrameworkSeeded(
  connection: DatabaseConnection,
  framework: AccountingFramework,
): Promise<void> {
  let done = seeded.get(connection);
  if (!done) seeded.set(connection, (done = new Set()));
  if (done.has(framework)) return;
  await connection.transaction((tx) => seedFramework(tx, null, framework));
  done.add(framework);
}

/** The template of a statement for the company's regime (or the one asked for), its set seeded. */
export async function statutoryFor(
  connection: DatabaseConnection,
  report: StatutoryReport,
  method: 'indirect' | 'direct' = 'indirect',
  framework?: AccountingFramework,
): Promise<string> {
  const regime = framework ?? (await companyFramework(connection));
  await ensureFrameworkSeeded(connection, regime);
  return statutoryTemplateName(report, method, regime);
}
