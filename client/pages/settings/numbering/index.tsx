import {
  useApiClient,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  BookMarked,
  FileText,
  ListOrdered,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  SearchX,
  XIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import {
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { SegmentedButtons } from '#components/segmented-buttons';
import { toneOf } from '#components/tone';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Switch } from '#components/ui/switch';
import { useListData, buildListPath } from '#hooks/use-list-data';
import { matchesSearch } from '#lib/search-text';

import { ConfirmAction, SettingsError } from '../shared.js';
import {
  NUMBERING_TONE,
  useConditionFields,
  useNumberingAccess,
  useNumberingType,
  useKnownText,
  useTypeTitle,
  useValueLabels,
  type ConditionField,
} from './data.js';
import {
  PARAM,
  refusalOf,
  samplePattern,
  seriesPath,
  today,
  TYPE_ALIASES,
  typePath,
  type NumberingSeries,
  type NumberingTypeState,
} from './model.js';
import { ConditionSummary } from './parts.js';

/** What the drawers over the page read: the type on screen, and how to refresh it after a change. */
export interface NumberingOutlet {
  readonly state: NumberingTypeState | undefined;
  readonly title: string;
  readonly date: string;
  readonly unitId: string | null;
  readonly fields: readonly ConditionField[] | undefined;
  readonly reload: () => void;
  /** Why the type could not be read; a drawer opened on it goes back to the page, which explains it. */
  readonly error: unknown;
}

/**
 * The columns of the table from the list's own width. Four content columns and the menu; thin column lines between
 * them (owner 2026-11-28). "Không đặt lại" fits its column on one line.
 */
const ROW_GRID =
  '@3xl/num:grid @3xl/num:grid-cols-[minmax(11rem,1.5fr)_minmax(13rem,1.3fr)_9.5rem_9rem_3.25rem]';
const CELL = 'flex items-center @3xl/num:px-3 @3xl/num:py-2.5';

/**
 * System settings → Document numbering (docs/design/lam-lai-5-module.md, "Vòng 2"): one table for every type, so the
 * next number of each is seen at a glance. The next number is big, "Cho nhập số tay" is a switch in the row, a type with
 * several patterns lists them as indented rows that say when they apply, and a click on a pattern opens its drawer. The
 * type, search and the pattern being replaced stay in the URL for the drawers.
 */
export default function NumberingPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const titleOf = useTypeTitle();
  const date = params.get(PARAM.date) || today();
  const overview = useListData<{ data: readonly NumberingTypeState[] }>(
    buildListPath('numbering/overview', {
      date: params.get(PARAM.date) ?? undefined,
    }),
    { keepPreviousData: true },
  );
  const type = params.get(PARAM.type);
  const unitId = params.get(PARAM.unit);
  const state = useNumberingType(type, {
    date: params.get(PARAM.date) ?? undefined,
    unitId,
  });
  const listed = overview.data?.data ?? [];
  const summary = listed.find((item) => item.type === type);
  const title = summary ? titleOf(summary) : (type ?? '');
  const fields = useConditionFields(type, summary?.kind).fields;

  usePageBreadcrumb(null);

  const reload = () => {
    state.reload();
    overview.reload();
  };
  const outlet: NumberingOutlet = {
    state: state.data?.data,
    title,
    date,
    unitId,
    fields,
    reload,
    error: state.error,
  };

  return (
    <PageContainer className='@container/num flex flex-col gap-3 space-y-0'>
      <SettingsError error={overview.error} retry={overview.reload} />
      {!overview.data && !overview.error ? (
        <Loading />
      ) : overview.data && !listed.length ? (
        <section className='rounded-lg border bg-card p-6'>
          <EmptyState
            icon={ListOrdered}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.empty.title')}
          />
        </section>
      ) : overview.data ? (
        <NumberingTable
          types={listed}
          query={params.get(PARAM.search) ?? ''}
          onQuery={(value) => {
            const next = new URLSearchParams(params);
            if (value) next.set(PARAM.search, value);
            else next.delete(PARAM.search);
            setParams(next, { replace: true });
          }}
          reload={reload}
          pathname={pathname}
        />
      ) : null}
      <Outlet context={outlet} />
    </PageContainer>
  );
}

/** Runs a change, says it was saved or why not, and reads the page again either way. */
function useChange(reload: () => void) {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const run = async (
    work: () => Promise<unknown>,
    saved: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      toaster.show({ type: 'success', title: saved });
      return true;
    } catch (error) {
      const refusal = refusalOf(error);
      toaster.show({
        type: 'error',
        title: t(refusal.key ?? 'numbering.admin.failed'),
      });
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };
  return { busy, run };
}

/** Where a drawer of `type` opens: a child route of the page, with the type in the URL. */
const toType = (
  pathname: string,
  type: string,
  extra: Record<string, string> = {},
) => ({
  pathname,
  search: `?${new URLSearchParams({ [PARAM.type]: type, ...extra })}`,
});

function NumberingTable({
  types,
  query,
  onQuery,
  reload,
  pathname,
}: {
  readonly types: readonly NumberingTypeState[];
  readonly query: string;
  readonly onQuery: (value: string) => void;
  readonly reload: () => void;
  readonly pathname: string;
}): ReactElement {
  const { t } = useTranslation();
  const titleOf = useTypeTitle();
  const known = useKnownText();
  const { canUpdate } = useNumberingAccess();
  const change = useChange(reload);
  const [kind, setKind] = useState<'document' | 'catalog'>('document');
  const needle = query.trim();
  const searching = Boolean(needle);
  const counts = {
    document: types.filter((item) => item.kind === 'document').length,
    catalog: types.filter((item) => item.kind === 'catalog').length,
  };
  const matched = useMemo(
    () =>
      types.filter(
        (item) =>
          (searching || item.kind === kind) &&
          (!needle ||
            matchesSearch(
              [
                titleOf(item),
                item.type,
                ...(TYPE_ALIASES[item.type] ?? []),
              ].join(' '),
              needle,
            )),
      ),
    [types, searching, kind, needle, titleOf],
  );
  // Grouped by subsystem, in the order the registry lists them.
  const groups = useMemo(() => {
    const map = new Map<string, NumberingTypeState[]>();
    for (const item of matched)
      map.set(item.subsystem, [...(map.get(item.subsystem) ?? []), item]);
    return [...map];
  }, [matched]);

  return (
    <div className='flex min-w-0 flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <InputGroup className='w-full sm:w-72'>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            id='numbering-type-search'
            type='search'
            className='[&::-webkit-search-cancel-button]:hidden'
            aria-label={t('numbering.admin.searchTypes')}
            placeholder={t('numbering.admin.searchTypes')}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          {query ? (
            <InputGroupAddon align='inline-end'>
              <InputGroupButton
                size='icon-xs'
                aria-label={t('numbering.admin.clearSearch')}
                onClick={() => onQuery('')}
              >
                <XIcon aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <SegmentedButtons
          value={kind}
          ariaLabel={t('chungTu.numbering.kindFilter')}
          disabled={searching}
          options={(['document', 'catalog'] as const).map((item) => ({
            value: item,
            label: (
              <span className='inline-flex items-baseline gap-1.5'>
                {t(`numbering.admin.kind.${item}`)}
                <span className='tabular-nums opacity-70'>{counts[item]}</span>
              </span>
            ),
          }))}
          onChange={setKind}
        />
        {canUpdate ? (
          <AddPattern
            types={matched.length ? matched : types}
            pathname={pathname}
          />
        ) : null}
      </div>
      {!matched.length ? (
        <section className='rounded-lg border bg-card p-6'>
          <EmptyState
            icon={SearchX}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.noResults')}
            action={
              <Button variant='outline' onClick={() => onQuery('')}>
                {t('numbering.admin.clearSearch')}
              </Button>
            }
          />
        </section>
      ) : (
        <section
          aria-label={t('numbering.admin.title')}
          className='min-w-0 rounded-lg border bg-card'
        >
          <div
            aria-hidden
            className={cn(
              'sticky top-0 z-10 hidden rounded-t-lg border-b bg-muted text-xs font-medium text-muted-foreground',
              ROW_GRID,
              '@3xl/num:[&>span]:px-3 @3xl/num:[&>span]:py-2 @3xl/num:[&>span:not(:last-child)]:border-r',
            )}
          >
            <span>{t('numberingV2.columns.type')}</span>
            <span>{t('numbering.admin.columns.next')}</span>
            <span>{t('numberingRedo.columns.reset')}</span>
            <span>{t('numberingV2.columns.manual')}</span>
            <span />
          </div>
          {groups.map(([subsystem, items]) => (
            <div key={subsystem}>
              <h2 className='flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs font-semibold text-muted-foreground'>
                <IconTile
                  icon={kind === 'catalog' && !searching ? BookMarked : FileText}
                  tone={toneOf(subsystem)}
                  size={24}
                />
                <span className='min-w-0 break-words'>
                  {known(`docs.subsystems.${subsystem}`, subsystem)}
                </span>
                <span className='tabular-nums'>{items.length}</span>
              </h2>
              <ul>
                {items.map((item) => (
                  <TypeRow
                    key={item.type}
                    state={item}
                    pathname={pathname}
                    canUpdate={canUpdate}
                    change={change}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/** "Thêm mẫu": the type first, picked from a searchable list, then the drawer. */
function AddPattern({
  types,
  pathname,
}: {
  readonly types: readonly NumberingTypeState[];
  readonly pathname: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const titleOf = useTypeTitle();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const shown = types.filter(
    (item) =>
      !query.trim() ||
      matchesSearch(
        [titleOf(item), item.type, ...(TYPE_ALIASES[item.type] ?? [])].join(
          ' ',
        ),
        query,
      ),
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button className='ml-auto'>
            <PlusIcon aria-hidden />
            {t('numbering.admin.addSeries')}
          </Button>
        }
      />
      <PopoverContent align='end' className='w-80 max-w-[calc(100vw-2rem)] p-0'>
        <Command shouldFilter={false} label={t('numberingV2.pickType')}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={t('numberingV2.pickType')}
          />
          <CommandList className='max-h-72'>
            <CommandEmpty>{t('numbering.admin.noResults')}</CommandEmpty>
            {shown.map((item) => (
              <CommandItem
                key={item.type}
                value={item.type}
                className='pointer-coarse:min-h-11'
                onSelect={() => {
                  setOpen(false);
                  void navigate(toType(`${pathname}/new`, item.type));
                }}
              >
                {titleOf(item)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Patterns tried first come first; the default pattern, which has no condition, is always last. */
const tried = (series: readonly NumberingSeries[]): NumberingSeries[] => [
  ...series.filter((item) => !item.isDefault),
  ...series.filter((item) => item.isDefault),
];

function TypeRow({
  state,
  pathname,
  canUpdate,
  change,
}: {
  readonly state: NumberingTypeState;
  readonly pathname: string;
  readonly canUpdate: boolean;
  readonly change: ReturnType<typeof useChange>;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const titleOf = useTypeTitle();
  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const ordered = useMemo(() => tried(state.series), [state.series]);
  const several = ordered.length > 1;
  const single = ordered[0];
  const [removing, setRemoving] = useState<NumberingSeries>();
  const title = titleOf(state);

  const setManual = (on: boolean) =>
    void change.run(
      () =>
        api.request({
          path: `${typePath(state.type)}/settings`,
          method: 'PUT',
          json: { manualNumber: on },
        }),
      t('numbering.admin.saved'),
    );
  const openSeries = (series: NumberingSeries) => {
    if (canUpdate)
      void navigate(toType(`${pathname}/edit/${series.id}`, state.type));
  };

  return (
    <li data-type={state.type} className='border-b last:border-b-0'>
      <div
        // A type with one pattern: the row is the pattern, and a click on it opens its drawer.
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (
            several ||
            !single ||
            target.closest('a, button, [role="switch"], [role="menu"]') ||
            window.getSelection()?.toString()
          )
            return;
          openSeries(single);
        }}
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 @3xl/num:gap-0 @3xl/num:p-0',
          ROW_GRID,
          !several && canUpdate && 'cursor-pointer hover:bg-muted/40',
          '@3xl/num:[&>div:not(:last-child)]:border-r',
        )}
      >
        <div className={cn(CELL, 'order-1 min-w-0 flex-1 @3xl/num:order-none')}>
          <span className='text-sm font-medium break-words'>{title}</span>
        </div>
        <div
          className={cn(
            CELL,
            'order-3 min-w-0 basis-full gap-2 @3xl/num:order-none @3xl/num:basis-auto',
          )}
        >
          {several ? (
            <span className='text-sm whitespace-nowrap text-muted-foreground'>
              {t('numberingV2.patterns', { count: ordered.length })}
            </span>
          ) : single ? (
            <NextNumber series={single} />
          ) : null}
          {!several && single ? (
            <span className='text-xs whitespace-nowrap text-muted-foreground @3xl/num:hidden'>
              {t(`numberingV2.reset.${single.reset}`)}
            </span>
          ) : null}
        </div>
        <div
          className={cn(
            CELL,
            'hidden text-sm whitespace-nowrap @3xl/num:flex',
          )}
        >
          {!several && single ? t(`numberingV2.reset.${single.reset}`) : null}
        </div>
        <div
          className={cn(
            CELL,
            'order-2 gap-2 @3xl/num:order-none',
          )}
        >
          <Switch
            checked={state.manualNumber}
            disabled={!canUpdate || change.busy}
            onCheckedChange={setManual}
            aria-label={`${t('numbering.admin.manual.label')}: ${title}`}
            className='pointer-coarse:after:-inset-y-[13px]'
          />
          <span className='text-xs text-muted-foreground @3xl/num:hidden'>
            {t('numberingV2.manualShort')}
          </span>
        </div>
        <div
          className={cn(
            CELL,
            'order-2 justify-end @3xl/num:order-none',
          )}
        >
          <RowMenu
            label={title}
            busy={change.busy}
            pattern={single && !several ? single : undefined}
            state={state}
            pathname={pathname}
            canUpdate={canUpdate}
            canReadAudit={canReadAudit}
            ordered={ordered}
            change={change}
            onRemove={setRemoving}
          />
        </div>
      </div>
      {several ? (
        <SeriesRows
          state={state}
          ordered={ordered}
          pathname={pathname}
          canUpdate={canUpdate}
          change={change}
          onOpen={openSeries}
          onRemove={setRemoving}
        />
      ) : null}
      <ConfirmAction
        open={removing !== undefined}
        title={t('numbering.admin.deleteTitle', {
          pattern: removing?.pattern ?? '',
        })}
        description={t('numbering.admin.deleteDescription')}
        confirmLabel={t('numbering.admin.menu.delete')}
        busy={change.busy}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          const target = removing;
          if (!target) return;
          void change
            .run(
              () =>
                api.request({ path: seriesPath(target.id), method: 'DELETE' }),
              t('numbering.admin.deleted'),
            )
            .then(() => setRemoving(undefined));
        }}
      />
    </li>
  );
}

/** The number a pattern issues next, big and in a fixed-width font; a pattern never used shows today's first number. */
function NextNumber({
  series,
}: {
  readonly series: NumberingSeries;
}): ReactElement {
  const { t } = useTranslation();
  const example = series.next ?? samplePattern(series.pattern, today());
  return (
    <span className='flex min-w-0 flex-wrap items-center gap-2'>
      <span
        className={cn(
          'font-mono text-lg leading-tight font-semibold break-all',
          !series.active && 'text-muted-foreground',
        )}
      >
        {example}
      </span>
      {series.active ? null : (
        <StatusBadge tone='warning' size='sm'>
          {t('numbering.admin.status.inactive')}
        </StatusBadge>
      )}
    </span>
  );
}

/** The patterns of a type with several, each a row under it that says when it applies. */
function SeriesRows({
  state,
  ordered,
  pathname,
  canUpdate,
  change,
  onOpen,
  onRemove,
}: {
  readonly state: NumberingTypeState;
  readonly ordered: readonly NumberingSeries[];
  readonly pathname: string;
  readonly canUpdate: boolean;
  readonly change: ReturnType<typeof useChange>;
  readonly onOpen: (series: NumberingSeries) => void;
  readonly onRemove: (series: NumberingSeries) => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleOf = useTypeTitle();
  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  // Only a type with several patterns reads its fields, to say "Khi loại thanh toán là Thu tiền" in words.
  const fields = useConditionFields(state.type, state.kind).fields;
  const valueLabel = useValueLabels(
    state.type,
    fields,
    ordered.flatMap((series) => series.conditions),
  );
  return (
    <ol aria-label={t('numbering.admin.patterns', { type: titleOf(state) })}>
      {ordered.map((series) => (
        <li
          key={series.id}
          data-series={series.id}
          onClick={(event) => {
            const target = event.target as HTMLElement;
            if (
              target.closest('a, button, [role="menu"]') ||
              window.getSelection()?.toString()
            )
              return;
            onOpen(series);
          }}
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-dashed py-2 pr-3 pl-6 @3xl/num:gap-0 @3xl/num:p-0',
            ROW_GRID,
            canUpdate && 'cursor-pointer hover:bg-muted/40',
            '@3xl/num:[&>div:not(:last-child)]:border-r',
          )}
        >
          <div
            className={cn(
              CELL,
              'min-w-0 basis-full text-sm @3xl/num:basis-auto @3xl/num:pl-8',
            )}
          >
            <span className='break-words'>
              {series.isDefault ? (
                t('numberingV2.otherCases')
              ) : (
                <ConditionSummary
                  conditions={series.conditions}
                  isDefault={false}
                  kind={state.kind}
                  fields={fields}
                  valueLabel={valueLabel}
                />
              )}
            </span>
          </div>
          <div className={cn(CELL, 'min-w-0 flex-1 @3xl/num:flex-none')}>
            <NextNumber series={series} />
          </div>
          <div className={cn(CELL, 'text-sm whitespace-nowrap')}>
            {t(`numberingV2.reset.${series.reset}`)}
          </div>
          <div className='hidden @3xl/num:block' />
          <div className={cn(CELL, 'justify-end')}>
            <RowMenu
              label={series.pattern}
              busy={change.busy}
              pattern={series}
              state={state}
              pathname={pathname}
              canUpdate={canUpdate}
              canReadAudit={canReadAudit}
              ordered={ordered}
              change={change}
              onRemove={onRemove}
              patternOnly
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * The ⋯ menu of a row. A pattern's row holds what is done to the pattern (next number, replace, move, stop, delete); a
 * type's row also holds "Lịch sử" and "Thêm mẫu" for the whole type.
 */
function RowMenu({
  label,
  busy,
  pattern,
  state,
  pathname,
  canUpdate,
  canReadAudit,
  ordered,
  change,
  onRemove,
  patternOnly,
}: {
  readonly label: string;
  readonly busy: boolean;
  readonly pattern: NumberingSeries | undefined;
  readonly state: NumberingTypeState;
  readonly pathname: string;
  readonly canUpdate: boolean;
  readonly canReadAudit: boolean;
  readonly ordered: readonly NumberingSeries[];
  readonly change: ReturnType<typeof useChange>;
  readonly onRemove: (series: NumberingSeries) => void;
  readonly patternOnly?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const go = (path: string, extra?: Record<string, string>) =>
    void navigate(toType(`${pathname}/${path}`, state.type, extra));
  const movable = ordered.filter((item) => !item.isDefault);
  const at = pattern ? movable.findIndex((item) => item.id === pattern.id) : -1;
  const move = (by: -1 | 1) => {
    const to = at + by;
    if (at < 0 || to < 0 || to >= movable.length) return;
    const ids = movable.map((item) => item.id);
    [ids[at], ids[to]] = [ids[to], ids[at]];
    void change.run(
      () =>
        api.request({
          path: `${typePath(state.type)}/order`,
          method: 'PUT',
          json: { ids },
        }),
      t('numbering.admin.orderSaved'),
    );
  };
  const setActive = (series: NumberingSeries, active: boolean) =>
    void change.run(
      () =>
        api.request({
          path: seriesPath(series.id),
          method: 'PATCH',
          json: { active },
        }),
      t('numbering.admin.saved'),
    );
  const hasType = !patternOnly && (canReadAudit || canUpdate);
  if (!pattern && !hasType) return null;
  if (!canUpdate && !(hasType && canReadAudit)) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('numbering.admin.menu.label', { pattern: label })}
            title={t('numbering.admin.menu.label', { pattern: label })}
            disabled={busy}
          />
        }
      >
        <MoreHorizontalIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto min-w-44'>
        {canUpdate && pattern ? (
          <>
            <DropdownMenuItem onClick={() => go(`edit/${pattern.id}`)}>
              {t('numbering.admin.menu.edit')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => go(`next/${pattern.id}`)}>
              {t('numbering.admin.menu.next')}
            </DropdownMenuItem>
            {pattern.used && !pattern.isDefault ? (
              <DropdownMenuItem
                onClick={() => go('new', { [PARAM.replace]: pattern.id })}
              >
                {t('chungTu.numbering.replace')}
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
        {hasType && canUpdate ? (
          <DropdownMenuItem onClick={() => go('new')}>
            {t('numbering.admin.addSeries')}
          </DropdownMenuItem>
        ) : null}
        {hasType && canReadAudit ? (
          <DropdownMenuItem onClick={() => go('history')}>
            {t('numbering.admin.history')}
          </DropdownMenuItem>
        ) : null}
        {canUpdate && pattern && !pattern.isDefault ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={at <= 0} onClick={() => move(-1)}>
              {t('numbering.admin.menu.up')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={at < 0 || at >= movable.length - 1}
              onClick={() => move(1)}
            >
              {t('numbering.admin.menu.down')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setActive(pattern, !pattern.active)}
            >
              {t(
                pattern.active
                  ? 'numbering.admin.menu.stop'
                  : 'numbering.admin.menu.resume',
              )}
            </DropdownMenuItem>
            {!pattern.used ? (
              <DropdownMenuItem
                variant='destructive'
                onClick={() => onRemove(pattern)}
              >
                {t('numbering.admin.menu.delete')}
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
