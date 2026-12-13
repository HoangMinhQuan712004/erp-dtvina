import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon, XIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  type ClipboardEvent,
  type ReactElement,
} from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import {
  pastedLines,
  type PeoplePage,
  type ResolveAnswer,
} from './organization/model.js';

/** One person in the field. */
export interface ChipPerson {
  readonly id: string;
  readonly name: string;
}

/** Keystrokes inside this window make one search. */
const SEARCH_DELAY_MS = 250;
/** The most lines one paste sends (the route's own limit). */
const PASTE_LINES = 200;
/** How many people one search lists. */
const SEARCH_ROWS = 8;

/**
 * "Người" of the Xếp vào đơn vị dialogs (storage/ui-workflow/vong-3/cai-dat-5-man-v2/02-xep-don-vi-1440.png): the
 * people as chips, each with a × that takes them out, then a dashed "Thêm hoặc dán danh sách email" that opens a box.
 * In the box, typing searches by name, username or address (`GET /org/people`, twelve at a time, never the whole
 * directory); pasting several lines or addresses at once is matched by the server (`POST /org/members/resolve`, as the
 * Add people dialog does) and the people it finds are added as chips, with a line saying how many lines it could not
 * use. Disabled accounts are never added. One field for Tổ chức and for Người dùng, so the two dialogs read alike.
 */
export function PeopleChipsField({
  label,
  people,
  onChange,
  disabled,
  addLabel,
}: {
  /** The label above the chips: "Người 2". */
  readonly label: string;
  readonly people: readonly ChipPerson[];
  readonly onChange: (next: readonly ChipPerson[]) => void;
  readonly disabled?: boolean;
  /** Replaces the trigger's text. */
  readonly addLabel?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [found, setFound] = useState<{
    readonly query: string;
    readonly rows: readonly (ChipPerson & { readonly email: string | null })[];
    readonly failed?: boolean;
  }>();
  const [note, setNote] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebounced(query.trim()),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [query]);
  // An emptied box shows no results at once, rather than a pause later.
  const searched = query.trim() === '' ? '' : debounced;
  useEffect(() => {
    if (!open || !searched) return;
    const controller = new AbortController();
    void api
      .request<PeoplePage>({
        path: 'org/people',
        query: { q: searched, limit: SEARCH_ROWS },
        signal: controller.signal,
      })
      .then(
        (page) =>
          setFound({
            query: searched,
            rows: page.data
              .filter((row) => !row.disabled)
              .map((row) => ({ id: row.id, name: row.name, email: row.email })),
          }),
        () => {
          if (!controller.signal.aborted)
            setFound({ query: searched, rows: [], failed: true });
        },
      );
    return () => controller.abort();
  }, [api, open, searched]);

  const picked = new Set(people.map((person) => person.id));
  const shown =
    found && found.query === searched
      ? found.rows.filter((row) => !picked.has(row.id))
      : undefined;

  const add = (more: readonly ChipPerson[]) => {
    const fresh = more.filter((person) => !picked.has(person.id));
    if (fresh.length) onChange([...people, ...fresh]);
  };
  const paste = async (text: string) => {
    setBusy(true);
    setNote(undefined);
    try {
      const lines = pastedLines(text);
      const answer = await api.request<{ data: ResolveAnswer }>({
        path: 'org/members/resolve',
        method: 'POST',
        json: { lines: lines.slice(0, PASTE_LINES) },
      });
      const { matched, alreadyMember, unknown, disabled: off } = answer.data;
      // With no unit named, the server calls everyone a stranger; "already a member" cannot happen, kept for safety.
      const fresh = [...matched, ...alreadyMember].filter(
        (person) => !picked.has(person.id),
      );
      add(fresh.map((person) => ({ id: person.id, name: person.name })));
      const skipped = unknown.length + off.length;
      setNote(
        skipped
          ? t('usersRedo.peopleField.pastedSkipped', {
              added: fresh.length,
              count: skipped,
              lines: [...unknown, ...off.map((person) => person.name)]
                .slice(0, 3)
                .join(', '),
            })
          : t('usersRedo.peopleField.pastedAdded', { count: fresh.length }),
      );
      setQuery('');
    } catch {
      setNote(t('usersRedo.peopleField.failed'));
    } finally {
      setBusy(false);
    }
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    // One word is typed text; several lines or addresses are a list for the server to match.
    if (pastedLines(text).length < 2 && !/\s/u.test(text.trim())) return;
    event.preventDefault();
    void paste(text.replace(/\s+/gu, '\n'));
  };

  return (
    <div className='flex flex-col gap-1.5' data-slot='people-chips-field'>
      <span id={`${id}-label`} className='text-sm text-muted-foreground'>
        {label}
      </span>
      <ul
        aria-labelledby={`${id}-label`}
        className='flex flex-wrap items-center gap-1.5'
      >
        {people.map((person) => (
          <li
            key={person.id}
            className='inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md border bg-background py-0.5 pr-1 pl-1.5 text-sm'
          >
            <PersonAvatar
              id={person.id}
              name={person.name}
              size={24}
              decorative
            />
            <span className='min-w-0 break-words'>{person.name}</span>
            <button
              type='button'
              className='inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50'
              aria-label={t('usersRedo.peopleField.remove', {
                name: person.name,
              })}
              disabled={disabled}
              onClick={() =>
                onChange(people.filter((other) => other.id !== person.id))
              }
            >
              <XIcon aria-hidden className='size-3.5' />
            </button>
          </li>
        ))}
        <li>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              disabled={disabled}
              className='inline-flex min-h-8 items-center gap-1.5 rounded-md border border-dashed px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50'
            >
              <PlusIcon aria-hidden className='size-3.5' />
              {addLabel ?? t('usersRedo.peopleField.add')}
            </PopoverTrigger>
            <PopoverContent
              align='start'
              className='flex w-80 flex-col gap-2 p-2'
            >
              <Input
                autoFocus
                value={query}
                disabled={busy}
                aria-label={t('usersRedo.peopleField.add')}
                placeholder={t('usersRedo.peopleField.searchPlaceholder')}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setNote(undefined);
                }}
                onPaste={onPaste}
              />
              {note ? (
                <p role='status' className='text-xs text-muted-foreground'>
                  {note}
                </p>
              ) : null}
              {searched ? (
                shown === undefined ? (
                  <p className='px-1 text-xs text-muted-foreground'>
                    {t('usersRedo.peopleField.searching')}
                  </p>
                ) : found?.failed ? (
                  <p role='alert' className='px-1 text-xs text-destructive'>
                    {t('usersRedo.peopleField.failed')}
                  </p>
                ) : shown.length ? (
                  <ul className='flex max-h-60 flex-col overflow-y-auto'>
                    {shown.map((row) => (
                      <li key={row.id}>
                        <button
                          type='button'
                          className='flex min-h-8 pointer-coarse:min-h-11 w-full items-center gap-2 rounded px-1.5 text-left text-sm hover:bg-muted'
                          onClick={() => {
                            add([{ id: row.id, name: row.name }]);
                            setQuery('');
                          }}
                        >
                          <PersonAvatar
                            id={row.id}
                            name={row.name}
                            size={24}
                            decorative
                          />
                          <span className='flex min-w-0 flex-col'>
                            <span className='break-words'>{row.name}</span>
                            {row.email ? (
                              <span className='text-xs break-all text-muted-foreground'>
                                {row.email}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className='px-1 text-xs text-muted-foreground'>
                    {t('usersRedo.peopleField.noMatch')}
                  </p>
                )
              ) : null}
            </PopoverContent>
          </Popover>
        </li>
      </ul>
    </div>
  );
}
