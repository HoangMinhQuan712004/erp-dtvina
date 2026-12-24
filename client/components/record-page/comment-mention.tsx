import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, RefObject } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { cn } from '#lib/utils';

import type { PersonRef } from './model.js';

/**
 * The "@" suggestions: a floating list anchored to the comment box, as wide as the box, above it (the box stands at the
 * bottom), never clipped by the column or the screen. The caret stays in the text box: the list takes no focus and
 * `aria-activedescendant` names the active row.
 */
export function MentionPopup({
  anchor,
  open,
  id,
  options,
  active,
  hidden,
  onPick,
}: {
  readonly anchor: RefObject<HTMLElement | null>;
  readonly open: boolean;
  readonly id: string;
  readonly options: readonly PersonRef[];
  readonly active: number;
  readonly hidden: boolean;
  readonly onPick: (person: PersonRef) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PopoverPrimitive.Root open={open}>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchor}
          side='top'
          align='start'
          sideOffset={4}
          className='isolate z-50'
        >
          <PopoverPrimitive.Popup
            id={id}
            role='listbox'
            data-slot='record-mention-list'
            aria-label={t('recordPage.comments.mentionList')}
            initialFocus={false}
            finalFocus={false}
            className='z-50 max-h-64 w-(--anchor-width) max-w-sm min-w-60 overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden'
          >
            {options.map((person, index) => (
              <div
                key={person.id}
                id={`${id}-${index}`}
                role='option'
                aria-selected={index === active}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2',
                  index === active && 'bg-accent',
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onPick(person);
                }}
              >
                <PersonAvatar
                  id={person.id}
                  name={person.name}
                  size={32}
                  decorative
                />
                <span className='min-w-0 py-1'>
                  <span className='block font-medium break-words'>
                    {person.name}
                  </span>
                  {person.detail ? (
                    <span className='block truncate text-xs text-muted-foreground'>
                      {person.detail}
                    </span>
                  ) : null}
                </span>
              </div>
            ))}
            {hidden ? (
              <div
                role='option'
                aria-selected={false}
                aria-disabled
                className='flex min-h-9 items-center px-2 text-muted-foreground'
              >
                {t('recordPage.comments.mentionHidden')}
              </div>
            ) : null}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
