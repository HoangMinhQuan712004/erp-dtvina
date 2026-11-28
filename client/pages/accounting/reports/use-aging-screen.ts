import { useCallback, useEffect, useMemo } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

import {
  agingExportFilters,
  agingQuery,
  inSlice,
  nextAgingPage,
  readAgingFilters,
  totalsOf,
  type AgingDetailPage,
  type AgingFilters,
  type AgingKind,
  type AgingPage,
  type AgingRow,
  type AgingSummaryPage,
  type AgingSummaryRow,
  type AgingTotals,
} from './aging-model.js';
import { useKeysetReport } from './use-report.js';

/** What a change of the filters says; `slice: null` clears the choice of an age range. */
export type AgingPatch = Partial<AgingFilters>;

const FLAGS = ['groupByParty', 'showRemarks', 'showGlBalance'] as const;
const LISTS = ['parties', 'costCenters', 'ranges', 'was'] as const;
const TEXTS = [
  'reportDate',
  'ageingBasedOn',
  'ageAsOn',
  'partyAccount',
  'group',
  'territory',
  'paymentTermsTemplate',
  'via',
] as const;

/**
 * One ageing screen's state: the filters live on the URL (a reload or a link keeps them), the report is read a thousand
 * rows at a time, and choosing an age range while rows are still to come reads them all, since the cut is made on the
 * screen and a cut of a part of the rows would be a wrong answer.
 */
export function useAgingScreen(kind: AgingKind) {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const filters = useMemo(
    () => readAgingFilters(new URLSearchParams(search), kind),
    [search, kind],
  );
  const query = useMemo(() => agingQuery(filters), [filters]);
  const read = useKeysetReport<AgingPage>(
    'accounting/reports/aging',
    query,
    nextAgingPage,
  );
  const first = read.pages[0];
  const readRows = read.pages.reduce((sum, page) => sum + page.rows.length, 0);
  const allRead = first ? readRows >= first.total : false;
  const { slice } = filters;
  const { loadMore } = read;
  // An age range chosen: the rest of the rows come in, a page after another, so the cut is of the whole report.
  const filling =
    slice !== null &&
    read.status === 'ready' &&
    !allRead &&
    !read.moreFailure;
  useEffect(() => {
    if (filling && !read.loadingMore) loadMore();
  }, [filling, read.loadingMore, loadMore, readRows]);

  const update = useCallback(
    (patch: AgingPatch) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'slice') {
            if (value === null || value === undefined) next.delete(name);
            else next.set(name, String(value));
          } else if (name === 'mode') {
            if (value === 'summary') next.set(name, 'summary');
            else next.delete(name);
          } else if ((FLAGS as readonly string[]).includes(name)) {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else if ((LISTS as readonly string[]).includes(name)) {
            const items = (value as readonly (string | number)[]) ?? [];
            if (items.length) next.set(name, items.join(','));
            else next.delete(name);
          } else if ((TEXTS as readonly string[]).includes(name)) {
            if (typeof value === 'string' && value) next.set(name, value);
            else next.delete(name);
          }
        }
        return next;
      });
    },
    [setParams],
  );
  /** Every filter back to its first value, the day and the choice of Chi tiết or Tổng hợp included. */
  const clear = useCallback(() => {
    setParams((current) => {
      const next = new URLSearchParams();
      // Chi tiết or Tổng hợp is a choice of the screen, not a filter to drop.
      if (current.get('mode') === 'summary') next.set('mode', 'summary');
      return next;
    });
  }, [setParams]);

  /** From a party of the summary to its detail: the same day, ranges and age range, only that party. */
  const openParty = useCallback(
    (party: string) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        const was = current.get('parties');
        next.delete('mode');
        next.set('parties', party);
        next.set('via', 'summary');
        if (was) next.set('was', was);
        else next.delete('was');
        return next;
      }),
    [setParams],
  );
  /** From the detail back to the summary the person came from, with the parties it had. */
  const backToSummary = useCallback(
    () =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        const was = current.get('was');
        next.set('mode', 'summary');
        next.delete('via');
        next.delete('was');
        if (was) next.set('parties', was);
        else next.delete('parties');
        return next;
      }),
    [setParams],
  );
  /** Chi tiết or Tổng hợp: the other one starts from the same filters, without the road back. */
  const setMode = useCallback(
    (mode: AgingFilters['mode']) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (mode === 'summary') next.set('mode', 'summary');
        else next.delete('mode');
        next.delete('via');
        next.delete('was');
        return next;
      }),
    [setParams],
  );

  const exporting = useMemo(() => agingExportFilters(query), [query]);

  // The rows the table draws: every page read, cut to the chosen age range.
  const details = useMemo(
    () =>
      filters.mode === 'detail'
        ? read.pages.flatMap((page) => page.rows as readonly AgingRow[])
        : [],
    [filters.mode, read.pages],
  );
  const summaries = useMemo(
    () =>
      filters.mode === 'summary'
        ? read.pages.flatMap(
            (page) => page.rows as readonly AgingSummaryRow[],
          )
        : [],
    [filters.mode, read.pages],
  );
  const cut = slice !== null;
  const detailRows = useMemo(
    () => (cut ? details.filter((row) => inSlice(row, slice)) : details),
    [cut, details, slice],
  );
  const summaryRows = useMemo(
    () => (cut ? summaries.filter((row) => inSlice(row, slice)) : summaries),
    [cut, summaries, slice],
  );
  // Grouped under their party, the invoices come in the order of the parties' names (the table keeps groups in the
  // order their first row has) and each party's own order stays.
  const items = useMemo<readonly AgingRow[]>(
    () =>
      filters.groupByParty
        ? [...detailRows].sort((a, b) =>
            (a.partyName ?? a.party).localeCompare(b.partyName ?? b.party),
          )
        : detailRows,
    [filters.groupByParty, detailRows],
  );
  /** The report's totals, or those of the rows left when an age range cuts them (all of them are in by then). */
  const totals = useMemo<AgingTotals | undefined>(() => {
    if (!first) return undefined;
    if (!cut) return first.totals;
    // Cut to an age range while rows are still coming in: no total until the cut is of the whole report.
    if (!allRead) return undefined;
    return totalsOf(
      filters.mode === 'detail' ? detailRows : summaryRows,
      first.ranges.length + 1,
    );
  }, [first, cut, allRead, filters.mode, detailRows, summaryRows]);
  const rowCount = filters.mode === 'detail' ? detailRows.length : summaryRows.length;

  return {
    filters,
    query,
    read,
    first: first as AgingDetailPage | AgingSummaryPage | undefined,
    items,
    summaryRows,
    totals,
    /** How many rows the report has before an age range cuts them. */
    all: first?.total ?? 0,
    readRows,
    allRead,
    filling,
    rowCount,
    exporting,
    update,
    clear,
    openParty,
    backToSummary,
    setMode,
  };
}
