import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { OwnerCandidate } from './model.js';

/** How long typing pauses before the search goes to the server. */
const DEBOUNCE_MS = 200;

/**
 * The people who may receive records of a type, a page at a time as the list is scrolled (`ownerCandidates`): `search`
 * looks through all of them on the server, accents ignored. A newer search drops the answer of an older one.
 */
export function useOwnerCandidates(
  type: string,
  search: string,
  enabled: boolean,
): {
  readonly people: readonly OwnerCandidate[];
  readonly loading: boolean;
  readonly failed: boolean;
  readonly hasMore: boolean;
  readonly more: () => void;
  readonly retry: () => void;
} {
  const api = useApiClient();
  const [people, setPeople] = useState<readonly OwnerCandidate[]>([]);
  const [cursor, setCursor] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);
  /** The search the last answer was for: until it is the one typed, the list is still the previous one. */
  const [settled, setSettled] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const busy = useRef(false);
  const next = useRef<number | null>(0);
  const text = useRef('');

  const load = useCallback(
    async (from: number, q: string, mine: number, signal: AbortSignal) => {
      busy.current = true;
      setLoading(true);
      setFailed(false);
      try {
        const body = await api.request<{
          data: OwnerCandidate[];
          meta?: { nextCursor: number | null };
        }>({
          path: `documents/${type}/ownerCandidates`,
          query: { ...(q ? { search: q } : {}), cursor: String(from), limit: '30' },
          signal,
        });
        if (mine !== generation.current) return;
        setPeople((before) => (from === 0 ? body.data : [...before, ...body.data]));
        next.current = body.meta?.nextCursor ?? null;
        setCursor(next.current);
      } catch {
        if (mine === generation.current && !signal.aborted) setFailed(true);
      } finally {
        if (mine === generation.current) {
          busy.current = false;
          setLoading(false);
          setSettled(q);
        }
      }
    },
    [api, type],
  );

  // A new search (or a retry) starts again from the first page.
  useEffect(() => {
    if (!enabled) return;
    generation.current += 1;
    const mine = generation.current;
    const controller = new AbortController();
    busy.current = false;
    text.current = search.trim();
    const timer = window.setTimeout(
      () => void load(0, text.current, mine, controller.signal),
      search.trim() ? DEBOUNCE_MS : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, search, load, attempt]);

  const more = useCallback(() => {
    if (busy.current || next.current === null) return;
    void load(next.current, text.current, generation.current, new AbortController().signal);
  }, [load]);

  return {
    people,
    loading: loading || settled !== search.trim(),
    failed,
    hasMore: cursor !== null,
    more,
    retry: () => setAttempt((n) => n + 1),
  };
}
