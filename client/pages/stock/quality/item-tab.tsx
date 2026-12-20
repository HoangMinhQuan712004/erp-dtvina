import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, FlaskConical, Lightbulb } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import type { RecordPageContextValue } from '#components/record-page/context';
import { dayText } from '#lib/day-text';

import { voucherPath } from '../reports/model.js';
import { reportCard } from '../trace/report-card.js';
import { column, useTraceData } from '../trace/kit-data.js';
import { QUALITY_PATH } from './config.js';
import { ResultText } from './result-text.js';

interface Line {
  readonly id: string;
  readonly number: string | null;
  readonly reportDate: string | null;
  readonly inspectionStatus: string | null;
  readonly inspectionType: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly sampleSize: number;
  readonly reason: string;
}

interface Data {
  readonly rows: readonly Line[];
  readonly recent?: {
    readonly outcome: { readonly total: number; readonly rejected: number; readonly parameters: readonly string[] } | null;
    readonly supplierName: string | null;
  };
  readonly accepted: number;
  readonly rejected: number;
}

/**
 * The "Phiếu kiểm" tab of an item (docs/design/kho-ui-k57.md, mục 7): its approved quality checks, newest first, with how many passed and
 * failed. Read through the same summary the report uses, over every date. The tab is hidden with the switch off (see `useItemHead`).
 */
export function ItemQualityTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const id = String(page.bundle.record.id);
  const report = useTraceData<Data>(
    'stock/quality/summary',
    { itemCode: id, from: '1970-01-01', to: '2999-12-31' },
    true,
  );
  const data = report.data?.data;
  // Newest first, as the tab reads (the report lists oldest first).
  const rows = useMemo(() => [...(data?.rows ?? [])].reverse(), [data?.rows]);
  const columns = useMemo(
    () => [
      column<Line>('number', t('stockQuality.list.number'), (row) => row.number ?? '', {
        width: 136,
        cell: (row) => (
          <Link
            to={`${QUALITY_PATH}/${encodeURIComponent(row.id)}`}
            className='font-medium tabular-nums hover:underline pointer-coarse:-my-2.5 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {row.number}
          </Link>
        ),
      }),
      column<Line>('date', t('stockQuality.list.reportDate'), (row) => row.reportDate ?? '', {
        cell: (row) => dayText(row.reportDate ?? ''),
      }),
      column<Line>('voucher', t('stockQuality.list.voucher'), (row) => row.referenceNumber ?? '', {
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
      column<Line>('result', t('stockQuality.list.result'), (row) => row.inspectionStatus ?? '', {
        cell: (row) => <ResultText value={row.inspectionStatus ?? ''} />,
      }),
      column<Line>('reason', t('stockQuality.itemTab.reason'), (row) => row.reason, {
        width: 200,
        // A fixed 12rem box that wraps its text: the column is as wide as that box, so it shows at 1440 and a long reason grows the row, not the column (rule 22).
        cell: (row) => <span className='block w-48 whitespace-normal break-words'>{row.reason}</span>,
      }),
      column<Line>('type', t('stockQuality.fields.inspectionType'), (row) => row.inspectionType, {
        cell: (row) => t(`stockQuality.options.inspectionType.${row.inspectionType}`),
      }),
      column<Line>('sample', t('stockQuality.list.sampleSize'), (row) => row.sampleSize, {
        end: true,
        width: 110,
      }),
    ],
    [t],
  );
  const outcome = data?.recent?.outcome ?? null;
  if (report.loading && !data) return <div data-slot='item-quality-tab' />;
  if (rows.length === 0)
    return (
      <EmptyState
        icon={FlaskConical}
        tone='teal'
        title={t('stockQuality.itemTab.empty')}
        description={t('stockQuality.itemTab.emptyHint')}
      />
    );
  return (
    <div className='flex flex-col gap-3' data-slot='item-quality-tab'>
      <div className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
        <span>
          <span className='text-tone-green-foreground'>{t('stockQuality.options.inspectionStatus.Accepted')}</span>{' '}
          <strong className='tabular-nums'>{data?.accepted ?? 0}</strong>
        </span>
        <span>
          <span className='text-destructive'>{t('stockQuality.options.inspectionStatus.Rejected')}</span>{' '}
          <strong className='tabular-nums'>{data?.rejected ?? 0}</strong>
        </span>
      </div>
      <div className='flex items-center justify-between gap-3'>
        <span className='text-sm font-medium'>{t('stockQuality.itemTab.recentTitle')}</span>
        <Link
          to='/stock/quality-report'
          className='inline-flex items-center gap-1 text-13 text-primary hover:underline pointer-coarse:min-h-11'
        >
          {t('stockQuality.report.title')}
          <ChevronRight aria-hidden className='size-3.5' />
        </Link>
      </div>
      <DataTable
        tableId='stock.items.quality'
        columns={columns}
        data={rows}
        showSelectedCount={false}
        getRowId={(row) => row.id}
        pagination={false}
        actionsColumnId={null}
        renderCard={reportCard}
      />
      {outcome && outcome.rejected > 0 ? (
        <div
          data-slot='quality-suggestion'
          className='flex items-start gap-3 rounded-lg border border-primary/15 bg-primary/8 px-3 py-2.5 text-13'
        >
          <Lightbulb aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
          <p>
            <span className='font-medium'>
              {t(data?.recent?.supplierName ? 'stockQuality.itemTab.recentSupplier' : 'stockQuality.itemTab.recent', {
                rejected: outcome.rejected,
                total: outcome.total,
                supplier: data?.recent?.supplierName ?? '',
              })}
            </span>{' '}
            {outcome.parameters.length
              ? t('stockQuality.itemTab.recentParameters', { parameters: outcome.parameters.join(', ') })
              : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}
