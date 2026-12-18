import { useTranslation } from '@nocobase/i18n/client';
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { useId, useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';

import { dayText, figure, type ReportRow } from './model.js';

/**
 * The parts of the price history shared by its report ("Lịch sử giá theo mặt hàng") and the "Hàng mua" tab of a supplier, which read
 * the same report: the small six-month line, the coloured change, the "nơi khác rẻ hơn" button and the table of one row an item.
 */

const WIDTH = 96;
const HEIGHT = 28;

/** The six monthly prices as a line 96 x 28; months with no purchase leave a gap the line does not cross. */
export function PriceLine({
  series,
  months,
  label,
}: {
  readonly series: readonly (number | null)[];
  readonly months: readonly string[];
  readonly label: string;
}): ReactElement {
  const id = useId();
  const shape = useMemo(() => {
    const known = series.filter((value): value is number => value !== null);
    if (!known.length) return null;
    const low = Math.min(...known);
    const high = Math.max(...known);
    const span = high - low || 1;
    const at = (index: number) =>
      4 + (index * (WIDTH - 8)) / Math.max(1, series.length - 1);
    const y = (value: number) =>
      high === low
        ? HEIGHT / 2
        : HEIGHT - 4 - ((value - low) / span) * (HEIGHT - 8);
    const segments: string[] = [];
    let current: string[] = [];
    series.forEach((value, index) => {
      if (value === null) {
        if (current.length) segments.push(current.join(' '));
        current = [];
      } else current.push(`${at(index).toFixed(1)},${y(value).toFixed(1)}`);
    });
    if (current.length) segments.push(current.join(' '));
    const dots = series.flatMap((value, index) =>
      value === null
        ? []
        : [{ x: at(index), y: y(value), month: months[index], value }],
    );
    return { segments, dots };
  }, [series, months]);
  if (!shape)
    return (
      <span
        className='text-xs text-muted-foreground'
        data-slot='price-line-empty'
      >
        {'—'}
      </span>
    );
  return (
    <svg
      role='img'
      aria-labelledby={id}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className='shrink-0 text-primary'
      data-slot='price-line'
      data-ui-audit-ignore
    >
      <title id={id}>{label}</title>
      {shape.segments.map((points) =>
        points.includes(' ') ? (
          <polyline
            key={points}
            points={points}
            fill='none'
            stroke='currentColor'
            strokeWidth={1.5}
            strokeLinejoin='round'
            strokeLinecap='round'
          />
        ) : null,
      )}
      {shape.dots.map((dot, index) => (
        <circle
          key={dot.month}
          cx={dot.x}
          cy={dot.y}
          r={index === shape.dots.length - 1 ? 2.5 : 1.8}
          fill='currentColor'
        />
      ))}
    </svg>
  );
}

/** "+4,2%" in red (the price went up, which is the worse for a buyer) or "−3,1%" in green; nothing for a first purchase. */
export function Change({
  value,
  language,
}: {
  readonly value: number | null | undefined;
  readonly language: string;
}): ReactElement | null {
  if (value === null || value === undefined) return null;
  const up = value > 0;
  const flat = Math.abs(value) < 0.05;
  const text = `${up ? '+' : value < 0 ? '−' : ''}${figure(Math.abs(value), language, 1)}%`;
  return (
    <span
      data-slot='price-change'
      data-direction={flat ? 'flat' : up ? 'up' : 'down'}
      className={cn(
        'inline-flex items-center gap-0.5 font-medium tabular-nums whitespace-nowrap',
        flat
          ? 'text-muted-foreground'
          : up
            ? 'text-destructive'
            : 'text-tone-green-foreground',
      )}
    >
      {flat ? null : up ? (
        <ArrowUpRight className='size-3.5' aria-hidden />
      ) : (
        <ArrowDownRight className='size-3.5' aria-hidden />
      )}
      {text}
    </span>
  );
}

/** A six-month line needs two priced months; with fewer there is nothing to draw (a lone dot says nothing). */
function hasLine(row: ReportRow): boolean {
  const series = (row.series as (number | null)[] | undefined) ?? [];
  return series.filter((value) => value !== null).length >= 2;
}

/**
 * The table of the price history: one row an item. `openTo` is where an item's purchases open (a drawer over the page the table is
 * on); `cheaperTo` is where "nơi khác rẻ hơn" opens (the same drawer, the cheaper purchase marked). Without a price group the
 * server sends `null` for every price and the price columns are not drawn.
 */
export function ItemHistoryTable({
  rows,
  months,
  openTo,
  cheaperTo,
  tableId,
  totalLabel,
}: {
  readonly rows: readonly ReportRow[];
  readonly months: readonly string[];
  readonly openTo: (row: ReportRow) => string | undefined;
  readonly cheaperTo: (row: ReportRow) => string | undefined;
  readonly tableId: string;
  readonly totalLabel?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const columns = useMemo<readonly ReportColumn<ReportRow>[]>(
    () => [
      {
        key: 'item',
        header: t('purchasingReports.itemHistory.cols.item'),
        title: true,
        cell: (row) => {
          const to = openTo(row);
          const name = String(row.itemName ?? '');
          const code = String(row.itemNo ?? '');
          const body = (
            <span className='flex min-w-0 flex-col'>
              <span className='font-medium break-words'>{name}</span>
              {code && code !== name ? (
                <span className='text-xs font-normal text-muted-foreground'>
                  {code}
                </span>
              ) : null}
            </span>
          );
          return to ? (
            <Link
              to={to}
              data-slot='purchasing-report-open'
              className='group inline-flex min-w-0 pointer-coarse:min-h-11 items-center gap-1 underline-offset-2 hover:underline focus-visible:underline'
            >
              {body}
              <ChevronRight
                className='size-4 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100'
                aria-hidden
              />
            </Link>
          ) : (
            body
          );
        },
        sort: (row) => String(row.itemName ?? ''),
        fit: 260,
        min: 180,
        pinned: true,
      },
      {
        key: 'times',
        header: t('purchasingReports.itemHistory.cols.times'),
        align: 'end',
        cell: (row) => figure(Number(row.times ?? 0), language),
        sort: (row) => Number(row.times ?? 0),
        fit: 100,
        min: 80,
      },
      {
        key: 'lastDate',
        header: t('purchasingReports.itemHistory.cols.lastDate'),
        cell: (row) => dayText(row.lastDate),
        sort: (row) => String(row.lastDate ?? ''),
        fit: 120,
        min: 100,
      },
      {
        key: 'lastSupplier',
        header: t('purchasingReports.itemHistory.cols.lastSupplier'),
        cell: (row) => String(row.lastSupplier ?? ''),
        sort: (row) => String(row.lastSupplier ?? ''),
        fit: 200,
        min: 140,
      },
      {
        key: 'lastRate',
        header: t('purchasingReports.itemHistory.cols.lastRate'),
        align: 'end',
        cell: (row) =>
          row.lastRate === null || row.lastRate === undefined
            ? ''
            : `${figure(Number(row.lastRate), language, 2)}${row.stockUomName ? ` / ${String(row.stockUomName)}` : ''}`,
        sort: (row) => (row.lastRate === null ? null : Number(row.lastRate)),
        empty: (row) => row.lastRate === null || row.lastRate === undefined,
        fit: 170,
        min: 130,
      },
      {
        key: 'series',
        header: t('purchasingReports.itemHistory.cols.series'),
        cell: (row) =>
          hasLine(row) ? (
            <PriceLine
              series={(row.series as (number | null)[] | undefined) ?? []}
              months={months}
              label={t('purchasingReports.itemHistory.lineLabel', {
                item: String(row.itemName ?? ''),
              })}
            />
          ) : (
            ''
          ),
        empty: (row) => !hasLine(row),
        fit: 130,
        min: 120,
      },
      {
        key: 'changePercent',
        header: t('purchasingReports.itemHistory.cols.changePercent'),
        align: 'end',
        cell: (row) =>
          row.changePercent === null || row.changePercent === undefined ? (
            <span className='text-muted-foreground'>
              {t('purchasingReports.itemHistory.cols.firstPurchase')}
            </span>
          ) : (
            <Change
              value={row.changePercent as number | null}
              language={language}
            />
          ),
        sort: (row) =>
          row.changePercent === null || row.changePercent === undefined
            ? null
            : Number(row.changePercent),
        fit: 110,
        min: 90,
      },
      {
        key: 'cheaper',
        header: t('purchasingReports.itemHistory.cols.cheaper'),
        cell: (row) => {
          if (!row.cheaperSupplier)
            return (
              <span className='text-muted-foreground'>
                {t('purchasingReports.itemHistory.cols.noneCheaper')}
              </span>
            );
          const to = cheaperTo(row);
          const body = (
            <>
              <span className='font-medium'>{String(row.cheaperSupplier)}</span>
              {row.cheaperRate !== null && row.cheaperRate !== undefined ? (
                <span className='tabular-nums'>
                  {' '}
                  {figure(Number(row.cheaperRate), language, 2)}
                </span>
              ) : null}
            </>
          );
          return to ? (
            <Link
              to={to}
              data-slot='purchasing-report-cheaper'
              className='inline-flex min-h-6 max-w-full items-center rounded-md bg-tone-green-surface px-2 py-0.5 text-xs text-tone-green-foreground hover:underline focus-visible:underline pointer-coarse:min-h-11'
            >
              <span className='min-w-0 break-words'>{body}</span>
            </Link>
          ) : (
            <span className='text-xs'>{body}</span>
          );
        },
        fit: 220,
        min: 160,
      },
    ],
    [t, language, months, openTo, cheaperTo],
  );
  return (
    <ReportTable<ReportRow>
      tableId={tableId}
      columns={columns}
      rows={rows}
      rowKey={(row, index) => `${row.id}:${index}`}
      hasTotal={false}
      cardSkip={(row, column) => column.key === 'series' && !hasLine(row)}
      {...(totalLabel ? { totalLabel } : {})}
    />
  );
}
