/** One finished good of an order of several items on a phone (mock `tc-3`): how far it is at each operation and in the warehouse. */
import type { ReactElement } from 'react';

import { ItemThumb } from '#components/item-photo';

import { useCatalogRows } from '../../stock/catalog-rows.js';

export interface GoodColumn {
  readonly key: string;
  readonly label: string;
  readonly text: string;
  /** Done out of what is to make, 0 to 1. */
  readonly part: number;
}

export function GoodCard({
  itemId,
  name,
  under,
  qty,
  uom,
  columns,
  lost,
}: {
  readonly itemId: string;
  readonly name: string;
  readonly under?: string;
  readonly qty: string;
  readonly uom: string;
  readonly columns: readonly GoodColumn[];
  readonly lost?: string;
}): ReactElement {
  const picture = useCatalogRows('item').byId.get(itemId)?.imageFileId;
  return (
    <article
      data-slot='good-card'
      className='overflow-hidden rounded-xl border bg-card'
    >
      <div className='flex items-center gap-3 p-3'>
        <ItemThumb
          itemId={itemId}
          fileId={typeof picture === 'string' ? picture : null}
          size={44}
        />
        <span className='grid min-w-0 flex-1'>
          <b className='text-sm break-words'>{name}</b>
          {under ? (
            <span className='text-13 text-muted-foreground'>{under}</span>
          ) : null}
        </span>
        <span className='shrink-0 whitespace-nowrap'>
          <b className='text-lg tabular-nums'>{qty}</b>{' '}
          <span className='text-13 text-muted-foreground'>{uom}</span>
        </span>
      </div>
      <dl className='grid grid-cols-3 gap-px border-t bg-border'>
        {columns.map((column) => (
          <div
            key={column.key}
            className='grid content-between gap-1 bg-card px-3 py-2'
          >
            <dt className='text-13 text-muted-foreground'>{column.label}</dt>
            <dd className='grid gap-1'>
              <b className='text-base tabular-nums'>{column.text}</b>
              <span
                aria-hidden
                className='h-1 overflow-hidden rounded-full bg-muted'
              >
                <i
                  className={
                    column.part >= 1 - 1e-9
                      ? 'block h-full bg-(--status-success)'
                      : 'block h-full bg-(--status-warning)'
                  }
                  style={{ width: `${Math.min(column.part, 1) * 100}%` }}
                />
              </span>
            </dd>
          </div>
        ))}
        {/* The last row of the grid is filled, so no empty cell shows the line colour. */}
        {columns.length % 3 ? (
          <div
            className={
              columns.length % 3 === 1 ? 'col-span-2 bg-card' : 'bg-card'
            }
          />
        ) : null}
      </dl>
      {lost ? (
        <p className='border-t px-3 py-2 text-sm font-semibold text-destructive'>
          {lost}
        </p>
      ) : null}
    </article>
  );
}
