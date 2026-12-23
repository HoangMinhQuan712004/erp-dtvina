import type { ReactElement } from 'react';

import { cn } from '#lib/utils';

export interface TakeColumn<Row> {
  readonly key: string;
  readonly title: string;
  readonly value: (row: Row) => string;
  /** A figure: stands at the right. */
  readonly end?: boolean;
}

/**
 * The records a short form takes lines from (quotations into an order, orders into a delivery note): a table with a box to
 * tick, one card each on a narrow dialog. The first column names the record.
 */
export function TakeChoices<Row extends { readonly id: string }>({
  rows,
  columns,
  chosen,
  onChosen,
}: {
  readonly rows: readonly Row[];
  readonly columns: readonly TakeColumn<Row>[];
  readonly chosen: readonly string[];
  readonly onChosen: (next: readonly string[]) => void;
}): ReactElement {
  const [name, ...rest] = columns;
  const box = (row: Row): ReactElement => (
    <input
      type='checkbox'
      className='size-4 accent-primary'
      aria-label={name?.value(row)}
      checked={chosen.includes(row.id)}
      onChange={(event) =>
        onChosen(
          event.target.checked
            ? [...chosen, row.id]
            : chosen.filter((id) => id !== row.id),
        )
      }
    />
  );
  return (
    <div className='@container/choices min-w-0'>
      <table className='hidden w-full border-collapse text-sm @min-[34rem]/choices:table'>
        <thead>
          <tr className='border-b text-13 text-muted-foreground'>
            <th className='w-8 py-2' />
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(
                  'border-l px-2 py-2 font-medium',
                  column.end ? 'text-right' : 'text-left',
                )}
              >
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className='h-11 border-b'>
              <td>{box(row)}</td>
              {columns.map((column, at) => (
                <td
                  key={column.key}
                  className={cn(
                    'border-l px-2 tabular-nums',
                    // A number or a day reads in one piece; a name may wrap.
                    !/\s/u.test(column.value(row)) && 'whitespace-nowrap',
                    at === 0 && 'font-medium',
                    column.end && 'text-right',
                  )}
                >
                  {column.value(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className='grid gap-2 @min-[34rem]/choices:hidden'>
        {rows.map((row) => (
          <li key={row.id}>
            <label className='flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm'>
              {box(row)}
              <span className='grid min-w-0 flex-1 gap-0.5'>
                <span className='font-medium tabular-nums'>
                  {name?.value(row)}
                </span>
                {rest.map((column) => (
                  <span key={column.key} className='flex justify-between gap-3'>
                    <span className='text-muted-foreground'>
                      {column.title}
                    </span>
                    <span className='min-w-0 text-right break-words tabular-nums'>
                      {column.value(row)}
                    </span>
                  </span>
                ))}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
