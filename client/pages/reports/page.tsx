/**
 * The "Báo cáo" page of a module (docs: `.agents/rules/components.md`, "Trang Báo cáo"): one page, a tab per report, the
 * period and filters in the address, and the person's last choices remembered.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Download, Filter, Printer, Search, Settings2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';

import type { DataTableColumnActions } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { saveBlob } from '#components/print/model';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { Spinner } from '#components/ui/spinner';
import { useIsMobile } from '../../hooks/use-mobile.js';
import { buildListPath, useListData } from '../../hooks/use-list-data.js';
import { itemsLabel } from '../manufacturing/work-order/model.js';

import { useReportLinks } from './words.js';
import { Choose, type Option } from './choose.js';
import { Drill, type DrillRequest } from './drill.js';
import { excelBody, printed, type Printed } from './output.js';
import { usePlace } from './place.js';
import { PrintSheet } from './print-sheet.js';
import {
  formats,
  type ColumnFilter,
  type Fact,
  type ReportData,
} from './model.js';
import { SPECS, type TabSpec, type TFunction } from './specs.js';
import { FitRow } from './fit-row.js';
import { ReportTable } from './table.js';
import { buildView, groupOfSpec, type ViewState } from './view.js';

const PERIODS = ['month', 'lastMonth', 'quarter', 'year', 'range'] as const;

const moduleOf = (path: string): string => path.split('/')[1] ?? '';
const KIND: Record<string, string> = {
  'fixed-assets': 'assets',
  purchasing: 'buying',
};

/** A day the address holds that is a real one. */
const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage is off: the page still works, it only forgets.
  }
};

export default function ReportPage(): ReactElement {
  const location = useLocation();
  const { pathname } = location;
  const state = location.state as { tab?: boolean } | null;
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const spec = Object.values(SPECS).find((item) =>
    pathname.endsWith(item.path),
  );
  const allowed = useListData<{ data: string[]; cost?: boolean }>('reports', {
    remember: true,
  });
  const tabKey = (key: string): string =>
    `reportsUi.tab.${key === 'sales-profit' && allowed.data?.cost === false ? 'sales-sold' : key}`;
  // The module's own address (/sales/reports) has no tab of its own: it opens the first one the roles admit (#210).
  const module = moduleOf(spec?.path ?? pathname);
  const tabs = useMemo(
    () =>
      Object.values(SPECS).filter(
        (item) =>
          moduleOf(item.path) === module &&
          allowed.data?.data.includes(item.key),
      ),
    [module, allowed.data],
  );
  const memory = `reports:${session?.user.id ?? ''}`;
  const open = !!spec && tabs.includes(spec);

  // The menu leads to the first tab: a person who was last on another one goes back there.
  const last = read(`${memory}:${module}`);
  const resume =
    open && spec === tabs[0] && !state?.tab && !window.location.search
      ? tabs.find((item) => item.key === last && item !== spec)
      : undefined;
  useEffect(() => {
    if (open && !resume) keep(`${memory}:${module}`, spec.key);
  }, [open, resume, memory, module, spec]);

  if (!spec) {
    if (tabs[0])
      return <Navigate to={tabs[0].path} replace state={{ tab: true }} />;
    return allowed.data ? (
      <Navigate to='/' replace />
    ) : (
      <Spinner className='mx-auto my-12' />
    );
  }
  if (resume)
    return <Navigate to={resume.path} replace state={{ tab: true }} />;
  // The menu's way in is the first tab the roles admit; one that also needs the price right goes on to the next.
  if (allowed.data && !open && tabs[0] && !window.location.search)
    return <Navigate to={tabs[0].path} replace state={{ tab: true }} />;
  return (
    <PageContainer>
      {!allowed.data ? (
        allowed.error ? (
          <p className='text-sm text-destructive'>{t('reportsUi.failed')}</p>
        ) : (
          <Spinner className='mx-auto my-12' />
        )
      ) : !open ? (
        <p className='text-sm text-muted-foreground'>{t('reportsUi.closed')}</p>
      ) : (
        <Tab
          key={spec.key}
          spec={spec}
          tabs={tabs}
          memory={`${memory}:tab:${spec.key}`}
          tabKey={tabKey}
        />
      )}
    </PageContainer>
  );
}

/** On a phone the strip scrolls sideways: a page opened straight on a far tab brings that tab into view. */
function showCurrent(nav: HTMLElement | null): void {
  const at = nav?.querySelector('[aria-current="page"]');
  if (!nav || !at) return;
  const room = nav.getBoundingClientRect();
  const box = at.getBoundingClientRect();
  if (box.left < room.left || box.right > room.right)
    nav.scrollLeft += box.left - room.left - (room.width - box.width) / 2;
}

/** The fields a tab's filters and groups read that the client words itself. */
function worded(
  key: string,
  rows: readonly Fact[],
  t: TFunction,
): readonly Fact[] {
  if (key === 'mfg-open')
    return rows.map((fact) => {
      const left = fact.left as number | null;
      const band =
        left === null ? null : left < 0 ? 'late' : left <= 7 ? 'week' : 'later';
      return {
        ...fact,
        dueBand: band,
        dueBandName: band ? t(`reportsUi.due.${band}`) : null,
      };
    });
  if (key === 'mfg-material')
    return rows.map((fact) => ({
      ...fact,
      product: itemsLabel(fact.product, t),
    }));
  if (key === 'assets-place')
    return rows.map((fact) => ({
      ...fact,
      statusName: fact.status
        ? t(`reportsUi.assetStatus.${String(fact.status)}`, {
            defaultValue: String(fact.status),
          })
        : null,
    }));
  return rows;
}

function Tab({
  spec,
  tabs,
  memory,
  tabKey,
}: {
  readonly spec: TabSpec;
  readonly tabs: readonly TabSpec[];
  readonly memory: string;
  readonly tabKey: (key: string) => string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const phone = useIsMobile();
  const fmt = useMemo(() => formats(i18n.language), [i18n.language]);
  const linkTo = useReportLinks();
  const module = moduleOf(spec.path);
  const [params, setParams] = useSearchParams();

  // Opened with a bare address: what this person had last time, until they change something.
  const saved = useMemo(
    () => (window.location.search ? '' : (read(memory) ?? '')),
    [memory],
  );
  const [touched, setTouched] = useState(false);
  const pending = !!saved && !touched && !params.toString();
  useEffect(() => {
    if (pending) setParams(saved, { replace: true, state: { tab: true } });
  }, [pending, saved, setParams]);
  const current = pending ? new URLSearchParams(saved) : params;
  const text = current.toString();
  useEffect(() => {
    if (!pending) keep(memory, text);
  }, [memory, text, pending]);
  const set = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(patch))
      if (value) next.set(key, value);
      else next.delete(key);
    setTouched(true);
    setParams(next, { replace: true, state: { tab: true } });
  };
  const param = (name: string) => current.get(name) ?? '';

  const period = param('period') || spec.period || 'month';
  const from = param('from');
  const to = param('to');
  const group = groupOfSpec(spec, param('group')).id;
  const search = param('q');
  const sortText = param('sort');
  const sort = sortText
    ? { id: sortText.replace(/^-/, ''), desc: sortText.startsWith('-') }
    : undefined;
  const columnText = param('cf');
  const columnFilters = useMemo<Record<string, ColumnFilter>>(() => {
    try {
      return columnText
        ? (JSON.parse(columnText) as Record<string, ColumnFilter>)
        : {};
    } catch {
      return {};
    }
  }, [columnText]);
  // The customer's own page links here by `parties`, as it does to the books.
  const filterValues = Object.fromEntries(
    (spec.filters ?? []).map((item) => [
      item.id,
      param(item.id) || (item.id === 'customer' ? param('parties') : ''),
    ]),
  );

  // A range that cannot be read shows no figures at all: another period's numbers would pass for its own (#236).
  const rangeProblem =
    !spec.periodic || period !== 'range'
      ? undefined
      : !from || !to
        ? ('missing' as const)
        : !isDay(from) || !isDay(to)
          ? ('broken' as const)
          : from > to
            ? ('order' as const)
            : undefined;
  const query: Record<string, string | undefined> = {
    ...(spec.periodic
      ? !rangeProblem
        ? { period, ...(period === 'range' ? { from, to } : {}) }
        : { period: 'month' }
      : {}),
    ...Object.fromEntries(
      (spec.filters ?? [])
        .filter((item) => item.server && filterValues[item.id])
        .map((item) => [item.id, filterValues[item.id]]),
    ),
    ...(spec.key === 'stock-summary' && group === 'warehouse'
      ? { by: 'warehouse' }
      : {}),
  };
  const answer = useListData<{ data: ReportData }>(
    buildListPath(`reports/${spec.key}`, query),
    { keepPreviousData: true, remember: true },
  );
  const raw = answer.data?.data;
  const data = useMemo<ReportData>(
    () =>
      raw
        ? rangeProblem
          ? { ...raw, rows: [], span: null, before: null }
          : { ...raw, rows: worded(spec.key, raw.rows, t) }
        : {
            rows: [],
            span: null,
            before: null,
            today: '',
            can: { money: false, cost: false, create: false },
          },
    [raw, spec.key, t, rangeProblem],
  );

  const columns = useMemo(
    () =>
      raw
        ? spec.columns({
            t,
            data,
            day: fmt.date,
            years: fmt.years,
            number: fmt.number,
          })
        : [],
    [spec, t, data, fmt, raw],
  );
  const filterKey = JSON.stringify(filterValues);
  const view = useMemo(
    () =>
      buildView(spec, data, columns, {
        group,
        search,
        filters: filterValues,
        columnFilters,
        sort,
      } satisfies ViewState),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec, data, columns, group, search, filterKey, columnFilters, sortText],
  );

  const { root, collapsed, setCollapsed, onScrollCapture } = usePlace(!!raw);
  const [drill, setDrill] = useState<DrillRequest>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paper, setPaper] = useState<Printed>();
  const visible = useRef<readonly string[]>([]);
  const actions = useRef<DataTableColumnActions | undefined>(undefined);

  const title = t(`reportsUi.title.${KIND[module] ?? module}`);
  const countWords = t(`reportsUi.count.${spec.count}`, { count: view.count });
  const span = data.span;
  const subtitle = [
    t(tabKey(spec.key)),
    span
      ? t('reportsUi.fromTo', {
          from: fmt.date(span.from),
          to: fmt.date(span.to),
        })
      : t('reportsUi.asOf', { date: fmt.date(data.today) }),
  ].join(', ');
  const sheet = () =>
    printed(
      view,
      columns,
      visible.current,
      collapsed,
      `${t('reportsUi.total')} ${countWords}`,
    );

  useEffect(() => {
    if (!paper) return;
    const done = () => setPaper(undefined);
    window.addEventListener('afterprint', done);
    const timer = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [paper]);

  const excel = async () => {
    setBusy(true);
    try {
      const stream = await api.stream({
        path: 'reports/export',
        method: 'POST',
        json: excelBody(sheet(), title, subtitle, t, fmt),
      });
      await saveBlob(
        await new Response(stream).blob(),
        `${t(tabKey(spec.key))} ${data.today}.xlsx`,
      );
    } catch {
      toaster.show({ type: 'error', title: t('reportsUi.exportFailed') });
    } finally {
      setBusy(false);
    }
  };

  const options = (id: string): Option[] => {
    const served = data.options?.[id];
    if (served) return served;
    const found = new Map<string, string>();
    const filter = spec.filters!.find((item) => item.id === id)!;
    for (const fact of data.rows) {
      const value = filter.value(fact);
      if (value) found.set(value, filter.name(fact) ?? value);
    }
    return [...found]
      .map(([value, name]) => ({ id: value, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  };

  const pickPeriod = (item: string) =>
    set(
      item === 'range'
        ? { period: item, from: from || span?.from, to: to || span?.to }
        : { period: item, from: undefined, to: undefined },
    );
  const wrongDay = {
    from: !!rangeProblem && rangeProblem !== 'order' && !isDay(from),
    to: rangeProblem === 'order' || (!!rangeProblem && !isDay(to)),
  };
  const dayBox = (wrong: boolean) =>
    cn(
      'w-48 shrink-0',
      wrong && '[&_button[aria-haspopup]]:border-destructive',
    );
  const rangeBar =
    spec.periodic && period === 'range' ? (
      <>
        <DatePicker
          className={dayBox(wrongDay.from)}
          value={from}
          onChange={(value) => set({ from: value })}
          label={t('reportsUi.menu.from')}
          prefix={t('reportsUi.menu.from')}
        />
        <DatePicker
          className={dayBox(wrongDay.to)}
          value={to}
          onChange={(value) => set({ to: value })}
          label={t('reportsUi.menu.to')}
          prefix={t('reportsUi.menu.to')}
        />
      </>
    ) : null;
  // A phone has no room for five buttons, nor has a narrow toolbar with date boxes: the period is then one box.
  const periodChoice = (
    <Choose
      value={period}
      options={PERIODS.map((item) => ({
        id: item,
        name: t(`reportsUi.period.${item}`),
      }))}
      onChange={pickPeriod}
    />
  );
  const periodBar = !spec.periodic ? null : phone ? (
    periodChoice
  ) : (
    <div
      role='group'
      aria-label={t('reportsUi.period.label')}
      className='flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5'
    >
      {PERIODS.map((item) => (
        <button
          key={item}
          type='button'
          aria-pressed={period === item}
          className={cn(
            'h-8 rounded-md px-3 text-sm whitespace-nowrap pointer-coarse:min-h-11',
            period === item
              ? 'bg-card font-medium shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => pickPeriod(item)}
        >
          {t(`reportsUi.period.${item}`)}
        </button>
      ))}
    </div>
  );

  const boxes = (spec.filters ?? []).map((item) => (
    <Choose
      key={item.id}
      value={filterValues[item.id] ?? ''}
      options={options(item.id)}
      all={t(item.all)}
      onChange={(value) => set({ [item.id]: value })}
    />
  ));
  const grouping =
    spec.groups.length > 1 ? (
      <Choose
        value={group}
        prefix={t('reportsUi.groupBy')}
        options={spec.groups.map((item) => ({
          id: item.id,
          name: t(item.label),
        }))}
        onChange={(value) => {
          setCollapsed(new Set());
          set({ group: value });
        }}
      />
    ) : null;

  const chips = Object.entries(columnFilters).map(([id, filter]) => {
    const column = columns.find((item) => item.id === id);
    if (!column) return null;
    const share = column.kind === 'percent' || column.kind === 'change';
    const show = (value: unknown) =>
      typeof value === 'number'
        ? share
          ? fmt.percent(value)
          : fmt.money(value)
        : fmt.date(String(value));
    const words =
      'words' in filter
        ? filter.chosen?.length
          ? t('reportsUi.chosen', { count: filter.chosen.length })
          : filter.words
        : [
            filter.from !== undefined
              ? `${t('reportsUi.menu.from')} ${show(filter.from)}`
              : '',
            filter.to !== undefined
              ? `${t('reportsUi.menu.to')} ${show(filter.to)}`
              : '',
          ].join(' ');
    return (
      <Button
        key={id}
        variant='secondary'
        size='sm'
        aria-label={t('reportsUi.removeFilter', { name: t(column.title) })}
        onClick={() => {
          const next = { ...columnFilters };
          delete next[id];
          set({
            cf: Object.keys(next).length ? JSON.stringify(next) : undefined,
          });
        }}
      >
        <span className='font-medium'>{t(column.title)}:</span> {words}
        <X aria-hidden />
      </Button>
    );
  });

  const searchBox = (
    <div className='relative min-w-24 flex-1 sm:min-w-44 sm:max-w-56'>
      <Search
        aria-hidden
        className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
      />
      <Input
        type='search'
        className='pl-8 pointer-coarse:min-h-11'
        value={search}
        aria-label={t('reportsUi.search')}
        placeholder={t('reportsUi.search')}
        onChange={(event) => set({ q: event.target.value })}
      />
    </div>
  );
  const activeBoxes = Object.values(filterValues).filter(Boolean).length;
  const filterButton = (
    <Button
      variant='outline'
      className={cn(
        'shrink-0 pointer-coarse:min-h-11',
        !activeBoxes && 'report-plain',
      )}
      onClick={() => setFiltersOpen(true)}
    >
      <Filter aria-hidden />
      {t('reportsUi.filter')}
      {activeBoxes ? (
        <span className='rounded-md bg-primary px-1.5 text-12 text-primary-foreground'>
          {activeBoxes}
        </span>
      ) : null}
    </Button>
  );
  const toolbar = (
    columnActions: DataTableColumnActions | undefined,
    shown: readonly string[],
  ) => {
    visible.current = shown;
    actions.current = columnActions;
    const end = (
      <div className='ml-auto flex shrink-0 items-center gap-2'>
        {grouping}
        <Button
          variant='outline'
          size='icon'
          className='report-plain'
          aria-label={t('reportsUi.columns')}
          title={t('reportsUi.columns')}
          onClick={() => actions.current?.openSettings()}
        >
          <Settings2 aria-hidden />
        </Button>
      </div>
    );
    return (
      <div className='flex w-full min-w-0 flex-col gap-2'>
        {phone ? (
          <div className='flex flex-col gap-2'>
            <div className='flex items-center gap-2'>
              {searchBox}
              {periodBar}
              {boxes.length || grouping ? filterButton : null}
            </div>
            {rangeBar ? (
              <div className='flex flex-wrap gap-2'>{rangeBar}</div>
            ) : null}
          </div>
        ) : (
          // Always one line: what does not fit is folded, first the filters into "Lọc", then the period into one box.
          <FitRow
            signature={`${period}|${group}|${boxes.length}|${JSON.stringify(filterValues)}|${data.options ? 1 : 0}|${i18n.language}`}
          >
            {(fold) => (
              <>
                {fold > 1 && periodBar ? periodChoice : periodBar}
                {rangeBar}
                {searchBox}
                {fold > 0 && boxes.length ? filterButton : boxes}
                {end}
              </>
            )}
          </FitRow>
        )}
        {rangeProblem ? (
          <p role='alert' className='text-sm text-destructive'>
            {t(`reportsUi.range.${rangeProblem}`)}
          </p>
        ) : null}
        {chips.length ? (
          <div className='flex flex-wrap items-center gap-2'>{chips}</div>
        ) : null}
        {data.truncated ? (
          <p className='text-sm text-muted-foreground'>
            {t('reportsUi.truncated')}
          </p>
        ) : null}
      </div>
    );
  };

  const filtered =
    !!search || activeBoxes > 0 || Object.keys(columnFilters).length > 0;
  const empty = !raw ? null : rangeProblem ? (
    <div className='py-10' />
  ) : (
    <div className='flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground'>
      <p>
        {filtered
          ? t('reportsUi.noMatch')
          : span
            ? t('reportsUi.emptyIn', {
                from: fmt.date(span.from),
                to: fmt.date(span.to),
              })
            : t('reportsUi.emptyNow')}
      </p>
      {filtered ? (
        <Button
          variant='outline'
          className='report-plain'
          onClick={() =>
            set({
              q: undefined,
              cf: undefined,
              ...Object.fromEntries(
                (spec.filters ?? []).map((item) => [item.id, undefined]),
              ),
            })
          }
        >
          {t('reportsUi.clearFilters')}
        </Button>
      ) : spec.periodic && period !== 'lastMonth' ? (
        <Button
          variant='outline'
          className='report-plain'
          onClick={() =>
            set(
              period !== 'month' && data.before
                ? {
                    period: 'range',
                    from: data.before.from,
                    to: data.before.to,
                  }
                : { period: 'lastMonth', from: undefined, to: undefined },
            )
          }
        >
          {t('reportsUi.previousPeriod')}
        </Button>
      ) : null}
    </div>
  );

  return (
    <div
      ref={root}
      onScrollCapture={onScrollCapture}
      className='report-page flex min-w-0 flex-col gap-3'
      data-module={KIND[module] ?? module}
    >
      <PageHeader
        compact
        inlineActions
        title={title}
        actions={
          <>
            {phone ? null : (
              <Button
                variant='outline'
                className='report-plain'
                disabled={!view.rows.length}
                onClick={() => setPaper(sheet())}
              >
                <Printer aria-hidden />
                <span className='max-sm:sr-only'>{t('reportsUi.print')}</span>
              </Button>
            )}
            <Button
              variant='outline'
              className='report-plain'
              disabled={busy || !view.rows.length}
              onClick={() => void excel()}
            >
              <Download aria-hidden />
              <span className='max-sm:sr-only'>{t('reportsUi.excel')}</span>
            </Button>
          </>
        }
      />
      <nav ref={showCurrent} aria-label={title} className='report-tabs'>
        {tabs.map((item) => (
          <Link
            key={item.key}
            to={item.path}
            state={{ tab: true }}
            aria-current={item.key === spec.key ? 'page' : undefined}
          >
            {t(tabKey(item.key))}
          </Link>
        ))}
      </nav>
      {answer.error && !raw ? (
        <div className='flex flex-col items-center gap-3 py-10 text-sm'>
          <p className='text-destructive'>{t('reportsUi.failed')}</p>
          <Button
            variant='outline'
            className='report-plain'
            onClick={answer.reload}
          >
            {t('reportsUi.retry')}
          </Button>
        </div>
      ) : (
        <ReportTable
          tableId={`reports.${spec.key}`}
          view={view}
          columns={columns}
          state={{ group, search, filters: filterValues, columnFilters, sort }}
          language={i18n.language}
          t={t}
          fmt={fmt}
          linkTo={linkTo}
          loading={!raw}
          card={spec.card}
          countWords={countWords}
          groupNoun={spec.groupCount ?? spec.count}
          toolbar={toolbar}
          empty={empty}
          collapsed={collapsed}
          onToggle={(key) =>
            setCollapsed((old) => {
              const next = new Set(old);
              if (!next.delete(key)) next.add(key);
              return next;
            })
          }
          lineDrill={spec.key !== 'stock-summary'}
          onSort={(id, desc) => set({ sort: `${desc ? '-' : ''}${id}` })}
          onColumnFilter={(id, filter) => {
            const next = { ...columnFilters };
            if (filter) next[id] = filter;
            else delete next[id];
            set({
              cf: Object.keys(next).length ? JSON.stringify(next) : undefined,
            });
          }}
          onDrill={(column, line) => setDrill({ column, line })}
        />
      )}
      {drill ? (
        <Drill
          request={drill}
          tab={spec.key}
          data={data}
          query={query}
          group={group}
          t={t}
          fmt={fmt}
          linkTo={linkTo}
          language={i18n.language}
          onClose={() => setDrill(undefined)}
        />
      ) : null}
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side='bottom' className='max-h-[85dvh] overflow-y-auto'>
          <SheetHeader>
            <SheetTitle>{t('reportsUi.filter')}</SheetTitle>
          </SheetHeader>
          <div className='mx-auto flex w-full max-w-md flex-col items-stretch gap-3 px-4 pb-6 [&_button]:max-w-none'>
            {boxes}
            {grouping}
          </div>
        </SheetContent>
      </Sheet>
      {paper ? (
        <PrintSheet
          sheet={paper}
          title={title}
          subtitle={subtitle}
          t={t}
          fmt={fmt}
        />
      ) : null}
    </div>
  );
}
