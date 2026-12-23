import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronRight, Search, X } from 'lucide-react';
import {
  createElement,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { SearchHighlight } from '#components/search-highlight';
import { Kbd } from '#components/ui/kbd';

import type { SettingHit } from '../settings-search-model.js';

/** What a result is set to now, when the page knows it; `empty` for nothing filled in yet. */
export interface HitValue {
  readonly text: string;
  readonly empty?: boolean;
}

/**
 * The search of the settings page: "/" puts the cursor in the box, the arrows move through the results, Enter opens one
 * and Esc leaves. Nothing focuses it by itself, so a phone's keyboard does not cover the page.
 */
export function SettingsSearch({
  placeholder,
  build,
  valueOf,
  className,
}: {
  readonly placeholder: string;
  /** Builds the index, on the first key only. */
  readonly build: () => (query: string) => SettingHit[];
  readonly valueOf: (hit: SettingHit) => HitValue | undefined;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  // The box answers each key at once; the list follows.
  const asked = useDeferredValue(query.trim());
  const open = asked.length > 0 && query.trim().length > 0;
  // Built on the first key, and not again for the next ones.
  const index = useMemo(() => (open ? build() : undefined), [open, build]);
  const hits = useMemo(() => index?.(asked) ?? [], [index, asked]);
  const at = Math.min(active, Math.max(0, hits.length - 1));

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey)
        return;
      const target = event.target as HTMLElement;
      // Typing "/" in a field, or anything over an open dialog, stays where it is.
      if (
        target.closest('input, textarea, select, [contenteditable="true"]') ||
        document.querySelector('[role="dialog"]')
      )
        return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [at, asked]);

  const clear = () => {
    setQuery('');
    setActive(0);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      clear();
      input.current?.blur();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (hits.length) setActive((at + step + hits.length) % hits.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      list.current
        ?.querySelector<HTMLAnchorElement>('[aria-selected="true"] a')
        ?.click();
    }
  };
  return (
    <div className={cn('relative', className)}>
      <div
        className={cn(
          'flex h-[40px] items-center gap-[9px] rounded-[10px] border border-input bg-card pr-[9px] pl-[13px] whitespace-nowrap shadow-xs pointer-coarse:h-[44px]',
          'focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15',
        )}
      >
        <Search
          aria-hidden
          className='size-[16px] shrink-0 text-muted-foreground'
        />
        <input
          ref={input}
          role='combobox'
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            open && hits.length ? `${id}-${at}` : undefined
          }
          aria-autocomplete='list'
          aria-label={placeholder}
          aria-keyshortcuts='/'
          type='text'
          enterKeyHint='search'
          autoComplete='off'
          placeholder={placeholder}
          value={query}
          className='h-full min-w-0 flex-1 bg-transparent text-[14px] text-ellipsis outline-none placeholder:text-muted-foreground max-sm:text-[16px] max-sm:placeholder:text-[14px]'
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        {query ? (
          <button
            type='button'
            aria-label={t('settingsFront.search.clear')}
            className='flex size-[28px] items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-[40px]'
            onClick={() => {
              clear();
              input.current?.focus();
            }}
          >
            <X aria-hidden className='size-[16px]' />
          </button>
        ) : (
          <Kbd className='pointer-coarse:hidden'>/</Kbd>
        )}
      </div>
      {open ? (
        <div className='absolute top-[48px] right-0 z-30 max-h-[min(70vh,26rem)] w-[460px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[14px] border border-border bg-popover p-[6px] text-popover-foreground shadow-xl max-sm:static max-sm:mt-[8px] max-sm:w-full max-sm:max-w-none'>
          {hits.length === 0 ? (
            <p
              role='status'
              className='px-[12px] py-[16px] text-muted-foreground'
            >
              {t('settingsFront.search.none', { query: asked })}
            </p>
          ) : null}
          <ul
            ref={list}
            id={`${id}-list`}
            role='listbox'
            aria-label={t('settingsFront.search.results')}
          >
            {hits.map((hit, index) => {
              const value = valueOf(hit);
              return (
                <li
                  key={hit.key}
                  id={`${id}-${index}`}
                  role='option'
                  aria-selected={index === at}
                  onMouseMove={() => setActive(index)}
                >
                  <Link
                    to={hit.path}
                    state={hit.state}
                    tabIndex={-1}
                    className={cn(
                      'flex min-h-[60px] items-center gap-[12px] rounded-[10px] py-[4px] pr-[12px] pl-[8px]',
                      index === at && 'bg-accent',
                    )}
                    onClick={clear}
                  >
                    <span className='flex size-[40px] shrink-0 items-center justify-center rounded-[10px] bg-(--h-tint) text-(--h-M)'>
                      {createElement(hit.icon, { className: 'size-[19px]' })}
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate font-semibold'>
                        <SearchHighlight text={hit.title} query={asked} />
                      </span>
                      <span className='block truncate text-[13px] text-muted-foreground'>
                        {hit.where}
                      </span>
                    </span>
                    {value ? (
                      <span
                        className={cn(
                          'max-w-[160px] truncate',
                          value.empty
                            ? 'text-muted-foreground'
                            : 'font-semibold',
                        )}
                      >
                        {value.text}
                      </span>
                    ) : null}
                    <ChevronRight
                      aria-hidden
                      className='size-[16px] shrink-0 text-muted-foreground'
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
