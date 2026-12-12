import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * One read of the AI screens, remembered for a short while so that going back to a tab shows its last answer at once
 * (docs/design/lam-lai-ai-2.md, mục 4: changing tab under 100 ms) and asks again in the background. A write calls
 * `reload()` of what it changed; `forgetAi()` drops everything when a change reaches several lists.
 */
const STALE_MS = 30_000;
const cache = new Map<string, { data: unknown; at: number }>();

export function forgetAi(prefix = ''): void {
  for (const key of [...cache.keys()])
    if (key.startsWith(prefix)) cache.delete(key);
}

export interface Load<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly loading: boolean;
  readonly reload: () => void;
  readonly set: (next: T) => void;
}

export function useLoad<T>(
  key: string,
  load: () => Promise<T>,
  enabled = true,
): Load<T> {
  const [result, setResult] = useState<{
    key: string;
    data: T | undefined;
    error: unknown;
  }>({ key, data: undefined, error: undefined });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  // What the cache holds is shown at once, whatever its age; the effect below asks again when it is stale.
  const hit = cache.get(key);
  const data = (hit ? hit.data : result.data) as T | undefined;
  const error = result.key === key ? result.error : undefined;
  useEffect(() => {
    if (!enabled) return;
    const cached = cache.get(key);
    if (cached && tick === 0 && Date.now() - cached.at < STALE_MS) return;
    let alive = true;
    loadRef
      .current()
      .then((next) => {
        cache.set(key, { data: next, at: Date.now() });
        if (alive) setResult({ key, data: next, error: undefined });
      })
      .catch((failure: unknown) => {
        if (alive)
          setResult((current) => ({ ...current, key, error: failure }));
      });
    return () => {
      alive = false;
    };
  }, [key, tick, enabled]);
  const reload = useCallback(() => {
    cache.delete(key);
    setTick((value) => value + 1);
  }, [key]);
  const set = useCallback(
    (next: T) => {
      cache.set(key, { data: next, at: Date.now() });
      setResult({ key, data: next, error: undefined });
    },
    [key],
  );
  return {
    data,
    error,
    loading: enabled && data === undefined && error === undefined,
    reload,
    set,
  };
}

/** The HTTP status of a failed read or write, when it has one. */
export function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const status: unknown = Reflect.get(error, 'status');
  return typeof status === 'number' ? status : undefined;
}

/** Whether a failed read only means "you may not see this part" (403), so the part is left out without a warning. */
export function isDenied(error: unknown): boolean {
  return typeof error === 'object' && error !== null
    ? Reflect.get(error, 'status') === 403
    : false;
}
