import {
  dayBook,
  invalidEntries,
  voucherBalance,
  type DayBookFilters,
  type InvalidEntriesFilters,
  type LedgerVoucherType,
  type VoucherBalanceFilters,
} from '../audit-books.js';
import {
  dimensionBalance,
  financialRatios,
  partySummary,
  profitability,
  type DimensionBalanceFilters,
  type PartySummaryFilters,
  type ProfitabilityFilters,
  type StatementRunner,
} from '../analysis-b16.js';
import { loadAccounts, partyNames, type ReportContext } from '../shared.js';
import {
  computeVatReturn,
  readVatReturn,
  type VatInput,
} from '../vat-return.js';
import {
  dayText,
  type OutColumn,
  type OutRow,
  type OutSource,
} from './model.js';
import { column, type Translate } from './sources-books.js';
import type { Labels } from './sources-financial.js';

/**
 * The sources of the analysis reports and the books' checks: the Day Book, the two ledger checks, the summary of the parties, the
 * profitability, the balances by dimension, the financial ratios and the 01/GTGT VAT return. Each reads through the same
 * function as its screen, every row (a screen pages; a file does not). The words of a row the screen owns (a ratio's name, a
 * voucher type, an indicator's label) come in `labels`, as the statements' do; a name is never an id.
 */
export interface AnalysisDeps {
  readonly ctx: ReportContext;
  readonly t: Translate;
  readonly labels: Labels;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
/** A name; never an id (a dimension value without a catalog is its own key, which may be one). */
const readable = (value: string | null | undefined): string =>
  value && !UUID.test(value) ? value : '';
const money = (t: Translate, key: string): OutColumn => column(t, key, 'money');
const accountText = (
  node: { number: string | null; name: string } | undefined,
): string => (node ? [node.number, node.name].filter(Boolean).join(' ') : '');

/** The name of a voucher type: the screen's word, then the server's, else "Other voucher" (never the key). */
export const voucherTypeName = (
  deps: Pick<AnalysisDeps, 't' | 'labels'>,
  type: string,
): string => {
  const own = deps.labels[`voucherType:${type}`];
  if (own) return own;
  const key = `accountingReports.voucherTypes.${type}`;
  const word = deps.t(key);
  return word === key ? deps.t('accountingReports.rows.otherVoucher') : word;
};

// ---------------------------------------------------------------------------------------------- day book

const DAY_PAGE = 500;

export async function dayBookSource(
  deps: AnalysisDeps,
  filters: DayBookFilters,
): Promise<OutSource> {
  const { ctx, t } = deps;
  const first = await dayBook(ctx, { ...filters, limit: DAY_PAGE });
  async function* rows(): AsyncIterable<OutRow> {
    let page = first;
    for (;;) {
      const names = await partyNames(
        ctx,
        page.vouchers.flatMap((voucher) =>
          voucher.lines.map((line) => ({
            partyType: line.partyType,
            party: line.party,
          })),
        ),
      );
      const accounts = await loadAccounts(ctx);
      const byId = new Map(accounts.map((item) => [item.id, item]));
      for (const voucher of page.vouchers) {
        yield {
          kind: 'group',
          cells: {
            postingDate: voucher.postingDate,
            voucherType: voucherTypeName(deps, voucher.voucherType),
            voucherNumber: voucher.voucherNumber ?? '',
            debit: voucher.debit,
            credit: voucher.credit,
          },
        };
        for (const line of voucher.lines)
          yield {
            cells: {
              account: accountText(
                byId.get(line.account) ?? {
                  number: line.accountNumber,
                  name: line.accountName ?? '',
                },
              ),
              party:
                line.partyType && line.party
                  ? (names.get(`${line.partyType}:${line.party}`) ?? '')
                  : '',
              remarks: [
                line.reversal ? t('accountingReports.rows.reversal') : '',
                line.remarks ?? '',
              ]
                .filter(Boolean)
                .join(' '),
              debit: line.debit,
              credit: line.credit,
            },
          };
      }
      if (!page.nextCursor) break;
      page = await dayBook(ctx, {
        ...filters,
        limit: DAY_PAGE,
        cursor: page.nextCursor,
      });
    }
    yield {
      kind: 'total',
      cells: {
        account: t('accountingReports.rows.total'),
        debit: first.total.debit,
        credit: first.total.credit,
      },
    };
  }
  return {
    title: t('accountingReports.reports.dayBook'),
    tree: false,
    period: `${dayText(first.from)} - ${dayText(first.to)}`,
    columns: [
      column(t, 'postingDate', 'date'),
      column(t, 'voucherType'),
      column(t, 'voucherNumber'),
      column(t, 'account', 'text', { width: 40 }),
      column(t, 'party', 'text', { width: 28 }),
      column(t, 'remarks', 'text', { width: 36 }),
      money(t, 'debit'),
      money(t, 'credit'),
    ],
    rows,
  };
}

// ---------------------------------------------------------------------------------------------- ledger checks

export async function voucherBalanceSource(
  deps: AnalysisDeps,
  filters: VoucherBalanceFilters,
): Promise<OutSource> {
  const { ctx, t } = deps;
  const result = await voucherBalance(ctx, filters);
  return {
    title: t('accountingReports.reports.voucherBalance'),
    tree: false,
    ...(filters.from && filters.to
      ? { period: `${dayText(filters.from)} - ${dayText(filters.to)}` }
      : {}),
    columns: [
      column(t, 'voucherType'),
      column(t, 'voucherNumber'),
      money(t, 'debit'),
      money(t, 'credit'),
      money(t, 'difference'),
    ],
    async *rows() {
      let debit = 0;
      let credit = 0;
      for (const row of result.rows) {
        debit += row.debit;
        credit += row.credit;
        yield {
          cells: {
            voucherType: voucherTypeName(deps, row.voucherType),
            voucherNumber: row.voucherNumber ?? '',
            debit: row.debit,
            credit: row.credit,
            difference: row.difference,
          },
        };
      }
      if (result.rows.length)
        yield {
          kind: 'total',
          cells: {
            voucherNumber: t('accountingReports.rows.total'),
            debit,
            credit,
            difference: debit - credit,
          },
        };
    },
  };
}

export async function invalidEntriesSource(
  deps: AnalysisDeps,
  types: readonly LedgerVoucherType[],
  filters: InvalidEntriesFilters,
): Promise<OutSource> {
  const { ctx, t } = deps;
  const result = await invalidEntries(ctx, types, filters);
  const accounts = new Map(
    (await loadAccounts(ctx)).map((item) => [item.id, item]),
  );
  return {
    title: t('accountingReports.reports.invalidEntries'),
    tree: false,
    period: `${dayText(filters.from)} - ${dayText(filters.to)}`,
    columns: [
      column(t, 'ledger'),
      column(t, 'postingDate', 'date'),
      column(t, 'voucherType'),
      column(t, 'voucherNumber'),
      column(t, 'account', 'text', { width: 36 }),
      money(t, 'debit'),
      money(t, 'credit'),
      column(t, 'reason', 'text', { width: 40 }),
    ],
    async *rows() {
      for (const row of result.rows)
        yield {
          cells: {
            ledger: t(`accountingReports.auditLedger.${row.ledger}`),
            postingDate: row.postingDate,
            voucherType: voucherTypeName(deps, row.voucherType),
            voucherNumber: row.voucherNumber ?? '',
            account: accountText(accounts.get(row.account)),
            debit: row.debit,
            credit: row.credit,
            reason: t(`accountingReports.auditReason.${row.reason}`),
          },
        };
    },
  };
}

// ---------------------------------------------------------------------------------------------- the parties

export async function partySummarySource(
  deps: AnalysisDeps,
  filters: PartySummaryFilters,
): Promise<OutSource> {
  const { ctx, t } = deps;
  const base = { ...filters, page: 1, limit: 500 };
  const first = await partySummary(ctx, base);
  async function* rows(): AsyncIterable<OutRow> {
    let page = first;
    for (;;) {
      for (const row of page.rows)
        yield {
          cells: {
            party: readable(row.name ?? row.party),
            opening: row.opening,
            debit: row.debit,
            credit: row.credit,
            closing: row.closing,
            invoiced: row.invoiced,
            paid: row.paid,
            returned: row.returned,
          },
        };
      if (page.page >= page.pageCount) break;
      page = await partySummary(ctx, { ...base, page: page.page + 1 });
    }
    yield {
      kind: 'total',
      cells: { party: t('accountingReports.rows.total'), ...first.total },
    };
  }
  return {
    title: t('accountingReports.reports.partySummary'),
    tree: false,
    period: `${dayText(first.from)} - ${dayText(first.to)}`,
    columns: [
      column(t, 'party', 'text', { width: 36 }),
      money(t, 'opening'),
      money(t, 'debit'),
      money(t, 'credit'),
      money(t, 'closing'),
      money(t, 'invoiced'),
      money(t, 'paid'),
      money(t, 'returned'),
    ],
    rows,
  };
}

// ---------------------------------------------------------------------------------------------- by dimension

export async function profitabilitySource(
  deps: AnalysisDeps,
  filters: ProfitabilityFilters,
): Promise<OutSource> {
  const { ctx, t, labels } = deps;
  const result = await profitability(ctx, filters);
  return {
    title: t('accountingReports.reports.profitability'),
    tree: true,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns: [
      {
        key: 'label',
        label: labels.dimension ?? t('accountingReports.columns.dimension'),
        type: 'text',
        width: 40,
        tree: true,
      },
      money(t, 'income'),
      money(t, 'expense'),
      money(t, 'profit'),
      column(t, 'margin', 'percent'),
    ],
    async *rows() {
      for (const row of result.rows)
        yield {
          indent: row.indent,
          cells: {
            label:
              row.key === null
                ? t('accountingReports.rows.noDimension')
                : readable(row.label),
            income: row.income,
            expense: row.expense,
            profit: row.profit,
            margin: row.margin,
          },
        };
      yield {
        kind: 'total',
        cells: {
          label: t('accountingReports.rows.total'),
          income: result.total.income,
          expense: result.total.expense,
          profit: result.total.profit,
          margin: result.total.income
            ? (result.total.profit / result.total.income) * 100
            : null,
        },
      };
    },
  };
}

export async function dimensionBalanceSource(
  deps: AnalysisDeps,
  filters: DimensionBalanceFilters,
): Promise<OutSource> {
  const { ctx, t } = deps;
  const result = await dimensionBalance(ctx, filters);
  return {
    title: t('accountingReports.reports.dimensionBalance'),
    tree: true,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns: [
      column(t, 'accountName', 'text', { width: 48, tree: true }),
      ...result.columns.map((item) => ({
        key: `v:${item.key}`,
        label: readable(item.label) || t('accountingReports.rows.noDimension'),
        type: 'money' as const,
      })),
      money(t, 'total'),
    ],
    async *rows() {
      for (const row of result.rows) {
        const cells: Record<string, string | number | null> = {
          accountName: accountText({
            number: row.accountNumber,
            name: row.name,
          }),
          total: row.total,
        };
        for (const item of result.columns)
          cells[`v:${item.key}`] = row.values[item.key] ?? 0;
        yield {
          indent: row.indent,
          kind: row.isGroup ? 'group' : 'row',
          cells,
        };
      }
      const cells: Record<string, string | number | null> = {
        accountName: t('accountingReports.rows.total'),
        total: result.columns.reduce(
          (sum, item) => sum + (result.total[item.key] ?? 0),
          0,
        ),
      };
      for (const item of result.columns)
        cells[`v:${item.key}`] = result.total[item.key] ?? 0;
      yield { kind: 'total', cells };
    },
  };
}

export async function ratiosSource(
  deps: AnalysisDeps,
  run: StatementRunner,
  filters: { fromFiscalYear: string; toFiscalYear: string },
): Promise<OutSource> {
  const { ctx, t, labels } = deps;
  const result = await financialRatios(ctx, run, filters);
  return {
    title: t('accountingReports.reports.ratios'),
    tree: false,
    columns: [
      column(t, 'ratio', 'text', { width: 44 }),
      ...result.years.map((year) => ({
        key: `y:${year.id}`,
        label:
          readable(year.name) ||
          `${dayText(year.start)} - ${dayText(year.end)}`,
        type: 'number' as const,
      })),
    ],
    async *rows() {
      for (const group of ['liquidity', 'solvency', 'turnover'] as const) {
        const own = result.ratios.filter((row) => row.group === group);
        if (!own.length) continue;
        yield {
          kind: 'group',
          cells: {
            ratio:
              labels[`ratioGroup:${group}`] ??
              t(`accountingReports.ratioGroups.${group}`),
          },
        };
        for (const row of own) {
          const cells: Record<string, string | number | null> = {
            ratio:
              labels[`ratio:${row.key}`] ??
              t(`accountingReports.ratios.${row.key}`),
          };
          for (const year of result.years)
            cells[`y:${year.id}`] = row.values[year.id] ?? null;
          yield { cells };
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------- VAT return

export async function vatReturnSource(
  deps: AnalysisDeps,
  input: VatInput & { readonly returnId?: string | undefined },
): Promise<OutSource> {
  const { ctx, t, labels } = deps;
  // A return that is filed is written as it was filed, as the screen shows it.
  const result = input.returnId
    ? (await readVatReturn(ctx, input.returnId)).result
    : await computeVatReturn(ctx, input);
  return {
    title: t('accountingReports.reports.vatReturn'),
    tree: false,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns: [
      column(t, 'code', 'text', { width: 8 }),
      column(t, 'item', 'text', { width: 64 }),
      money(t, 'value'),
      money(t, 'adjustment'),
      column(t, 'source', 'text', { width: 18 }),
      column(t, 'reason', 'text', { width: 36 }),
    ],
    async *rows() {
      let section = '';
      for (const indicator of result.indicators) {
        if (indicator.section !== section) {
          section = indicator.section;
          yield {
            kind: 'group',
            cells: {
              item:
                labels[`vatSection:${section}`] ??
                t(`accountingReports.vatSections.${section}`),
            },
          };
        }
        yield {
          cells: {
            code: indicator.code,
            item: labels[`vatLabel:${indicator.key}`] ?? indicator.label,
            value: indicator.value,
            adjustment: indicator.adjustment || null,
            source:
              labels[`vatSource:${indicator.source}`] ??
              t(`accountingReports.vatSources.${indicator.source}`),
            reason: indicator.reason ?? '',
          },
        };
      }
    },
  };
}
