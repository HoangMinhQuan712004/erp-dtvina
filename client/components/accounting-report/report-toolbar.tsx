import { useTranslation } from '@nocobase/i18n/client';
import { BookmarkIcon, EllipsisIcon, ListFilter } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  AppliedActions,
  SavedViewsMenu,
  ToggleChip,
  ToolbarOverlay,
  useNarrow,
  type SavedViewsStore,
  type SavedView,
} from '#components/list-toolbar';
import { ResetButton } from '#components/list-toolbar/applied-row';
import { MAX_SAVED_VIEWS } from '#components/list-toolbar/model';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { useTableSettings } from '#hooks/use-table-settings';
import { usePageSearchParams } from '#hooks/use-page-search';

import { PanelContext, type PanelControl } from './filter-chip.js';
import type { ReportFilter } from './filter-bar.js';

/**
 * The toolbar every accounting report stands on (docs/design/accounting-ui.md, "Làm lại 3", "Khung báo cáo"), the list
 * toolbar's language for a report. One row: the parameters (the day or the period, a box like any input), "Lọc", "Bộ lọc
 * đã lưu", and at the right the presentation options and the toggle chips ("Đã huỷ", "Đầu kỳ"). Under 640px that row is
 * the day, "Lọc" and "⋯" only: the toggles, the options and the saved filters move into the panel and the menu, so a
 * phone has one row of controls before the figures. What is applied shows as chips in a second line that appears only
 * then, with "Về mặc định" and "Lưu bộ lọc"; a press on a chip opens the panel and its × lets go of that filter.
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

const REPORT_KEEP = ['page', 'pageSize', 'sortBy', 'sortDir'] as const;

/**
 * The saved filters of a report: the person's own, kept with the column settings under their own table id. A saved
 * filter is the URL's filter keys (all but the page, the page size and the sort), written in a fixed order so two
 * equal filters are equal text and the matching one is ticked.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the saved-filters hook belongs with the toolbar that uses it
export function useReportViews(viewsId: string) {
  const { settings, save } = useTableSettings(viewsId);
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
  const views = settings?.views;
  const store = useMemo<SavedViewsStore>(() => {
    const write = (next: readonly SavedView[]) =>
      save({ ...(settings ?? {}), views: next.length ? next : undefined });
    return {
      views: views ?? [],
      add: (name, text) => {
        if ((views?.length ?? 0) >= MAX_SAVED_VIEWS) return false;
        write([
          ...(views ?? []),
          {
            id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            name,
            query: text,
          },
        ]);
        return true;
      },
      rename: (id, name) =>
        write(
          (views ?? []).map((view) =>
            view.id === id ? { ...view, name } : view,
          ),
        ),
      remove: (id) => write((views ?? []).filter((view) => view.id !== id)),
    };
  }, [views, save, settings]);
  return { store, query, apply };
}

export function ReportToolbar({
  viewsId,
  main,
  filters,
  options = [],
  filtered,
  onClear,
}: {
  /** Where this report's saved filters are kept (a table id of the person's settings). */
  readonly viewsId: string;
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
  const [open, setOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const views = useReportViews(viewsId);
  const openPanel = useCallback(() => setOpen(true), []);
  const control = useMemo<PanelControl>(() => ({ open: openPanel }), [openPanel]);

  const toggles = filters.filter((filter) => filter.toggle);
  // On a wide row a toggle is its own chip; folded, it is a switch in the panel and, while on, a chip on the applied line.
  const fields = filters.filter(
    (filter) => !filter.toggle && filter.kind !== 'switch',
  );
  const switches = narrow
    ? filters.filter((filter) => filter.toggle || filter.kind === 'switch')
    : filters.filter((filter) => !filter.toggle && filter.kind === 'switch');
  const chipFilters = filters.filter(
    (filter) =>
      Boolean(filter.on && filter.chips) && (narrow || !filter.toggle),
  );
  const optionChips = narrow
    ? options.filter((option) => Boolean(option.on && option.chips))
    : [];
  const hasChips = chipFilters.length > 0 || optionChips.length > 0;
  const savedCurrent = {
    query: views.query,
    apply: views.apply,
    reset: onClear,
  };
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
    fields.length > 0 ||
    switches.length > 0 ||
    (narrow && options.length > 0);
  const saved = (
    <SavedViewsMenu
      store={views.store}
      current={savedCurrent}
      controlled={
        narrow ? { open: savedOpen, onOpenChange: setSavedOpen } : undefined
      }
    />
  );
  return (
    <PanelContext.Provider value={control}>
      <div data-slot='report-filter-bar' className='flex min-w-0 flex-col gap-2'>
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
                  <DropdownMenuItem onClick={() => setSavedOpen(true)}>
                    <BookmarkIcon aria-hidden />
                    {t('listToolbar.saved.button')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {saved}
            </>
          ) : (
            <>
              {saved}
              <span className='ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2'>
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
            className='flex min-w-0 flex-wrap items-center gap-1.5 pointer-coarse:gap-2'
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
            <AppliedActions
              modified={filtered}
              onReset={onClear}
              store={views.store}
              query={views.query}
            />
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
