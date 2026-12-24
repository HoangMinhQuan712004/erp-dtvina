/**
 * One card of "Bảng giá" on a phone, laid out as the item list's card: picture and code with the ⋮ menu, the name, a
 * muted line, then the two prices side by side, 44px to touch.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { ItemThumb } from '#components/item-photo';
import { marksFor, showNumber } from '#lib/grouped-number';

import { PriceBox } from './cells';
import type { BoardRow, Side } from './model';

export function PriceCard({
  row,
  sides,
  hideCode,
  noGroups,
  actions,
}: {
  readonly row: BoardRow;
  /** The sides the person sees. */
  readonly sides: readonly Side[];
  readonly hideCode: boolean;
  readonly noGroups: boolean;
  readonly actions: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const line = [
    noGroups ? null : row.groupName,
    row.uomName,
    row.lastRate === null || row.lastRate === undefined
      ? null
      : t('priceBoard.last', {
          price: showNumber(row.lastRate, marksFor(i18n.language)),
        }),
  ].filter(Boolean);
  return (
    <div
      data-slot='price-card'
      data-row={row.code}
      data-uom={row.uomName}
      className='relative flex flex-col gap-1 rounded-lg border border-border bg-card py-2 pr-3 pl-3 text-sm'
    >
      <div className='-mr-2 flex min-h-11 items-center gap-2'>
        <ItemThumb itemId={row.item} fileId={row.imageFileId ?? null} />
        <span className='min-w-0 font-semibold break-words tabular-nums'>
          {hideCode ? row.name : row.code}
        </span>
        <span className='ml-auto'>{actions}</span>
      </div>
      {hideCode ? null : <span className='break-words'>{row.name}</span>}
      <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground'>
        {line.map((piece) => (
          <span key={piece} className='max-w-full truncate'>
            {piece}
          </span>
        ))}
      </span>
      <div className='mt-1 grid grid-cols-2 gap-2.5'>
        {sides.map((side) => (
          <label key={side} className='min-w-0'>
            <span className='mb-1 block text-[13px] text-muted-foreground'>
              {t(`priceBoard.columns.${side}`)}
            </span>
            <PriceBox row={row} side={side} boxed />
          </label>
        ))}
      </div>
    </div>
  );
}
