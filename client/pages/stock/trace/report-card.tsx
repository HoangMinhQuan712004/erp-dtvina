import { flexRender, type Row } from '@tanstack/react-table';
import type { ReactNode } from 'react';

/**
 * The phone card of a report row (mobile.md M3.1): the first column is its heading and every other column a "label, value" pair, so
 * what a wide table shows beside the screen's edge is read in one column. A module-level function: it reads nothing but the row.
 */
export function reportCard<TData>(row: Row<TData>): ReactNode {
  const cells = row.getVisibleCells();
  const [head, ...rest] = cells;
  return (
    <div className='flex w-full flex-col gap-2 rounded-lg border p-3 text-sm'>
      {head ? (
        <div className='font-medium break-words [overflow-wrap:anywhere]'>
          {flexRender(head.column.columnDef.cell, head.getContext())}
        </div>
      ) : null}
      <dl className='grid grid-cols-2 gap-x-3 gap-y-1.5'>
        {/* A pair with nothing to say is left out, so no label stands over an empty line (a lot with no expiry date, a lot in use). */}
        {rest
          .filter((cell) => {
            const value: unknown = cell.getValue();
            return value !== '' && value !== null && value !== undefined;
          })
          .map((cell) => (
          <div key={cell.id} className='flex min-w-0 flex-col'>
            <dt className='text-xs text-muted-foreground'>
              {cell.column.columnDef.meta?.label ?? cell.column.id}
            </dt>
            <dd className='min-w-0 break-words [&_.text-right]:text-left'>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
