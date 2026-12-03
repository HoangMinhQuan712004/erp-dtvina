import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router';

import { safeReturnTo } from './return-to.js';

/**
 * "Where to go back to" for a record opened from somewhere that is not its module (the Inbox, the bell, later global
 * search and "Việc của tôi"). The opener puts it in the history state of the entry it pushes (`originState`); the
 * record's drawer or page reads it (`useReturnOrigin`) and uses it for ×, Esc, the backdrop, the shell breadcrumb and
 * its arrow, instead of the module's list. No origin (a typed link, a reload that lost the state) keeps the old
 * behaviour. `idx` is the opener's history index: leaving goes back through history (`useGoOrigin`), so the opener
 * comes back as the same entry with its tab, filters and scroll place, exactly like the browser's Back.
 */
export interface ReturnOrigin {
  /** An application-relative address (`/inbox?tab=todo`), already checked by `safeReturnTo`. */
  readonly to: string;
  /** The place's name for the back label ("Hộp thư"). */
  readonly label: string;
  /** `history.state.idx` of the opener's entry. */
  readonly idx: number;
}

const MAX_LABEL = 80;

function historyIndex(): number | undefined {
  if (typeof window === 'undefined') return undefined;
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' && Number.isInteger(idx) ? idx : undefined;
}

/** The history state an opener passes (`<Link state>` or `navigate(…, { state })`) for the entry it is on now. */
export function originState(
  here: Pick<Location, 'pathname' | 'search' | 'hash'>,
  label: string,
): { readonly origin: ReturnOrigin } | undefined {
  const to = safeReturnTo(`${here.pathname}${here.search}${here.hash}`);
  const idx = historyIndex();
  if (!to || idx === undefined) return undefined;
  return { origin: { to, label: label.slice(0, MAX_LABEL), idx } };
}

/** Reads and re-validates an origin from a history state; anything off-app or malformed is ignored. */
export function readOrigin(state: unknown): ReturnOrigin | undefined {
  const raw = (state as { origin?: Partial<ReturnOrigin> } | null)?.origin;
  if (!raw || typeof raw !== 'object') return undefined;
  const to = typeof raw.to === 'string' ? safeReturnTo(raw.to) : undefined;
  if (
    !to ||
    typeof raw.label !== 'string' ||
    !raw.label ||
    typeof raw.idx !== 'number' ||
    !Number.isInteger(raw.idx)
  )
    return undefined;
  return { to, label: raw.label.slice(0, MAX_LABEL), idx: raw.idx };
}

/** The origin of the current history entry, or `undefined` when the page was opened from its own module. */
export function useReturnOrigin(): ReturnOrigin | undefined {
  const location = useLocation();
  const state: unknown = location.state;
  return useMemo(() => readOrigin(state), [state]);
}

/**
 * Leaves to the origin: back through history by the entries since the opener (the opener's entry returns intact),
 * else, when the history no longer holds it, to its address replacing this entry.
 */
export function useGoOrigin(): (origin: ReturnOrigin) => Promise<void> | void {
  const navigate = useNavigate();
  return useCallback(
    (origin) => {
      const here = historyIndex();
      const delta = here === undefined ? 0 : here - origin.idx;
      if (delta >= 1) return navigate(-delta);
      return navigate(origin.to, { replace: true });
    },
    [navigate],
  );
}

/** The history state an opener gives its links, from the entry it is on now (recomputed when the location changes). */
export function useOriginState(
  label: string,
): { readonly origin: ReturnOrigin } | undefined {
  const location = useLocation();
  return useMemo(() => originState(location, label), [location, label]);
}
