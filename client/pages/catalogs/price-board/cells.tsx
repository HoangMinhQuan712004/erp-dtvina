/**
 * The two things a row of "Bảng giá" is worked with, the same on the table and on a phone's card: the price and the ⋮
 * menu. What has been typed reaches them through `BoardContext` (`board.ts`), not through the columns: the columns stay as they are
 * while a person types, so no cell is built again and the caret stays where it is.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { MoreVertical } from 'lucide-react';
import type { KeyboardEvent, ReactElement } from 'react';

import { AmountInput } from '#components/amount-input';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { marksFor, showNumber } from '#lib/grouped-number';
import { cn } from '#lib/utils';

import {
  derivedPrice,
  draftKey,
  isChanged,
  mayPrice,
  priceOfDraft,
  SIDES,
  stockUomOf,
  storedPrice,
  type BoardRow,
  type Side,
} from './model';
import { useBoard } from './board';

/** Enter goes to the next box of the same column (Shift Enter to the one before). */
function downColumn(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
  const box = event.currentTarget;
  const root = box.closest('[data-price-board]');
  if (!root) return;
  event.preventDefault();
  const column = [
    ...root.querySelectorAll<HTMLInputElement>(
      `input[data-price-side="${box.dataset.priceSide}"]`,
    ),
  ];
  const next = column[column.indexOf(box) + (event.shiftKey ? -1 : 1)];
  next?.focus();
  next?.select();
}

/**
 * One price. A person who may change it gets a box they type in at once: in the table it looks like any other figure
 * until the pointer or the caret is on it (`boxed` keeps the frame, for a phone's card, which is touched). Anyone else
 * reads plain text.
 */
export function PriceBox({
  row,
  side,
  boxed = false,
}: {
  readonly row: BoardRow;
  readonly side: Side;
  readonly boxed?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { rows, levels, drafts, onType } = useBoard();
  if (!mayPrice(row, side)) return null;
  const draft = drafts.get(draftKey(row, side));
  const stored = storedPrice(row, side);
  const derived = derivedPrice(
    row,
    side,
    drafts.get(draftKey({ item: row.item, uom: stockUomOf(rows, row) }, side)),
  );
  const marks = marksFor(i18n.language);
  const placeholder =
    derived === null ? t('priceBoard.none') : showNumber(derived, marks);
  if (levels[side] !== 'edit')
    return stored === null ? (
      <span className='text-muted-foreground tabular-nums'>{placeholder}</span>
    ) : (
      <span className='tabular-nums'>{showNumber(stored, marks)}</span>
    );
  const changed = draft !== undefined && isChanged(draft);
  const invalid =
    draft !== undefined && priceOfDraft(draft.value) === undefined;
  return (
    <AmountInput
      value={draft ? draft.value : (stored ?? '')}
      onValue={(next) => onType(row, side, next)}
      onKeyDown={downColumn}
      onFocus={(event) => event.currentTarget.select()}
      data-price-side={side}
      data-changed={changed || undefined}
      aria-label={t('priceBoard.boxLabel', {
        side: t(`priceBoard.columns.${side}`),
        name: row.name,
        uom: row.uomName,
      })}
      aria-invalid={invalid || undefined}
      autoComplete='off'
      // The column takes its width from the class below, not from a text box's own twenty characters.
      size={1}
      placeholder={placeholder}
      className={cn(
        // The room under the box keeps Enter from walking under the save bar.
        'scroll-mb-24 text-right text-[13px] tabular-nums md:text-[13px]',
        boxed
          ? 'h-[44px] px-3'
          : 'h-9 min-w-22 rounded-md border-transparent px-[3px] hover:border-input pointer-coarse:h-11 dark:bg-transparent',
        changed && 'bg-primary/10 dark:bg-primary/20',
        invalid && 'border-destructive! bg-destructive/10 dark:bg-destructive/20',
      )}
    />
  );
}

export function RowMenu({
  row,
  className,
}: {
  readonly row: BoardRow;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { levels, onAddUnit, onClear } = useBoard();
  if (!SIDES.some((side) => levels[side] === 'edit' && mayPrice(row, side)))
    return null;
  // Laid out as `RowActions` draws its ⋮, so the button adds nothing to the row's height under a finger.
  return (
    <div
      data-slot='row-actions'
      className='flex items-center justify-end whitespace-nowrap'
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              className={cn('text-muted-foreground', className)}
              aria-label={t('priceBoard.rowMenu', { name: row.name })}
            />
          }
        >
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='min-w-56'>
          {row.moreUnits.length ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                {t('priceBoard.addUnit')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className='min-w-32'>
                {row.moreUnits.map((unit) => (
                  <DropdownMenuItem
                    key={unit.uom}
                    onClick={() => onAddUnit(row, unit)}
                  >
                    {unit.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : (
            <DropdownMenuItem disabled>
              {t('priceBoard.addUnit')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => onClear(row)}>
            {t('priceBoard.clearRow')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
