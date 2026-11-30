import { useTranslation } from '@nocobase/i18n/client';
import { PercentIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { SelectField } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportTable, type ReportColumn } from '#components/accounting-report/report-table';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { Alert, AlertDescription } from '#components/ui/alert';
import { useFinancialRead, useFiscalYears } from '../financial/use-financial.js';

import { useUrlParams } from './use-url-params.js';

interface RatioRow {
  readonly key: string;
  readonly group: 'liquidity' | 'solvency' | 'turnover';
  readonly unit: 'percent' | 'times';
  readonly values: Readonly<Record<string, number | null>>;
}

interface Result {
  readonly years: readonly { id: string; name: string }[];
  readonly ratios: readonly RatioRow[];
  readonly note: string;
}

const GROUPS = ['liquidity', 'solvency', 'turnover'] as const;

/**
 * R15, "Chỉ số tài chính" (ERPNext `financial_ratios`): the ratios of liquidity, solvency and turnover, a column for each fiscal year
 * (up to five). A ratio that cannot be worked out (nothing to divide by) is a dash, not a zero.
 */
export function RatiosPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const { years, current } = useFiscalYears();
  const to = url.text('toFiscalYear') || current?.id || '';
  const from = url.text('fromFiscalYear') || to;
  const body = useMemo(() => (from && to ? { fromFiscalYear: from, toFiscalYear: to } : null), [from, to]);
  const read = useFinancialRead<Result>('accounting/reports/ratios', body);
  const result = read.data;
  const options = years.map((year) => ({ value: year.id, label: year.name }));

  const columns = useMemo<ReportColumn<RatioRow>[]>(() => {
    const out: ReportColumn<RatioRow>[] = [
      {
        key: 'ratio',
        header: t('analysis.ratios.ratio'),
        title: true,
        cell: (row) => t(`analysis.ratios.key.${row.key}`),
      },
    ];
    for (const year of result?.years ?? [])
      out.push({
        key: `y:${year.id}`,
        header: year.name,
        align: 'end',
        cell: (row) => {
          const value = row.values[year.id];
          if (value === null || value === undefined) return t('analysis.none');
          return row.unit === 'percent' ? `${format.money(value)}%` : format.money(value);
        },
      });
    return out;
  }, [result, t, format]);

  // The ⋯ menu ("In", "Xuất"): the screen's own words for the ratios and their groups go with the request.
  const exporter = useReportExport(
    'ratios',
    read.status === 'ready' ? body : null,
    t('analysis.ratios.title'),
    {
      refresh: read.retry,
      labels: {
        ...Object.fromEntries(GROUPS.map((group) => [`ratioGroup:${group}`, t(`analysis.ratios.group.${group}`)])),
        ...Object.fromEntries((result?.ratios ?? []).map((row) => [`ratio:${row.key}`, t(`analysis.ratios.key.${row.key}`)])),
      },
    },
  );
  return (
    <ReportPage
      title={t('analysis.ratios.title')}
      description={t('analysis.ratios.description')}
      icon={PercentIcon}
      readings={['percent', 'times', 'dash'].map((term) => ({
        term: t(`analysis.ratios.reading.${term}`),
        meaning: t(`analysis.ratios.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.ratios.views'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
              <SelectField
                named
                label={t('analysis.ratios.fromYear')}
                value={from}
                options={options}
                onChange={(id) => url.set({ fromFiscalYear: id })}
                className='sm:w-56'
              />
              <SelectField
                named
                label={t('analysis.ratios.toYear')}
                value={to}
                options={options}
                onChange={(id) => url.set({ toFiscalYear: id === current?.id ? '' : id })}
                className='sm:w-56'
              />
            </div>
          }
          filters={[]}
          filtered={Boolean(url.text('fromFiscalYear')) || (Boolean(url.text('toFiscalYear')) && url.text('toFiscalYear') !== current?.id)}
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.ratios.length ?? 0) === 0}
        emptyTitle={t('analysis.ratios.emptyTitle')}
        summary={t('analysis.ratios.emptyText')}
        onClearFilters={url.clear}
      >
        {result ? (
          <div className='flex min-w-0 flex-col gap-4'>
            {GROUPS.map((group) => {
              const rows = result.ratios.filter((row) => row.group === group);
              return rows.length ? (
                <section key={group} data-slot={`ratios-${group}`} className='flex min-w-0 flex-col gap-2'>
                  <h2 className='text-sm font-semibold'>{t(`analysis.ratios.group.${group}`)}</h2>
                  <ReportTable
                    tableId={`accounting.reports.ratios.${group}`}
                    columns={columns}
                    rows={rows}
                    rowKey={(row) => row.key}
                  />
                </section>
              ) : null;
            })}
            <Alert data-slot='ratios-note'>
              <AlertDescription>{t('analysis.ratios.note')}</AlertDescription>
            </Alert>
          </div>
        ) : null}
      </ReportState>
      {exporter.dialog}
    </ReportPage>
  );
}
