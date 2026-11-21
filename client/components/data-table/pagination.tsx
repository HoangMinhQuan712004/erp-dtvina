import { useTranslation } from '@nocobase/i18n/client';
import type { Table as TableInstance } from '@tanstack/react-table';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from 'lucide-react';
import {
  useId,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from 'cn';

/**
 * What a list paged by cursor (keyset) knows about the pages around the current one, such as the audit trail: its
 * server says whether a page comes before and after, and how many rows there are only up to a cap. The four buttons
 * still move `pageIndex` through `onPaginationChange`; the host turns the move into a cursor.
 */
export interface DataTablePageBounds {
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
  /** The count stopped at a cap: the foot reads "Page N" alone and "Last page" is off, with `lastPageHint` below. */
  readonly countCapped?: boolean;
  /** The left end's text in place of the row count, such as "More than 1,000 rows". */
  readonly rowCountLabel?: ReactNode;
  /** Why "Last page" is off, such as a suggestion to narrow the time range. */
  readonly lastPageHint?: ReactNode;
}

export interface DataTablePaginationProps<
  TData,
> extends ComponentPropsWithoutRef<'div'> {
  readonly table: TableInstance<TData>;
  readonly pageSizeOptions?: readonly number[];
  /** Hide the "n of m selected" summary for tables without row selection. */
  readonly showSelectedCount?: boolean;
  /** Show the number of rows at the left end; `DataTable` turns it off when its toolbar already gives a `summary`. */
  readonly showRowCount?: boolean;
  readonly disabled?: boolean;
  /** The current query has no total yet: keep the controls' place but show no previous count. */
  readonly countPending?: boolean;
  /** A list paged by cursor: which moves are possible, from the server rather than the row count. */
  readonly pageBounds?: DataTablePageBounds;
}

const DEFAULT_PAGE_SIZE_OPTIONS: readonly number[] = [10, 20, 30, 40, 50];

/**
 * Pagination controls for a TanStack table: the row count (or the selection
 * while rows are selected), page size, current page, and
 * first/previous/next/last buttons. `DataTable` renders it
 * for you; use it directly when composing a table by hand.
 */
export function DataTablePagination<TData>({
  table,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  showSelectedCount = true,
  showRowCount = true,
  disabled = false,
  countPending = false,
  pageBounds,
  className,
  ...props
}: DataTablePaginationProps<TData>): ReactElement {
  const { t } = useTranslation();
  const hintId = useId();
  const { pageIndex, pageSize } = table.getState().pagination;
  const pageCount = Math.max(table.getPageCount(), 1);
  const selected = table.getFilteredSelectedRowModel().rows.length;
  const total = table.getFilteredRowModel().rows.length;
  // Every row the query matched, across pages: the server's `rowCount` with manual pagination, else the filtered rows.
  const rowCount = table.getRowCount();
  const canPrevious = pageBounds
    ? pageBounds.hasPrevious
    : table.getCanPreviousPage();
  const canNext = pageBounds ? pageBounds.hasNext : table.getCanNextPage();
  const capped = pageBounds?.countCapped === true;
  const lastHint = capped ? pageBounds?.lastPageHint : undefined;
  const options = pageSizeOptions.includes(pageSize)
    ? pageSizeOptions
    : [...pageSizeOptions, pageSize].sort((a, b) => a - b);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-2',
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          'flex-1 text-sm whitespace-nowrap text-muted-foreground tabular-nums',
          countPending && 'invisible',
        )}
        aria-hidden={countPending || undefined}
      >
        {/* Application change (storage/ui-workflow/ui-redesign, audit.md "Phân trang"): the foot's left end gives the
            number of rows, and the selection while rows are selected. */}
        {showSelectedCount && selected > 0
          ? t('dataTable.selectedCount', {
              defaultValue: '{{selected}} of {{total}} row(s) selected.',
              selected,
              total,
            })
          : showRowCount
            ? (pageBounds?.rowCountLabel ??
              t('dataTable.totalRows', {
                defaultValue: '{{count}} rows',
                count: rowCount,
              }))
            : null}
        {lastHint ? (
          // Beside the count it explains, on the widths that show "Last page".
          <p id={hintId} className='hidden text-xs whitespace-normal lg:block'>
            {lastHint}
          </p>
        ) : null}
      </div>
      <div className='flex min-w-0 flex-wrap items-center justify-end gap-x-6 gap-y-3 lg:gap-x-8'>
        <div className='flex shrink-0 items-center gap-2'>
          <p className='text-sm whitespace-nowrap text-muted-foreground'>
            {t('dataTable.rowsPerPage', { defaultValue: 'Rows per page' })}
          </p>
          <Select
            disabled={disabled}
            value={String(pageSize)}
            onValueChange={(value) => {
              if (value) table.setPageSize(Number(value));
            }}
          >
            <SelectTrigger
              size='sm'
              className='w-[70px] shrink-0'
              aria-label={t('dataTable.rowsPerPage', {
                defaultValue: 'Rows per page',
              })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              side='top'
              className='w-auto max-w-[min(var(--container-sm),var(--available-width))] min-w-(--anchor-width) [&_[data-slot=select-item]>:first-child]:whitespace-normal'
            >
              {options.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div
          className={cn(
            'shrink-0 text-sm whitespace-nowrap tabular-nums',
            countPending && 'invisible',
          )}
          aria-hidden={countPending || undefined}
        >
          {capped
            ? t('dataTable.page', {
                defaultValue: 'Page {{page}}',
                page: pageIndex + 1,
              })
            : t('dataTable.pageOf', {
                defaultValue: 'Page {{page}} of {{pageCount}}',
                page: pageIndex + 1,
                pageCount,
              })}
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Button
            variant='outline'
            size='icon-sm'
            className='hidden lg:flex'
            onClick={() => table.setPageIndex(0)}
            disabled={disabled || !canPrevious}
          >
            <span className='sr-only'>
              {t('dataTable.firstPage', { defaultValue: 'Go to first page' })}
            </span>
            <ChevronsLeftIcon />
          </Button>
          <Button
            variant='outline'
            size='icon-sm'
            onClick={() => table.previousPage()}
            disabled={disabled || !canPrevious}
          >
            <span className='sr-only'>
              {t('dataTable.previousPage', {
                defaultValue: 'Go to previous page',
              })}
            </span>
            <ChevronLeftIcon />
          </Button>
          <Button
            variant='outline'
            size='icon-sm'
            onClick={() => table.nextPage()}
            disabled={disabled || !canNext}
          >
            <span className='sr-only'>
              {t('dataTable.nextPage', { defaultValue: 'Go to next page' })}
            </span>
            <ChevronRightIcon />
          </Button>
          <Button
            variant='outline'
            size='icon-sm'
            className='hidden lg:flex'
            onClick={() => table.setPageIndex(pageCount - 1)}
            disabled={disabled || !canNext || capped}
            aria-describedby={lastHint ? hintId : undefined}
          >
            <span className='sr-only'>
              {t('dataTable.lastPage', { defaultValue: 'Go to last page' })}
            </span>
            <ChevronsRightIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}
