import type { Column, SortDirection } from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactElement, ReactNode } from 'react';

import { cn } from 'cn';

export interface DataTableColumnHeaderProps<TData, TValue> extends Omit<
  ComponentPropsWithoutRef<'span'>,
  'title'
> {
  readonly column: Column<TData, TValue>;
  readonly title: ReactNode;
}

/**
 * The small arrow beside a sorted column's name. Unsorted, a faint double arrow shows while the pointer or focus is on
 * the name (inside a `group/sort` button), so a sortable column can be told apart (owner's request, 2026-11-21).
 */
export function SortIndicator({
  direction,
}: {
  readonly direction: SortDirection | false;
}): ReactElement {
  if (direction === 'asc')
    return <ArrowUpIcon aria-hidden className='size-3.5 shrink-0' />;
  if (direction === 'desc')
    return <ArrowDownIcon aria-hidden className='size-3.5 shrink-0' />;
  // A finger cannot hover, so under touch the "sortable" arrow always shows (responsive review 2026-11-21).
  return (
    <ArrowUpDownIcon
      aria-hidden
      className='size-3.5 shrink-0 opacity-0 group-hover/sort:opacity-50 group-focus-visible/sort:opacity-50 pointer-coarse:opacity-50'
    />
  );
}

/**
 * A column's title. `DataTable` makes every sortable header a button that cycles ascending, descending and unsorted
 * on click and draws the arrow itself, so this only names the column; it stays for column definitions written
 * `header: ({ column }) => <DataTableColumnHeader column={column} title='Email' />`.
 */
export function DataTableColumnHeader<TData, TValue>({
  column: _column,
  title,
  className,
  ...props
}: DataTableColumnHeaderProps<TData, TValue>): ReactElement {
  return (
    <span className={cn('truncate', className)} {...props}>
      {title}
    </span>
  );
}
