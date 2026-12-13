import type { ComponentProps, ReactElement } from 'react';
import { cn } from 'cn';

import { Table } from '#components/ui/table';

/**
 * A dense table for short lists of settings rows (docs/design/vong-3-day-dan.md, rules 17 and 20): the sizes of
 * record-layout.md rule 22: rows 32px (44px under a finger), cell padding 10px, text 13px, heading 30px at 12px in the
 * muted colour, and a thin vertical line between columns. A list that can grow, or needs sorting, column settings,
 * filtering or paging, is a `DataTable`; this one is only for a few fixed rows a page owns outright (devices, keys).
 * It sits in `DenseTableFrame` so the corners and the border are one frame (8px radius).
 */
export const DENSE_TABLE_CLASS =
  'text-[13px] [&_td]:h-8 [&_td]:px-2.5 [&_td]:py-0 [&_th]:h-[30px] [&_th]:px-2.5 [&_th]:py-0 [&_th]:text-xs [&_th]:font-medium [&_th]:normal-case pointer-coarse:[&_td]:h-11 [&_td]:border-border [&_th]:border-border [&_td]:border-r [&_th]:border-r [&_td:last-child]:border-r-0 [&_th:last-child]:border-r-0';

export function DenseTable({
  className,
  ...props
}: ComponentProps<typeof Table>): ReactElement {
  return <Table className={cn(DENSE_TABLE_CLASS, className)} {...props} />;
}

/** The one frame around a dense table (or a title bar and a table). */
export function DenseTableFrame({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      className={cn('bg-card overflow-hidden rounded-lg border', className)}
      {...props}
    />
  );
}
