import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, Check, Search } from 'lucide-react';
import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';

import { groupPeople, type OwnerCandidate } from './model.js';
import { useOwnerCandidates } from './use-candidates.js';

/** The search box of the new-owner list: the cursor is in it from the start (a person types a name at once). */
export function PersonSearch({
  value,
  onChange,
  inputRef,
  onArrowDown,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly onArrowDown?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <label className='flex h-9.5 shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 pointer-coarse:h-11.5'>
      <Search aria-hidden className='size-4 shrink-0' />
      <input
        ref={inputRef}
        autoFocus
        type='search'
        role='combobox'
        aria-expanded
        aria-label={t('ownerTransfer.search')}
        placeholder={t('ownerTransfer.search')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            onArrowDown?.();
          }
        }}
        // 16px on a touch screen: a smaller one makes a phone zoom in on focus.
        className='min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:text-base [&::-webkit-search-cancel-button]:appearance-none'
      />
    </label>
  );
}

/**
 * The people who may receive, grouped by department as the server ordered them, more loaded when the end comes into
 * view. `onPick` is the whole interaction: the caller decides what picking means (change at once, or choose).
 */
export function PeopleList({
  type,
  search,
  held,
  selectedId,
  currentOwnerId,
  adding,
  onPick,
  listRef,
}: {
  readonly type: string;
  readonly search: string;
  /** The short word after a number the person holds ("khách"). */
  readonly held: string;
  readonly selectedId?: string | null;
  /** The person who holds the record now (one record): ticked. */
  readonly currentOwnerId?: string | null;
  /** How many more the person would hold after the change; the row reads "9 → 12 khách". */
  readonly adding?: (person: OwnerCandidate) => number;
  readonly onPick: (person: OwnerCandidate) => void;
  readonly listRef?: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const { t } = useTranslation();
  const { people, loading, failed, hasMore, more, retry } = useOwnerCandidates(
    type,
    search,
    true,
  );
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!node || !hasMore || loading) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) more();
      },
      { rootMargin: '120px' },
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [hasMore, loading, more, people.length]);

  const move = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[data-person]'),
    ];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to = rows[at + (event.key === 'ArrowDown' ? 1 : -1)];
    event.preventDefault();
    to?.focus();
  };

  if (failed && !people.length)
    return (
      <div className='flex flex-col items-start gap-2 px-2.5 py-3 text-sm text-muted-foreground'>
        <p>{t('ownerTransfer.loadFailed')}</p>
        <Button size='sm' variant='outline' onClick={retry}>
          {t('ownerTransfer.retry')}
        </Button>
      </div>
    );
  if (!people.length && loading)
    return (
      <div aria-busy className='grid gap-1 px-1 py-1'>
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className='flex h-12.5 items-center gap-3 px-2.5'>
            <span className='size-8 animate-pulse rounded-full bg-muted' />
            <span className='grid flex-1 gap-1.5'>
              <span className='h-3 w-32 animate-pulse rounded bg-muted' />
              <span className='h-2.5 w-20 animate-pulse rounded bg-muted' />
            </span>
          </div>
        ))}
      </div>
    );
  if (!people.length)
    return (
      <p role='status' className='px-2.5 py-4 text-sm text-muted-foreground'>
        {search.trim()
          ? t('ownerTransfer.noMatch', { q: search.trim() })
          : t('ownerTransfer.nobody')}
      </p>
    );
  return (
    <div ref={listRef} onKeyDown={move} role='listbox' aria-label={t('ownerTransfer.people')}>
      {groupPeople(people).map((group) => (
        <section key={`${group.key}:${group.people[0]?.id}`} aria-label={group.title ?? t('ownerTransfer.noUnit')}>
          <h4 className='px-2.5 pt-2.5 pb-1 text-xs font-semibold text-muted-foreground'>
            {group.title ?? t('ownerTransfer.noUnit')}
          </h4>
          {group.people.map((person) => {
            const chosen = selectedId === person.id;
            const current = currentOwnerId === person.id;
            const extra = chosen ? (adding?.(person) ?? 0) : 0;
            const sub =
              person.teamTitle ??
              person.jobTitle ??
              (person.position ? t(`ownerTransfer.position.${person.position}`) : '');
            return (
              <button
                key={person.id}
                type='button'
                role='option'
                aria-selected={chosen || current}
                data-person={person.id}
                onClick={() => onPick(person)}
                className={cn(
                  'flex min-h-12.5 w-full items-center gap-3 rounded-lg px-2.5 py-1 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-14.5',
                  (chosen || current) && 'bg-primary/10 hover:bg-primary/10',
                )}
              >
                <PersonAvatar id={person.id} name={person.name} size={32} decorative />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='truncate text-sm leading-snug font-semibold'>{person.name}</span>
                  {sub ? (
                    <span className='truncate text-[0.8125rem] text-muted-foreground'>{sub}</span>
                  ) : null}
                </span>
                <span className='flex shrink-0 items-center gap-1 text-[0.8125rem] text-muted-foreground tabular-nums'>
                  {extra > 0 ? (
                    <>
                      {person.count}
                      <ArrowRight aria-hidden className='size-3.5' />
                      <strong className='font-bold text-primary'>{person.count + extra}</strong>
                    </>
                  ) : (
                    person.count
                  )}
                  {' '}
                  {held}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'grid size-5 shrink-0 place-items-center rounded-[6px]',
                    chosen || current ? 'bg-primary text-primary-foreground' : '',
                  )}
                >
                  {chosen || current ? <Check className='size-3.5' strokeWidth={3} /> : null}
                </span>
              </button>
            );
          })}
        </section>
      ))}
      {hasMore ? <div ref={end} aria-hidden className='h-6' /> : null}
      {failed ? (
        <div className='px-2.5 py-2'>
          <Button size='sm' variant='outline' onClick={more}>
            {t('ownerTransfer.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
