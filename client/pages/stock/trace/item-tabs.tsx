import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle, CircleAlert, Hash } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import { figure, voucherPath } from '../reports/model.js';
import { ExpiryText } from './kit.js';
import { reportCard } from './report-card.js';
import { column, useTraceData } from './kit-data.js';

interface LotLine {
  readonly batchNo: string;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly qty: number;
  readonly manufacturingDate: string | null;
  readonly expiryDate: string | null;
  readonly daysLeft: number | null;
  readonly unitCost: number;
  readonly active: boolean;
  readonly receiptVoucherType: string | null;
  readonly receiptVoucherNo: string | null;
  readonly receiptVoucherId: string | null;
}

interface LotsData {
  readonly rows: readonly LotLine[];
  readonly uomName: string | null;
  readonly hints: {
    readonly expired: {
      readonly qty: number;
      readonly lots: number;
      readonly warehouse: string | null;
    } | null;
    readonly soon: {
      readonly batchNo: string;
      readonly qty: number;
      readonly daysLeft: number;
      readonly perDay: number;
      readonly coverDays: number | null;
    } | null;
  };
}

/**
 * The "Lô" tab of an item (docs/design/kho-ui-k57.md, mục 4; mock lo-han-dung-mh): the lots in stock with their dates, the days left as
 * coloured text, the voucher each came in by, then a red box for a lot past its end that still holds stock (with the button to make the
 * disposal entry) and an amber box for the lot that ends first, with how fast the item goes out. The table stays a table and scrolls
 * sideways inside its frame (rule 22); only a phone gets cards. No pager for the few lines of a record tab.
 */
export function ItemLotsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const id = String(page.bundle.record.id);
  const report = useTraceData<LotsData>('stock/trace/batches', { itemCode: id }, true);
  const data = report.data?.data;
  const rows = data?.rows ?? [];
  const unit = data?.uomName ?? '';
  const showExpiry = rows.some((row) => row.expiryDate);
  // The same columns feed the table (from 48rem of the page) and the cards (under it).
  const specs: { label: string; end: boolean; wrap: boolean; render: (row: LotLine) => ReactNode }[] = [];
  const col = (
    id: string,
    label: string,
    value: (row: LotLine) => string | number,
    options: { cell?: (row: LotLine) => ReactNode; end?: boolean; width?: number; wrap?: boolean },
  ) => {
    specs.push({ label, end: options.end === true, wrap: options.wrap === true, render: options.cell ?? value });
    return column<LotLine>(id, label, value, options);
  };
  const columns = [
    col('batch', t('k57b.lots.batch'), (row) => row.batchNo, {
      width: 108,
      wrap: true,
      cell: (row) => (
        <Link
          to={`/stock/trace?itemCode=${encodeURIComponent(id)}&batchNo=${encodeURIComponent(row.batchNo)}`}
          className='font-semibold hover:underline'
        >
          {row.batchNo}
          {row.active ? null : (
            <span className='ml-1 font-normal text-muted-foreground'>{t('k57b.lots.disabled')}</span>
          )}
        </Link>
      ),
    }),
    col('warehouse', t('k57b.lots.warehouse'), (row) => row.warehouseName, { width: 84, wrap: true }),
    // The unit is the item's, one for the whole table: in the heading, not in every cell (rule 22b).
    col('qty', unit ? `${t('k57b.lots.qty')} (${unit})` : t('k57b.lots.qty'), (row) => row.qty, {
      end: true,
      width: 72,
      cell: (row) => figure(row.qty, language, 3),
    }),
    ...(showExpiry
      ? [
          col('mfg', t('k57b.lots.manufacturing'), (row) => row.manufacturingDate ?? '', {
            width: 88,
            cell: (row) => (row.manufacturingDate ? dayText(row.manufacturingDate) : ''),
          }),
          col('expiry', t('k57b.lots.expiry'), (row) => row.expiryDate ?? '', {
            width: 88,
            cell: (row) => (row.expiryDate ? dayText(row.expiryDate) : ''),
          }),
          col('left', t('k57b.lots.left'), (row) => (row.daysLeft === null ? '' : row.daysLeft), {
            width: 100,
            cell: (row) => <ExpiryText daysLeft={row.qty > 0 ? row.daysLeft : null} />,
          }),
        ]
      : []),
    col('receipt', t('k57b.lots.receipt'), (row) => row.receiptVoucherNo ?? '', {
      width: 120,
      wrap: true,
      cell: (row) => {
        const path =
          row.receiptVoucherType && row.receiptVoucherId
            ? voucherPath(row.receiptVoucherType, row.receiptVoucherId)
            : undefined;
        return path ? (
          <Link to={path} className='text-primary hover:underline'>
            {row.receiptVoucherNo}
          </Link>
        ) : (
          (row.receiptVoucherNo ?? '')
        );
      },
    }),
  ];
  const expired = rows.find((row) => row.daysLeft !== null && row.daysLeft < 0 && row.qty > 0);
  const expiredText = expired
    ? ((all) => ({ first: all.split('. ')[0] ?? all, rest: all.split('. ').slice(1).join('. ') }))(
        t('k57b.lots.expiredBox', {
          batch: expired.batchNo,
          date: expired.expiryDate ? dayText(expired.expiryDate) : '',
          qty: `${figure(expired.qty, language, 3)} ${unit}`.trim(),
          warehouse: expired.warehouseName,
        }),
      )
    : { first: '', rest: '' };
  const soon = data?.hints.soon;
  const soonRow = soon ? rows.find((row) => row.batchNo === soon.batchNo && row.qty > 0) : undefined;
  return (
    <div className='flex flex-col gap-3' data-slot='item-lots-tab'>
      {report.loading && !data ? null : rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.lots.empty')}</p>
      ) : (
        <>
          <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
            <h3 className='font-semibold'>
              {t('k57b.lots.title')} <span className='font-normal text-muted-foreground'>{rows.length}</span>
            </h3>
            <Link
              to={`/stock/batch-balance?itemCode=${encodeURIComponent(id)}`}
              className='text-13 text-primary hover:underline pointer-coarse:min-h-11 pointer-coarse:content-center'
            >
              {t('k57b.lots.openReport')}
            </Link>
          </div>
          {/* From 48rem of the page the seven columns of the mock stand in a plain table that is as wide as its words need, so a
              voucher number or an expiry text is never cut (rule 22); under it the cards. */}
          <div className='hidden @min-[48rem]/record:block' data-slot='item-lots-table'>
            <table className='w-full border-separate border-spacing-0 overflow-hidden rounded-lg border text-13'>
              <thead>
                <tr className='bg-muted text-xs font-medium text-muted-foreground'>
                  {specs.map((spec) => (
                    <th key={spec.label} className={`h-[30px] px-1.5 py-1 whitespace-nowrap ${spec.end ? 'text-right' : 'text-left'}`}>
                      {spec.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.warehouse}/${row.batchNo}`}>
                    {specs.map((spec) => (
                      <td
                        key={spec.label}
                        className={`border-t px-1.5 py-1.5 tabular-nums ${spec.wrap ? 'break-words' : 'whitespace-nowrap'} ${spec.end ? 'text-right' : 'text-left'}`}
                      >
                        {spec.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className='@min-[48rem]/record:hidden'>
            <DataTable
              tableId='stock.item.lots'
              columns={columns}
              data={rows}
              showSelectedCount={false}
              pagination={rows.length > 10}
              getRowId={(row) => `${row.warehouse}/${row.batchNo}`}
              actionsColumnId={null}
              renderCard={reportCard}
              cardsBelow='xl'
            />
          </div>
          {expired ? (
            <div
              className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-13'
              data-slot='lots-expired-box'
            >
              <p className='flex min-w-0 flex-1 items-start gap-2 basis-64'>
                <CircleAlert className='mt-0.5 size-4 shrink-0 text-destructive' aria-hidden />
                <span>
                  <strong className='font-semibold'>{expiredText.first}.</strong> {expiredText.rest}
                </span>
              </p>
              <Button variant='secondary' size='sm' nativeButton={false} render={<Link to='/stock/entries/new' />}>
                {t('k57b.lots.makeDisposal')}
              </Button>
            </div>
          ) : null}
          {soon && soonRow ? (
            <div
              className='flex items-start gap-2 rounded-lg border border-tone-amber-border bg-tone-amber-surface p-3 text-13'
              data-slot='lots-soon-box'
            >
              <AlertTriangle className='mt-0.5 size-4 shrink-0 text-tone-amber-foreground' aria-hidden />
              <p>
                {soon.coverDays === null
                  ? t('k57b.lots.soonBoxIdle', {
                      batch: soon.batchNo,
                      count: soon.daysLeft,
                      qty: `${figure(soon.qty, language, 3)} ${unit}`.trim(),
                      warehouse: soonRow.warehouseName,
                    })
                  : t('k57b.lots.soonBox', {
                      batch: soon.batchNo,
                      count: soon.daysLeft,
                      qty: `${figure(soon.qty, language, 3)} ${unit}`.trim(),
                      warehouse: soonRow.warehouseName,
                      perDay: figure(soon.perDay, language, 1),
                      cover: soon.coverDays,
                    })}
              </p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

interface SerialOverview {
  readonly counts: Readonly<Record<string, number>>;
  readonly next: string | null;
}

/** The "Số sê-ri" tab of an item (mock se-ri.html `?s=mat-hang`): how many serials are in each state, the next number and the way to the list. */
export function ItemSerialsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const id = String(page.bundle.record.id);
  const report = useTraceData<SerialOverview>(
    'stock/serials/overview',
    { itemCode: id },
    true,
  );
  const data = report.data?.data;
  const states = ['Active', 'Delivered', 'Consumed', 'Inactive'] as const;
  return (
    <div className='flex flex-col gap-3' data-slot='item-serials-tab'>
      <div className='flex flex-wrap gap-x-8 gap-y-2'>
        {states.map((state) => (
          <div key={state} className='flex flex-col'>
            <span className='text-xs text-muted-foreground'>
              {t(`catalogs.options.status.${state}`)}
            </span>
            <span className='text-lg font-semibold tabular-nums'>
              {data?.counts[state] ?? 0}
            </span>
          </div>
        ))}
      </div>
      {data?.next ? (
        <p className='text-sm text-muted-foreground'>
          {t('k57b.serialsTab.next', { next: data.next })}
        </p>
      ) : null}
      <Link
        to={`/stock/serial-nos?itemCode=${encodeURIComponent(id)}`}
        className='inline-flex w-fit items-center gap-2 text-sm font-medium hover:underline pointer-coarse:min-h-11'
      >
        <Hash className='size-4' aria-hidden />
        {t('k57b.serialsTab.open')}
      </Link>
      <Link
        to={`/stock/serial-ledger?itemCode=${encodeURIComponent(id)}`}
        className='inline-flex w-fit items-center gap-2 text-sm font-medium hover:underline pointer-coarse:min-h-11'
      >
        {t('k57b.serialsTab.ledger')}
      </Link>
    </div>
  );
}
