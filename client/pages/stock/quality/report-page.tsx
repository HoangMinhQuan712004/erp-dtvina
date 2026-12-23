import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet, FlaskConical } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DatePicker } from '#components/date-picker';
import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { companyDate } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { UserPicker } from '../../settings/organization/user-picker.js';
import { useCatalogRows } from '../catalog-rows.js';
import { useReportParams, useStockBreadcrumb, useStockExport, voucherPath } from '../reports/model.js';
import { reportCard } from '../trace/report-card.js';
import { FilterSelect } from '../trace/kit.js';
import { column, useTraceData } from '../trace/kit-data.js';
import { QUALITY_PATH } from './config.js';
import { ResultText } from './result-text.js';

interface SummaryRow {
  readonly id: string;
  readonly number: string | null;
  readonly reportDate: string | null;
  readonly inspectionStatus: string | null;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly sampleSize: number;
  readonly inspectionType: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly inspectedBy: string | null;
}

interface Summary {
  readonly rows: readonly SummaryRow[];
  readonly accepted: number;
  readonly rejected: number;
  readonly flaggedItems: number;
  readonly names: Readonly<Record<string, string>>;
}

/** `YYYY-MM-DD` of a `Date` read by its local fields (`companyDate()` is the company's day at local midnight; `toISOString()` would shift it). */
const isoDay = (date: Date): string =>
  `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Tóm tắt kiểm tra chất lượng (mock chat-luong.html `bc`, `bc-rong`; ERPNext `Quality Inspection Summary`): the approved checks of a
 * period, newest first, with the two counts above. Read through `/api/stock/quality/summary`, checked as the view of the check.
 */
export function StockQualityReportPage(): ReactElement {
  const { t } = useTranslation();
  useStockBreadcrumb('stockQuality.report.title');
  // The month up to today; read once, so the address of the page does not change under a person who keeps it open past midnight.
  const [defaults] = useState(() => {
    const today = companyDate();
    return {
      from: isoDay(new Date(today.getFullYear(), today.getMonth() - 1, today.getDate() + 1)),
      to: isoDay(today),
      result: '',
      itemCode: '',
      inspectedBy: '',
    };
  });
  const { params, set } = useReportParams(defaults);
  const items = useCatalogRows('item');
  // The name of the person chosen, kept as it was picked (the address holds the id only).
  const [pickedName, setPickedName] = useState('');
  const report = useTraceData<Summary>('stock/quality/summary', params, true);
  const exporter = useStockExport('quality', params, t('stockQuality.report.title'));
  const data = report.data?.data;
  const rows = data?.rows ?? [];
  const columns = useMemo(
    () => [
      column<SummaryRow>('number', t('stockQuality.list.number'), (row) => row.number ?? '', {
        width: 160,
        cell: (row) => (
          <Link
            to={`${QUALITY_PATH}/${encodeURIComponent(row.id)}`}
            className='font-medium tabular-nums hover:underline pointer-coarse:-my-2.5 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {row.number}
          </Link>
        ),
      }),
      column<SummaryRow>('date', t('stockQuality.list.reportDate'), (row) => row.reportDate ?? '', {
        cell: (row) => dayText(row.reportDate ?? ''),
      }),
      column<SummaryRow>('item', t('stockQuality.list.item'), (row) => row.itemName ?? row.itemCode, {
        width: 220,
      }),
      column<SummaryRow>('type', t('stockQuality.fields.inspectionType'), (row) => row.inspectionType, {
        cell: (row) => t(`stockQuality.options.inspectionType.${row.inspectionType}`),
      }),
      column<SummaryRow>('voucher', t('stockQuality.list.voucher'), (row) => row.referenceNumber ?? '', {
        width: 170,
        cell: (row) => {
          const href = voucherPath(row.referenceType, row.referenceName);
          return href ? (
            <Link
              to={href}
              className='tabular-nums hover:underline pointer-coarse:-my-2.5 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {row.referenceNumber ?? row.referenceName}
            </Link>
          ) : (
            (row.referenceNumber ?? row.referenceName)
          );
        },
      }),
      column<SummaryRow>('sample', t('stockQuality.list.sampleSize'), (row) => row.sampleSize, {
        end: true,
      }),
      column<SummaryRow>('result', t('stockQuality.list.result'), (row) => row.inspectionStatus ?? '', {
        cell: (row) => <ResultText value={row.inspectionStatus ?? ''} />,
      }),
      column<SummaryRow>(
        'by',
        t('stockQuality.fields.inspectedBy'),
        (row) => (row.inspectedBy ? (data?.names[row.inspectedBy] ?? row.inspectedBy) : ''),
        { width: 160 },
      ),
    ],
    [t, data?.names],
  );
  const total = (data?.accepted ?? 0) + (data?.rejected ?? 0);
  const resultItems = [
    { id: 'Accepted', name: t('stockQuality.options.inspectionStatus.Accepted') },
    { id: 'Rejected', name: t('stockQuality.options.inspectionStatus.Rejected') },
  ];
  return (
    <PageContainer data-slot='stock-quality-report'>
      <PageHeader
        title={t('stockQuality.report.title')}
        icon={FlaskConical}
        tone='teal'
        compact
        inlineActions
        actions={
          exporter.can ? (
            <Button variant='secondary' onClick={() => void exporter.start()} className='max-md:hidden'>
            <FileSpreadsheet aria-hidden />
            {t('stockReports.common.excel')}
          </Button>
          ) : null
        }
      />
      <div className='flex flex-wrap items-end gap-3'>
        <label className='flex w-full min-w-0 flex-col gap-1.5 text-13 text-muted-foreground sm:w-auto'>
          {t('stockQuality.report.from')}
          <DatePicker
            label={t('stockQuality.report.from')}
            value={params.from ?? ''}
            onChange={(next) => set({ from: next })}
            clearable={false}
            className='w-full sm:w-44'
          />
        </label>
        <label className='flex w-full min-w-0 flex-col gap-1.5 text-13 text-muted-foreground sm:w-auto'>
          {t('stockQuality.report.to')}
          <DatePicker
            label={t('stockQuality.report.to')}
            value={params.to ?? ''}
            onChange={(next) => set({ to: next })}
            clearable={false}
            className='w-full sm:w-44'
          />
        </label>
        <FilterSelect
          label={t('stockQuality.list.result')}
          all={t('stockQuality.report.allResults')}
          value={params.result ?? ''}
          onChange={(next) => set({ result: next })}
          options={resultItems}
        />
        <FilterSelect
          label={t('stockQuality.list.item')}
          all={t('stockQuality.report.allItems')}
          value={params.itemCode ?? ''}
          onChange={(next) => set({ itemCode: next })}
          options={items.rows.map((row) => ({
            id: row.id,
            name: typeof row.name === 'string' ? row.name : row.id,
          }))}
          wide
        />
        <div className='flex w-full min-w-0 flex-col gap-1.5 text-13 text-muted-foreground sm:w-56'>
          {t('stockQuality.fields.inspectedBy')}
          <UserPicker
            label={t('stockQuality.fields.inspectedBy')}
            value={
              params.inspectedBy
                ? [{ id: params.inspectedBy, name: pickedName || data?.names[params.inspectedBy] || params.inspectedBy }]
                : []
            }
            placeholder={t('stockQuality.report.allPeople')}
            onChange={(list) => {
              setPickedName(list.at(-1)?.name ?? '');
              set({ inspectedBy: list.at(-1)?.id ?? '' });
            }}
            clearLabel={t('stockQuality.fields.clear')}
          />
        </div>
      </div>
      {data ? (
        <div className='flex flex-wrap items-center gap-x-6 gap-y-2 text-sm' data-slot='quality-counts'>
          <div
            role='img'
            aria-label={`${t('stockQuality.options.inspectionStatus.Accepted')} ${data.accepted}, ${t('stockQuality.options.inspectionStatus.Rejected')} ${data.rejected}`}
            className='flex size-16 shrink-0 items-center justify-center rounded-full'
            style={{
              background:
                total === 0
                  ? 'var(--muted)'
                  : `conic-gradient(var(--tone-green) 0 ${(data.accepted / total) * 100}%, var(--destructive) ${(data.accepted / total) * 100}% 100%)`,
            }}
          >
            <div className='flex size-11 flex-col items-center justify-center rounded-full bg-card leading-tight'>
              <strong className='tabular-nums'>{total}</strong>
              <span className='text-xs text-muted-foreground'>{t('stockQuality.report.sheets')}</span>
            </div>
          </div>
          <span className='text-tone-green-foreground'>
            {t('stockQuality.options.inspectionStatus.Accepted')}{' '}
            <strong className='tabular-nums'>{data.accepted}</strong>
          </span>
          <span className='text-destructive'>
            {t('stockQuality.options.inspectionStatus.Rejected')}{' '}
            <strong className='tabular-nums'>{data.rejected}</strong>
          </span>
        </div>
      ) : null}
      {report.loading && !data ? null : rows.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          tone='teal'
          title={t('stockQuality.report.empty.title')}
          description={t(
            data && data.flaggedItems > 0
              ? 'stockQuality.report.empty.withItems'
              : 'stockQuality.report.empty.noItems',
            { count: data?.flaggedItems ?? 0 },
          )}
        />
      ) : (
        <DataTable
          tableId='stock.reports.qualitySummary'
          columns={columns}
          data={rows}
          showSelectedCount={false}
          getRowId={(row) => row.id}
          pagination={rows.length > 10}
          actionsColumnId={null}
          renderCard={reportCard}
        />
      )}
      {exporter.dialog}
    </PageContainer>
  );
}

export default StockQualityReportPage;
