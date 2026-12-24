/**
 * "Người làm": who holds a piece of work, and the list to choose from (mockup cv-phong). The people stand with the one
 * holding least work first; "Tôi tự làm" and "Chia theo từng món" close the list.
 */
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, CornerDownRight } from 'lucide-react';
import {
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail/layout';
import { PersonAvatar } from '#components/person-avatar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { Skeleton } from '#components/ui/skeleton';

import { useUnitPeople } from './data.js';

export interface PickerChoice {
  readonly userId: string;
  readonly name: string;
  readonly self: boolean;
}

/** The body of the list, shared by the table's cell, the drawer and the bulk dialog. */
export function PeopleList({
  unitId,
  returnedById,
  current,
  onPick,
  onSplit,
}: {
  readonly unitId: string;
  readonly returnedById?: string | null | undefined;
  readonly current?: string | null | undefined;
  readonly onPick: (choice: PickerChoice) => void;
  readonly onSplit?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const me = useAuthentication().session?.user.id;
  const people = useUnitPeople(unitId);
  if (!people)
    return (
      <div className='grid gap-2 p-1' aria-busy='true'>
        <Skeleton className='h-10 w-full' />
        <Skeleton className='h-10 w-full' />
      </div>
    );
  const others = people.filter((person) => person.id !== me);
  const mine = people.find((person) => person.id === me);
  return (
    <div role='listbox' aria-label={t('workPage.picker.title')}>
      {others.map((person, index) => {
        const returned = person.id === returnedById;
        const word =
          index === 0 && !returned
            ? t('workPage.picker.least')
            : returned
              ? t('workPage.picker.returned')
              : t(`workPage.picker.${person.role}`);
        return (
          <button
            key={person.id}
            type='button'
            role='option'
            aria-selected={current === person.id}
            onClick={() =>
              onPick({ userId: person.id, name: person.name, self: false })
            }
            className={cn(
              'flex min-h-12 w-full items-center gap-3 rounded-lg px-2.5 py-1 text-left outline-none hover:bg-accent focus-visible:bg-accent',
              index === 0 && !returned && 'bg-accent',
              current === person.id && 'ring-1 ring-primary ring-inset',
            )}
          >
            <PersonAvatar
              id={person.id}
              name={person.name}
              size={32}
              decorative
            />
            <span className='min-w-0 flex-1 leading-[1.125rem]'>
              <span className='block truncate font-semibold'>
                {person.name}
              </span>
              <span
                className={cn(
                  'block truncate text-[0.8125rem]',
                  returned
                    ? 'text-tone-rose-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {word}
              </span>
            </span>
            <span className='shrink-0 text-muted-foreground tabular-nums'>
              {person.open
                ? t('workPage.picker.open', { count: person.open })
                : t('workPage.picker.free')}
            </span>
          </button>
        );
      })}
      <div className='my-1.5 border-t' />
      {mine ? (
        <button
          type='button'
          onClick={() => onPick({ userId: mine.id, name: mine.name, self: true })}
          className='flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left font-semibold outline-none hover:bg-accent focus-visible:bg-accent'
        >
          <PersonAvatar id={mine.id} name={mine.name} size={32} decorative />
          {t('workPage.actions.selfAssign')}
        </button>
      ) : null}
      {onSplit ? (
        <button
          type='button'
          onClick={onSplit}
          className='flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left font-semibold outline-none hover:bg-accent focus-visible:bg-accent'
        >
          <span className='flex w-8 justify-center text-muted-foreground'>
            <CornerDownRight className='size-4' aria-hidden />
          </span>
          {t('workPage.actions.splitByLine')}
        </button>
      ) : null}
    </div>
  );
}

/**
 * The cell: the person who holds the work, or "Chọn người" in amber while nobody does. One click opens the list, the
 * second gives the work.
 */
export function AssigneePicker({
  unitId,
  assignee,
  returnedById,
  disabled,
  label,
  onPick,
  onSplit,
  className,
  question,
}: {
  readonly unitId: string;
  readonly assignee: { readonly id: string; readonly name: string } | null;
  readonly returnedById?: string | null | undefined;
  readonly disabled?: boolean;
  /** What the empty cell says; "Chọn người" by default. */
  readonly label?: ReactNode;
  readonly onPick: (choice: PickerChoice) => void;
  readonly onSplit?: (() => void) | undefined;
  readonly className?: string;
  /** The heading of the sheet a phone opens instead: "Ai làm cho Nhựa Bình Minh Phát?". */
  readonly question?: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const phone = useMediaQuery('(max-width: 767px)');
  const list = open ? (
    <PeopleList
      unitId={unitId}
      returnedById={returnedById}
      current={assignee?.id}
      onPick={(choice) => {
        setOpen(false);
        onPick(choice);
      }}
      onSplit={
        onSplit
          ? () => {
              setOpen(false);
              onSplit();
            }
          : undefined
      }
    />
  ) : null;
  const button = (children?: ReactNode) => (
    <button
      type='button'
      disabled={disabled}
      data-slot='work-assignee'
      data-empty={assignee ? undefined : true}
      onClick={(event) => {
        event.stopPropagation();
        if (phone) setOpen(true);
      }}
      className={cn(
        'flex min-h-10 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left font-normal outline-none pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:ring-2 data-popup-open:ring-primary',
        assignee
          ? 'hover:bg-accent'
          : 'border border-tone-amber-border bg-tone-amber-surface/60 font-semibold text-tone-amber-foreground',
        className,
      )}
    >
      {children}
    </button>
  );
  const face = (
    <>
        {assignee ? (
          <>
            <PersonAvatar
              id={assignee.id}
              name={assignee.name}
              size={24}
              className='size-6.5'
              decorative
            />
            <span className='min-w-0 flex-1 truncate'>{assignee.name}</span>
          </>
        ) : (
          <span className='min-w-0 flex-1 truncate'>
            {label ?? t('workPage.picker.choose')}
          </span>
        )}
      <ChevronDown
        className='size-4 shrink-0 text-muted-foreground'
        aria-hidden
      />
    </>
  );
  if (phone)
    return (
      <>
        {button(face)}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side='bottom'
            className='max-h-[85svh] gap-1 overflow-y-auto p-3'
            onClick={(event) => event.stopPropagation()}
          >
            <SheetHeader className='px-1 pt-1 pb-2'>
              <SheetTitle>{question ?? t('workPage.picker.title')}</SheetTitle>
            </SheetHeader>
            {list}
          </SheetContent>
        </Sheet>
      </>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={button(face)} />
      <PopoverContent
        align='end'
        className='w-[20.5rem] gap-0 p-1.5'
        onClick={(event) => event.stopPropagation()}
      >
        {list}
      </PopoverContent>
    </Popover>
  );
}
