import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { readOrigin, useGoOrigin, type ReturnOrigin } from './return-origin.js';
import { safeReturnTo } from './return-to.js';

/**
 * Focus for a record opened from somewhere that is not its module (`return-origin.ts`): the shared place that makes
 * closing it by ×, Esc, the backdrop or Back leave the keyboard where the person opened it, and that makes Esc close
 * it while it is still loading. Mounted once in the shell (`<ReturnFocus />`); no page patches itself.
 *
 * Why it lives here and not in each overlay: the opener page is rebuilt when the person comes back (its rows are
 * fetched again), so the element that opened the record is gone by the time the overlay's own focus return runs, and
 * focus falls to `<body>`. And the overlay that owns Esc does not exist yet while the page behind it is still being
 * fetched, so Esc then reaches nothing. See `.agents/rules/inbox.md` ("Focus and Esc after a record").
 *
 * An opener marks its element with `data-return-focus="<stable key>"` (an Inbox row: its row key) and, when the marked
 * element is not itself the thing to focus, marks that inner element `data-return-focus-target`.
 */

/** How long a rebuilt opener may take to draw its element again before focus goes to the main region instead. */
const RESTORE_FRAMES = 240;

const MARKER = '[data-return-focus]';
// Anything that stands over the page owns Esc itself (its own close path, its own dirty-form question).
const OWNS_ESCAPE =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="tooltip"]';
// Elements in which Esc has a meaning of its own (clear a field, close a suggestion list).
const TEXT_ENTRY =
  'input,textarea,select,[contenteditable=""],[contenteditable="true"]';

interface Activation {
  readonly key: string | null;
  readonly idx: number | undefined;
}

function historyIndex(): number | undefined {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' && Number.isInteger(idx) ? idx : undefined;
}

function pageAddress(location: {
  pathname: string;
  search: string;
  hash: string;
}): string | undefined {
  return safeReturnTo(`${location.pathname}${location.search}${location.hash}`);
}

function focusable(element: HTMLElement): boolean {
  return element.matches(
    'button:not([disabled]),a[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
  );
}

/** The element to focus for a key an opener marked, or `undefined` while it is not drawn. */
function findReturnFocusTarget(key: string): HTMLElement | undefined {
  const marked = [...document.querySelectorAll<HTMLElement>(MARKER)].find(
    (node) => node.dataset.returnFocus === key,
  );
  if (!marked) return undefined;
  const inner = marked.querySelector<HTMLElement>('[data-return-focus-target]');
  if (inner) return inner;
  if (focusable(marked)) return marked;
  return (
    marked.querySelector<HTMLElement>('button:not([disabled]),a[href]') ??
    undefined
  );
}

/** True when nothing meaningful holds focus, so putting it back cannot take it from where the person went. */
function focusIsFree(): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return true;
  if (active === document.body || !active.isConnected) return true;
  return active.tagName === 'MAIN';
}

function focusMain(): void {
  const main = document.querySelector<HTMLElement>('main');
  main?.focus({ preventScroll: true });
}

/**
 * Brings focus back to the row that opened the record, waiting for the rebuilt opener to draw it; when there is no
 * such row (the bell, the palette, a typed link, a row filtered out) focus goes to the main region, never `<body>`.
 */
function restoreFocus(key: string | null): () => void {
  let frames = 0;
  let handle = 0;
  const step = (): void => {
    if (!focusIsFree()) return;
    const target = key ? findReturnFocusTarget(key) : undefined;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (key && frames < RESTORE_FRAMES) {
      frames += 1;
      handle = requestAnimationFrame(step);
      return;
    }
    focusMain();
  };
  handle = requestAnimationFrame(step);
  return () => cancelAnimationFrame(handle);
}

export function ReturnFocus(): null {
  const location = useLocation();
  const goOrigin = useGoOrigin();
  const activationRef = useRef<Activation>({ key: null, idx: undefined });
  const previousRef = useRef<ReturnOrigin | undefined>(undefined);
  const origin = readOrigin(location.state);
  const originRef = useRef(origin);
  const goRef = useRef(goOrigin);
  useLayoutEffect(() => {
    originRef.current = origin;
    goRef.current = goOrigin;
  });

  // What the person last activated on the page itself (not inside a dialog or menu that opened over it).
  useEffect(() => {
    const note = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (event instanceof KeyboardEvent) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')
          activationRef.current = { key: null, idx: historyIndex() };
        return;
      }
      const marked = target.closest<HTMLElement>(MARKER);
      if (marked) {
        activationRef.current = {
          key: marked.dataset.returnFocus ?? null,
          idx: historyIndex(),
        };
        return;
      }
      // The header (the bell, the palette) and menus open records from places that are not the page: the row clicked
      // before no longer is the opener. Anything else (the Inbox's own pane or drawer button) keeps the clicked row.
      if (
        target.closest(
          '[data-slot="layout-header"],[role="menu"],[role="listbox"]',
        )
      )
        activationRef.current = { key: null, idx: historyIndex() };
    };
    document.addEventListener('click', note, true);
    document.addEventListener('keydown', note, true);
    return () => {
      document.removeEventListener('click', note, true);
      document.removeEventListener('keydown', note, true);
    };
  }, []);

  // Coming back to the opener from the record: focus the row that opened it.
  const originKey = origin ? `${origin.to}#${origin.idx}` : undefined;
  const address = pageAddress(location);
  useEffect(() => {
    const before = previousRef.current;
    previousRef.current = originRef.current;
    if (!before || originRef.current) return;
    const here = historyIndex();
    const returned = address === before.to || here === before.idx;
    if (!returned) return;
    const key =
      activationRef.current.idx === before.idx
        ? activationRef.current.key
        : null;
    activationRef.current = { key: null, idx: undefined };
    return restoreFocus(key);
    // The origin leaving (or arriving) is the trigger; the address tells where we landed.
  }, [originKey, address]);

  // Esc while the record's own panel is not there yet (its parent page is still being fetched).
  const listening = origin !== undefined;
  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.isComposing) return;
      const current = originRef.current;
      if (!current) return;
      if (document.querySelector(OWNS_ESCAPE)) return;
      const target = event.target;
      if (target instanceof Element && target.closest(TEXT_ENTRY)) return;
      if (!document.querySelector('main [data-slot="loading"]')) return;
      event.preventDefault();
      void goRef.current(current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [listening]);

  return null;
}
