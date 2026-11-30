import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

import {
  entryProblem,
  periodKey,
  readPeriod,
  vatBody,
  type PeriodKind,
  type VatIndicator,
  type VatManual,
} from './model.js';

const DEBOUNCE_MS = 450;

/**
 * The URL side of the screen (kind, period, cost centres) and what the person types into it: the figures with no source.
 * They are the screen's own until they are sent, and they start again with another period. The body
 * sent to the server follows what is typed a moment after the last key, and leaves out an entry the form's own rule refuses
 * (it is said at the cell instead), so a request is never a 400 the person caused by typing.
 */
export function useVatScreen(
  indicators: ReadonlyMap<string, VatIndicator> | undefined,
) {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const period = useMemo(
    () => readPeriod(new URLSearchParams(search)),
    [search],
  );
  const costCenters = useMemo(
    () =>
      (new URLSearchParams(search).get('costCenters') ?? '')
        .split(',')
        .filter(Boolean),
    [search],
  );
  const scope = `${periodKey(period)}:${costCenters.join(',')}`;

  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  // Another period starts with nothing typed.
  const lastScope = useRef(scope);
  useEffect(() => {
    if (lastScope.current === scope) return;
    lastScope.current = scope;
    setTyped({});
  }, [scope]);

  const manual = useMemo<VatManual>(() => {
    const entries: Record<string, number> = {};
    for (const [key, text] of Object.entries(typed)) {
      const amount = Number(text || 0);
      if (!Number.isFinite(amount)) continue;
      if (indicators && entryProblem(key, amount, indicators)) continue;
      if (amount !== 0) entries[key] = amount;
    }
    return { entries };
  }, [typed, indicators]);

  const body = useMemo(
    () => vatBody({ period, costCenters, manual }),
    [period, costCenters, manual],
  );
  // The request follows the typing a moment after the last key.
  const [sent, setSent] = useState(body);
  const timer = useRef<number | undefined>(undefined);
  const bodyKey = JSON.stringify(body);
  const sentKey = JSON.stringify(sent);
  useEffect(() => {
    if (bodyKey === sentKey) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSent(body), DEBOUNCE_MS);
    return () => window.clearTimeout(timer.current);
  }, [bodyKey, sentKey, body]);
  // A change of period is sent at once.
  const sentScope = useRef(scope);
  useEffect(() => {
    if (sentScope.current === scope) return;
    sentScope.current = scope;
    setSent(body);
  }, [scope, body]);

  const update = useCallback(
    (patch: {
      periodKind?: PeriodKind;
      period?: string;
      costCenters?: readonly string[];
    }) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (patch.periodKind !== undefined) {
          if (patch.periodKind === 'quarter') next.set('periodKind', 'quarter');
          else next.delete('periodKind');
          // A month is not a quarter: the period is chosen again, from the default.
          next.delete('period');
        }
        if (patch.period !== undefined) next.set('period', patch.period);
        if (patch.costCenters !== undefined) {
          if (patch.costCenters.length)
            next.set('costCenters', patch.costCenters.join(','));
          else next.delete('costCenters');
        }
        return next;
      }),
    [setParams],
  );

  return {
    period,
    costCenters,
    typed,
    manual,
    /** What the server is asked: the typing, a moment after it stopped. */
    body: sent,
    settled: bodyKey === sentKey,
    update,
    type: useCallback(
      (key: string, text: string) =>
        setTyped((was) => ({ ...was, [key]: text })),
      [],
    ),
    setTyped,
    clear: useCallback(() => {
      setTyped({});
    }, []),
  };
}
