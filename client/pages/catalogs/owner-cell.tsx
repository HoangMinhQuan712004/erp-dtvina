import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { isCompactPlace, useTablePlace } from '#components/data-table';
import { OwnerPopover } from '#components/owner-transfer/owner-popover';
import { PersonAvatar } from '#components/person-avatar';


/**
 * The owner of a record in a list: avatar and name, or the avatar alone in a compact place (the name is its tooltip and
 * label). Where the viewer may change the owner the name is a button: hover draws its frame, a click or Enter opens the small
 * box under it with the people, and a click on a person hands the record over at once (mock `cn-1-bam-ten`). The click never
 * reaches the row, so it does not open the record.
 */
export function OwnerCell({
  type,
  record,
  id,
  name,
  canChange,
}: {
  readonly type: string;
  readonly record: { readonly id: string; readonly code: string; readonly name: string };
  readonly id: string | null;
  readonly name: string | undefined;
  readonly canChange: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const compact = isCompactPlace(useTablePlace());
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const person = id ? (
    <>
      <PersonAvatar id={id} name={name} size={24} decorative={!compact} />
      {compact ? null : (
        <span className='line-clamp-2 min-w-0 break-words whitespace-normal'>{name}</span>
      )}
    </>
  ) : (
    <span className='text-muted-foreground'>{t('ownerTransfer.noOwner')}</span>
  );
  if (!canChange)
    return id ? (
      <span className='flex max-w-56 min-w-0 items-center gap-2' title={name}>
        {person}
      </span>
    ) : null;
  return (
    <>
      <button
        ref={setButton}
        type='button'
        data-slot='owner-cell-button'
        data-open={open ? 'true' : undefined}
        title={name}
        aria-haspopup='dialog'
        aria-expanded={open}
        aria-label={
          name ? t('ownerTransfer.change', { name }) : t('ownerTransfer.changeUnset')
        }
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
        }}
        className={cn(
          compact ? '' : 'w-[calc(100%+1rem)]',
          '-mx-2 -my-1 flex min-w-0 items-center gap-2 rounded-[8px] border border-transparent px-2 py-1 text-left outline-none',
          'hover:border-border focus-visible:ring-3 focus-visible:ring-ring/50 data-[open=true]:border-primary pointer-coarse:min-h-11',
        )}
      >
        {person}
      </button>
      {open ? (
        // The box is drawn in a portal but its events still travel up the React tree to the row: a click on a person
        // must not open the record.
        <span
          className='contents'
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
          }}
        >
          <OwnerPopover
            type={type}
            record={{ ...record, ownerId: id }}
            {...(name ? { ownerName: name } : {})}
            anchor={button}
            onClose={() => setOpen(false)}
          />
        </span>
      ) : null}
    </>
  );
}
