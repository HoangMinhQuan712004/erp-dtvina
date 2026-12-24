import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardListIcon,
  HandCoinsIcon,
  PackageCheckIcon,
  ShoppingBasketIcon,
  TruckIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { ItemThumb } from '#components/item-photo/item-thumb';

import { isMoney, type Kind, type WorkRow } from './model.js';
import { ROW, useRoomy, useRowText } from './row-text.js';

const KIND_ICON: Record<Kind, LucideIcon> = {
  deliver: TruckIcon,
  receive: PackageCheckIcon,
  request: ShoppingBasketIcon,
  makeOrder: ClipboardListIcon,
  issue: ClipboardListIcon,
  receiveMade: PackageCheckIcon,
  work: ClipboardListIcon,
  collect: HandCoinsIcon,
  pay: WalletIcon,
  expired: ClipboardListIcon,
  expiring: ClipboardListIcon,
  short: ShoppingBasketIcon,
  other: ClipboardListIcon,
};

/** The picture of a row: the item's photo, else a drawing of what the work is. */
export function RowPicture({
  row,
  kind,
}: {
  readonly row: WorkRow;
  readonly kind: Kind;
}): ReactElement {
  const roomy = useRoomy();
  const Icon = KIND_ICON[kind];
  if (row.item && !isMoney(kind))
    return (
      <ItemThumb
        itemId={row.item.id}
        fileId={row.item.imageFileId}
        size={roomy ? 38 : 32}
        className='rounded-[9px]'
      />
    );
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-[32px] shrink-0 place-items-center rounded-[9px] max-lg:size-[38px]',
        isMoney(kind)
          ? 'bg-tone-green-surface text-tone-green-foreground'
          : 'bg-muted text-muted-foreground',
      )}
    >
      <Icon className='size-4 max-lg:size-5' />
    </span>
  );
}

/** One row of work: the picture, what to do and for whom, and how late (or the day). Pressing it goes to the work. */
export function WorkLine({
  row,
  currency,
  right,
}: {
  readonly row: WorkRow;
  readonly currency: string;
  /** What stands at the right; the days late when left out. */
  readonly right?: string;
}): ReactElement {
  const { t } = useTranslation();
  const text = useRowText(currency)(row);
  return (
    <Link
      // The work itself, the place the button of the module's board goes to; the record when the person has no button.
      to={row.action?.to ?? row.to}
      className={ROW}
    >
      <RowPicture row={row} kind={text.kind} />
      <span className='flex min-w-0 flex-1 flex-col'>
        <span
          title={text.title}
          className='truncate text-13 leading-4.5 font-semibold max-lg:text-15 max-lg:leading-5'
        >
          {text.title}
        </span>
        <span
          title={text.sub}
          className='truncate text-12 leading-4 text-muted-foreground max-lg:text-14 max-lg:leading-5'
        >
          {text.sub}
        </span>
      </span>
      {right !== undefined ? (
        <span className='shrink-0 text-13 font-semibold text-muted-foreground tabular-nums max-lg:text-14'>
          {right}
        </span>
      ) : row.late > 0 ? (
        <span className='shrink-0 text-13 font-semibold text-destructive tabular-nums max-lg:text-14'>
          {t('homeFactory.days', { count: row.late })}
        </span>
      ) : null}
    </Link>
  );
}
