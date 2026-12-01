import {
  loadAccounts,
  namesOf,
  str,
  type ReportContext,
} from '../shared.js';
import { dayText, type OutFilter } from './model.js';

/**
 * The filters of a report as ERPNext writes them above an export or under a print's title (`get_applied_filters`:
 * `label`, `value`), in the person's words: a day as `dd/MM/yyyy`, a catalog record by its name, a yes or no as such.
 * What the report cannot name (a filter without words, an id it cannot find) is left out; an id is never written.
 */
export type Translate = (
  key: string,
  variables?: Record<string, string>,
) => string;

/** Filter keys, in the order they are written. */
const ORDER = [
  'accountType',
  'kind',
  'partyType',
  'from',
  'to',
  'reportDate',
  'asAt',
  'periodStartDate',
  'periodEndDate',
  'fiscalYear',
  'fromFiscalYear',
  'toFiscalYear',
  'periodicity',
  'accounts',
  'partyAccount',
  'parties',
  'costCenters',
  'projects',
  'customerGroup',
  'supplierGroup',
  'territory',
  'groupBy',
  'ageingBasedOn',
  'ageAsOn',
  'ranges',
  'selectedView',
  'compareWith',
  'accumulatedValues',
  'showCancelled',
  'showOpeningEntries',
  'showReversals',
  'excludeClosing',
  'includeDimensions',
  'showZeroValues',
  'showNetValues',
  'showGroupAccounts',
  'showUnclosedProfitLoss',
  'showOpeningAndClosingBalance',
  'includeDefaultBookEntries',
  'ignoreAccounts',
  'showFuturePayments',
  'forRevaluationJournals',
  'inPartyCurrency',
] as const;

const DAYS = new Set([
  'from',
  'to',
  'reportDate',
  'asAt',
  'periodStartDate',
  'periodEndDate',
]);
const ENUMS = new Set([
  'accountType',
  'kind',
  'partyType',
  'periodicity',
  'groupBy',
  'ageingBasedOn',
  'ageAsOn',
  'selectedView',
  'compareWith',
]);
const TABLES: Readonly<Record<string, string>> = {
  costCenters: 'cost_centers',
  projects: 'projects',
  customerGroup: 'customer_groups',
  supplierGroup: 'supplier_groups',
  territory: 'territories',
  fiscalYear: 'fiscal_years',
  fromFiscalYear: 'fiscal_years',
  toFiscalYear: 'fiscal_years',
};

const plain = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const listOf = (value: unknown): string[] =>
  (Array.isArray(value) ? (value as unknown[]) : [value])
    .map(plain)
    .filter(Boolean);

export async function appliedFilterLines(
  ctx: ReportContext,
  filters: Readonly<Record<string, unknown>>,
  t: Translate,
): Promise<OutFilter[]> {
  const word = (key: string): string | undefined => {
    const text = t(key);
    return text === key ? undefined : text;
  };
  const accounts =
    filters.accounts || filters.partyAccount ? await loadAccounts(ctx) : [];
  const out: OutFilter[] = [];
  for (const key of ORDER) {
    const value = filters[key];
    if (value === undefined || value === null || value === '') continue;
    const label = word(`accountingReports.filters.${key}`);
    if (!label) continue;
    let text: string | undefined;
    if (typeof value === 'boolean')
      text = t(`accountingReports.filterValues.${value ? 'yes' : 'no'}`);
    else if (DAYS.has(key)) text = dayText(plain(value));
    else if (ENUMS.has(key))
      text = word(`accountingReports.filterValues.${key}.${plain(value)}`);
    else if (key === 'ranges') text = listOf(value).join(', ');
    else if (key === 'accounts' || key === 'partyAccount') {
      const names = listOf(value).flatMap((id) => {
        const node = accounts.find((item) => item.id === id);
        return node ? [[node.number, node.name].filter(Boolean).join(' ')] : [];
      });
      text = names.join(', ');
    } else if (key === 'parties') {
      const type =
        filters.partyType === 'supplier' ||
        filters.kind === 'purchase' ||
        filters.accountType === 'payable'
          ? 'suppliers'
          : 'customers';
      const found = await namesOf(ctx, type, listOf(value));
      text = [...found.values()].map((row) => str(row.name)).join(', ');
    } else if (TABLES[key]) {
      const found = await namesOf(ctx, TABLES[key], listOf(value));
      text = [...found.values()].map((row) => str(row.name)).join(', ');
    }
    if (text) out.push({ label, value: text });
  }
  return out;
}
