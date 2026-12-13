import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { SearchIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import { useNavigate } from 'react-router';

import { Input } from '#components/ui/input';

/** The people the box suggests; `erp/users` ignores accents and case and searches name, username and email. */
interface Person {
  readonly id: string;
  readonly name: string;
  readonly email?: string | null;
  readonly username?: string | null;
}

const SUGGEST_LIMIT = 6;
const SUGGEST_DELAY_MS = 200;

/** The request the box makes for a typed text. */
const suggestQuery = (text: string): Record<string, string> => ({
  q: text.trim(),
  pageSize: String(SUGGEST_LIMIT),
});

/**
 * "Giúp một người đăng nhập" search (UI audit 2026-12-13: typing "Hoàng Minh Đức" showed nothing): the people who match
 * the text so far, by name, email or username with accents and case ignored, listed under the box. Choosing one opens
 * that person in the Users list; Enter with no choice opens the list filtered by the text, as before.
 */
export function PersonSuggest({
  inputRef,
  label,
  placeholder,
}: {
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly label: string;
  readonly placeholder: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const listId = useId();
  const [text, setText] = useState('');
  const [people, setPeople] = useState<readonly Person[]>([]);
  const [asked, setAsked] = useState('');
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const needle = text.trim();
  useEffect(() => {
    // Nothing typed: nothing asked, and the list is not drawn (`showList` needs the answer to the text now typed).
    if (!needle) return;
    let live = true;
    const timer = window.setTimeout(() => {
      api
        .request<{ data: readonly Person[] }>({
          path: 'erp/users',
          query: suggestQuery(needle),
        })
        .then(
          (answer) => {
            if (!live) return;
            setPeople(answer.data ?? []);
            setAsked(needle);
            setActive(-1);
          },
          () => {
            if (live) {
              setPeople([]);
              setAsked(needle);
            }
          },
        );
    }, SUGGEST_DELAY_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [api, needle]);
  const list = () =>
    void navigate(`/settings/users?q=${encodeURIComponent(needle)}`);
  const choose = (person: Person) =>
    void navigate(`/settings/users/${encodeURIComponent(person.id)}`);
  const showList = open && needle.length > 0 && asked === needle;
  return (
    <form
      role='search'
      className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 max-md:w-full'
      onSubmit={(event) => {
        event.preventDefault();
        const picked = people[active];
        if (picked) choose(picked);
        else if (needle) list();
      }}
    >
      <label
        htmlFor='auth-help-search'
        className='text-sm font-semibold whitespace-nowrap'
      >
        {label}
      </label>
      <span className='relative w-75 max-w-full max-md:w-full'>
        <SearchIcon
          aria-hidden
          className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          id='auth-help-search'
          ref={inputRef}
          value={text}
          role='combobox'
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete='list'
          autoComplete='off'
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            window.clearTimeout(closeTimerRef.current);
            setOpen(true);
          }}
          onBlur={() => {
            // A click on a suggestion must land before the list goes.
            closeTimerRef.current = window.setTimeout(
              () => setOpen(false),
              150,
            );
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && people.length) {
              event.preventDefault();
              setActive((index) => (index + 1) % people.length);
            } else if (event.key === 'ArrowUp' && people.length) {
              event.preventDefault();
              setActive((index) =>
                index <= 0 ? people.length - 1 : index - 1,
              );
            } else if (event.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          className='pl-8 pointer-coarse:h-11'
        />
        {showList ? (
          <ul
            id={listId}
            role='listbox'
            aria-label={label}
            className='absolute top-full left-0 z-20 mt-1 w-full overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md'
          >
            {people.length ? (
              people.map((person, index) => (
                <li
                  key={person.id}
                  role='option'
                  aria-selected={index === active}
                  // The pointer goes down before the box loses focus; choosing on mouse-down beats the blur.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(person);
                  }}
                  className={`flex min-h-8 pointer-coarse:min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 text-sm ${
                    index === active ? 'bg-accent' : 'hover:bg-accent/60'
                  }`}
                >
                  <span className='truncate font-medium' title={person.name}>
                    {person.name}
                  </span>
                  <span className='flex min-w-0 gap-x-2 text-xs text-muted-foreground'>
                    {person.email ? (
                      <span className='truncate' title={person.email}>
                        {person.email}
                      </span>
                    ) : null}
                    {person.username ? (
                      <span className='shrink-0' title={person.username}>
                        {person.username}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))
            ) : (
              <li
                role='option'
                aria-selected={false}
                aria-disabled
                className='px-3 py-2 text-sm text-muted-foreground'
              >
                {t('technical.auth.head.noPerson')}
              </li>
            )}
          </ul>
        ) : null}
      </span>
    </form>
  );
}
