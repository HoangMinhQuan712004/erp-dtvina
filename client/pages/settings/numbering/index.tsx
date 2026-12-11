import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  useApiClient,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  GripVerticalIcon,
  History,
  ListOrdered,
  LockIcon,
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

import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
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
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { matchesSearch } from '#lib/search-text';

import { useMediaQuery } from '../database-explorer/read.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import {
  NUMBERING_TONE,
  useConditionFields,
  useNumberingAccess,
  useNumberingType,
  useNumberingTypes,
  usePeriodLabel,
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
  seriesPath,
  today,
  TYPE_ALIASES,
  typePath,
  type NumberingSeries,
  type NumberingTypeState,
  type NumberingTypeSummary,
} from './model.js';
import {
  ConditionSummary,
  KindBadge,
  KindTile,
  PatternChips,
  SeriesStatus,
} from './parts.js';

const DESKTOP_QUERY = '(min-width: 64rem)';

/** What the dialogs over the page read: the type on screen, and how to refresh it after a change. */
export interface NumberingOutlet {
  readonly state: NumberingTypeState | undefined;
  readonly title: string;
  readonly date: string;
  readonly unitId: string | null;
  readonly fields: readonly ConditionField[] | undefined;
  readonly reload: () => void;
  /** Why the type could not be read; a dialog opened on it goes back to the page, which explains it. */
  readonly error: unknown;
}

/**
 * System settings → Document numbering (docs/design/numbering.md; storage/ui-workflow/numbering-ui/design.md): the
 * numbered types on the left, the chosen type's patterns on the right, in the order they are tried. The type, the
 * search, the date and unit the next numbers are read for live in the URL.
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
        'flex flex-col gap-4 space-y-0 [&>header]:shrink-0',
        listed.length > 0 && 'lg:h-full lg:min-h-[36rem]',
      )}
    >
      <PageHeader
        icon={ListOrdered}
        tone={NUMBERING_TONE}
        title={t('numbering.admin.title')}
        description={
          !desktop && type ? undefined : t('numbering.admin.description')
        }
        actions={
          canReadAudit ? (
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='/settings/audit/events?module=numbering' />}
            >
              <History aria-hidden />
              {t('numbering.admin.history')}
            </Button>
          ) : undefined
        }
      />
      <SettingsError error={types.error} retry={types.reload} />
      {!types.data && !types.error ? (
        <Loading />
      ) : types.data && !listed.length ? (
        <section className='rounded-lg border bg-card p-6'>
          <EmptyState
            icon={ListOrdered}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.empty.title')}
            description={t('numbering.admin.empty.description')}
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
              summary={summary}
              title={title}
              state={state.data?.data}
              error={state.error}
              loading={!state.data && !state.error}
              reload={state.reload}
              fields={fields}
              date={date}
              unitId={unitId}
              search={search}
              onDate={(value) =>
                setParams(link({ [PARAM.date]: value || null }), {
                  replace: true,
                })
              }
              onUnit={(value) =>
                setParams(link({ [PARAM.unit]: value }), { replace: true })
              }
            />
          ) : (
            <section
              aria-label={t('numbering.admin.selectTitle')}
              className='hidden min-h-48 items-center justify-center p-6 lg:flex'
            >
              <EmptyState
                icon={ListOrdered}
                tone={NUMBERING_TONE}
                title={t('numbering.admin.selectTitle')}
                description={t('numbering.admin.selectDescription')}
              />
            </section>
          )}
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
        <ToggleGroup
          value={[kind]}
          variant='outline'
          size='sm'
          className='w-full'
          aria-label={t('chungTu.numbering.kindFilter')}
          onValueChange={(value) => {
            const next = value[0];
            if (next === 'document' || next === 'catalog') setKind(next);
          }}
        >
          <ToggleGroupItem value='document' className='flex-1' disabled={searching}>
            {t('numbering.admin.kind.document')}
          </ToggleGroupItem>
          <ToggleGroupItem value='catalog' className='flex-1' disabled={searching}>
            {t('numbering.admin.kind.catalog')}
          </ToggleGroupItem>
        </ToggleGroup>
        <p className='text-xs text-muted-foreground' role='status'>
          {t('numbering.admin.typeCount', { count: matched.length })}
        </p>
      </div>
      {!matched.length ? (
        <div className='p-6'>
          <EmptyState
            icon={SearchX}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.noResults')}
            description={t('numbering.admin.noMatch', { query: query.trim() })}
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
              <ul
                aria-label={known(`docs.subsystems.${subsystem}`, subsystem)}
              >
                {items.map((item) => (
                  <li key={item.type}>
                    <Link
                      to={typeLink(item.type)}
                      data-type={item.type}
                      aria-current={item.type === selected ? 'true' : undefined}
                      className='flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none lg:pointer-fine:min-h-9 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:bg-primary/8 aria-[current=true]:text-primary'
                    >
                      <KindTile kind={item.kind} />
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
  summary,
  title,
  state,
  error,
  loading,
  reload,
  fields,
  date,
  unitId,
  search,
  onDate,
  onUnit,
}: {
  readonly summary: NumberingTypeSummary | undefined;
  readonly title: string;
  readonly state: NumberingTypeState | undefined;
  readonly error: unknown;
  readonly loading: boolean;
  readonly reload: () => void;
  readonly fields: readonly ConditionField[] | undefined;
  readonly date: string;
  readonly unitId: string | null;
  readonly search: string;
  readonly onDate: (value: string) => void;
  readonly onUnit: (value: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const { canUpdate } = useNumberingAccess();
  const change = useChange(reload);
  const kind = state?.kind ?? summary?.kind ?? 'document';
  const perUnit = state?.series.some((series) => countsPerUnit(series.pattern));

  const setManual = (value: string) =>
    void change.run(
      () =>
        api.request({
          path: `${typePath(state!.type)}/settings`,
          method: 'PUT',
          json: {
            manualNumber: value === 'default' ? null : value === 'on',
          },
        }),
      t('numbering.admin.saved'),
    );

  return (
    <section
      aria-labelledby='numbering-type-heading'
      className='flex min-h-0 min-w-0 flex-col lg:overflow-y-auto'
    >
      <div className='flex flex-wrap items-start gap-3 border-b p-4'>
        <KindTile kind={kind} size={40} />
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <h2
              id='numbering-type-heading'
              tabIndex={-1}
              className='font-heading text-16 font-semibold break-words outline-none'
            >
              {title}
            </h2>
            <KindBadge kind={kind} />
          </div>
          <p className='text-xs text-muted-foreground'>
            {t('chungTu.numbering.seriesCount', { count: state?.series.length ?? 0 })}
          </p>
        </div>
        {canUpdate && state ? (
          <Button
            nativeButton={false}
            render={<Link to={{ pathname: 'new', search }} />}
          >
            <PlusIcon aria-hidden />
            {t('numbering.admin.addSeries')}
          </Button>
        ) : null}
      </div>
      <div className='flex flex-col gap-4 p-4'>
        <SettingsError error={error} retry={reload} />
        {loading ? <Loading /> : null}
        {state ? (
          <>
            <div className='grid gap-4 md:grid-cols-2'>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='numbering-manual'>
                  {t('numbering.admin.manual.label')}
                </Label>
                <Select
                  items={[
                    {
                      value: 'default',
                      label: t('numbering.admin.manual.default', {
                        state: t(
                          kind === 'catalog'
                            ? 'numbering.admin.manual.on'
                            : 'numbering.admin.manual.off',
                        ),
                      }),
                    },
                    { value: 'on', label: t('numbering.admin.manual.on') },
                    { value: 'off', label: t('numbering.admin.manual.off') },
                  ]}
                  value={
                    state.manualSetting === null
                      ? 'default'
                      : state.manualSetting
                        ? 'on'
                        : 'off'
                  }
                  disabled={!canUpdate || change.busy}
                  onValueChange={(value) => setManual(String(value))}
                >
                  <SelectTrigger id='numbering-manual' className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='default'>
                      {t('numbering.admin.manual.default', {
                        state: t(
                          kind === 'catalog'
                            ? 'numbering.admin.manual.on'
                            : 'numbering.admin.manual.off',
                        ),
                      })}
                    </SelectItem>
                    <SelectItem value='on'>
                      {t('numbering.admin.manual.on')}
                    </SelectItem>
                    <SelectItem value='off'>
                      {t('numbering.admin.manual.off')}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className='text-xs text-muted-foreground'>
                  {t(
                    state.manualNumber
                      ? 'numbering.admin.manual.hintOn'
                      : 'numbering.admin.manual.hintOff',
                  )}
                </p>
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='numbering-date'>
                  {t('numbering.admin.at.date')}
                </Label>
                <DatePicker
                  id='numbering-date'
                  label={t('numbering.admin.at.date')}
                  value={date}
                  onChange={onDate}
                />
                {perUnit ? (
                  <OrgUnitPicker
                    label={t('numbering.admin.at.unit')}
                    placeholder={t('numbering.admin.at.unit')}
                    value={unitId}
                    clearable
                    onChange={(id) => onUnit(id)}
                  />
                ) : null}
              </div>
            </div>
            <p className='text-sm text-muted-foreground'>
              {t('numbering.admin.orderNote')}
            </p>
            <SeriesList
              state={state}
              title={title}
              fields={fields}
              search={search}
              canUpdate={canUpdate}
              reload={reload}
            />
          </>
        ) : null}
      </div>
    </section>
  );
}

/** The page's search string with `replace=<pattern>`: "Đổi mẫu số" opens the new-pattern dialog from that pattern. */
const replaceSearch = (search: string, id: string): string => {
  const next = new URLSearchParams(search);
  next.set(PARAM.replace, id);
  return `?${next}`;
};

const ROW_GRID =
  // The grip and menu columns are 44px on touch screens, so their buttons are not squeezed (owner, 2026-11-21).
  '[--grip:2rem] [--menu:2.5rem] pointer-coarse:[--grip:2.75rem] pointer-coarse:[--menu:2.75rem] @3xl/series:grid @3xl/series:grid-cols-[var(--grip)_minmax(0,1.3fr)_minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_7rem_var(--menu)] @3xl/series:items-start @3xl/series:gap-3';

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
  // The order just asked for, shown until the type is read again, so a dropped row does not jump back meanwhile.
  const [pending, setPending] = useState<{
    source: NumberingTypeState;
    ids: readonly string[];
  }>();
  const [removing, setRemoving] = useState<NumberingSeries>();
  const conditions = useMemo(
    () => state.series.flatMap((series) => series.conditions),
    [state.series],
  );
  const valueLabel = useValueLabels(state.type, fields, conditions);
  const ordered = useMemo(() => {
    const movable = state.series.filter((series) => !series.isDefault);
    const ids =
      pending?.source === state
        ? pending.ids
        : movable.map((series) => series.id);
    return [
      ...ids.flatMap((id) => movable.filter((series) => series.id === id)),
      ...state.series.filter((series) => series.isDefault),
    ];
  }, [pending, state]);
  const movableIds = ordered
    .filter((series) => !series.isDefault)
    .map((series) => series.id);

  const reorder = (ids: readonly string[]) => {
    setPending({ source: state, ids });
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
  const move = (id: string, by: -1 | 1) => {
    const from = movableIds.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= movableIds.length) return;
    reorder(arrayMove(movableIds, from, to));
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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = movableIds.indexOf(String(active.id));
    const to = movableIds.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    reorder(arrayMove(movableIds, from, to));
  };

  // Columns from 48rem of the list's own width, not the screen's: beside the types pane on a 1080px tablet the list is
  // narrower than that and its cells wrapped a word per line (owner check, 2026-11-21).
  return (
    <div className='@container/series flex flex-col'>
      <div
        aria-hidden
        className={cn(
          'hidden rounded-md bg-muted px-2 py-2 text-xs font-medium text-muted-foreground',
          ROW_GRID,
        )}
      >
        <span />
        <span>{t('numbering.admin.columns.pattern')}</span>
        <span>{t('numbering.admin.columns.appliesWhen')}</span>
        <span>{t('numbering.admin.columns.reset')}</span>
        <span>{t('numbering.admin.columns.next')}</span>
        <span>{t('numbering.admin.columns.status')}</span>
        <span />
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={movableIds}
          strategy={verticalListSortingStrategy}
        >
          <ol
            aria-label={t('numbering.admin.patterns', { type: title })}
            className='flex flex-col gap-2 @3xl/series:gap-0'
          >
            {ordered.map((series, index) => (
              <SeriesItem
                key={series.id}
                series={series}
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
        </SortableContext>
      </DndContext>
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

function SeriesItem({
  series,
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
  const periodLabel = usePeriodLabel();
  const movable = canUpdate && !series.isDefault;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: series.id, disabled: !movable || busy });
  const navigate = useNavigate();
  const label = (key: string) => (
    <span className='text-xs text-muted-foreground @3xl/series:hidden'>
      {t(key)}
    </span>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-dragging={isDragging || undefined}
      data-series={series.id}
      // Application change (docs/design/drawer.md, 2026-11-22): clicking the row opens the pattern in the right-hand
      // drawer; its pattern is also a link, for the keyboard and for opening it in a new tab.
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (
          target.closest('a, button, [role="menuitem"], [role="menu"]') ||
          isDragging ||
          window.getSelection()?.toString()
        )
          return;
        void navigate({ pathname: series.id, search });
      }}
      className={cn(
        'cursor-pointer hover:bg-muted/40',
        'relative grid gap-x-4 gap-y-2 rounded-lg border bg-card p-3 @lg/series:grid-cols-3 @3xl/series:rounded-none @3xl/series:border-0 @3xl/series:border-b @3xl/series:px-2 @3xl/series:py-3',
        'data-dragging:z-10 data-dragging:border-ring',
        ROW_GRID,
      )}
    >
      <div className='hidden @3xl/series:flex @3xl/series:pt-0.5'>
        {/* Plain element, outside the shared `@media (pointer: coarse)` slots in styles.css: it keeps its own 44px touch size. */}
        {movable ? (
          <button
            type='button'
            className='flex size-7 shrink-0 cursor-grab touch-none items-center justify-center pointer-coarse:size-11 rounded-md text-muted-foreground outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing'
            aria-label={t('numbering.admin.move', { pattern: series.pattern })}
            {...attributes}
            {...listeners}
          >
            <GripVerticalIcon className='size-4' aria-hidden />
          </button>
        ) : null}
      </div>
      <div className='flex min-w-0 flex-col gap-1 pr-11 @lg/series:col-span-3 @3xl/series:col-span-1 @3xl/series:pr-0'>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <Link
            to={{ pathname: series.id, search }}
            className='rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-2'
            aria-label={t('numbering.admin.openPattern', {
              pattern: series.pattern,
            })}
          >
            <PatternChips pattern={series.pattern} />
          </Link>
          {series.isDefault ? (
            <span className='rounded-md border px-1.5 text-xs leading-5 text-muted-foreground'>
              {t('numbering.admin.defaultLabel')}
            </span>
          ) : null}
          {series.used ? (
            // Plain element, outside the shared `@media (pointer: coarse)` slots in styles.css: it keeps its own 44px touch size.
            // A click (or tap, or Enter) opens the explanation: nothing here depends on hovering.
            <Popover>
              <PopoverTrigger
                render={
                  <button
                    type='button'
                    className='relative inline-flex items-center gap-1 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-3.5'
                  />
                }
              >
                <LockIcon className='size-3.5' aria-hidden />
                {t('numbering.admin.used')}
              </PopoverTrigger>
              <PopoverContent className='w-72 text-sm'>
                {t('numbering.admin.usedHint')}
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      </div>
      <div className='flex min-w-0 flex-col gap-0.5 text-sm'>
        {label('numbering.admin.columns.appliesWhen')}
        <ConditionSummary
          conditions={series.conditions}
          isDefault={series.isDefault}
          fields={fields}
          valueLabel={valueLabel}
        />
      </div>
      <div className='flex min-w-0 flex-col gap-0.5 text-sm'>
        {label('numbering.admin.columns.reset')}
        <span>{t(`numbering.admin.reset.${series.reset}`)}</span>
      </div>
      <div className='flex min-w-0 flex-col gap-0.5 text-sm'>
        {label('numbering.admin.columns.next')}
        {series.next ? (
          <span className='font-mono break-all'>{series.next}</span>
        ) : (
          <span className='text-muted-foreground'>
            {t('numbering.admin.nextPerUnit')}
          </span>
        )}
        <span className='text-xs text-muted-foreground'>
          {periodLabel(series.reset, series.periodKey)}
        </span>
        {canUpdate && series.used && !series.isDefault ? (
          <Button
            variant='outline'
            size='sm'
            className='mt-1 self-start'
            nativeButton={false}
            onClick={(event) => event.stopPropagation()}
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
          </Button>
        ) : null}
      </div>
      <div className='flex items-start @lg/series:col-span-3 @3xl/series:col-span-1'>
        <SeriesStatus active={series.active} />
      </div>
      <div className='absolute top-2 right-2 @3xl/series:static'>
        {canUpdate ? (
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
                render={<Link to={{ pathname: `edit/${series.id}`, search }} />}
              >
                {t('numbering.admin.menu.edit')}
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link to={{ pathname: `next/${series.id}`, search }} />}
              >
                {t('numbering.admin.menu.next')}
              </DropdownMenuItem>
              {!series.isDefault ? (
                <>
                  <DropdownMenuItem disabled={first} onClick={() => onMove(-1)}>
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
        ) : null}
      </div>
    </li>
  );
}
