import { useTranslation } from '@nocobase/i18n/client';
import { SearchIcon, XIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { useMediaQuery } from '#components/list-detail/layout';
import { SearchHighlight } from '#components/search-highlight';
import { Kbd } from '#components/ui/kbd';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

import {
  searchSettings,
  type SettingSearchEntry,
  type SettingSearchValue,
} from './search-model.js';

const ROOT_COLOUR: Readonly<Record<string, string>> = {
  asset: 'text-(--root-asset-fg)',
  liability: 'text-(--root-liability-fg)',
  equity: 'text-(--root-equity-fg)',
  income: 'text-(--root-income-fg)',
  expense: 'text-(--root-expense-fg)',
};

/** Whether a key press is meant for a field: `/` typed there is a character, not the search shortcut. */
const typing = (element: Element | null): boolean => {
  if (!(element instanceof HTMLElement)) return false;
  return (
    element.isContentEditable ||
    /^(input|textarea|select)$/iu.test(element.tagName) ||
    element.getAttribute('role') === 'combobox'
  );
};

function Results({
  entries,
  values,
  query,
  active,
  listId,
  onPick,
  onHover,
}: {
  readonly entries: readonly SettingSearchEntry[];
  readonly values: Readonly<Record<string, SettingSearchValue | undefined>>;
  readonly query: string;
  readonly active: number;
  readonly listId: string;
  readonly onPick: (entry: SettingSearchEntry) => void;
  readonly onHover: (index: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div role='listbox' id={listId} aria-label={t('settingsForm.search.label')}>
      {entries.map((entry, index) => {
        const value = values[entry.id];
        const header = index === 0 || entries[index - 1]?.tab !== entry.tab;
        return (
          <div key={entry.id}>
            {header ? (
              <p className='px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground'>
                {t('settingsForm.search.tab', { tab: entry.tabLabel })}
              </p>
            ) : null}
            <div
              role='option'
              id={`${listId}-${index}`}
              aria-selected={index === active}
              data-active={index === active || undefined}
              className='flex cursor-pointer items-start gap-2.5 px-3 py-2 data-active:bg-muted max-sm:flex-wrap pointer-coarse:min-h-11'
              onMouseMove={() => onHover(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(entry)}
            >
              <IconTile icon={entry.icon} tone={entry.tone} size={24} />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='text-sm leading-snug break-words'>
                  <SearchHighlight text={entry.label} query={query} />
                </span>
                <span className='text-xs text-muted-foreground'>
                  {t('settingsForm.search.where', {
                    tab: entry.tabLabel,
                    group: entry.groupTitle,
                  })}
                </span>
              </span>
              {value ? (
                <span
                  className={cn(
                    'min-w-0 text-xs break-words max-sm:basis-full max-sm:pl-[34px] sm:max-w-[45%] sm:text-right',
                    value.unset
                      ? 'text-tone-amber-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {value.unset ? (
                    t('settingsForm.search.unset')
                  ) : (
                    <>
                      {value.number ? (
                        <b
                          className={cn(
                            'font-semibold tabular-nums',
                            (value.rootType && ROOT_COLOUR[value.rootType]) ||
                              'text-foreground',
                          )}
                        >
                          {value.number}{' '}
                        </b>
                      ) : null}
                      {value.text}
                    </>
                  )}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * "Tìm cài đặt" (docs/design/accounting-ui.md, "Tìm cài đặt"): a 300px box at the head of a settings page; `/` puts the
 * caret in it from anywhere on the page that is not a field. It searches the whole catalogue at once, without server
 * calls and without accents, in labels, hints, synonyms, the explanations, group names and the value each setting holds
 * now. Results come grouped by tab. ↑ ↓ move, Enter picks, Esc closes the list (a second Esc clears the text). On a
 * phone the box opens a full-screen sheet with the search on top.
 */
export function SettingsSearch({
  index,
  values,
  onPick,
  className,
}: {
  readonly index: readonly SettingSearchEntry[];
  /** The value each setting holds now, by id; the tabs not yet loaded are simply absent. */
  readonly values: Readonly<Record<string, SettingSearchValue | undefined>>;
  readonly onPick: (entry: SettingSearchEntry, query: string) => void;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767px)');
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const found = useMemo(
    () => searchSettings(index, values, query),
    [index, values, query],
  );
  const showList = open && query.trim() !== '';

  // The sheet's own `initialFocus` is not applied when it was opened by a touch, so the caret (and the keyboard) goes to the
  // search box here, once the sheet has drawn it.
  useEffect(() => {
    if (!phone || !open) return;
    // Twice: once as soon as it is drawn, once after the sheet has finished sliding in and its focus trap has settled.
    const first = window.setTimeout(() => inputRef.current?.focus(), 30);
    const second = window.setTimeout(() => inputRef.current?.focus(), 400);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
    };
  }, [phone, open]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        typing(document.activeElement)
      )
        return;
      event.preventDefault();
      if (phone) setOpen(true);
      else inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phone]);

  const pick = (entry: SettingSearchEntry) => {
    setOpen(false);
    inputRef.current?.blur();
    onPick(entry, query.trim());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((now) => Math.min(now + 1, Math.max(found.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((now) => Math.max(now - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = found[active];
      if (entry) pick(entry);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (open && query) setOpen(false);
      else setQuery('');
    }
  };

  const panel = (
    <div
      data-slot='settings-search-results'
      className='flex min-h-0 flex-col overflow-y-auto'
    >
      {found.length ? (
        <>
          <Results
            entries={found}
            values={values}
            query={query}
            active={active}
            listId={listId}
            onPick={pick}
            onHover={setActive}
          />
          <p className='sticky bottom-0 border-t bg-popover px-3 py-1.5 text-xs text-muted-foreground'>
            {t('settingsForm.search.matches', { count: found.length })}
            <span className='max-sm:hidden pointer-coarse:hidden'>
              {' '}
              {t('settingsForm.search.keys')}
            </span>
          </p>
        </>
      ) : (
        <p
          role='status'
          className='flex flex-col gap-1 px-3 py-4 text-sm text-muted-foreground'
        >
          <span className='break-words'>
            {t('settingsForm.search.empty', { q: query.trim() })}
          </span>
          <span className='text-xs'>{t('settingsForm.search.allApp')}</span>
        </p>
      )}
    </div>
  );

  const field = (
    <div
      className={cn(
        'relative flex h-9 w-full items-center gap-2 rounded-(--radius-control) border border-input bg-card px-2.5 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 pointer-coarse:h-11',
        !phone && 'sm:w-[300px]',
      )}
    >
      <SearchIcon
        aria-hidden
        className='size-4 shrink-0 text-muted-foreground'
      />
      <input
        ref={inputRef}
        type='text'
        role='combobox'
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={
          showList && found.length ? `${listId}-${active}` : undefined
        }
        aria-label={t('settingsForm.search.label')}
        placeholder={t('settingsForm.search.placeholder')}
        value={query}
        autoComplete='off'
        spellCheck={false}
        className='h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground'
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {query ? (
        <button
          type='button'
          aria-label={t('settingsForm.search.clear')}
          className='flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground pointer-coarse:size-7'
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
        >
          <XIcon aria-hidden className='size-3.5' />
        </button>
      ) : (
        <Kbd className='pointer-coarse:hidden'>/</Kbd>
      )}
      {showList && !phone ? (
        <div className='absolute top-full right-0 z-30 mt-1 flex max-h-[min(26rem,70dvh)] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-md'>
          {panel}
        </div>
      ) : null}
    </div>
  );

  if (!phone) return <div className={className}>{field}</div>;
  // A phone: the box in the page only opens the sheet; the real search is on top of the sheet, keyboard up.
  return (
    <div className={cn('w-full', className)}>
      <button
        type='button'
        aria-label={t('settingsForm.search.label')}
        className='flex h-11 w-full items-center gap-2 rounded-(--radius-control) border border-input bg-card px-2.5 text-left text-sm text-muted-foreground'
        onClick={() => setOpen(true)}
      >
        <SearchIcon aria-hidden className='size-4 shrink-0' />
        <span className='flex-1'>{t('settingsForm.search.placeholder')}</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side='bottom'
          showCloseButton={false}
          className='h-dvh max-h-dvh gap-0 pb-[env(safe-area-inset-bottom)]'
          initialFocus={inputRef}
        >
          <SheetTitle className='sr-only'>
            {t('settingsForm.search.label')}
          </SheetTitle>
          <div className='flex items-center gap-2 border-b p-2'>
            <div className='flex-1'>{field}</div>
            <button
              type='button'
              className='min-h-11 rounded-md px-3 text-sm font-medium text-primary'
              onClick={() => setOpen(false)}
            >
              {t('settingsForm.search.close')}
            </button>
          </div>
          {query.trim() ? (
            panel
          ) : (
            <p className='px-4 py-6 text-sm text-muted-foreground'>
              {t('settingsForm.search.hintPhone')}
            </p>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
