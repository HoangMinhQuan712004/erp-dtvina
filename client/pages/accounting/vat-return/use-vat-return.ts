import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

import {
  amendmentOf,
  entryProblem,
  NO_MANUAL,
  periodKey,
  readPeriod,
  vatBody,
  type Period,
  type PeriodKind,
  type VatIndicator,
  type VatManual,
} from './model.js';

/** A return that is filed: what the list of runs says of it. */
export interface FiledReturn {
  readonly id: string;
  readonly period: Period;
  readonly amendment: number;
  readonly filedOn: string;
}

interface RunRow {
  readonly id: string;
  readonly template: string | null;
  readonly createdAt: string;
}

/** `month:2026-11:0` is the November return, first filing; `quarter:2026-04:1` the fourth quarter, first supplement. */
const TEMPLATE = /^(month|quarter):(\d{4})-(\d{2}):(\d+)$/u;

/** The returns filed, newest first (`GET /api/accounting/financial/runs?report=vatReturn`). Read again after `reload()`. */
export function useFiledReturns(): {
  readonly filed: readonly FiledReturn[] | undefined;
  readonly reload: () => void;
} {
  const api = useApiClient();
  const [filed, setFiled] = useState<readonly FiledReturn[] | undefined>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void api
      .request<{ data: RunRow[] }>({
        path: 'accounting/financial/runs',
        query: { report: 'vatReturn', limit: '100' },
      })
      .then(({ data }) => {
        if (!live) return;
        setFiled(
          data.flatMap((row) => {
            const match = TEMPLATE.exec(row.template ?? '');
            if (!match) return [];
            return [
              {
                id: row.id,
                period: {
                  kind: match[1] as PeriodKind,
                  year: Number(match[2]),
                  period: Number(match[3]),
                },
                amendment: Number(match[4]),
                filedOn: row.createdAt.slice(0, 10),
              },
            ];
          }),
        );
      })
      .catch(() => {
        if (live) setFiled([]);
      });
    return () => {
      live = false;
    };
  }, [api, attempt]);
  return { filed, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

const same = (a: Period, b: Period): boolean => periodKey(a) === periodKey(b);

/** The returns of one period, the last filing first. */
export const filedOfPeriod = (
  filed: readonly FiledReturn[] | undefined,
  period: Period,
): readonly FiledReturn[] =>
  (filed ?? [])
    .filter((item) => same(item.period, period))
    .sort((a, b) => b.amendment - a.amendment);

const DEBOUNCE_MS = 450;

/**
 * The URL side of the screen (kind, period, amendment, cost centres) and what the person types into it: the figures with no
 * source and the adjustments. Both are the screen's own until they are sent, and they start again with another period. The body
 * sent to the server follows what is typed a moment after the last key, and leaves out an entry the form's own rule refuses
 * (it is said at the cell instead), so a request is never a 400 the person caused by typing.
 */
export function useVatScreen(indicators: ReadonlyMap<string, VatIndicator> | undefined) {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const period = useMemo(() => readPeriod(new URLSearchParams(search)), [search]);
  const amendment = useMemo(() => amendmentOf(new URLSearchParams(search)), [search]);
  const costCenters = useMemo(
    () => (new URLSearchParams(search).get('costCenters') ?? '').split(',').filter(Boolean),
    [search],
  );
  const scope = `${periodKey(period)}:${amendment}:${costCenters.join(',')}`;

  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [adjust, setAdjust] = useState<VatManual['adjustments']>({});
  // Another period starts with nothing typed.
  const lastScope = useRef(scope);
  useEffect(() => {
    if (lastScope.current === scope) return;
    lastScope.current = scope;
    setTyped({});
    setAdjust({});
  }, [scope]);

  const manual = useMemo<VatManual>(() => {
    const entries: Record<string, number> = {};
    for (const [key, text] of Object.entries(typed)) {
      const amount = Number(text || 0);
      if (!Number.isFinite(amount)) continue;
      if (indicators && entryProblem(key, amount, indicators)) continue;
      if (amount !== 0) entries[key] = amount;
    }
    return { entries, adjustments: adjust };
  }, [typed, adjust, indicators]);

  const body = useMemo(
    () => vatBody({ period, amendment, costCenters, manual }),
    [period, amendment, costCenters, manual],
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
      amendment?: number;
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
        if (patch.amendment !== undefined) {
          if (patch.amendment > 0) next.set('amendment', String(patch.amendment));
          else next.delete('amendment');
        }
        if (patch.costCenters !== undefined) {
          if (patch.costCenters.length) next.set('costCenters', patch.costCenters.join(','));
          else next.delete('costCenters');
        }
        return next;
      }),
    [setParams],
  );

  return {
    period,
    amendment,
    costCenters,
    typed,
    adjust,
    manual,
    /** What the server is asked: the typing, a moment after it stopped. */
    body: sent,
    /** What the typing would ask now (the finalize sends this). */
    latest: body,
    settled: bodyKey === sentKey,
    update,
    type: useCallback(
      (key: string, text: string) => setTyped((was) => ({ ...was, [key]: text })),
      [],
    ),
    setTyped,
    setAdjustment: useCallback(
      (key: string, amount: number, reason: string) =>
        setAdjust((was) => {
          const next = { ...was };
          if (amount === 0) delete next[key];
          else next[key] = { amount, reason };
          return next;
        }),
      [],
    ),
    clear: useCallback(() => {
      setTyped({});
      setAdjust(NO_MANUAL.adjustments);
    }, []),
  };
}
