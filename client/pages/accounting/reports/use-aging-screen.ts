import {
  FINANCE_BOOK_NAMES,
  writeFinanceBook,
} from './finance-book-filters.js';
import {
  useDimensionFilterKey,
  writeDimensionFilters,
  type DimensionFilters,
} from './dimension-filters.js';
import { useCallback, useMemo } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

import {
  agingExportFilters,
  agingQuery,
  readAgingFilters,
  type AgingDetailPage,
  type AgingFilters,
  type AgingKind,
  type AgingPage,
  type AgingRow,
  type AgingSummaryPage,
  type AgingSummaryRow,
  type AgingTotals,
} from './aging-model.js';
import { pathUnder, useReportsBase } from './reports-base.js';
import { usePagedReport } from './use-report.js';
import { backToFirstPage, readPaging } from './use-report-paging.js';

/** What a change of the filters says; `slice: null` clears the choice of an age range. */
export type AgingPatch = Partial<AgingFilters>;

const FLAGS = [
  'groupByParty',
  'showRemarks',
  'showGlBalance',
  'ignoreAccounts',
  'showFuturePayments',
  'forRevaluationJournals',
  'inPartyCurrency',
] as const;
const LISTS = ['parties', 'costCenters', 'ranges', 'was', 'projects'] as const;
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
  const base = useReportsBase();
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const dimensionKey = useDimensionFilterKey();
  const filters = useMemo(
    () => readAgingFilters(new URLSearchParams(search), kind),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the dimension names are read inside readAgingFilters
    [search, kind, dimensionKey],
  );
  const { page, pageSize } = useMemo(
    () => readPaging(new URLSearchParams(search)),
    [search],
  );
  const query = useMemo(() => agingQuery(filters), [filters]);
  // The server cuts the page (never across a party) and the age range; the screen only draws what comes.
  const readQuery = useMemo(
    () => ({ ...query, limit: String(pageSize) }),
    [query, pageSize],
  );
  const read = usePagedReport<AgingPage>(
    pathUnder(base, 'accounting/reports/aging'),
    readQuery,
    page,
  );
  const first = read.pages[0];
  const { slice } = filters;

  const update = useCallback(
    (patch: AgingPatch) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        backToFirstPage(next);
        for (const [name, value] of Object.entries(patch)) {
          if (name === 'dimensions') {
            writeDimensionFilters(next, {
              dimensions: value as DimensionFilters['dimensions'],
            });
            continue;
          }
          if (name === 'slice') {
            if (value === null || value === undefined) next.delete(name);
            // eslint-disable-next-line @typescript-eslint/no-base-to-string -- a dimension filter is handled before this branch
            else next.set(name, String(value));
          } else if ((FINANCE_BOOK_NAMES as readonly string[]).includes(name)) {
            writeFinanceBook(next, { [name]: value });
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

  const items = useMemo<readonly AgingRow[]>(
    () =>
      filters.mode === 'detail'
        ? ((first?.rows as readonly AgingRow[]) ?? [])
        : [],
    [filters.mode, first],
  );
  const summaryRows = useMemo<readonly AgingSummaryRow[]>(
    () =>
      filters.mode === 'summary'
        ? ((first?.rows as readonly AgingSummaryRow[]) ?? [])
        : [],
    [filters.mode, first],
  );
  const rowCount = first?.total ?? 0;

  return {
    filters,
    query,
    read,
    first: first as AgingDetailPage | AgingSummaryPage | undefined,
    items,
    summaryRows,
    /** The whole report's totals (an age range does not change them: the tabs keep their figures). */
    totals: first?.totals as AgingTotals | undefined,
    /** Of the rows on the chosen age range: what the total row adds up. */
    shownTotals: first?.shownTotals,
    sliceTotals: first?.sliceTotals ?? [],
    groups: first?.groups ?? [],
    /** How many rows the report has in the chosen range. */
    all: first?.total ?? 0,
    rowCount,
    page,
    pageSize,
    slice,
    exporting,
    update,
    clear,
    openParty,
    backToSummary,
    setMode,
  };
}
