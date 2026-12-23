/** "Bảng giá" on a phone (mau-bang-gia 390): one card per row, the two price boxes side by side, 44px to touch. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { marksFor, showNumber } from '#lib/grouped-number';

import { PriceBox, RowMenu, type RowActions } from './cells';
import {
  draftKey,
  SIDES,
  stockUomOf,
  type BoardRow,
  type Drafts,
  type Levels,
} from './model';

export function PriceCards({
  rows,
  levels,
  drafts,
  noGroups,
  actions,
}: {
  readonly rows: readonly BoardRow[];
  readonly levels: Levels;
  readonly drafts: Drafts;
  readonly noGroups: boolean;
  readonly actions: RowActions;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const sides = SIDES.filter(
    (side) => levels[side] === 'view' || levels[side] === 'edit',
  );
  return (
    <ul className='flex flex-col gap-[13px]'>
      {rows.map((row) => {
        const line = [
          noGroups ? null : row.groupName,
          t('priceBoard.unit', { uom: row.uomName }),
          row.lastRate === null || row.lastRate === undefined
            ? null
            : t('priceBoard.last', {
                price: showNumber(row.lastRate, marksFor(i18n.language)),
              }),
        ]
          .filter(Boolean)
          .join(', ');
        const stock = { item: row.item, uom: stockUomOf(rows, row) };
        return (
          <li
            key={`${row.item}:${row.uom}`}
            data-row={row.code}
            data-uom={row.uomName}
            className='relative rounded-[14px] border border-border bg-card px-3.5 py-[13px]'
          >
            {/* The menu sits in the corner: the line under the name keeps the card's whole width. */}
            <div className='pr-9 text-[15px] font-semibold break-words'>
              {row.name}
            </div>
            <div className='mt-0.5 text-[13px] text-muted-foreground'>
              {line}
            </div>
            <RowMenu
              row={row}
              levels={levels}
              onAddUnit={actions.onAddUnit}
              onClear={actions.onClear}
              className='absolute top-1 right-1 size-11'
            />
            <div className='mt-2 grid grid-cols-2 gap-2.5'>
              {sides.map((side) => (
                <label key={side} className='min-w-0'>
                  <span className='mb-1 block text-[13px] text-muted-foreground'>
                    {t(`priceBoard.columns.${side}`)}
                  </span>
                  <PriceBox
                    row={row}
                    side={side}
                    level={levels[side]}
                    draft={drafts.get(draftKey(row, side))}
                    stockDraft={drafts.get(draftKey(stock, side))}
                    onType={actions.onType}
                    className='h-[44px] px-3'
                  />
                </label>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
