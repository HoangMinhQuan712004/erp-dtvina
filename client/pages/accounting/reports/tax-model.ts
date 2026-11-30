import { companyDate } from '#lib/company-day';
/**
 * What the invoice list by VAT rate (Bảng kê hoá đơn theo thuế suất, docs/design/accounting-ui.md 8.5) shares: the shapes
 * `GET /api/accounting/reports/taxStatement` answers with, the filters on the URL, and the period shortcuts (a month, a quarter).
 */

import {
  dimensionQuery,
  isDimensionFilterName,
  readDimensionFilters,
  type DimensionFilters,
} from './dimension-filters.js';

import { dayKey } from './model.js';

export type StatementKind = 'sales' | 'purchase';
export type RateGroup =
  | 'exempt'
  | 'notDeclared'
  | 'outOfScope'
  | 'rate0'
  | 'rate5'
  | 'rate8'
  | 'rate10'
  | 'other';

export const RATE_GROUP_NAMES: readonly RateGroup[] = [
  'exempt',
  'notDeclared',
  'outOfScope',
  'rate0',
  'rate5',
  'rate8',
  'rate10',
  'other',
];

export interface TaxStatementRow {
  readonly group: RateGroup;
  readonly seq: number;
  readonly invoiceType: 'salesInvoice' | 'purchaseInvoice';
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly invoiceDate: string;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly taxId: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly isReturn: boolean;
  /** A cancelled invoice (listed with the "Đã huỷ" chip on): it is in no figure. */
  readonly cancelled?: boolean;
  readonly rate: number | null;
  readonly taxable: number;
  readonly tax: number;
  readonly note: string | null;
}

export interface TaxStatementGroup {
  readonly group: RateGroup;
  readonly invoices: number;
  readonly taxable: number;
  readonly tax: number;
}

export interface TaxStatementPage {
  readonly kind: StatementKind;
  readonly from: string;
  readonly to: string;
  readonly groups: readonly TaxStatementGroup[];
  readonly total: {
    readonly taxable: number;
    readonly tax: number;
    readonly invoices: number;
  };
  readonly rows: readonly TaxStatementRow[];
  /** The rows of every group together, before the paging cut. */
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

export interface TaxFilters extends DimensionFilters {
  readonly kind: StatementKind;
  readonly from: string;
  readonly to: string;
  readonly parties: readonly string[];
  readonly costCenters: readonly string[];
  /** List the cancelled invoices too (they are marked and counted in no figure). */
  readonly showCancelled: boolean;
  /** Only these rate groups (the 01/GTGT opens the groups of an indicator); empty lists every group. */
  readonly groups: readonly RateGroup[];
  /** Purchase: only the lines whose tax may be deducted (the 01/GTGT opens [25] with it). */
  readonly deductibleOnly: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const list = (value: string | null): readonly string[] =>
  value
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

/** The first and last day of the month `offset` months from `now`'s. */
export function monthPeriod(
  now: Date,
  offset: number,
): { readonly from: string; readonly to: string; readonly month: number; readonly year: number } {
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return {
    from: dayKey(first),
    to: dayKey(last),
    month: first.getMonth() + 1,
    year: first.getFullYear(),
  };
}

/** The first and last day of the calendar quarter `offset` quarters from `now`'s. */
export function quarterPeriod(
  now: Date,
  offset: number,
): { readonly from: string; readonly to: string; readonly quarter: number; readonly year: number } {
  const index = Math.floor(now.getMonth() / 3) + offset;
  const first = new Date(now.getFullYear(), index * 3, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 3, 0);
  return {
    from: dayKey(first),
    to: dayKey(last),
    quarter: Math.floor(first.getMonth() / 3) + 1,
    year: first.getFullYear(),
  };
}

export function readTaxFilters(
  params: URLSearchParams,
  now: Date = companyDate(),
): TaxFilters {
  const month = monthPeriod(now, 0);
  const from = params.get('from');
  const to = params.get('to');
  return {
    kind: params.get('kind') === 'purchase' ? 'purchase' : 'sales',
    from: from && DAY.test(from) ? from : month.from,
    to: to && DAY.test(to) ? to : month.to,
    parties: list(params.get('parties')),
    costCenters: list(params.get('costCenters')),
    showCancelled: params.get('showCancelled') === '1',
    deductibleOnly: params.get('deductibleOnly') === '1',
    groups: list(params.get('groups')).filter((name): name is RateGroup =>
      RATE_GROUP_NAMES.includes(name as RateGroup),
    ),
    ...readDimensionFilters(params),
  };
}

export function taxQuery(filters: TaxFilters): Record<string, string> {
  return {
    kind: filters.kind,
    from: filters.from,
    to: filters.to,
    ...(filters.parties.length ? { parties: filters.parties.join(',') } : {}),
    ...(filters.costCenters.length
      ? { costCenters: filters.costCenters.join(',') }
      : {}),
    ...(filters.showCancelled ? { showCancelled: 'true' } : {}),
    ...(filters.deductibleOnly && filters.kind === 'purchase'
      ? { deductibleOnly: 'true' }
      : {}),
    ...(filters.groups.length ? { groups: filters.groups.join(',') } : {}),
    ...dimensionQuery(filters),
  };
}

export function taxExportFilters(
  query: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(query)) {
    if (['limit', 'offset', 'page'].includes(name)) continue;
    if (
      name === 'parties' ||
      name === 'groups' ||
      name === 'costCenters' ||
      isDimensionFilterName(name)
    )
      out[name] = value.split(',').filter(Boolean);
    else if (name === 'showCancelled' || name === 'deductibleOnly')
      out[name] = value === 'true';
    else out[name] = value;
  }
  return out;
}

/** A group of the page with the rows read so far and whether they are all of it. */
export interface TaxSection {
  readonly group: RateGroup;
  readonly summary: TaxStatementGroup;
  readonly rows: readonly TaxStatementRow[];
  /** Every row of the group is in, so its total line can be drawn under them. */
  readonly whole: boolean;
}

/** The sections to draw, one per group that has invoices, in the order of the rate groups. */
export function sectionsOf(
  groups: readonly TaxStatementGroup[],
  rows: readonly TaxStatementRow[],
): readonly TaxSection[] {
  const by = new Map<RateGroup, TaxStatementRow[]>();
  for (const row of rows) by.set(row.group, [...(by.get(row.group) ?? []), row]);
  return groups
    // Of a page: the groups that have rows on it (the server never cuts across a group, but a page holds several).
    .filter((group) => group.invoices > 0 && by.has(group.group))
    .map((summary) => {
      const own = by.get(summary.group) ?? [];
      return {
        group: summary.group,
        summary,
        rows: own,
        whole: own.length >= summary.invoices,
      };
    });
}
