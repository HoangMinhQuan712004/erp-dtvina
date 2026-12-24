import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { SelectField } from '#components/accounting-report/filters';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';

import { useDimensions } from '../dimensions/use-dimensions.js';
import type { FiscalYear } from '../financial/use-financial.js';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import type { UrlParams } from './use-url-params.js';

/** What a report of the dimensions can be cut by: the cost centre, the project, and each dimension the company switched on. */
export interface DimensionChoice {
  readonly value: string;
  readonly label: string;
  /** The options endpoint of the values. */
  readonly source: string;
}

export function useDimensionChoices(): readonly DimensionChoice[] {
  const { t } = useTranslation();
  const { active } = useDimensions();
  return useMemo(
    () => [
      {
        value: 'costCenter',
        label: t('analysis.dimension.costCenter'),
        source: 'accounting/options/costCenter',
      },
      {
        value: 'project',
        label: t('analysis.dimension.project'),
        source: 'accounting/reports/dimensionOptions/project',
      },
      ...active.map((item) => ({
        value: item.fieldname,
        label: item.label,
        source: `accounting/reports/dimensionOptions/${item.fieldname}`,
      })),
    ],
    [t, active],
  );
}

/** The ledger's filter that holds one value of a dimension: the name the general ledger reads it under. */
export function ledgerFilterOf(
  dimension: string,
  value: string,
): Readonly<Record<string, readonly string[]>> {
  if (dimension === 'costCenter') return { costCenters: [value] };
  if (dimension === 'project') return { projects: [value] };
  return { [dimension]: [value] };
}

/** `?name=a,b&...` for the filters of a ledger link, left out when empty. */
export function withFilters(
  base: string,
  filters: Readonly<Record<string, readonly string[]>>,
): string {
  const params = new URLSearchParams(base);
  for (const [name, ids] of Object.entries(filters))
    if (ids.length) params.set(name, ids.join(','));
  return params.toString();
}

/** The fiscal year and the dates of an analysis report, as ERPNext's `fiscal_year`, `from_date` and `to_date`. */
export interface AnalysisPeriod {
  readonly fiscalYear: string;
  /** What the person typed; empty while the dates are the year's own. */
  readonly from: string;
  readonly to: string;
  /** The line of the toolbar: the year and the days. */
  readonly main: ReactElement;
  /** What departs from the first values (the current year and its own days). */
  readonly changed: boolean;
  /** The two names of the request, only when the days are not the year's. */
  readonly body: Readonly<Record<string, string>>;
}

/**
 * The year and the days of "Khả năng sinh lời" and "Số dư theo chiều" (`profitability_analysis.js`, `dimension_wise_accounts_balance_report.js`):
 * choosing a year fills in its first and last day (`on_change` of `fiscal_year`), and the days can then be changed on their own.
 * What is not typed stays off the address and the request, so the server reads the year's days.
 */
export function useAnalysisPeriod(
  url: UrlParams,
  years: readonly FiscalYear[],
  current: FiscalYear | undefined,
): AnalysisPeriod {
  const { t } = useTranslation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const fiscalYear = url.text('fiscalYear') || current?.id || '';
  const year = years.find((item) => item.id === fiscalYear);
  const from = url.text('from');
  const to = url.text('to');
  const main = (
    <div className='flex min-w-0 flex-col gap-3 sm:shrink-0 sm:flex-row sm:items-center'>
      <SelectField
        named
        search
        label={t('analysis.filters.fiscalYear')}
        value={fiscalYear}
        options={years.map((item) => ({ value: item.id, label: item.name }))}
        onChange={(id) =>
          url.set({
            fiscalYear: id === current?.id ? '' : id,
            from: '',
            to: '',
          })
        }
        className='sm:w-56'
      />
      <DateRangeField
        className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
        label={t('accountingReports.filters.range')}
        from={from || year?.start || ''}
        to={to || year?.end || ''}
        presets={presets}
        onChange={(start, end) => url.set({ from: start, to: end })}
      />
    </div>
  );
  return {
    fiscalYear,
    from,
    to,
    main,
    changed:
      (Boolean(url.text('fiscalYear')) &&
        url.text('fiscalYear') !== current?.id) ||
      Boolean(from) ||
      Boolean(to),
    body: {
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    },
  };
}

/** What the request says of the finance book: the book when one is picked, and the switch only when it is off. */
export function analysisBookBody(
  url: UrlParams,
  withDefaultSwitch: boolean,
): Readonly<Record<string, string | boolean>> {
  const financeBook = url.text('financeBook');
  return {
    ...(financeBook ? { financeBook } : {}),
    ...(financeBook &&
    withDefaultSwitch &&
    url.text('includeDefaultBookEntries') === '0'
      ? { includeDefaultBookEntries: false }
      : {}),
  };
}

/**
 * The finance book of an analysis report. "Khả năng sinh lời" has the book and "Gồm bút toán sổ mặc định" (`profitability_analysis.js`);
 * "Số dư theo chiều" has the book only (`dimension_wise_accounts_balance_report.js`), so its switch is left out.
 */
export function useAnalysisBook(
  url: UrlParams,
  refusal: string | undefined,
  withDefaultSwitch: boolean,
): { readonly filters: ReportFilter[]; readonly on: boolean } {
  const { t } = useTranslation();
  const financeBook = url.text('financeBook');
  const includeDefault = url.text('includeDefaultBookEntries') !== '0';
  const filters = useFinanceBookFilters(
    { financeBook, includeDefaultBookEntries: includeDefault },
    (patch) => {
      if ('financeBook' in patch)
        url.set({
          financeBook: patch.financeBook ?? '',
          includeDefaultBookEntries: '',
        });
      if ('includeDefaultBookEntries' in patch)
        url.set({
          includeDefaultBookEntries: patch.includeDefaultBookEntries ? '' : '0',
        });
    },
    refusal === 'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT'
      ? t('docs.errors.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT')
      : undefined,
    withDefaultSwitch,
  );
  return {
    filters,
    on: Boolean(financeBook) || (withDefaultSwitch && !includeDefault),
  };
}
