import {
  useApiClient,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  History,
  ListOrdered,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  SearchX,
  XIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PageContainer } from '#components/page-container';
import { SegmentedButtons } from '#components/segmented-buttons';
import { TouchSwitch } from '#components/touch-switch';
import { Badge } from '#components/ui/badge';
import { Button } from '#components/ui/button';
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
import { matchesSearch } from '#lib/search-text';

import { useMediaQuery } from '../database-explorer/read.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import {
  NUMBERING_TONE,
  useConditionFields,
  useNumberingAccess,
  useNumberingType,
  useNumberingTypes,
  useKnownText,
  useTypeTitle,
  useValueLabels,
  type ConditionField,
  type ValueLabel,
} from './data.js';
import {
  countsPerUnit,
  PARAM,
  refusalOf,
  samplePattern,
  seriesPath,
  today,
  TYPE_ALIASES,
  typePath,
  type NumberingSeries,
  type NumberingTypeState,
  type NumberingTypeSummary,
} from './model.js';
import { ConditionSummary } from './parts.js';

const DESKTOP_QUERY = '(min-width: 64rem)';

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
 * System settings → Document numbering (docs/design/lam-lai-5-module.md, "Đánh số chứng từ"): the numbered types on the
 * left, the chosen type's patterns as the rows of one table on the right, in the order they are tried. There is no page
 * header: the breadcrumb already names the page, and the buttons sit in the toolbar of the content. The type, the
 * search and the unit the next numbers are read for live in the URL.
 */
export default function NumberingPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const titleOf = useTypeTitle();
  const types = useNumberingTypes();
  const type = params.get(PARAM.type);
  const date = params.get(PARAM.date) || today();
  const unitId = params.get(PARAM.unit);
  const state = useNumberingType(type, {
    date: params.get(PARAM.date) ?? undefined,
    unitId,
  });
  const summary = types.data?.data.find((item) => item.type === type);
  const title = summary ? titleOf(summary) : (type ?? '');
  const fields = useConditionFields(type, summary?.kind).fields;
  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;

  /** Search parameters with these changes, keeping the rest. */
  const link = (changes: Record<string, string | null>): string => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const text = next.toString();
    return text ? `?${text}` : '';
  };

  // With a type open the trail names it, so the header's way back (the phone's back arrow) returns to the list.
  usePageBreadcrumb(
    type
      ? [
          {
            label: t('settings.title', { defaultValue: 'System settings' }),
            to: pathname.replace(/\/[^/]+\/?$/u, '') || '/',
          },
          {
            label: t('numbering.admin.title'),
            to: {
              pathname,
              search: link({ [PARAM.type]: null, [PARAM.unit]: null }),
            },
          },
          { label: title },
        ]
      : null,
  );

  const outlet: NumberingOutlet = {
    state: state.data?.data,
    title,
    date,
    unitId,
    fields,
    reload: state.reload,
    error: state.error,
  };
  const listed = types.data?.data ?? [];

  return (
    <PageContainer
      className={cn(
        'flex flex-col gap-4 space-y-0',
        listed.length > 0 && 'lg:h-full lg:min-h-[36rem]',
      )}
    >
      <SettingsError error={types.error} retry={types.reload} />
      {!types.data && !types.error ? (
        <Loading />
      ) : types.data && !listed.length ? (
        <section className='rounded-lg border bg-card p-6'>
          <EmptyState
            icon={ListOrdered}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.empty.title')}
          />
        </section>
      ) : types.data ? (
        <div className='grid min-w-0 rounded-lg border bg-card lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden'>
          <TypesPanel
            className={type ? 'hidden lg:flex' : 'flex'}
            types={listed}
            selected={type}
            query={params.get(PARAM.search) ?? ''}
            onQuery={(value) =>
              setParams(link({ [PARAM.search]: value }), { replace: true })
            }
            typeLink={(next) =>
              link({ [PARAM.type]: next, [PARAM.unit]: null })
            }
          />
          {type ? (
            <TypeDetail
              key={type}
              title={title}
              state={state.data?.data}
              error={state.error}
              loading={!state.data && !state.error}
              reload={state.reload}
              fields={fields}
              unitId={unitId}
              search={search}
              canReadAudit={canReadAudit}
              onUnit={(value) =>
                setParams(link({ [PARAM.unit]: value }), { replace: true })
              }
            />
          ) : desktop ? (
            <section
              aria-label={t('numbering.admin.selectTitle')}
              className='hidden min-h-48 items-center justify-center p-6 lg:flex'
            >
              <EmptyState
                icon={ListOrdered}
                tone={NUMBERING_TONE}
                title={t('numbering.admin.selectTitle')}
              />
            </section>
          ) : null}
        </div>
      ) : null}
      <Outlet context={outlet} />
    </PageContainer>
  );
}

function TypesPanel({
  className,
  types,
  selected,
  query,
  onQuery,
  typeLink,
}: {
  readonly className?: string;
  readonly types: readonly NumberingTypeSummary[];
  readonly selected: string | null;
  readonly query: string;
  readonly onQuery: (value: string) => void;
  readonly typeLink: (type: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const titleOf = useTypeTitle();
  const known = useKnownText();
  // Documents first: the person looks for "Phiếu thu", not for the 12 catalogs that open the list
  // (docs/design/lam-lai-chung-tu.md, mục 3.1). A search looks in both kinds; a chosen catalog opens its own.
  const selectedKind = types.find((item) => item.type === selected)?.kind;
  const [kind, setKind] = useState<'document' | 'catalog'>(
    selectedKind ?? 'document',
  );
  const needle = query.trim();
  const searching = Boolean(needle);
  const counts = {
    document: types.filter((item) => item.kind === 'document').length,
    catalog: types.filter((item) => item.kind === 'catalog').length,
  };
  const matched = types.filter(
    (item) =>
      (searching || item.kind === kind) &&
      (!needle ||
        matchesSearch(
          [titleOf(item), item.type, ...(TYPE_ALIASES[item.type] ?? [])].join(
            ' ',
          ),
          needle,
        )),
  );
  // Grouped by subsystem, in the order the registry lists them.
  const groups = new Map<string, NumberingTypeSummary[]>();
  for (const item of matched)
    groups.set(item.subsystem, [...(groups.get(item.subsystem) ?? []), item]);
  return (
    <section
      aria-label={t('numbering.admin.types')}
      className={cn(
        'min-h-0 flex-col border-border lg:border-r lg:overflow-hidden',
        className,
      )}
    >
      <div className='flex flex-col gap-2 border-b p-3'>
        <InputGroup>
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
      </div>
      {!matched.length ? (
        <div className='p-6'>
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
        </div>
      ) : (
        <div className='min-h-0 flex-1 overflow-y-auto p-2'>
          {[...groups].map(([subsystem, items]) => (
            <div key={subsystem} className='mb-2 last:mb-0'>
              <p className='px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground'>
                {known(`docs.subsystems.${subsystem}`, subsystem)}
              </p>
              <ul aria-label={known(`docs.subsystems.${subsystem}`, subsystem)}>
                {items.map((item) => (
                  <li key={item.type}>
                    <Link
                      to={typeLink(item.type)}
                      data-type={item.type}
                      aria-current={item.type === selected ? 'true' : undefined}
                      className='flex min-h-11 min-w-0 items-center rounded-md px-2 py-1.5 text-sm outline-none lg:pointer-fine:min-h-9 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:bg-primary/8 aria-[current=true]:text-primary'
                    >
                      <span className='min-w-0 flex-1 break-words'>
                        {titleOf(item)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Runs a change, says it was saved or why not, and reads the type again either way. */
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

function TypeDetail({
  title,
  state,
  error,
  loading,
  reload,
  fields,
  unitId,
  search,
  canReadAudit,
  onUnit,
}: {
  readonly title: string;
  readonly state: NumberingTypeState | undefined;
  readonly error: unknown;
  readonly loading: boolean;
  readonly reload: () => void;
  readonly fields: readonly ConditionField[] | undefined;
  readonly unitId: string | null;
  readonly search: string;
  readonly canReadAudit: boolean;
  readonly onUnit: (value: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const { canUpdate } = useNumberingAccess();
  const change = useChange(reload);
  const perUnit = state?.series.some((series) => countsPerUnit(series.pattern));

  const setManual = (on: boolean) =>
    void change.run(
      () =>
        api.request({
          path: `${typePath(state!.type)}/settings`,
          method: 'PUT',
          json: { manualNumber: on },
        }),
      t('numbering.admin.saved'),
    );

  return (
    <section
      aria-labelledby='numbering-type-heading'
      className='flex min-h-0 min-w-0 flex-col lg:overflow-y-auto'
    >
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2 border-b p-4 sm:gap-x-4'>
        <h2
          id='numbering-type-heading'
          tabIndex={-1}
          className='font-heading text-16 min-w-0 basis-full font-semibold break-words outline-none sm:flex-1 sm:basis-48'
        >
          {title}
        </h2>
        {state ? (
          <TouchSwitch
            id='numbering-manual'
            checked={state.manualNumber}
            disabled={!canUpdate || change.busy}
            onCheckedChange={setManual}
            label={t('numbering.admin.manual.label')}
          />
        ) : null}
        {perUnit ? (
          <div className='w-full sm:w-56'>
            <OrgUnitPicker
              label={t('numbering.admin.at.unit')}
              placeholder={t('numbering.admin.at.unit')}
              value={unitId}
              clearable
              onChange={(id) => onUnit(id)}
            />
          </div>
        ) : null}
        {canReadAudit && state ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to={{ pathname: 'history', search }} />}
          >
            <History aria-hidden />
            {t('numbering.admin.history')}
          </Button>
        ) : null}
        {canUpdate && state ? (
          <Button
            nativeButton={false}
            render={<Link to={{ pathname: 'new', search }} />}
          >
            <PlusIcon aria-hidden />
            <span className='max-sm:sr-only'>
              {t('numbering.admin.addSeries')}
            </span>
          </Button>
        ) : null}
      </div>
      <div className='flex flex-col'>
        <SettingsError error={error} retry={reload} />
        {loading ? <Loading /> : null}
        {state ? (
          <SeriesList
            state={state}
            title={title}
            fields={fields}
            search={search}
            canUpdate={canUpdate}
            reload={reload}
          />
        ) : null}
      </div>
    </section>
  );
}

/** The page's search string with `replace=<pattern>`: "Đổi mẫu số" opens the new-pattern drawer from that pattern. */
const replaceSearch = (search: string, id: string): string => {
  const next = new URLSearchParams(search);
  next.set(PARAM.replace, id);
  return `?${next}`;
};

/** The table's columns from the list's own width (the types pane beside it makes a tablet's list narrow). */
const ROW_GRID =
  '@3xl/series:grid @3xl/series:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_6.5rem_7.5rem]';

function SeriesList({
  state,
  title,
  fields,
  search,
  canUpdate,
  reload,
}: {
  readonly state: NumberingTypeState;
  readonly title: string;
  readonly fields: readonly ConditionField[] | undefined;
  readonly search: string;
  readonly canUpdate: boolean;
  readonly reload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useChange(reload);
  const [removing, setRemoving] = useState<NumberingSeries>();
  const conditions = useMemo(
    () => state.series.flatMap((series) => series.conditions),
    [state.series],
  );
  const valueLabel = useValueLabels(state.type, fields, conditions);
  // Tried in this order; the default pattern is always last.
  const ordered = useMemo(
    () => [
      ...state.series.filter((series) => !series.isDefault),
      ...state.series.filter((series) => series.isDefault),
    ],
    [state.series],
  );
  const movableIds = ordered
    .filter((series) => !series.isDefault)
    .map((series) => series.id);

  const move = (id: string, by: -1 | 1) => {
    const from = movableIds.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= movableIds.length) return;
    const ids = [...movableIds];
    [ids[from], ids[to]] = [ids[to], ids[from]];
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

  return (
    <div className='@container/series flex flex-col'>
      <div
        aria-hidden
        className={cn(
          'hidden border-b bg-muted/60 text-xs font-medium text-muted-foreground',
          ROW_GRID,
          '@3xl/series:[&>span]:px-3 @3xl/series:[&>span]:py-2 @3xl/series:[&>span:not(:last-child)]:border-r',
        )}
      >
        <span>{t('numbering.admin.columns.next')}</span>
        <span>{t('numbering.admin.columns.appliesWhen')}</span>
        <span>{t('numberingRedo.columns.reset')}</span>
        <span />
      </div>
      <ol aria-label={t('numbering.admin.patterns', { type: title })}>
        {ordered.map((series, index) => (
          <SeriesRow
            key={series.id}
            series={series}
            kind={state.kind}
            fields={fields}
            valueLabel={valueLabel}
            search={search}
            canUpdate={canUpdate}
            busy={change.busy}
            first={index === 0}
            last={index === movableIds.length - 1}
            onMove={(by) => move(series.id, by)}
            onActive={(active) => setActive(series, active)}
            onRemove={() => setRemoving(series)}
          />
        ))}
      </ol>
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
    </div>
  );
}

function SeriesRow({
  series,
  kind,
  fields,
  valueLabel,
  search,
  canUpdate,
  busy,
  first,
  last,
  onMove,
  onActive,
  onRemove,
}: {
  readonly series: NumberingSeries;
  readonly kind: 'document' | 'catalog';
  readonly fields: readonly ConditionField[] | undefined;
  readonly valueLabel: ValueLabel;
  readonly search: string;
  readonly canUpdate: boolean;
  readonly busy: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly onMove: (by: -1 | 1) => void;
  readonly onActive: (active: boolean) => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // The next number is the real example of the pattern (owner 2026-12-12: no repeats); a pattern never used has none
  // yet, so it shows what today's first number would look like.
  const example = series.next ?? samplePattern(series.pattern, today());
  const cell =
    'flex min-w-0 flex-col justify-center @3xl/series:px-3 @3xl/series:py-3';
  return (
    <li
      data-series={series.id}
      // Clicking the row opens the pattern's drawer, like its Sửa button; the buttons and links keep their own action.
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (
          !canUpdate ||
          target.closest('a, button, [role="menuitem"], [role="menu"]') ||
          window.getSelection()?.toString()
        )
          return;
        void navigate({ pathname: `edit/${series.id}`, search });
      }}
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40 @3xl/series:gap-0 @3xl/series:p-0',
        canUpdate && 'cursor-pointer',
        ROW_GRID,
        '@3xl/series:[&>div:not(:last-child)]:border-r',
      )}
    >
      <div className={cn(cell, 'order-1 flex-1 @3xl/series:order-none')}>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <span
            className={cn(
              'font-mono text-lg font-semibold break-all',
              !series.active && 'text-muted-foreground',
            )}
          >
            {example}
          </span>
          {series.active ? null : (
            <Badge variant='outline' className='rounded-md font-normal'>
              {t('numbering.admin.status.inactive')}
            </Badge>
          )}
        </div>
      </div>
      <div
        className={cn(
          cell,
          'order-3 basis-full text-sm @3xl/series:order-none @3xl/series:basis-auto',
        )}
      >
        <span className='min-w-0 break-words'>
          <ConditionSummary
            conditions={series.conditions}
            isDefault={series.isDefault}
            kind={kind}
            fields={fields}
            valueLabel={valueLabel}
          />
          <span className='@3xl/series:hidden'>
            {', '}
            {t(`numbering.admin.reset.${series.reset}`).toLocaleLowerCase()}
          </span>
        </span>
      </div>
      <div className={cn(cell, 'hidden text-sm @3xl/series:flex')}>
        {t(`numbering.admin.reset.${series.reset}`)}
      </div>
      <div
        className={cn(cell, 'order-2 flex-row items-center justify-end gap-1')}
      >
        {canUpdate ? (
          <>
            <Button
              variant='outline'
              size='sm'
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={<Link to={{ pathname: `edit/${series.id}`, search }} />}
            >
              {t('numbering.admin.menu.edit')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={t('numbering.admin.menu.label', {
                      pattern: series.pattern,
                    })}
                    title={t('numbering.admin.menu.label', {
                      pattern: series.pattern,
                    })}
                    disabled={busy}
                  />
                }
              >
                <MoreHorizontalIcon aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-auto min-w-44'>
                <DropdownMenuItem
                  render={
                    <Link to={{ pathname: `next/${series.id}`, search }} />
                  }
                >
                  {t('numbering.admin.menu.next')}
                </DropdownMenuItem>
                {series.used && !series.isDefault ? (
                  <DropdownMenuItem
                    render={
                      <Link
                        to={{
                          pathname: 'new',
                          search: replaceSearch(search, series.id),
                        }}
                      />
                    }
                  >
                    {t('chungTu.numbering.replace')}
                  </DropdownMenuItem>
                ) : null}
                {!series.isDefault ? (
                  <>
                    <DropdownMenuItem
                      disabled={first}
                      onClick={() => onMove(-1)}
                    >
                      {t('numbering.admin.menu.up')}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={last} onClick={() => onMove(1)}>
                      {t('numbering.admin.menu.down')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onActive(!series.active)}>
                      {t(
                        series.active
                          ? 'numbering.admin.menu.stop'
                          : 'numbering.admin.menu.resume',
                      )}
                    </DropdownMenuItem>
                    {!series.used ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant='destructive'
                          onClick={onRemove}
                        >
                          {t('numbering.admin.menu.delete')}
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>
    </li>
  );
}
