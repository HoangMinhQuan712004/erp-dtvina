/**
 * The two things a row of "Bảng giá" is worked with, the same on the table and on a phone's card: the price box and
 * the ⋮ menu.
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
  isChanged,
  mayPrice,
  priceOfDraft,
  SIDES,
  storedPrice,
  type BoardRow,
  type Draft,
  type Levels,
  type MoreUnit,
  type Side,
} from './model';

export interface RowActions {
  readonly onType: (
    row: BoardRow,
    side: Side,
    value: number | string,
  ) => void;
  readonly onAddUnit: (row: BoardRow, unit: MoreUnit) => void;
  readonly onClear: (row: BoardRow) => void;
}

/** Enter goes to the next box of the same column (Shift Enter to the one before). */
function downColumn(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
  const box = event.currentTarget;
  const root = box.closest('[data-price-board]');
  if (!root) return;
  event.preventDefault();
  const column = [
    ...root.querySelectorAll<HTMLInputElement>(
      `input[data-price-side="${box.dataset.priceSide}"]:not(:disabled):not([readonly])`,
    ),
  ];
  const next = column[column.indexOf(box) + (event.shiftKey ? -1 : 1)];
  next?.focus();
  next?.select();
}

export function PriceBox({
  row,
  side,
  level,
  draft,
  stockDraft,
  onType,
  className,
}: {
  readonly row: BoardRow;
  readonly side: Side;
  readonly level: Levels[Side];
  readonly draft: Draft | undefined;
  /** The draft of the stock unit's box, which a unit without a price of its own is converted from. */
  readonly stockDraft: Draft | undefined;
  readonly onType: RowActions['onType'];
  readonly className?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const usable = mayPrice(row, side);
  const value = draft ? draft.value : (storedPrice(row, side) ?? '');
  const derived = derivedPrice(row, side, stockDraft);
  const changed = draft !== undefined && isChanged(draft);
  const invalid = draft !== undefined && priceOfDraft(draft.value) === undefined;
  return (
    <AmountInput
      value={value}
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
      disabled={!usable}
      readOnly={level !== 'edit'}
      tabIndex={level !== 'edit' ? -1 : undefined}
      placeholder={
        !usable
          ? ''
          : derived === null
            ? t('priceBoard.none')
            : showNumber(derived, marksFor(i18n.language))
      }
      className={cn(
        'h-[36px] rounded-[9px] px-2.5 text-right text-sm font-semibold tabular-nums placeholder:font-normal placeholder:text-muted-foreground',
        level !== 'edit' && usable && 'bg-muted/50',
        !usable && 'bg-muted',
        changed && 'border-primary bg-primary/5',
        className,
      )}
    />
  );
}

export function RowMenu({
  row,
  levels,
  onAddUnit,
  onClear,
  className,
}: {
  readonly row: BoardRow;
  readonly levels: Levels;
  readonly onAddUnit: RowActions['onAddUnit'];
  readonly onClear: RowActions['onClear'];
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!SIDES.some((side) => levels[side] === 'edit' && mayPrice(row, side)))
    return null;
  return (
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
  );
}
