import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { IconTile } from '#components/icon-tile';
import {
  DetailSkeleton,
  EmptyLine,
  SegmentedFilter,
  TabToolbar,
  useListDetail,
} from '#components/list-detail';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { matchesSearch } from '#lib/search-text';

import { useSettingsData } from '../../hooks.js';
import { queryOf, roleTone, useTitle } from '../data.js';
import {
  EMPTY_ACCESS,
  errorKey,
  sameAccess,
  type DataScope,
  type TypeAccess,
} from '../model.js';
import { ReviewDialog } from './dialogs.js';
import { ScopeSelect } from './grid.js';
import {
  COLUMNS,
  cycleGroup,
  levelOf,
  lockOf,
  moduleQuery,
  setAction,
  setScope,
  type Draft,
  type MatrixModel,
  type MatrixModule,
  type ModuleAction,
} from './modules.js';
import { ActionToggle, CheckMark, LevelSwatch, ScopeMeter } from './parts.js';
import { MatrixSaveBar } from './save-bar.js';
import type { ModuleAccessProps } from './types.js';
import { useHistory, useUndoKeys } from './use-history.js';
import { useMatrixModel } from './use-model.js';

/** One role's row, as `GET /api/erp/permissions/moduleAccess` returns it. */
interface RoleRow {
  readonly key: string;
  readonly title: string | { key: string; ns?: string } | undefined;
  readonly tone: string | null;
  readonly revision: string | null;
  readonly recipientCount: number;
  readonly unrestricted: boolean;
  readonly editable: boolean;
  readonly access: TypeAccess | { readonly actions: readonly string[] };
}

interface View {
  readonly roles: readonly RoleRow[];
}

const COLUMN_ORDER = new Map(
  COLUMNS.map((column, index) => [column.key, index]),
);

const accessOf = (row: RoleRow): TypeAccess =>
  'scope' in row.access
    ? row.access
    : { actions: row.access.actions, scope: null, groups: {} };

const draftOfRows = (rows: readonly RoleRow[]): Draft =>
  Object.fromEntries(
    rows
      .filter((row) => !row.unrestricted)
      .map((row) => [row.key, accessOf(row)]),
  );

/**
 * "Theo module" (docs/design/roles-page-ui.md, mục 7): every role on one module, one row each, with the module's own
 * columns. Editing follows the matrix's rules and saves every changed role in one request.
 */
export function ModuleAccess(props: ModuleAccessProps): ReactElement {
  const { t } = useTranslation();
  const model = useMatrixModel(props.catalog, props.adminItems);
  const requested = props.params.get('module');
  const module =
    (requested ? model.byKey.get(requested) : undefined) ?? model.modules[0];
  if (!module)
    return (
      <div className='p-3 md:p-5'>
        <EmptyLine>{t('permissionMatrix.byModule.noModules')}</EmptyLine>
      </div>
    );
  return (
    <ModuleRoles key={module.key} {...props} model={model} module={module} />
  );
}

function ModuleRoles({
  model,
  module,
  canEdit,
  safeGo,
  onOpenRole,
  onDirty,
  registerDiscard,
}: ModuleAccessProps & {
  readonly model: MatrixModel;
  readonly module: MatrixModule;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const title = useTitle();
  const { width } = useListDetail();
  const phone = width === 'phone';
  const ref = moduleQuery(module.key)!;
  const path = `erp/permissions/moduleAccess${queryOf(
    'type' in ref
      ? { type: ref.type }
      : { resourceType: ref.resource.type, resourceId: ref.resource.id },
  )}`;
  const result = useSettingsData<{ data: View }>(path, true);
  const incoming = result.data?.data.roles;
  // The rows the draft started from, with their revisions; a fresh load replaces them only while nothing is pending.
  const [base, setBase] = useState<{
    readonly rows: readonly RoleRow[];
    readonly draft: Draft;
  }>({ rows: [], draft: {} });
  const rows = base.rows;
  const saved = base.draft;
  const history = useHistory<Draft>(() => saved);
  const draft = history.value;
  const [editRequested, setEditRequested] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<readonly string[]>();
  const [error, setError] = useState<unknown>();
  const [review, setReview] = useState(false);
  const [query, setQuery] = useState('');
  const [who, setWho] = useState<'granted' | 'all'>('granted');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [moreRight, setMoreRight] = useState(false);
  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    setMoreRight(
      Boolean(el) && el!.scrollLeft + el!.clientWidth < el!.scrollWidth - 1,
    );
  }, []);

  const changed = useMemo(() => {
    const keys = new Set<string>();
    if (draft === saved) return keys;
    for (const row of rows) {
      const a = saved[row.key] ?? EMPTY_ACCESS;
      const b = draft[row.key] ?? EMPTY_ACCESS;
      if (a !== b && !sameAccess(a, b)) keys.add(row.key);
    }
    return keys;
  }, [rows, saved, draft]);
  const dirty = changed.size > 0;
  // Editing is offered on a phone too (owner order, kc4): each role card then lists its actions as labelled switches.
  const editing = editRequested;

  const adopt = (next: readonly RoleRow[]) => {
    const fresh = draftOfRows(next);
    setBase({ rows: next, draft: fresh });
    history.reset(fresh);
  };
  // A fresh load replaces the rows while nothing is pending; adjusted while rendering, so no frame shows old rows.
  if (incoming && incoming !== base.rows && !dirty && !saving) adopt(incoming);
  const ready = incoming !== undefined;

  useEffect(() => onDirty(dirty, saving), [dirty, saving, onDirty]);
  useEffect(() => () => onDirty(false, false), [onDirty]);
  useEffect(() => {
    registerDiscard(() => {
      history.reset(saved);
      setEditRequested(false);
    });
  }, [registerDiscard, history, saved]);
  useEffect(() => () => registerDiscard(undefined), [registerDiscard]);
  useUndoKeys(editing, history);

  const nameOf = useCallback(
    (row: RoleRow) => title(row.title, row.key),
    [title],
  );
  const grantedOf = (row: RoleRow) =>
    row.unrestricted || (draft[row.key] ?? EMPTY_ACCESS).actions.length > 0;
  // The chip counts the same thing as the number beside the module in the list on the left (`moduleHolders`): the
  // roles that are granted something. A role that skips every check is still listed under "Có quyền" but not counted
  // there, so the two numbers always agree (kc4).
  const grantedCount = rows.filter(
    (row) => !row.unrestricted && grantedOf(row),
  ).length;
  const shownRows = rows.filter(
    (row) =>
      (who === 'all' || grantedOf(row) || changed.has(row.key)) &&
      matchesSearch(nameOf(row), query),
  );

  // Whether more columns wait on the right: a ResizeObserver reports once when it starts and again on every size change.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measureScroll);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measureScroll, phone, ready, shownRows.length]);

  const change = useCallback(
    (key: string, update: (access: TypeAccess) => TypeAccess) =>
      history.apply((old) => {
        const access = old[key] ?? EMPTY_ACCESS;
        const next = update(access);
        return next === access ? old : { ...old, [key]: next };
      }),
    [history],
  );
  const handlers = useMemo<RowHandlers>(
    () => ({
      onToggle: (key, action) =>
        change(key, (access) =>
          setAction(module, access, action, !access.actions.includes(action)),
        ),
      onScope: (key, scope) =>
        change(key, (access) => setScope(module, access, scope)),
      onCycleGroup: (key, group) =>
        change(key, (access) => cycleGroup(access, group)),
      onOpen: (key) => onOpenRole(key, module.key),
    }),
    [change, module, onOpenRole],
  );

  const save = async () => {
    setSaving(true);
    setError(undefined);
    setConflict(undefined);
    const changes = rows
      .filter((row) => changed.has(row.key))
      .map((row) => {
        const access = draft[row.key] ?? EMPTY_ACCESS;
        return {
          role: row.key,
          expectedRevision: row.revision ?? '',
          access:
            'type' in ref
              ? access
              : {
                  actions: access.actions,
                  // Only these are replaced; the server keeps every other action the role holds here.
                  listed: module.actions.map((action) => action.name),
                },
        };
      });
    try {
      const response = await api.request<{ data: View }>({
        path: 'erp/permissions/moduleAccess',
        method: 'PUT',
        json: { ...ref, changes },
      });
      result.replaceData({ data: response.data });
      adopt(response.data.roles);
      setEditRequested(false);
      setReview(false);
      toaster.show({
        type: 'success',
        title: t('permissionMatrix.byModule.saved', {
          count: changes.length,
          module: module.title,
        }),
      });
    } catch (next) {
      if (next instanceof ApiClientError && next.reason === 'ROLE_CONFLICT') {
        const keys =
          (next.payload as { error?: { metadata?: { roles?: string[] } } })
            ?.error?.metadata?.roles ?? [];
        setConflict(
          keys.map((key) => {
            const row = rows.find((item) => item.key === key);
            return row ? nameOf(row) : key;
          }),
        );
        setReview(false);
      } else setError(next);
    } finally {
      setSaving(false);
    }
  };

  // After a conflict: drop the edits, which the alert said were not saved, and take the fresh rows when they come.
  const reload = () => {
    history.reset(saved);
    setConflict(undefined);
    setEditRequested(false);
    result.reload();
  };

  const discard = () => {
    history.reset(saved);
    setEditRequested(false);
    setConflict(undefined);
    setError(undefined);
  };

  const section = model.sections.find((item) => item.key === module.section);
  const standard = module.actions
    .filter((action) => action.column)
    .sort(
      (a, b) =>
        (COLUMN_ORDER.get(a.column!) ?? 0) - (COLUMN_ORDER.get(b.column!) ?? 0),
    );
  const own = module.actions.filter((action) => !action.column);
  const subtitle = t('permissionMatrix.byModule.subtitle', {
    section: section?.title ?? '',
    kind: t(`permissionMatrix.panel.kinds.${module.kind}`),
    actions: t('permissionMatrix.byModule.actionCount', {
      count: module.actions.length,
    }),
    details: [
      module.scopes.length
        ? t('permissionMatrix.byModule.scopeCount', {
            count: module.scopes.length,
          })
        : '',
      module.groups.length
        ? t('permissionMatrix.byModule.groupCount', {
            count: module.groups.length,
          })
        : '',
    ]
      .filter(Boolean)
      .map((text) => `, ${text}`)
      .join(''),
  });

  const reviewItems = review
    ? rows
        .filter((row) => changed.has(row.key))
        .map((row) => ({
          key: row.key,
          title: nameOf(row),
          subtitle: t('permissionMatrix.byModule.recipients', {
            count: row.recipientCount,
          }),
          module,
        }))
    : [];

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      {/* The module's name and its subtitle wrap, never cut with "…" (components.md, "Responsive check"). */}
      <header
        data-slot='detail-header'
        className='flex shrink-0 items-start gap-2 border-b px-3 py-3 md:px-5 md:py-4'
      >
        <Button
          variant='ghost'
          size='icon-sm'
          className='-ml-1 shrink-0 pointer-coarse:size-10'
          aria-label={t('permissionMatrix.byModule.back')}
          title={t('permissionMatrix.byModule.back')}
          onClick={() => safeGo({ tab: undefined, module: undefined })}
        >
          <ChevronLeft />
        </Button>
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <ModulePicker
            model={model}
            module={module}
            disabled={dirty}
            onPick={(key) => safeGo({ module: key }, true)}
          />
          <p
            data-slot='detail-description'
            className='text-sm break-words text-muted-foreground'
          >
            {subtitle}
          </p>
        </div>
      </header>
      <TabToolbar
        search={{
          value: query,
          onSearch: setQuery,
          label: t('permissionMatrix.byModule.search'),
        }}
        end={
          editing ? null : (
            <Button
              size='sm'
              className='pointer-coarse:h-10'
              disabled={!canEdit || !rows.some((row) => row.editable)}
              title={
                canEdit ? undefined : t('permissionMatrix.edit.notAllowed')
              }
              onClick={() => setEditRequested(true)}
            >
              <Pencil aria-hidden />
              {t('permissionMatrix.byModule.edit')}
            </Button>
          )
        }
      >
        <SegmentedFilter<'granted' | 'all'>
          label={t('permissionMatrix.filter.show')}
          value={who}
          options={[
            {
              value: 'granted',
              label: t('permissionMatrix.byModule.withAccess'),
              count: grantedCount,
            },
            {
              value: 'all',
              label: t('permissionMatrix.byModule.allRoles'),
              count: rows.length,
            },
          ]}
          onChange={setWho}
        />
      </TabToolbar>

      {conflict ? (
        <Alert variant='destructive' className='mx-3 mt-3 w-auto md:mx-5'>
          <AlertTitle>
            {t('permissionMatrix.byModule.conflict', {
              roles: conflict.join(', '),
            })}
          </AlertTitle>
          <AlertDescription className='flex flex-wrap items-center gap-2'>
            {t('permissionMatrix.byModule.conflictDescription')}
            <Button variant='outline' size='sm' onClick={reload}>
              {t('permissionMatrix.edit.reload')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant='destructive' className='mx-3 mt-3 w-auto md:mx-5'>
          <AlertDescription>
            {t(errorKey(error) ?? 'permissionMatrix.edit.failed')}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className='relative flex min-h-0 flex-1 flex-col'>
        <div
          ref={scrollRef}
          onScroll={measureScroll}
          className='min-h-0 flex-1 overflow-auto overscroll-contain'
          data-matrix-scroll='byModule'
        >
          {result.error && !result.data ? (
            <div className='p-3 md:p-5'>
              <EmptyLine
                tone='error'
                action={
                  <Button variant='outline' size='sm' onClick={result.reload}>
                    {t('permissionMatrix.byModule.retry')}
                  </Button>
                }
              >
                {t('permissionMatrix.byModule.failed')}
              </EmptyLine>
            </div>
          ) : !ready ? (
            <DetailSkeleton header={false} />
          ) : !shownRows.length ? (
            <div className='p-3 md:p-5'>
              <EmptyLine
                action={
                  query || who === 'granted' ? (
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => {
                        setQuery('');
                        setWho('all');
                      }}
                    >
                      {t('permissionMatrix.filter.clear')}
                    </Button>
                  ) : undefined
                }
              >
                {who === 'granted' && !query
                  ? t('permissionMatrix.byModule.noneWithAccess')
                  : t('permissionMatrix.byModule.noMatch')}
              </EmptyLine>
            </div>
          ) : phone ? (
            <ul className='flex flex-col gap-2 p-3'>
              {shownRows.map((row) => (
                <RoleCard
                  key={row.key}
                  row={row}
                  name={nameOf(row)}
                  module={module}
                  access={draft[row.key] ?? EMPTY_ACCESS}
                  editing={editing && row.editable}
                  handlers={handlers}
                />
              ))}
            </ul>
          ) : (
            <table className='w-max min-w-full border-separate border-spacing-0 text-sm'>
              <thead>
                <tr>
                  <th
                    scope='col'
                    className={cn(HEAD, STICKY_HEAD_NAME, 'pl-3 text-left')}
                  >
                    {t('permissionMatrix.byModule.role')}
                  </th>
                  <th scope='col' className={cn(HEAD, 'px-2 text-right')}>
                    {t('permissionMatrix.byModule.people')}
                  </th>
                  {module.scopes.length ? (
                    <th scope='col' className={cn(HEAD, 'px-2 text-left')}>
                      {t('permissionMatrix.columns.scope')}
                    </th>
                  ) : null}
                  {[...standard, ...own].map((action, index) => (
                    <th
                      key={action.name}
                      scope='col'
                      title={action.title}
                      className={cn(
                        HEAD,
                        'min-w-12 px-1 text-center',
                        (index === 0 || index === standard.length) &&
                          'border-l',
                      )}
                    >
                      <span className='inline-flex items-center gap-0.5'>
                        {action.column
                          ? t(`permissionMatrix.columns.short.${action.column}`)
                          : action.title}
                        {action.highRisk ? (
                          <TriangleAlert
                            aria-label={t('permissionMatrix.legend.risk')}
                            className='size-3 text-(--status-warning)'
                          />
                        ) : null}
                      </span>
                    </th>
                  ))}
                  {module.groups.map((group, index) => (
                    <th
                      key={group.key}
                      scope='col'
                      className={cn(
                        HEAD,
                        'px-2 text-left',
                        index === 0 && 'border-l',
                      )}
                    >
                      {group.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row) => (
                  <RoleRowView
                    key={row.key}
                    row={row}
                    name={nameOf(row)}
                    module={module}
                    standard={standard}
                    own={own}
                    access={draft[row.key] ?? EMPTY_ACCESS}
                    changed={changed.has(row.key)}
                    editing={editing && row.editable}
                    span={
                      (module.scopes.length ? 1 : 0) +
                      standard.length +
                      own.length +
                      module.groups.length
                    }
                    handlers={handlers}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
        {moreRight ? (
          // The table is wider than its pane (a module with many columns): say so and give a press that scrolls, for
          // a touch screen and a mouse without a wheel (kc4). It sits in the header row, so it hides no body cell.
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            className='absolute top-0 right-0 z-30 h-9 rounded-none bg-muted pointer-coarse:h-11 pointer-coarse:w-11'
            aria-label={t('permissionMatrix.byModule.scrollMore')}
            title={t('permissionMatrix.byModule.scrollMore')}
            onClick={() =>
              scrollRef.current?.scrollBy({ left: 240, behavior: 'smooth' })
            }
          >
            <ChevronRight />
          </Button>
        ) : null}
      </div>

      {editing ? (
        <MatrixSaveBar
          label={t('permissionMatrix.byModule.editing', {
            module: module.title,
          })}
          count={
            dirty
              ? t('permissionMatrix.byModule.changes', { count: changed.size })
              : undefined
          }
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          onReview={() => setReview(true)}
          onDiscard={discard}
          onSave={() => void save()}
          saving={saving}
          blocked={Boolean(conflict)}
        />
      ) : null}
      <ReviewDialog
        open={review}
        onOpenChange={setReview}
        items={reviewItems}
        saved={saved}
        draft={draft}
        summary={t('permissionMatrix.byModule.reviewSummary', {
          count: changed.size,
          module: module.title,
        })}
        saveLabel={t('permissionMatrix.byModule.save', { count: changed.size })}
        saving={saving}
        onRevert={(key) => change(key, () => saved[key] ?? EMPTY_ACCESS)}
        onSave={() => void save()}
      />
    </div>
  );
}

const HEAD =
  'sticky top-0 z-10 h-9 border-b bg-muted text-xs font-medium whitespace-nowrap text-muted-foreground';
const STICKY_HEAD_NAME =
  'left-0 z-20 w-56 min-w-56 pointer-coarse:w-48 pointer-coarse:min-w-48';
const STICKY_NAME =
  'sticky left-0 z-[5] w-56 min-w-56 max-w-56 pointer-coarse:w-48 pointer-coarse:min-w-48 pointer-coarse:max-w-48';
const CELL = 'border-b px-0 text-center align-middle';

interface RowHandlers {
  readonly onToggle: (key: string, action: string) => void;
  readonly onScope: (key: string, scope: DataScope) => void;
  readonly onCycleGroup: (key: string, group: string) => void;
  readonly onOpen: (key: string) => void;
}

const RoleRowView = memo(function RoleRowView({
  row,
  name,
  module,
  standard,
  own,
  access,
  changed,
  editing,
  span,
  handlers,
}: {
  readonly row: RoleRow;
  readonly name: string;
  readonly module: MatrixModule;
  readonly standard: readonly ModuleAction[];
  readonly own: readonly ModuleAction[];
  readonly access: TypeAccess;
  readonly changed: boolean;
  readonly editing: boolean;
  readonly span: number;
  readonly handlers: RowHandlers;
}): ReactElement {
  const { t } = useTranslation();
  const bg = changed ? 'bg-(--status-warning-background)' : 'bg-card';
  const hasView = access.actions.includes('view');
  return (
    <tr className={cn('h-10 pointer-coarse:h-11', bg)}>
      <th
        scope='row'
        className={cn(STICKY_NAME, bg, 'border-b text-left font-normal')}
      >
        <span className='flex items-center gap-2 pr-2 pl-3'>
          <LevelSwatch
            level={row.unrestricted ? 'full' : levelOf(module, access)}
          />
          <IconTile
            icon={row.unrestricted ? ShieldAlert : ShieldCheck}
            tone={row.unrestricted ? 'amber' : roleTone(row)}
            size={24}
          />
          <button
            type='button'
            onClick={() => handlers.onOpen(row.key)}
            title={t('permissionMatrix.byModule.openRole', { role: name })}
            className='min-w-0 flex-1 truncate text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-10'
          >
            {name}
          </button>
          {changed ? (
            <Pencil
              aria-label={t('permissionMatrix.changed')}
              className='size-3 shrink-0 text-(--status-warning)'
            />
          ) : null}
        </span>
      </th>
      <td
        className={cn(
          CELL,
          'px-2 text-right text-muted-foreground tabular-nums',
        )}
      >
        {row.recipientCount}
      </td>
      {row.unrestricted ? (
        <td colSpan={span} className={cn(CELL, 'px-2 text-left')}>
          <span className='inline-flex h-6 items-center rounded-md bg-(--status-warning-background) px-2 text-xs'>
            {t('permissionMatrix.byModule.unrestricted')}
          </span>
        </td>
      ) : (
        <>
          {module.scopes.length ? (
            <td className={cn(CELL, 'px-2 text-left')}>
              {!access.scope ? null : editing ? (
                <ScopeSelect
                  label={t('permissionMatrix.grid.setScopeFor', {
                    target: name,
                  })}
                  value={access.scope}
                  options={module.scopes}
                  onChange={(scope) => handlers.onScope(row.key, scope)}
                />
              ) : (
                <span className='inline-flex items-center gap-1.5 whitespace-nowrap'>
                  <ScopeMeter scope={access.scope} />
                  {t(`docs.scopes.${access.scope.slice(4)}`)}
                </span>
              )}
            </td>
          ) : null}
          {[...standard, ...own].map((action, index) => {
            const on = access.actions.includes(action.name);
            const lock = on ? undefined : lockOf(module, access, action.name);
            const label = `${name}: ${action.title}`;
            return (
              <td
                key={action.name}
                className={cn(
                  CELL,
                  (index === 0 || index === standard.length) && 'border-l',
                )}
              >
                {editing ? (
                  <button
                    type='button'
                    role='checkbox'
                    aria-checked={on}
                    aria-label={lock ? `${label}. ${t(lock)}` : label}
                    title={lock ? `${action.title}: ${t(lock)}` : action.title}
                    disabled={Boolean(lock)}
                    onClick={() => handlers.onToggle(row.key, action.name)}
                    className='inline-flex size-10 items-center justify-center rounded-md outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40'
                  >
                    <CheckMark
                      state={on ? 'all' : 'none'}
                      risk={action.highRisk}
                      readOnly={false}
                    />
                  </button>
                ) : (
                  <span
                    role='img'
                    aria-label={`${label}: ${t(on ? 'permissionMatrix.grid.state.all' : 'permissionMatrix.grid.state.none')}`}
                    className='inline-flex size-10 items-center justify-center'
                  >
                    <CheckMark
                      state={on ? 'all' : 'none'}
                      risk={action.highRisk}
                      readOnly
                    />
                  </span>
                )}
              </td>
            );
          })}
          {module.groups.map((group, index) => {
            const level = access.groups[group.key] as
              'view' | 'edit' | undefined;
            const text = level
              ? t(`docs.groupLevels.${level}`)
              : t('permissionMatrix.byModule.hidden');
            const className = cn(
              'inline-flex h-6 items-center rounded-md border px-1.5 text-xs whitespace-nowrap pointer-coarse:h-8',
              !level
                ? 'border-dashed text-muted-foreground'
                : level === 'view'
                  ? 'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground'
                  : 'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
              !hasView && 'opacity-50',
            );
            return (
              <td
                key={group.key}
                className={cn(
                  CELL,
                  'px-2 text-left',
                  index === 0 && 'border-l',
                )}
              >
                {editing && hasView ? (
                  <button
                    type='button'
                    className={cn(
                      className,
                      'outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50',
                    )}
                    aria-label={t('permissionMatrix.grid.groupHint', {
                      group: `${name}: ${group.title}`,
                      level: text,
                    })}
                    onClick={() => handlers.onCycleGroup(row.key, group.key)}
                  >
                    {text}
                  </button>
                ) : (
                  <span
                    className={className}
                    title={
                      !hasView
                        ? t('permissionMatrix.rules.needsView')
                        : undefined
                    }
                  >
                    {text}
                  </span>
                )}
              </td>
            );
          })}
        </>
      )}
    </tr>
  );
});

/**
 * A role on a phone: level, name, people, the granted actions in words, scope and groups; a tap opens the role. While
 * editing (the "Sửa" button works on a phone too), the card stops being one button and lists every action of the module
 * as a labelled switch, one under another, each at least 44px high, then the scope and the information groups.
 */
function RoleCard({
  row,
  name,
  module,
  access,
  editing,
  handlers,
}: {
  readonly row: RoleRow;
  readonly name: string;
  readonly module: MatrixModule;
  readonly access: TypeAccess;
  readonly editing: boolean;
  readonly handlers: RowHandlers;
}): ReactElement {
  const { t } = useTranslation();
  const granted = module.actions.filter((action) =>
    access.actions.includes(action.name),
  );
  const head = (
    <span className='flex items-center gap-2'>
      <LevelSwatch
        level={row.unrestricted ? 'full' : levelOf(module, access)}
      />
      <span className='min-w-0 flex-1 font-medium break-words'>{name}</span>
      <span className='text-xs text-muted-foreground tabular-nums'>
        {t('permissionMatrix.byModule.recipients', {
          count: row.recipientCount,
        })}
      </span>
    </span>
  );
  if (editing)
    return (
      <li className='flex flex-col gap-1 rounded-xl border bg-card p-3'>
        {head}
        <ul className='flex flex-col divide-y'>
          {module.actions.map((action) => {
            const on = access.actions.includes(action.name);
            const lock = on ? undefined : lockOf(module, access, action.name);
            return (
              <li key={action.name}>
                <label className='flex min-h-11 items-center gap-3 py-1.5'>
                  <span className='flex min-w-0 flex-1 flex-col'>
                    <span className='flex items-center gap-1.5 text-sm'>
                      {action.title}
                      {action.highRisk ? (
                        <TriangleAlert
                          aria-label={t('permissionMatrix.legend.risk')}
                          className='size-3.5 shrink-0 text-(--status-warning)'
                        />
                      ) : null}
                    </span>
                    {lock ? (
                      <span className='text-xs text-muted-foreground'>
                        {t(lock)}
                      </span>
                    ) : null}
                  </span>
                  <Switch
                    checked={on}
                    disabled={Boolean(lock)}
                    aria-label={`${name}: ${action.title}`}
                    onCheckedChange={() =>
                      handlers.onToggle(row.key, action.name)
                    }
                  />
                </label>
              </li>
            );
          })}
        </ul>
        {module.scopes.length && access.scope ? (
          <div className='flex min-h-11 items-center justify-between gap-3 border-t pt-1.5'>
            <span className='text-sm'>
              {t('permissionMatrix.columns.scope')}
            </span>
            <ScopeSelect
              label={t('permissionMatrix.grid.setScopeFor', { target: name })}
              value={access.scope}
              options={module.scopes}
              onChange={(scope) => handlers.onScope(row.key, scope)}
            />
          </div>
        ) : null}
        {module.groups.map((group) => {
          const level = access.groups[group.key] as 'view' | 'edit' | undefined;
          const text = level
            ? t(`docs.groupLevels.${level}`)
            : t('permissionMatrix.byModule.hidden');
          const hasView = access.actions.includes('view');
          return (
            <div
              key={group.key}
              className='flex min-h-11 items-center justify-between gap-3 border-t pt-1.5'
            >
              <span className='min-w-0 flex-1 text-sm break-words'>
                {group.title}
              </span>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                disabled={!hasView}
                aria-label={t('permissionMatrix.grid.groupHint', {
                  group: `${name}: ${group.title}`,
                  level: text,
                })}
                onClick={() => handlers.onCycleGroup(row.key, group.key)}
              >
                {text}
              </Button>
            </div>
          );
        })}
      </li>
    );
  return (
    <li>
      <button
        type='button'
        onClick={() => handlers.onOpen(row.key)}
        className='flex w-full flex-col gap-1.5 rounded-xl border bg-card p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
      >
        {head}
        {row.unrestricted ? (
          <span className='text-sm text-muted-foreground'>
            {t('permissionMatrix.byModule.unrestricted')}
          </span>
        ) : granted.length ? (
          <span className='flex flex-wrap gap-1'>
            {granted.map((action) => (
              <ActionToggle
                key={action.name}
                size='sm'
                label={action.title}
                on
                risk={action.highRisk}
                disabled
              />
            ))}
          </span>
        ) : (
          <span className='text-sm text-muted-foreground'>
            {t('permissionMatrix.levels.none')}
          </span>
        )}
        {!row.unrestricted &&
        (access.scope ||
          module.groups.some((group) => access.groups[group.key])) ? (
          <span className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
            {access.scope ? (
              <span className='inline-flex items-center gap-1'>
                <ScopeMeter scope={access.scope} />
                {t(`docs.scopes.${access.scope.slice(4)}`)}
              </span>
            ) : null}
            {module.groups
              .filter((group) => access.groups[group.key])
              .map((group) => (
                <span key={group.key}>
                  {group.title}:{' '}
                  {t(`docs.groupLevels.${access.groups[group.key]}`)}
                </span>
              ))}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/** The module's name as a picker: search, grouped by subsystem. Locked while changes are pending. */
function ModulePicker({
  model,
  module,
  disabled,
  onPick,
}: {
  readonly model: MatrixModel;
  readonly module: MatrixModule;
  readonly disabled: boolean;
  readonly onPick: (key: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant='outline'
            disabled={disabled}
            title={
              disabled ? t('permissionMatrix.byModule.pickLocked') : undefined
            }
            aria-label={t('permissionMatrix.byModule.pick', {
              module: module.title,
            })}
            className='h-auto max-w-full min-w-0 justify-start gap-2 self-start py-1 pr-2 pl-1.5 text-left whitespace-normal pointer-coarse:min-h-10'
          >
            <h2 className='min-w-0 text-16 font-semibold break-words'>
              {module.title}
            </h2>
            <ChevronDown className='shrink-0 text-muted-foreground' />
          </Button>
        }
      />
      <PopoverContent align='start' className='w-80 p-0'>
        <Command
          shouldFilter={false}
          label={t('permissionMatrix.byModule.pickTitle')}
        >
          <CommandInput
            aria-label={t('permissionMatrix.byModule.pickSearch')}
            placeholder={t('permissionMatrix.byModule.pickSearch')}
            value={query}
            onValueChange={setQuery}
          />
          <CommandList
            label={t('listToolbar.add.suggestions')}
            className='max-h-[min(24rem,60vh)]'
          >
            <CommandEmpty>{t('permissionMatrix.filter.noMatch')}</CommandEmpty>
            {model.sections.map((section) => {
              const items = section.modules.filter((item) =>
                matchesSearch(item.haystack, query),
              );
              return items.length ? (
                <CommandGroup key={section.key} heading={section.title}>
                  {items.map((item) => (
                    <CommandItem
                      key={item.key}
                      value={item.key}
                      data-checked={item.key === module.key}
                      className='pointer-coarse:min-h-11'
                      onSelect={() => {
                        setOpen(false);
                        setQuery('');
                        if (item.key !== module.key) onPick(item.key);
                      }}
                    >
                      <span className='min-w-0 flex-1 truncate'>
                        {item.title}
                      </span>
                      <span className='text-xs text-muted-foreground'>
                        {t(`permissionMatrix.panel.kinds.${item.kind}`)}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null;
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
