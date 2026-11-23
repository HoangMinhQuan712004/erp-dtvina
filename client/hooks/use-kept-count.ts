import { useCallback, useState } from 'react';

/** A capped count as a list endpoint answers it. */
export interface ListCount {
  readonly total: number;
  /** The count stopped at its cap: the list shows "Page N" alone and offers no last page. */
  readonly capped: boolean;
}

export interface KeptCount {
  /**
   * Whether the request for this position must ask the server to count (`count=true`): nothing is kept for this query
   * yet, as after a link opened on a later page. Decided once per position, so the count arriving does not change the
   * request again.
   */
  readonly ask: boolean;
  /** The count kept for this query, from the last response that brought one. */
  readonly kept: ListCount | undefined;
  /** Keeps the count a response for this query brought; call it from an effect. */
  readonly remember: (counted: ListCount) => void;
}

type Kept = ListCount & { readonly query: string };

/**
 * The total of a list whose server counts only when asked (docs/design/perf-database.md 1a and 6): it counts on the
 * first page and when the request says `count=true`, and a later page brings only whether another one follows. The
 * list keeps the total of its query (filter, search and sort, never the position) while it turns pages, so "Page N of
 * M" and the last-page button stay as they were. The kept total is as old as the last response that counted; the
 * first page counts again whenever it is read.
 *
 * - `query`: what the count depends on, without the position or the page size.
 * - `position`: where the request reads (an offset, a cursor).
 */
export function useKeptCount(query: string, position: string): KeptCount {
  const [kept, setKept] = useState<Kept>();
  const missing = kept?.query !== query;
  const at = `${query}\u0000${position}`;
  const [decided, setDecided] = useState({ at, ask: missing });
  // A new position decides once, from what is kept when it opens (React's "adjusting state while rendering").
  if (decided.at !== at) setDecided({ at, ask: missing });
  const remember = useCallback(
    (counted: ListCount) =>
      setKept((old) =>
        old?.query === query &&
        old.total === counted.total &&
        old.capped === counted.capped
          ? old
          : { query, total: counted.total, capped: counted.capped },
      ),
    [query],
  );
  return {
    ask: decided.at === at ? decided.ask : missing,
    kept:
      kept && !missing ? { total: kept.total, capped: kept.capped } : undefined,
    remember,
  };
}
