import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useHref } from 'react-router';

/**
 * The pages and documents a person opened recently, for the command palette before they type (docs/design/sidebar.md,
 * "Tìm kiếm chung"). Kept in this browser only, one list per signed-in user and application, as a shortcut: opening an
 * entry still goes through the page's and the record's own permission checks, and the palette shows a page only while
 * it is still among the pages the viewer may open.
 *
 * Storage can be missing or refuse writes (private windows, blocked site data); every access is wrapped, and the lists
 * then live in memory for the session.
 */

/** Up to this many of each kind are kept; the palette shows five. */
export const RECENT_LIMIT = 10;

export interface RecentPage {
  /** The shell's route key (`routeKey`) of the page. */
  readonly key: string;
}

export interface RecentDocument {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly label: string | null;
  /** The type's title, a translation key. */
  readonly typeTitle: string;
  readonly status: string | null;
  /** The type's tone as the search answered it; older entries have none and hash the type key. */
  readonly tone?: string;
}

export interface RecentItems {
  readonly pages: readonly RecentPage[];
  readonly documents: readonly RecentDocument[];
}

const EMPTY: RecentItems = Object.freeze({ pages: [], documents: [] });
const CHANGE_EVENT = 'nocobase:search-recent-change';

/** Parsed values by raw stored text, so the same text keeps one snapshot identity. */
const parsed = new Map<string, RecentItems>();
/** Lists kept for keys whose storage refused a write. */
const memory = new Map<string, RecentItems>();

function asItems(value: unknown): RecentItems {
  if (!value || typeof value !== 'object') return EMPTY;
  const { pages, documents } = value as Record<string, unknown>;
  return {
    pages: Array.isArray(pages)
      ? pages.filter(
          (page): page is RecentPage =>
            typeof (page as RecentPage | null)?.key === 'string',
        )
      : [],
    documents: Array.isArray(documents)
      ? documents.filter(
          (document): document is RecentDocument =>
            typeof (document as RecentDocument | null)?.type === 'string' &&
            typeof (document as RecentDocument | null)?.id === 'string',
        )
      : [],
  };
}

function read(key: string | undefined): RecentItems {
  if (!key) return EMPTY;
  const kept = memory.get(key);
  if (kept) return kept;
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return EMPTY;
  }
  if (!raw) return EMPTY;
  const cached = parsed.get(raw);
  if (cached) return cached;
  let items = EMPTY;
  try {
    items = asItems(JSON.parse(raw));
  } catch {
    // A damaged entry is ignored and overwritten by the next visit.
  }
  parsed.set(raw, items);
  return items;
}

function write(key: string, items: RecentItems): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    memory.delete(key);
  } catch {
    memory.set(key, items);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(notify: () => void): () => void {
  window.addEventListener('storage', notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}

/** The storage key of one person's lists in this application; `undefined` without a signed-in user. */
export function recentItemsKey(
  basename: string,
  userId: string | undefined,
): string | undefined {
  if (!userId) return undefined;
  const scope = `/${basename.replace(/^\/+|\/+$/gu, '')}`;
  return `nocobase:search:recent:app:${scope}:${userId}`;
}

export function useRecentItems(userId: string | undefined): RecentItems & {
  readonly rememberPage: (page: RecentPage) => void;
  readonly rememberDocument: (document: RecentDocument) => void;
} {
  const basename = useHref('/');
  const key = recentItemsKey(basename, userId);
  const getSnapshot = useCallback(() => read(key), [key]);
  const items = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  const rememberPage = useCallback(
    (page: RecentPage) => {
      if (!key) return;
      const current = read(key);
      if (current.pages[0]?.key === page.key) return;
      write(key, {
        ...current,
        pages: [
          page,
          ...current.pages.filter((item) => item.key !== page.key),
        ].slice(0, RECENT_LIMIT),
      });
    },
    [key],
  );
  const rememberDocument = useCallback(
    (document: RecentDocument) => {
      if (!key) return;
      const current = read(key);
      write(key, {
        ...current,
        documents: [
          document,
          ...current.documents.filter(
            (item) => item.type !== document.type || item.id !== document.id,
          ),
        ].slice(0, RECENT_LIMIT),
      });
    },
    [key],
  );
  return useMemo(
    () => ({ ...items, rememberPage, rememberDocument }),
    [items, rememberPage, rememberDocument],
  );
}
