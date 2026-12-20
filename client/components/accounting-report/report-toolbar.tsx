import { useTranslation } from '@nocobase/i18n/client';
import { BookmarkIcon, EllipsisIcon, ListFilter } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  ToggleChip,
  ToolbarOverlay,
  useNarrow,
} from '#components/list-toolbar';
import { ResetButton } from '#components/list-toolbar/applied-row';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { usePageSearchParams } from '#hooks/use-page-search';

import { CustomReportsMenu } from './custom-reports.js';
import { useFeatureOff } from '#lib/features';
import { PanelContext, type PanelControl } from './filter-chip.js';
import { setToolbarActions, useMenuHost } from './toolbar-actions.js';
import type { ReportFilter } from './filter-bar.js';

/**
 * The toolbar every accounting report stands on (docs/design/accounting-ui.md, "Làm lại 3", "Khung báo cáo"), the list
 * toolbar's language for a report. One row: the parameters (the day or the period, a box like any input), "Lọc", "Báo cáo
 * đã lưu" (ERPNext's Save and Related Reports: site-wide Custom Reports, not a person's own filters), and at the right the presentation options and at most `ROW_TOGGLES` toggle chips ("Đầu kỳ", "Diễn giải"). Under 640px that row is
 * the day, "Lọc" and "⋯" only: the toggles, the options and the saved reports move into the panel and the menu, so a
 * phone has one row of controls before the figures. What is applied shows as chips in a second line that appears only
 * then, with "Về mặc định"; a press on a chip opens the panel and its × lets go of that filter.
 * "Lọc" has no count (the chips say it) and the panel has no "Xong": every change applies at once.
 */

/** A presentation option of a report ("Gộp theo", "Tính tuổi theo", "Chi tiết | Tổng hợp"): a control, never a condition. */
export interface ReportOption {
  readonly key: string;
  readonly label: string;
  readonly control: ReactNode;
  /** Away from its first value: under 640px it shows as a chip on the applied line (a wide screen shows the control). */
  readonly on?: boolean;
  readonly chips?: ReactNode;
}

/**
 * How many yes or no chips the wide row holds. A report with more (the receivable aging has five) took a second and a third line
 * of chips under the day (owner rule: one row of controls, two at most on a wide window); the ones past this number are switches
 * of the panel and, while on, chips of the applied line, as on a phone.
 */
const ROW_TOGGLES = 2;

const REPORT_KEEP = ['page', 'pageSize', 'sortBy', 'sortDir'] as const;

/**
 * The filters of a report as the query a Custom Report keeps (`save_report`): the URL's filter keys, all but the page, the page size
 * and the sort, written in a fixed order so two equal filters are equal text; and the way to put a saved query back.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the saved-report hook belongs with the toolbar that uses it
export function useReportFilters() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const query = useMemo(() => {
    const next = new URLSearchParams(search);
    for (const key of REPORT_KEEP) next.delete(key);
    next.sort();
    return next.toString();
  }, [search]);
  const apply = useCallback(
    (saved: string) =>
      setParams((current) => {
        const next = new URLSearchParams();
        for (const key of REPORT_KEEP) {
          const value = current.get(key);
          if (value && key !== 'page') next.set(key, value);
        }
        for (const [key, value] of new URLSearchParams(saved))
          next.set(key, value);
        return next;
      }),
    [setParams],
  );
  return { query, apply };
}

export function ReportToolbar({
  reportKey,
  main,
  filters,
  options = [],
  filtered,
  onClear,
}: {
  /** The report this screen is, `accounting.reports.<screen>`: the base the reports saved from it point at. */
  readonly reportKey?: string;
  /** The parameters on the row: the day or the period. On their own box each. */
  readonly main: ReactNode;
  /** The conditions, in the panel; a yes or no with `toggle` is a chip on the row (and a switch in the panel when narrow). */
  readonly filters: readonly ReportFilter[];
  readonly options?: readonly ReportOption[];
  /** Anything departs from what the report opens with: "Về mặc định" and "Lưu bộ lọc" show. */
  readonly filtered: boolean;
  /** Puts every filter back (the dates included). */
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const narrow = useNarrow();
  const booksOff = useFeatureOff('accounting');
  const [open, setOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const current = useReportFilters();
  const openPanel = useCallback(() => setOpen(true), []);
  // Narrow: the report's own "⋯" in the page head carries "Về mặc định" and "Báo cáo đã lưu" (toolbar-actions.ts); this row has no menu.
  // The menu's hook lives in the page, so a change of the store re-renders the page and this toolbar: the handlers go through a ref and
  // the store is written only when what is offered changes, or it would loop.
  const hosted = useMenuHost();
  const clearRef = useRef(onClear);
  useEffect(() => {
    clearRef.current = onClear;
  });
  const offersSaved = Boolean(reportKey);
  useEffect(() => {
    if (!narrow) return;
    setToolbarActions({
      reset: filtered ? () => clearRef.current() : undefined,
      saved: offersSaved ? () => setSavedOpen(true) : undefined,
    });
    return () => setToolbarActions(undefined);
  }, [narrow, filtered, offersSaved]);
  const control = useMemo<PanelControl>(
    () => ({ open: openPanel }),
    [openPanel],
  );

  const allToggles = filters.filter((filter) => filter.toggle);
  const toggles = narrow ? [] : allToggles.slice(0, ROW_TOGGLES);
  const folded = new Set(
    narrow ? allToggles : allToggles.slice(ROW_TOGGLES),
  );
  // On a wide row a toggle is its own chip (the first few); folded, it is a switch in the panel and, while on, a chip on the applied line.
  const fields = filters.filter(
    (filter) => !filter.toggle && filter.kind !== 'switch',
  );
  const switches = filters.filter(
    (filter) =>
      folded.has(filter) || (!filter.toggle && filter.kind === 'switch'),
  );
  const chipFilters = filters.filter(
    (filter) =>
      Boolean(filter.on && filter.chips) && (!filter.toggle || folded.has(filter)),
  );
  const optionChips = narrow
    ? options.filter((option) => Boolean(option.on && option.chips))
    : [];
  const hasChips = chipFilters.length > 0 || optionChips.length > 0;
  const panelTitle = t('filterBar.filters');

  const panel = (
    <div data-slot='report-filter-panel' className='flex flex-col gap-3.5 p-3'>
      {narrow
        ? options.map((option) => (
            <div key={option.key} className='flex flex-col gap-1.5'>
              <span className='text-sm font-medium'>{option.label}</span>
              {option.control}
            </div>
          ))
        : null}
      {fields.map((filter) => (
        <div key={filter.key} className='flex flex-col gap-1.5'>
          <span className='text-sm font-medium'>{filter.label}</span>
          {filter.hint ? (
            <span className='-mt-1 text-xs text-muted-foreground'>
              {filter.hint}
            </span>
          ) : null}
          {filter.control}
        </div>
      ))}
      {switches.length ? (
        <div
          className={cn(
            'flex flex-col gap-3',
            (fields.length > 0 || (narrow && options.length > 0)) &&
              'border-t pt-4',
          )}
        >
          {switches.map((filter) => (
            <div key={filter.key} className='flex flex-col gap-0.5'>
              {filter.control}
              {filter.hint ? (
                <span className='pl-12 text-xs text-muted-foreground'>
                  {filter.hint}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );

  const filterButton = (
    <Button
      type='button'
      variant='secondary'
      data-slot='report-filter-button'
      className='shrink-0 pointer-coarse:min-h-11'
    >
      <ListFilter aria-hidden />
      {t('filterBar.filter')}
    </Button>
  );
  const hasPanel =
    fields.length > 0 || switches.length > 0 || (narrow && options.length > 0);
  // Saved reports are the books' (`/api/accounting/customReports` is closed with Kế toán): no menu while it is off.
  const saved = reportKey && !booksOff ? (
    <CustomReportsMenu
      reportKey={reportKey}
      query={current.query}
      apply={current.apply}
      controlled={
        narrow ? { open: savedOpen, onOpenChange: setSavedOpen } : undefined
      }
    />
  ) : null;
  return (
    <PanelContext.Provider value={control}>
      <div
        data-slot='report-filter-bar'
        className='flex min-w-0 flex-col gap-2'
      >
        <div
          data-slot='report-toolbar-row'
          className='flex min-w-0 flex-wrap items-center gap-2 pointer-coarse:gap-y-3 max-sm:flex-nowrap'
        >
          <div className='flex min-w-0 flex-wrap items-center gap-2 max-sm:flex-1 max-sm:flex-nowrap'>
            {main}
          </div>
          {hasPanel ? (
            <ToolbarOverlay
              open={open}
              onOpenChange={setOpen}
              title={panelTitle}
              trigger={filterButton}
              width='w-[min(26rem,calc(100vw-2rem))]'
            >
              <div className='max-h-[min(34rem,calc(100dvh-8rem))] overflow-y-auto'>
                {open ? panel : null}
              </div>
            </ToolbarOverlay>
          ) : null}
          {narrow ? (
            <>
              {/* Without a report menu on the page (the reconciliation parameters) the row keeps a "⋯" of its own. */}
              {hosted ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      variant='secondary'
                      size='icon'
                      data-slot='toolbar-more'
                      aria-label={t('listToolbar.more')}
                      className='shrink-0 pointer-coarse:size-11'
                    />
                  }
                >
                  <EllipsisIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='w-auto min-w-48'>
                  {filtered ? (
                    <DropdownMenuItem
                      data-slot='reset-filters'
                      onClick={onClear}
                    >
                      {t('listToolbar.applied.reset')}
                    </DropdownMenuItem>
                  ) : null}
                  {reportKey ? (
                    <DropdownMenuItem onClick={() => setSavedOpen(true)}>
                      <BookmarkIcon aria-hidden />
                      {t('accountingReports.custom.title')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
              )}
              {saved}
            </>
          ) : (
            <>
              {saved}
              {/* The options and the yes or no chips flow in the row after the report's own controls and wrap to a second row that starts
                  at the left edge, never a right-aligned block that leaves a third, lone row (wave 5b: the balance sheet at 1166). */}
              <span className='contents'>
                {options.map((option) => (
                  <span key={option.key} className='contents'>
                    {option.control}
                  </span>
                ))}
                {toggles.map((filter) => (
                  <ToggleChip
                    key={filter.key}
                    toggle={{
                      key: filter.key,
                      label: filter.toggle!.label,
                      title: filter.hint ?? filter.label,
                      on: filter.toggle!.value ?? filter.on,
                      onChange: filter.toggle!.set,
                    }}
                  />
                ))}
              </span>
            </>
          )}
          {!narrow && filtered && !hasChips ? (
            <ResetButton onReset={onClear} />
          ) : null}
        </div>
        {hasChips ? (
          // The chips of a report wrap at every width (a report has a few, each long): a row that scrolls sideways cut the
          // second chip in half at 390 (U11-B11 step 0).
          <div
            data-slot='report-applied-row'
            className='flex min-w-0 flex-wrap items-center gap-1.5'
          >
            {chipFilters.map((filter) => (
              <span key={filter.key} className='contents'>
                {filter.chips}
              </span>
            ))}
            {optionChips.map((option) => (
              <span key={option.key} className='contents'>
                {option.chips}
              </span>
            ))}
            {/* Narrow: "Về mặc định" is in the report's "⋯" (toolbar-actions.ts), so three chips and the row stay under 200px at 390. */}
            {filtered && !(narrow && hosted) ? <ResetButton onReset={onClear} /> : null}
          </div>
        ) : null}
        {fields
          .filter((filter) => filter.error)
          .map((filter) => (
            <p
              key={filter.key}
              role='alert'
              data-slot='report-filter-error'
              className='text-sm text-destructive'
            >
              {filter.error}
            </p>
          ))}
      </div>
    </PanelContext.Provider>
  );
}
