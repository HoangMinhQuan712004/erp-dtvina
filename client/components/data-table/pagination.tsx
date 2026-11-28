import { useTranslation } from '@nocobase/i18n/client';
import type { Table as TableInstance } from '@tanstack/react-table';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactElement } from 'react';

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
  /** The count stopped at a cap: the foot reads "Page N" alone and "Last page" is off. */
  readonly countCapped?: boolean;
}

export interface DataTablePaginationProps<
  TData,
> extends ComponentPropsWithoutRef<'div'> {
  readonly table: TableInstance<TData>;
  readonly pageSizeOptions?: readonly number[];
  /** Hide the "n of m selected" summary for tables without row selection. */
  readonly showSelectedCount?: boolean;
  readonly disabled?: boolean;
  /** The current query has no total yet: keep the controls' place but show no previous count. */
  readonly countPending?: boolean;
  /** A list paged by cursor: which moves are possible, from the server rather than the row count. */
  readonly pageBounds?: DataTablePageBounds;
  /**
   * Page numbers instead of "Page N of M" (the owner's rule: lists page by number): `‹‹ ‹ 1 2 3 … 9 › ››`, and with one
   * page only there is no pager at all. Off for the tables that have not been reviewed with it.
   */
  readonly numbered?: boolean;
}

/** A slot of the number row: a page, or a gap standing for the pages left out. */
export type PageSlot = number | 'gap-before' | 'gap-after';

/**
 * The page numbers to draw: the first, the last (unless the last is not known), the current one and its neighbours, with a
 * gap where pages are left out. Seven slots at most, so the row fits a phone. `known` is false when the count stopped at
 * a cap: then the last page is not drawn, a gap says there are more, and the next page is shown while one exists.
 */
// eslint-disable-next-line react-refresh/only-export-components -- a pure helper, exported so its rules can be tested
export function pageSlots(
  current: number,
  count: number,
  known: boolean,
  hasNext: boolean,
): PageSlot[] {
  if (known && count <= 7)
    return Array.from({ length: count }, (_, index) => index + 1);
  const slots: PageSlot[] = [];
  const last = known ? count : current + (hasNext ? 1 : 0);
  const from = Math.max(2, current - 1);
  const to = Math.min(known ? count - 1 : last, current + 1);
  slots.push(1);
  if (from > 2) slots.push('gap-before');
  for (let page = from; page <= to; page += 1) slots.push(page);
  if (known) {
    if (to < count - 1) slots.push('gap-after');
    if (count > 1) slots.push(count);
  } else if (hasNext) slots.push('gap-after');
  return slots;
}

const DEFAULT_PAGE_SIZE_OPTIONS: readonly number[] = [10, 20, 30, 40, 50];

/**
 * Pagination controls for a TanStack table: the selection while rows are selected, page size, current page, and
 * first/previous/next/last buttons. `DataTable` renders it for you; use it directly when composing a table by hand.
 *
 * Application change (2026-11-22, docs/design/table.md "Số liệu trên trang danh sách"): the foot gives no number of
 * rows, neither "N rows" nor "More than 1,000 rows"; a list shows no total of its records.
 */
export function DataTablePagination<TData>({
  table,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  showSelectedCount = true,
  disabled = false,
  countPending = false,
  pageBounds,
  numbered = false,
  className,
  ...props
}: DataTablePaginationProps<TData>): ReactElement {
  const { t } = useTranslation();
  const { pageIndex, pageSize } = table.getState().pagination;
  const pageCount = Math.max(table.getPageCount(), 1);
  const selected = table.getFilteredSelectedRowModel().rows.length;
  const total = table.getFilteredRowModel().rows.length;
  const canPrevious = pageBounds
    ? pageBounds.hasPrevious
    : table.getCanPreviousPage();
  const canNext = pageBounds ? pageBounds.hasNext : table.getCanNextPage();
  const capped = pageBounds?.countCapped === true;
  const options = pageSizeOptions.includes(pageSize)
    ? pageSizeOptions
    : [...pageSizeOptions, pageSize].sort((a, b) => a - b);
  // One page and nothing before or after it: there is nothing to turn, so no pager at all (it comes back with the next page).
  if (numbered && !countPending && !canPrevious && !canNext && pageIndex === 0)
    return <div data-slot='data-table-pager-none' hidden />;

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
        {/* Only the selection, while rows are selected; never the number of rows (table.md, 2026-11-22). */}
        {showSelectedCount && selected > 0
          ? t('dataTable.selectedCount', {
              defaultValue: '{{selected}} of {{total}} row(s) selected.',
              selected,
              total,
            })
          : null}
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
        {numbered ? (
          <nav
            aria-label={t('listToolbar.pager.label')}
            data-slot='data-table-pager'
            className={cn(
              'flex shrink-0 items-center gap-1 tabular-nums',
              countPending && 'invisible',
            )}
          >
            <Button
              variant='outline'
              size='icon-sm'
              className='hidden pointer-coarse:size-11 lg:flex'
              aria-label={t('dataTable.firstPage', { defaultValue: 'Go to first page' })}
              onClick={() => table.setPageIndex(0)}
              disabled={disabled || !canPrevious}
            >
              <ChevronsLeftIcon />
            </Button>
            <Button
              variant='outline'
              size='icon-sm'
              className='pointer-coarse:size-11'
              aria-label={t('dataTable.previousPage', { defaultValue: 'Go to previous page' })}
              onClick={() => table.previousPage()}
              disabled={disabled || !canPrevious}
            >
              <ChevronLeftIcon />
            </Button>
            {pageSlots(pageIndex + 1, pageCount, !capped, canNext).map((slot) =>
              typeof slot === 'string' ? (
                <span
                  key={slot}
                  aria-hidden
                  className='px-1 text-sm text-muted-foreground'
                >
                  …
                </span>
              ) : (
                <Button
                  key={slot}
                  variant={slot === pageIndex + 1 ? 'default' : 'ghost'}
                  size='icon-sm'
                  className='pointer-coarse:size-11'
                  aria-label={t('listToolbar.pager.page', { page: slot })}
                  aria-current={slot === pageIndex + 1 ? 'page' : undefined}
                  data-slot='data-table-page-number'
                  disabled={disabled}
                  onClick={() => table.setPageIndex(slot - 1)}
                >
                  {slot}
                </Button>
              ),
            )}
            <Button
              variant='outline'
              size='icon-sm'
              className='pointer-coarse:size-11'
              aria-label={t('dataTable.nextPage', { defaultValue: 'Go to next page' })}
              onClick={() => table.nextPage()}
              disabled={disabled || !canNext}
            >
              <ChevronRightIcon />
            </Button>
            <Button
              variant='outline'
              size='icon-sm'
              className='hidden pointer-coarse:size-11 lg:flex'
              aria-label={t('dataTable.lastPage', { defaultValue: 'Go to last page' })}
              onClick={() => table.setPageIndex(pageCount - 1)}
              disabled={disabled || !canNext || capped}
            >
              <ChevronsRightIcon />
            </Button>
          </nav>
        ) : (
          <>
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
          >
            <span className='sr-only'>
              {t('dataTable.lastPage', { defaultValue: 'Go to last page' })}
            </span>
            <ChevronsRightIcon />
          </Button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
