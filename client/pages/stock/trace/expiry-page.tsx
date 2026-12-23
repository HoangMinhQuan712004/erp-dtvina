import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, X } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';

import { DataTable } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { dayText } from '#lib/day-text';

import { useCatalogRows } from '../catalog-rows.js';
import { figure, useStockBreadcrumb } from '../reports/model.js';
import { ExpiryText, FilterSelect } from './kit.js';
import { reportCard } from './report-card.js';
import { column, useTraceData } from './kit-data.js';

interface ExpiryRow {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly itemNumber: string | null;
  readonly batchNo: string;
  readonly qty: number;
  readonly expiryDate: string;
  readonly daysLeft: number;
  readonly perDay: number;
  readonly coverDays: number | null;
  readonly todo: 'dispose' | 'move' | 'ok' | 'idle';
}

interface ExpiryData {
  readonly rows: readonly ExpiryRow[];
  readonly counts: {
    readonly expired: number;
    readonly within30: number;
    readonly within90: number;
  };
  readonly today: string;
}

/**
 * Lô sắp hết hạn (docs/design/kho-ui-k57.md, mục 4; mock lo-han-dung.html `?s=bao-cao`; ERPNext `Batch Item Expiry Status`): the lots that
 * still hold stock by their expiry date, with the days left, how long the stock lasts at the speed of the last 30 days and what to do.
 * The three counts above the table narrow it by a click.
 */
export function StockBatchExpiryPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  useStockBreadcrumb('k57b.expiry.title');
  const [itemCode, setItemCode] = useState('');
  const [band, setBand] = useState<'' | 'expired' | 'within30' | 'within90'>(
    '',
  );
  const items = useCatalogRows('item');
  // Opened from the overview: only the lots up to the day it warns at; the chip takes the limit off.
  const [search, setSearch] = useSearchParams();
  const asked = search.get('to') ?? '';
  const to = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : '';
  const report = useTraceData<ExpiryData>(
    'stock/trace/expiry',
    { itemCode, from: '1970-01-01', to: to || '2999-12-31' },
    true,
  );
  const data = report.data?.data;
  const rows = useMemo(
    () =>
      (data?.rows ?? []).filter((row) =>
        band === 'expired'
          ? row.daysLeft < 0
          : band === 'within30'
            ? row.daysLeft >= 0 && row.daysLeft <= 30
            : band === 'within90'
              ? row.daysLeft >= 31 && row.daysLeft <= 90
              : true,
      ),
    [data?.rows, band],
  );
  const columns = useMemo(
    () => [
      column<ExpiryRow>('item', t('k57b.expiry.item'), (row) => row.itemName, {
        width: 220,
        cell: (row) => (
          <Link
            to={`/stock/items/${row.itemCode}`}
            className='flex min-w-0 flex-col break-words whitespace-normal hover:underline pointer-coarse:min-h-11 pointer-coarse:justify-center'
          >
            <span className='font-medium'>{row.itemName}</span>
            <span className='text-xs text-muted-foreground'>
              {row.itemNumber ?? ''}
            </span>
          </Link>
        ),
      }),
      column<ExpiryRow>('batch', t('k57b.expiry.batch'), (row) => row.batchNo),
      column<ExpiryRow>('qty', t('k57b.expiry.qty'), (row) => row.qty, {
        end: true,
        cell: (row) =>
          `${figure(row.qty, language, 3)} ${row.uomName ?? ''}`.trim(),
      }),
      column<ExpiryRow>(
        'expiry',
        t('k57b.expiry.expiry'),
        (row) => row.expiryDate,
        {
          cell: (row) => dayText(row.expiryDate),
        },
      ),
      column<ExpiryRow>('left', t('k57b.expiry.left'), (row) => row.daysLeft, {
        cell: (row) => <ExpiryText daysLeft={row.daysLeft} />,
      }),
      column<ExpiryRow>(
        'cover',
        t('k57b.expiry.cover'),
        (row) => row.coverDays ?? -1,
        {
          end: true,
          cell: (row) =>
            row.coverDays === null
              ? t('k57b.expiry.noMovement')
              : t('k57b.expiry.days', { count: row.coverDays }),
        },
      ),
      column<ExpiryRow>('todo', t('k57b.expiry.todo'), (row) => row.todo, {
        width: 200,
        cell: (row) => t(`k57b.expiry.todos.${row.todo}`),
      }),
    ],
    [t, language],
  );
  const counts = data?.counts;
  const tabs: readonly {
    readonly key: '' | 'expired' | 'within30' | 'within90';
    readonly count: number | undefined;
  }[] = [
    { key: '', count: data?.rows.length },
    { key: 'expired', count: counts?.expired },
    { key: 'within30', count: counts?.within30 },
    { key: 'within90', count: counts?.within90 },
  ];
  return (
    <PageContainer data-slot='stock-batch-expiry-report'>
      <PageHeader
        title={t('k57b.expiry.title')}
        icon={CalendarClock}
        tone='teal'
        compact
      />
      <div className='flex flex-wrap items-end gap-3'>
        <FilterSelect
          label={t('k57b.expiry.item')}
          all={t('k57b.expiry.allItems')}
          value={itemCode}
          onChange={setItemCode}
          options={items.rows.map((row) => ({
            id: row.id,
            name: typeof row.name === 'string' ? row.name : row.id,
          }))}
          wide
        />
        {to ? (
          <button
            type='button'
            onClick={() => setSearch({}, { replace: true })}
            className='inline-flex items-center gap-1.5 rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm pointer-coarse:min-h-11'
          >
            {t('k57b.expiry.upTo', { date: dayText(to) })}
            <X aria-hidden className='size-4' />
          </button>
        ) : null}
        <div role='tablist' className='flex flex-wrap gap-2'>
          {tabs.map((tab) => (
            <button
              key={tab.key || 'all'}
              type='button'
              role='tab'
              aria-selected={band === tab.key}
              onClick={() => setBand(tab.key)}
              className={`rounded-md border px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${
                band === tab.key
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {t(`k57b.expiry.bands.${tab.key || 'all'}`)}
              {tab.count === undefined ? '' : ` ${tab.count}`}
            </button>
          ))}
        </div>
      </div>
      {report.loading && !data ? null : rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('k57b.expiry.empty')}
        </p>
      ) : (
        <DataTable
          tableId='stock.reports.batchExpiry'
          columns={columns}
          data={rows}
          showSelectedCount={false}
          getRowId={(row) => `${row.itemCode}/${row.batchNo}`}
          pagination={rows.length > 10}
          actionsColumnId={null}
          renderCard={reportCard}
        />
      )}
      <p className='text-xs text-muted-foreground'>
        {t('k57b.expiry.footnote')}
      </p>
    </PageContainer>
  );
}

export default StockBatchExpiryPage;
