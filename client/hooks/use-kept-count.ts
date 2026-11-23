import { useEffect, useState } from 'react';

/** A capped count as a list endpoint answers it. */
export interface ListCount {
  readonly total: number;
  /** The count stopped at its cap: the list shows "Page N" alone and offers no last page. */
  readonly capped: boolean;
}

/** What the response for the current position read; pass it only once that response is the current one. */
export interface PageRead {
  /** Rows before this page: the offset, or (page − 1) × page size for a list that pages by cursor. */
  readonly before: number;
  /** Rows on this page. */
  readonly rows: number;
  /** Another page follows this one (`hasMore`, a next cursor). */
  readonly hasMore: boolean;
  /** The count this response brought, when the request counted. */
  readonly counted?: ListCount;
}

type Kept = ListCount & { readonly query: string };

export interface KeptCount {
  /**
   * Whether the request for this position must ask the server to count (`count=true`): nothing is kept for this query
   * yet, as after a link opened on a later page, or the page read there showed the kept total to be out of date.
   */
  readonly ask: boolean;
  /** For {@link useShownCount}. */
  readonly query: string;
  readonly at: string;
  readonly held: ListCount | undefined;
  readonly keep: (count: ListCount) => void;
  readonly recount: () => void;
}

/**
 * The total of a list whose server counts only when asked (docs/design/perf-database.md 1a and 6): it counts on the
 * first page and when the request says `count=true`, and a later page brings only whether another one follows. The
 * list keeps the total of its query (filter, search and sort, never the position) while it turns pages, so "Page N of
 * M" and the last-page button stay as they were. Call it before the request, which reads `ask`, then pass what the
 * response read to {@link useShownCount}.
 *
 * - `query`: what the count depends on, without the position or the page size.
 * - `position`: where the request reads (an offset, a cursor).
 */
export function useKeptCount(query: string, position: string): KeptCount {
  const [kept, setKept] = useState<Kept>();
  const held = kept?.query === query ? kept : undefined;
  const at = `${query}\u0000${position}`;
  const [decided, setDecided] = useState({ at, ask: !held });
  // A new position decides once, from what is kept when it opens (React's "adjusting state while rendering").
  if (decided.at !== at) setDecided({ at, ask: !held });
  return {
    ask: decided.at === at ? decided.ask : !held,
    query,
    at,
    held: held ? { total: held.total, capped: held.capped } : undefined,
    keep: (count) =>
      setKept((old) =>
        old?.query === query &&
        old.total === count.total &&
        old.capped === count.capped
          ? old
          : { query, total: count.total, capped: count.capped },
      ),
    recount: () =>
      setDecided((old) => (old.at === at && old.ask ? old : { at, ask: true })),
  };
}

/**
 * The total to show for the page just read, or undefined while it is unknown (no current response, or a recount on
 * its way), so that no page correction runs on a total known to be wrong. Every page read is checked against the kept
 * total, because records are added and deleted after it was counted:
 *
 * - a page with nothing after it and some rows gives the exact total, `before + rows`, which is kept;
 * - a page that has more after it although the kept total ends on or before its last row (records were added), or an
 *   empty page past the first (records were deleted), makes the total unknown, and the same position is read again
 *   with `count=true`. Once per position: a request that counted is believed.
 */
export function useShownCount(
  kept: KeptCount,
  read: PageRead | undefined,
): ListCount | undefined {
  const settled = read ? settle(read, kept.held) : undefined;
  const learned = settled?.learned;
  const stale = settled?.stale === true;
  const { keep, recount, ask } = kept;
  // `keep` and `learned` are new each render; keeping an equal count returns the old state, so nothing renders again.
  useEffect(() => {
    if (learned) keep(learned);
  }, [learned, keep]);
  useEffect(() => {
    if (stale && !ask) recount();
  }, [stale, ask, recount]);
  return settled?.count;
}

function settle(
  read: PageRead,
  held: ListCount | undefined,
): { count?: ListCount; learned?: ListCount; stale?: boolean } {
  const end = read.before + read.rows;
  if (!read.hasMore && (read.rows > 0 || read.before === 0)) {
    const exact = { total: end, capped: false };
    return { count: exact, learned: exact };
  }
  if (read.counted) return { count: read.counted, learned: read.counted };
  if (
    (read.rows === 0 && read.before > 0) ||
    (read.hasMore && held && !held.capped && held.total <= end)
  )
    return { stale: true };
  return { count: held };
}
