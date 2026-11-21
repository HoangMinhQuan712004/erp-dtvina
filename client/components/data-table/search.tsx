import { useTranslation } from '@nocobase/i18n/client';
import { SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import { Kbd } from '#components/ui/kbd';

/** Whether a key press lands in a place that takes text, where `/` is a character and not the search shortcut. */
function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.closest(
      '[role="combobox"],[role="textbox"],[contenteditable="true"]',
    ) !== null
  );
}

export interface DataTableSearchProps {
  /** The applied search, as the URL holds it. */
  readonly value: string;
  /** Applies a trimmed search, such as writing it to the URL and resetting the page. */
  readonly onSearch: (value: string) => void;
  /** The search box's accessible name, such as "Search repairs". */
  readonly label: string;
  /** Visible hint text; the `label` when omitted. */
  readonly placeholder?: string;
  /** How long typing pauses before the search applies; Enter applies at once. */
  readonly debounceMs?: number;
  /**
   * `/` moves the cursor into this box when the person is not typing in another field (table.md, "Tìm trong danh
   * sách", item 6). On by default; turn it off for a second search box on the same page.
   */
  readonly shortcut?: boolean;
}

/**
 * The list's search box for `DataTable`'s `search`: a magnifier inside the field, applied 300ms after typing pauses
 * and at once on Enter, never in the middle of an IME composition. It needs no separate search button (mobile.md
 * M4.1), and it follows the applied value when the URL changes elsewhere, such as Clear filters or browser back. A ×
 * clears it, and `/` jumps into it from anywhere on the page that is not a text field (table.md, "Tìm trong danh
 * sách", item 6).
 */
export function DataTableSearch({
  value,
  onSearch,
  label,
  placeholder,
  debounceMs = 300,
  shortcut = true,
}: DataTableSearchProps): ReactElement {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const [composing, setComposing] = useState(false);
  // The last value this box applied: when the URL comes back with it, the typed text (with any trailing space) stays.
  const [sent, setSent] = useState(value);
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  });
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) setText(value);
  }
  useEffect(() => {
    if (composing || text.trim() === value) return;
    const timer = setTimeout(() => {
      setSent(text.trim());
      onSearchRef.current(text.trim());
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [text, value, composing, debounceMs]);
  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const input = inputRef.current;
      if (
        event.key !== '/' ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        !input ||
        typingTarget(event.target) ||
        // Behind an open dialog or sheet the box cannot take focus anyway.
        input.closest('[inert],[aria-hidden="true"]')
      )
        return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shortcut]);
  const clear = () => {
    setText('');
    setSent('');
    if (value !== '') onSearchRef.current('');
    inputRef.current?.focus();
  };
  return (
    <InputGroup data-slot='data-table-search' className='min-w-0 flex-1'>
      <InputGroupAddon>
        <SearchIcon aria-hidden='true' />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        type='search'
        aria-keyshortcuts={shortcut ? '/' : undefined}
        // The browser's own clear button would sit beside ours.
        className='[&::-webkit-search-cancel-button]:appearance-none'
        enterKeyHint='search'
        aria-label={label}
        placeholder={placeholder ?? label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(event) => {
          setComposing(false);
          setText(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (text.trim() === value) return;
          setSent(text.trim());
          onSearchRef.current(text.trim());
        }}
      />
      {text ? (
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-xs'
            aria-label={t('dataTable.search.clear')}
            onClick={clear}
          >
            <XIcon />
          </InputGroupButton>
        </InputGroupAddon>
      ) : shortcut && !focused ? (
        // A hint for mouse users with a keyboard: a finger (phone or tablet) has no `/` key to press, whatever the
        // width, so the hint follows the pointer, not the breakpoint (responsive review 2026-11-21).
        <InputGroupAddon
          align='inline-end'
          aria-hidden='true'
          className='flex pointer-coarse:hidden'
        >
          <Kbd>/</Kbd>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}
