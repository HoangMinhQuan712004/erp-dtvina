import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronRight, RefreshCw } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Skeleton } from '#components/ui/skeleton';
import { openState } from '#lib/subsystem';

import type { RoomKey } from './art.js';

export interface ColumnRow {
  readonly key: string;
  readonly label: string;
  /** `undefined` while it is being read, `null` when it could not be. */
  readonly value: string | null | undefined;
  readonly to?: string;
}

export interface ColumnData {
  readonly key: RoomKey;
  readonly title: string;
  readonly rows: readonly ColumnRow[];
}

/** One line of a column, the whole of it opening the page the number is changed on. */
export function FigureRow({
  row,
  stacked,
  onReload,
}: {
  readonly row: ColumnRow;
  readonly stacked: boolean;
  readonly onReload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const shape = cn(
    'flex w-full items-center gap-[8px] border-t border-border pr-[12px] pl-[18px] whitespace-nowrap outline-none',
    stacked
      ? 'h-[56px] pr-[10px] pl-[14px]'
      : 'h-[44px] pointer-coarse:min-h-[44px]',
  );
  if (row.value === null)
    return (
      <div className={shape} data-slot='settings-figure'>
        <span className='truncate text-[13px] text-muted-foreground'>
          {row.label}
        </span>
        <button
          type='button'
          className='ml-auto flex items-center gap-[4px] text-[13px] font-semibold text-primary pointer-coarse:h-[44px]'
          aria-label={t('settingsFront.failed.figure', { name: row.label })}
          onClick={onReload}
        >
          <RefreshCw aria-hidden className='size-[14px]' />
          {t('settingsFront.failed.retry')}
        </button>
      </div>
    );
  const value =
    row.value === undefined ? (
      <Skeleton className='h-[13px] w-[64px]' />
    ) : (
      row.value
    );
  const body = (
    <>
      {stacked ? (
        <span className='block min-w-0 text-left leading-[19px]'>
          <span className='block truncate text-[13px] text-muted-foreground'>
            {row.label}
          </span>
          <span className='block truncate text-[14px] font-semibold'>
            {value}
          </span>
        </span>
      ) : (
        <>
          <span className='text-[13px] text-muted-foreground'>{row.label}</span>
          <span className='ml-auto min-w-0 truncate text-[14px] font-semibold'>
            {value}
          </span>
        </>
      )}
      {row.to ? (
        <ChevronRight
          aria-hidden
          className={cn(
            'size-[15px] shrink-0 text-muted-foreground',
            stacked && 'ml-auto',
          )}
        />
      ) : null}
    </>
  );
  return row.to ? (
    <Link
      to={row.to}
      state={openState(null)}
      data-slot='settings-figure'
      className={cn(
        shape,
        'hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={shape} data-slot='settings-figure'>
      {body}
    </div>
  );
}

/** The columns of numbers that stand under the house, one under each room. */
export function Columns({
  columns,
  stacked,
  lit,
  onLit,
  onReload,
}: {
  readonly columns: readonly ColumnData[];
  readonly stacked: boolean;
  readonly lit?: RoomKey;
  readonly onLit: (room: RoomKey | undefined) => void;
  readonly onReload: () => void;
}): ReactElement {
  return (
    <div className='grid auto-cols-fr grid-flow-col overflow-hidden rounded-b-2xl border border-t-0 border-(--h-bd) bg-card shadow-sm'>
      {columns.map((column) => (
        <section
          key={column.key}
          aria-label={column.title}
          data-room={column.key}
          className={cn(
            'min-w-0 border-l border-border transition-colors first:border-l-0',
            lit === column.key && 'bg-(--h-tint)',
          )}
          onMouseEnter={() => onLit(column.key)}
          onMouseLeave={() => onLit(undefined)}
        >
          <h2
            className={cn(
              'h-[36px] truncate pt-[2px] pr-[16px] pl-[18px] text-[15px] leading-[36px] font-[650]',
              stacked && 'pl-[14px]',
            )}
          >
            {column.title}
          </h2>
          {column.rows.map((row) => (
            <FigureRow
              key={row.key}
              row={row}
              stacked={stacked}
              onReload={onReload}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
