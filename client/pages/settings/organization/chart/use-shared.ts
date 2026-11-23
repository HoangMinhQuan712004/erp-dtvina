import { useState } from 'react';

/**
 * Structural sharing between renders: the entries of `fresh` equal to the previous result's (by `same`) keep the
 * previous object, so a memoised box redraws only when its own values change. It stores the last answer in state and
 * updates it while rendering (React's "information from previous renders" pattern), which reads no ref during render.
 */
export function useSharedMap<V>(
  fresh: ReadonlyMap<string, V>,
  same: (before: V, after: V) => boolean,
): ReadonlyMap<string, V> {
  const [memo, setMemo] = useState<{
    readonly fresh: ReadonlyMap<string, V>;
    readonly shared: ReadonlyMap<string, V>;
  }>({ fresh, shared: fresh });
  if (memo.fresh === fresh) return memo.shared;
  const shared = new Map<string, V>();
  for (const [key, value] of fresh) {
    const before = memo.shared.get(key);
    shared.set(
      key,
      before !== undefined && same(before, value) ? before : value,
    );
  }
  setMemo({ fresh, shared });
  return shared;
}
