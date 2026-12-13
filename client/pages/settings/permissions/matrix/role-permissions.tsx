import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  ChevronDown,
  Copy,
  ListChecks,
  Pencil,
  ShieldCheck,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import {
  Activity,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import {
  DetailDrawer,
  EmptyLine,
  SegmentedFilter,
  TabToolbar,
} from '#components/list-detail';
import { EmptyState } from '#components/empty-state';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { useSettingsData } from '../../hooks.js';
import { clearSubParams, rolePath, useRoles, useTitle } from '../data.js';
import {
  EMPTY_ACCESS,
  errorKey,
  isConflict,
  type DataScope,
  type GroupLevel,
  type RoleDetail,
  type RoleSummary,
} from '../model.js';
import {
  BulkDialog,
  CopyDialog,
  ReviewDialog,
  SectionDialog,
  type SectionTarget,
} from './dialogs.js';
import { Grid, type GridHandlers } from './grid.js';
import { ModulePanel } from './module-panel.js';
import {
  addFrom,
  applyPreset,
  changedModules,
  counts,
  cycleGroup,
  draftOf,
  mapModules,
  matrixOf,
  setAction,
  setColumn,
  setGroup,
  setScope,
  setScopes,
  filteredSections,
  type ColumnKey,
  type Draft,
  type MatrixModule,
  type Preset,
} from './modules.js';
import { Overview } from './overview.js';
import { KeepWhileHidden, LegendButton } from './parts.js';
import { RiskHint } from './risk-hint.js';
import { StarterHint } from './starter-hint.js';
import { unusedRiskGrants, type RoleUsageData } from './risk-suggestion.js';
import { RoleTable } from './role-table.js';
import { MatrixSaveBar } from './save-bar.js';
import type { PermissionLayout, RolePermissionsProps } from './types.js';
import { useHistory, useUndoKeys } from './use-history.js';
import { usePermissionLayout } from './use-layout.js';
import { useMatrixModel, useModuleDescription } from './use-model.js';

/**
 * Edits carried over a conflict (04-luu-loi): "Tải bản mới rồi áp lại" reads the role again, which remounts this tab
 * (it is keyed by the role's revision), so the changed modules wait here for the new tab to lay over the new version.
 * A carried set is forgotten after a minute.
 */
const REAPPLY = new Map<string, Draft>();
const REAPPLY_MS = 60_000;
/** The starter hint shows while there are at most this many roles (the built-in ones). */
const STARTER_ROLES = 3;

/**
 * The Quyền tab of a role (docs/design/roles-page-ui.md, mục 6): TabToolbar, Lưới or Tổng quan, the module's
 * DetailDrawer and, while editing, the SaveBar. Viewing and editing are the same screen: "Sửa quyền" makes the cells
 * clickable and keeps the layout, filters, search, scroll position and open module. The draft is saved in one request
 * with the revision it was loaded at.
 */
export function RolePermissions({
  catalog,
  adminItems,
  role,
  canEdit,
  params,
  safeGo,
  onLayoutChange,
  onDirty,
  registerDiscard,
  onSaved,
  onReload,
  onEditingChange,
  editFromHead = false,
  onCreateRole,
  roleCount,
  registerEditStart,
}: RolePermissionsProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const title = useTitle();
  const describe = useModuleDescription();
  const roleName = title(role.title, role.key);
  const model = useMatrixModel(catalog, adminItems);
  const incoming = useMemo(
    () => draftOf(model, role.matrix),
    [model, role.matrix],
  );
  // What the draft started from: the role as loaded, with its revision. A newer role from the server replaces it only
  // while nothing is pending, so an edit is never diffed against, or saved over, a version its author never saw.
  const [base, setBase] = useState(() => ({
    draft: incoming,
    revision: role.revision,
    matrix: role.matrix,
  }));
  const saved = base.draft;
  // Edits carried over a conflict: read, not removed, here (an initializer may run twice); the effect below removes them.
  const carried = useMemo(() => REAPPLY.get(role.key), [role.key]);
  useEffect(() => {
    REAPPLY.delete(role.key);
  }, [role.key]);
  const history = useHistory<Draft>(() =>
    carried ? { ...saved, ...carried } : saved,
  );
  const draft = history.value;
  const [editing, setEditing] = useState(
    () => canEdit && (params.get('edit') === '1' || carried !== undefined),
  );
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<unknown>();
  const [dialog, setDialog] = useState<'review' | 'copy' | 'bulk'>();
  const [sectionDialog, setSectionDialog] = useState<string>();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  // `edit=1` (a new role opens here in edit mode) is read once and dropped from the address.
  const editParam = params.get('edit');

  const changed = useMemo(
    () => changedModules(model, saved, draft),
    [model, saved, draft],
  );
  const dirty = changed.size > 0;

  // A newer role from the server (saved here, or reloaded) replaces the draft unless edits are pending; after a
  // conflict, "Tải lại" brings the new version and drops the edits the alert said were not saved. Adjusted while
  // rendering, so no frame shows the old draft against the new role.
  if (base.draft !== incoming && (!dirty || conflict)) {
    setBase({ draft: incoming, revision: role.revision, matrix: role.matrix });
    history.reset(incoming);
    setConflict(false);
  }

  useEffect(() => onDirty(dirty, saving), [dirty, saving, onDirty]);
  useEffect(() => () => onDirty(false, false), [onDirty]);
  useEffect(() => {
    registerDiscard(() => {
      history.reset(saved);
      setEditing(false);
    });
  }, [registerDiscard, history, saved]);
  useEffect(() => () => registerDiscard(undefined), [registerDiscard]);
  // The draft as last rendered, for handlers that report what they changed; they stay the same function across ticks
  // so the memoized rows do not re-render.
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  });
  useUndoKeys(editing, history);

  // Layout: Tổng quan the first time, then the last choice on this device; a phone shows Tổng quan only.
  const layout = usePermissionLayout();
  const shown: PermissionLayout = layout.shown;
  // The layouts shown at least once on this tab (see the content below).
  const [seen, setSeen] = useState<ReadonlySet<PermissionLayout>>(
    () => new Set([shown]),
  );
  if (!seen.has(shown)) setSeen(new Set([...seen, shown]));
  useEffect(() => onLayoutChange(shown), [shown, onLayoutChange]);

  // Filters live in the address (q, granted, risk); typing updates the list at once and the address shortly after.
  // At once, not through a deferred value: the grid only hides rows, which is cheaper than React's time slicing of a
  // deferred render on a slow CPU (a search at CPU x4 took 1.1 s deferred, 0.4 s at once on the production build).
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const queryParam = params.get('q') ?? '';
  useEffect(() => {
    if (query === queryParam) return;
    const timer = window.setTimeout(
      () => safeGo({ q: query || undefined }, true),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [query, queryParam, safeGo]);
  const savedCounts = useMemo(() => counts(model, saved), [model, saved]);
  // M5: what the role's holders did in the last 30 days, to point at a risk permission nobody uses. Only a viewer who may
  // edit the role sees it; a refusal or an error just means no hint.
  const usage = useSettingsData<{ data: RoleUsageData }>(
    `erp/settingsFigures/roleUsage?role=${encodeURIComponent(role.key)}`,
    { active: canEdit },
  );
  const unusedRisks = useMemo(
    () => unusedRiskGrants(model, saved, usage.data?.data),
    [model, saved, usage.data],
  );
  const grantedParam = params.get('granted');
  // Opens on "Đã cấp" when the role holds anything, otherwise on "Tất cả", so a new role shows its modules at "Chưa có"
  // instead of an empty page (components.md, owner's review rule 4). `granted=1` or `0` in the address overrides it.
  const granted =
    grantedParam === null ? savedCounts.any : grantedParam !== '0';
  const risk = params.get('risk') === '1';
  // `edit=1` is also how the head's "Sửa quyền" (04-vai-tro) reaches this tab once it is open: it starts editing here, and
  // the key is dropped from the address either way.
  // `edit=1` only drops from the address (a new role opens in edit mode through the initial state above). The page head's
  // "Sửa quyền" does not write it any more: it calls `startEditing` through `registerEditStart`, from a click.
  useEffect(() => {
    if (editParam) safeGo({ edit: undefined }, true);
  }, [editParam, safeGo]);
  useEffect(() => onEditingChange?.(editing), [editing, onEditingChange]);
  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);
  const filter = useMemo(
    () => ({ query, granted, risk }),
    [query, granted, risk],
  );
  // The grid gets every section (it hides what the filter drops); the rest only what the filter keeps.
  const allSections = useMemo(
    () => filteredSections(model, draft, filter),
    [model, draft, filter],
  );
  const sections = useMemo(
    () => allSections.filter((section) => section.visible.length),
    [allSections],
  );
  const draftCounts = useMemo(() => counts(model, draft), [model, draft]);

  const requestedModule = params.get('m') ?? undefined;
  const openModule = requestedModule
    ? model.byKey.get(requestedModule)
    : undefined;
  const open = useCallback(
    (key: string | undefined) => safeGo({ m: key }, true),
    [safeGo],
  );

  // ---- edits: each one is a step of Hoàn tác ----
  const apply = history.apply;
  const change = useCallback(
    (
      key: string,
      update: (module: MatrixModule, access: Draft[string]) => Draft[string],
    ) =>
      apply((old) => {
        const module = model.byKey.get(key);
        if (!module) return old;
        const access = old[key] ?? EMPTY_ACCESS;
        const next = update(module, access);
        return next === access ? old : { ...old, [key]: next };
      }),
    [apply, model],
  );
  const notify = useCallback(
    (text: string) => toaster.show({ type: 'info', title: text }),
    [toaster],
  );
  const sectionOf = useCallback(
    (key: string) => model.sections.find((section) => section.key === key),
    [model],
  );

  const handlers = useMemo<GridHandlers>(() => {
    // Reaches the rows on screen, so a filter narrows it.
    const setSectionPreset = (
      sectionKey: string,
      preset: Preset,
      modules: readonly MatrixModule[],
    ) => {
      apply(
        (old) =>
          mapModules(old, modules, (module, access) =>
            applyPreset(module, access, preset),
          ).draft,
      );
      notify(
        t('permissionMatrix.section.levelSet', {
          level: t(`permissionMatrix.presets.${preset}`),
          count: modules.length,
          section: sectionOf(sectionKey)?.title ?? '',
        }),
      );
    };
    return {
      onOpen: (key) => open(key),
      onToggle: (key, action) =>
        change(key, (module, access) =>
          setAction(module, access, action, !access.actions.includes(action)),
        ),
      onScope: (key, scope) =>
        change(key, (module, access) => setScope(module, access, scope)),
      onCycleGroup: (key, group) =>
        change(key, (_module, access) => cycleGroup(access, group)),
      onColumn: (modules, column, on) => {
        const result = setColumn(draftRef.current, modules, column, on);
        const count = result.changed;
        apply(() => result.draft);
        notify(
          t(
            on
              ? 'permissionMatrix.bulk.turnedOn'
              : 'permissionMatrix.bulk.turnedOff',
            { action: t(`permissionMatrix.columns.full.${column}`), count },
          ),
        );
      },
      onScopes: (modules, scope) => {
        const result = setScopes(draftRef.current, modules, scope);
        apply(() => result.draft);
        const scopeText = t(`docs.scopes.${scope.slice(4)}`);
        notify(
          result.skipped
            ? t('permissionMatrix.grid.scopeSkipped', {
                scope: scopeText,
                count: result.changed,
                skipped: result.skipped,
              })
            : t('permissionMatrix.grid.scopeSet', {
                scope: scopeText,
                count: result.changed,
              }),
        );
      },
      onSectionPreset: setSectionPreset,
      onSectionDialog: (key) => setSectionDialog(key),
      onCollapse: (key) =>
        setCollapsed((old) => {
          const next = new Set(old);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        }),
      onCollapseAll: () =>
        setCollapsed((old) =>
          old.size
            ? new Set()
            : new Set(model.sections.map((section) => section.key)),
        ),
    };
  }, [apply, change, model, notify, open, sectionOf, t, setSectionDialog]);

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const response = await api.request<{ data: RoleDetail }>({
        path: rolePath(role.key),
        method: 'PUT',
        json: {
          expectedRevision: base.revision ?? '',
          matrix: matrixOf(model, draft, base.matrix),
        },
      });
      toaster.show({
        type: 'success',
        title: t('permissionMatrix.edit.saved', { role: roleName }),
      });
      setDialog(undefined);
      setEditing(false);
      const next = draftOf(model, response.data.matrix);
      setBase({
        draft: next,
        revision: response.data.revision,
        matrix: response.data.matrix,
      });
      history.reset(next);
      onSaved(response.data);
    } catch (next) {
      if (isConflict(next)) setConflict(true);
      else setError(next);
    } finally {
      setSaving(false);
    }
  };

  /** Reads the role again and lays this session's changed modules over the new version. */
  const reapply = () => {
    const modules: Draft = Object.fromEntries(
      [...changed].map((key) => [key, draft[key] ?? EMPTY_ACCESS]),
    );
    REAPPLY.set(role.key, modules);
    // Forgotten after a minute, so a failed reload never applies itself to a later visit.
    window.setTimeout(() => REAPPLY.delete(role.key), REAPPLY_MS);
    onReload();
  };

  const discard = () => {
    const kept = draft;
    const count = changed.size;
    history.reset(saved);
    setEditing(false);
    setConflict(false);
    setError(undefined);
    if (!count) return;
    const id = `matrix-discard:${role.key}`;
    toaster.show({
      id,
      type: 'info',
      title: t('permissionMatrix.edit.discarded', { count }),
      action: {
        label: t('permissionMatrix.edit.undoDiscard'),
        onClick: () => {
          setEditing(true);
          history.apply(() => kept);
          toaster.close(id);
        },
      },
    });
  };

  const roles = useRoles();
  const copyFrom = async (source: RoleSummary) => {
    try {
      const response = await api.request<{ data: RoleDetail }>({
        path: rolePath(source.key),
      });
      const from = draftOf(model, response.data.matrix);
      history.apply((old) => addFrom(model, old, from).draft);
      setDialog(undefined);
      notify(
        t('permissionMatrix.copy.done', {
          role: title(source.title, source.key),
        }),
      );
    } catch (next) {
      toaster.show({
        type: 'error',
        title: t(errorKey(next) ?? 'permissionMatrix.copy.failed'),
      });
    }
  };

  const applySection = (input: {
    readonly target: SectionTarget;
    readonly actions: readonly ColumnKey[];
    readonly scope?: DataScope;
  }) => {
    const section = sectionDialog ? sectionOf(sectionDialog) : undefined;
    if (!section) return;
    const modules = section.modules.filter(
      (module) =>
        input.target === 'all' ||
        (input.target === 'documents'
          ? module.kind === 'document'
          : module.kind === 'catalog'),
    );
    // Nhân bản and Nhập last, so Tạo is on before them.
    const order = [...input.actions].sort(
      (a, b) =>
        Number(a === 'duplicate' || a === 'import') -
        Number(b === 'duplicate' || b === 'import'),
    );
    apply((old) => {
      let next = old;
      for (const column of order)
        next = setColumn(next, modules, column, true).draft;
      if (input.scope) next = setScopes(next, modules, input.scope).draft;
      return next;
    });
    setSectionDialog(undefined);
    notify(
      t('permissionMatrix.section.applied', {
        count: modules.length,
        section: section.title,
      }),
    );
  };

  const reviewItems = useMemo(
    () =>
      dialog === 'review'
        ? model.modules
            .filter((module) => changed.has(module.key))
            .map((module) => ({
              key: module.key,
              title: module.title,
              subtitle: sectionOf(module.section)?.title ?? '',
              module,
            }))
        : [],
    [dialog, model, changed, sectionOf],
  );
  const bulkModules = useMemo(
    () =>
      dialog === 'bulk' ? sections.flatMap((section) => section.visible) : [],
    [dialog, sections],
  );

  // Kept between renders, so the memoized grid and overview are not rendered again by a page render alone (the address
  // written after a search, a role list reload).
  const noMatch = useMemo(
    () => (
      <EmptyLine
        action={
          <Button
            variant='outline'
            size='sm'
            onClick={() => {
              setQuery('');
              safeGo({ q: undefined, granted: '0', risk: undefined }, true);
            }}
          >
            {t('permissionMatrix.filter.clear')}
          </Button>
        }
      >
        {t('permissionMatrix.filter.noMatch')}
      </EmptyLine>
    ),
    [safeGo, t],
  );
  const startEditing = () => {
    setEditing(true);
    setConflict(false);
    // Nothing granted yet: show every module, since there is nothing under "Đã cấp" to edit.
    if (!savedCounts.any && granted) safeGo({ granted: '0' }, true);
  };
  // The page head starts editing through this (a click there is the event); the latest `startEditing` is read from a ref.
  const startRef = useRef(startEditing);
  useLayoutEffect(() => {
    startRef.current = startEditing;
  });
  useEffect(() => {
    registerEditStart?.(canEdit ? () => startRef.current() : undefined);
    return () => registerEditStart?.(undefined);
  }, [registerEditStart, canEdit]);
  const editButton = (
    <Button
      size='sm'
      className='pointer-coarse:h-10'
      disabled={!canEdit}
      title={canEdit ? undefined : t('permissionMatrix.edit.notAllowed')}
      onClick={startEditing}
    >
      <Pencil aria-hidden />
      {t('permissionMatrix.edit.start')}
    </Button>
  );

  // Only "Đã cấp" chosen on purpose can be empty (a role with nothing opens on "Tất cả"): one block with the way out.
  // "Sửa quyền" stays in the toolbar only.
  const nothingYet =
    !editing && !savedCounts.any && granted && !requestedModule;

  let content: ReactElement;
  if (nothingYet) {
    content = (
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <EmptyState
          icon={ShieldCheck}
          tone='violet'
          title={t('permissionMatrix.empty.noPermissions')}
          description={t('permissionMatrix.empty.noPermissionsHint')}
          action={
            <Button
              variant='outline'
              className='pointer-coarse:h-10'
              onClick={() => safeGo({ granted: '0' }, true)}
            >
              {t('permissionMatrix.empty.showAll')}
            </Button>
          }
        />
      </div>
    );
  } else {
    const grid = (
      <div className='flex min-h-0 min-w-0 flex-1 flex-col'>
        <div
          className='min-h-0 flex-1 overflow-auto overscroll-contain'
          data-matrix-scroll='grid'
        >
          <Grid
            columns={model.columns}
            sections={allSections}
            draft={draft}
            changed={changed}
            editing={editing}
            collapsed={collapsed}
            selected={openModule?.key}
            total={model.modules.length}
            handlers={handlers}
            empty={noMatch}
          />
        </div>
      </div>
    );
    const overview = (
      <div
        className='min-h-0 min-w-0 flex-1 overflow-y-auto p-3 md:p-5'
        data-matrix-scroll='overview'
      >
        <div className='flex flex-col gap-3'>
          {/* Editing keeps the per-module cards (cells matter there); reading is the table "Module / Mức / Được làm /
              Phạm vi", one row per subsystem (04-vai-tro). */}
          {editing ? (
            sections.length ? (
              <Overview
                sections={sections}
                draft={draft}
                changed={changed}
                editing={editing}
                selected={openModule?.key}
                riskMode={risk}
                onOpen={handlers.onOpen}
                onSectionPreset={handlers.onSectionPreset}
                onSectionDialog={handlers.onSectionDialog}
              />
            ) : (
              noMatch
            )
          ) : (
            <RoleTable
              sections={sections}
              draft={draft}
              changed={changed}
              selected={openModule?.key}
              onOpen={handlers.onOpen}
              empty={noMatch}
            />
          )}
        </div>
      </div>
    );
    // Both layouts stay mounted where the switch exists, so switching shows a ready tree instead of building ~500
    // cells. One never shown yet is built in the background (a hidden Activity: no layout, its rendering waits until
    // the shown one is done). Once shown, the hidden one is put aside with `content-visibility: hidden` in the same
    // box: the browser keeps its style and layout, and showing it again only paints (display: none, which Activity
    // uses, made each switch recompute the style and layout of every cell). While hidden it skips every update
    // (KeepWhileHidden) and catches up once when shown. A phone shows Tổng quan only and never builds the grid.
    const pane = (name: PermissionLayout, body: ReactElement) => {
      const hidden = shown !== name;
      return (
        <Activity mode={seen.has(name) ? 'visible' : 'hidden'}>
          <div
            className={cn(
              'absolute inset-0 flex flex-col',
              hidden && 'pointer-events-none [content-visibility:hidden]',
            )}
            inert={hidden}
            aria-hidden={hidden || undefined}
          >
            <KeepWhileHidden hidden={hidden}>{body}</KeepWhileHidden>
          </div>
        </Activity>
      );
    };
    content = (
      <div className='flex min-h-0 min-w-0 flex-1 flex-col'>
        {layout.canSwitch ? (
          <div className='relative min-h-0 min-w-0 flex-1'>
            {pane('grid', grid)}
            {pane('overview', overview)}
          </div>
        ) : (
          overview
        )}
      </div>
    );
  }

  return (
    <div
      className='@container flex min-h-0 min-w-0 flex-1 flex-col'
      data-permission-layout={shown}
    >
      {!editing && canEdit ? (
        <RiskHint
          roleKey={role.key}
          roleName={roleName}
          risks={unusedRisks}
          holders={usage.data?.data.holders ?? 0}
          days={usage.data?.data.days ?? 30}
          onRemove={(risk) => {
            startEditing();
            change(risk.moduleKey, (module, access) =>
              setAction(module, access, risk.action, false),
            );
          }}
        />
      ) : null}
      {!editing &&
      !savedCounts.any &&
      onCreateRole &&
      (roleCount ?? 99) <= STARTER_ROLES ? (
        <StarterHint roleCount={roleCount ?? 0} onCreate={onCreateRole} />
      ) : null}
      <TabToolbar
        search={{
          value: query,
          onSearch: setQuery,
          label: t('permissionMatrix.filter.search'),
        }}
        end={
          // The layout switch stays last: entering edit mode only removes "Sửa quyền" to its left, nothing moves
          // (owner's review rule 5). Editing actions live in the SaveBar.
          <>
            {/* True of every role while the catalog has no types, so it is a line in the legend, never a band of
                its own above the SaveBar (owner's review rule 10). */}
            {/* The table's chips, risk marks and scope bars are read through the legend, as the grid's marks are (04-vai-tro: the ? button). */}
            <LegendButton
              note={
                model.noTypes ? t('permissionMatrix.empty.noTypes') : undefined
              }
            />
            {editing || editFromHead ? null : editButton}
            {layout.canSwitch ? (
              <SegmentedFilter<PermissionLayout>
                label={t('permissionMatrix.layout.label')}
                value={layout.chosen}
                options={[
                  { value: 'grid', label: t('permissionMatrix.layout.grid') },
                  {
                    value: 'overview',
                    label: t('permissionMatrix.layout.overview'),
                  },
                ]}
                onChange={layout.choose}
              />
            ) : null}
          </>
        }
      >
        <SegmentedFilter<'all' | 'granted'>
          label={t('permissionMatrix.filter.show')}
          value={granted ? 'granted' : 'all'}
          options={[
            {
              value: 'all',
              label: t('permissionMatrix.filter.all'),
              count: draftCounts.all,
            },
            {
              value: 'granted',
              label: t('permissionMatrix.filter.granted'),
              count: draftCounts.granted,
            },
          ]}
          onChange={(value) =>
            safeGo({ granted: value === 'granted' ? '1' : '0' }, true)
          }
        />
        <Button
          variant='outline'
          size='sm'
          aria-pressed={risk}
          title={t('permissionMatrix.filter.riskHint')}
          className={cn(
            'shrink-0 font-normal pointer-coarse:h-10',
            risk &&
              'border-tone-orange-border bg-tone-orange-surface text-tone-orange-foreground hover:bg-tone-orange-surface',
          )}
          onClick={() => safeGo({ risk: risk ? undefined : '1' }, true)}
        >
          <TriangleAlert aria-hidden className='text-(--status-warning)' />
          {t('permissionMatrix.filter.risk')}
          <span className='text-xs text-muted-foreground tabular-nums'>
            {draftCounts.risk}
          </span>
        </Button>
      </TabToolbar>

      {conflict ? (
        <Alert variant='destructive' className='mx-3 mt-3 w-auto md:mx-5'>
          <AlertTitle>{t('permissionMatrix.edit.conflict')}</AlertTitle>
          <AlertDescription className='flex flex-wrap items-center gap-2'>
            {changed.size
              ? t('permissionMatrix.edit.conflictKept', {
                  count: changed.size,
                })
              : t('permissionMatrix.edit.conflictDescription')}
            {changed.size ? (
              <Button size='sm' onClick={reapply}>
                {t('permissionMatrix.edit.reapply', { count: changed.size })}
              </Button>
            ) : null}
            <Button variant='outline' size='sm' onClick={onReload}>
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

      <div className='flex min-h-0 flex-1'>
        {content}
        <DetailDrawer
          open={Boolean(openModule)}
          title={openModule?.title ?? ''}
          description={
            openModule
              ? describe(openModule, sectionOf(openModule.section)?.title ?? '')
              : undefined
          }
          onClose={() => open(undefined)}
        >
          {openModule ? (
            <ModulePanel
              module={openModule}
              access={draft[openModule.key] ?? EMPTY_ACCESS}
              editing={editing}
              onToggle={(action) => handlers.onToggle(openModule.key, action)}
              onScope={(scope) => handlers.onScope(openModule.key, scope)}
              onGroup={(group, level: GroupLevel | 'hidden') =>
                change(openModule.key, (_module, access) =>
                  setGroup(access, group, level),
                )
              }
              usage={usage.data?.data}
              onRemoveUnused={(action) => {
                startEditing();
                change(openModule.key, (module, access) =>
                  setAction(module, access, action, false),
                );
              }}
              onPreset={(preset) =>
                change(openModule.key, (module, access) =>
                  applyPreset(module, access, preset),
                )
              }
              onByModule={
                dirty
                  ? undefined
                  : () =>
                      safeGo({
                        ...clearSubParams(),
                        tab: 'byModule',
                        module: openModule.key,
                      })
              }
            />
          ) : null}
        </DetailDrawer>
      </div>

      {editing ? (
        <MatrixSaveBar
          // The role is named in the header above; the bar says what is going on, so it fits one line at 1440.
          label={t('permissionMatrix.edit.editing')}
          count={
            dirty
              ? t('permissionMatrix.edit.changes', { count: changed.size })
              : undefined
          }
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          extra={
            <>
              {/* Ghost tools beside Hoàn tác and Làm lại, after a rule (owner's review rule 10). Below 54rem of tab
                  width (the role list beside it at 1024 and 1280) they show their icon only, named by aria-label and
                  title, so the bar keeps one line. The tab root is the @container. */}
              <span
                aria-hidden
                className='mx-1 h-5 w-px bg-border max-md:hidden'
              />
              {/* The two bulk tools are one menu (04-sua-nhanh): "Sao chép từ vai trò khác" and "Bật hoặc tắt cả một cột". */}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant='ghost'
                      size='sm'
                      className='pointer-coarse:h-10 max-md:hidden'
                      disabled={saving}
                    />
                  }
                >
                  <Zap aria-hidden />
                  <span className='@max-[54rem]:hidden'>
                    {t('permissionMatrix.edit.quick')}
                  </span>
                  <ChevronDown aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='start' side='top'>
                  <DropdownMenuItem onClick={() => setDialog('copy')}>
                    <Copy aria-hidden />
                    {t('permissionMatrix.edit.copy')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setDialog('bulk')}>
                    <ListChecks aria-hidden />
                    {t('permissionMatrix.edit.bulk')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
          onReview={() => setDialog('review')}
          onDiscard={discard}
          onSave={() => void save()}
          saving={saving}
          blocked={conflict}
        />
      ) : null}

      <ReviewDialog
        open={dialog === 'review'}
        onOpenChange={(next) => setDialog(next ? 'review' : undefined)}
        items={reviewItems}
        saved={saved}
        draft={draft}
        summary={t('permissionMatrix.review.summary', {
          count: changed.size,
          role: roleName,
        })}
        saveLabel={t('permissionMatrix.review.save', { count: changed.size })}
        saving={saving}
        onRevert={(key) => change(key, () => saved[key] ?? EMPTY_ACCESS)}
        onSave={() => void save()}
      />
      {dialog === 'copy' ? (
        <CopyDialog
          open
          onOpenChange={(next) => setDialog(next ? 'copy' : undefined)}
          roles={roles.data?.data}
          current={role.key}
          title={(item) => title(item.title, item.key)}
          onPick={copyFrom}
        />
      ) : null}
      <BulkDialog
        open={dialog === 'bulk'}
        onOpenChange={(next) => setDialog(next ? 'bulk' : undefined)}
        columns={model.columns.filter((column) =>
          bulkModules.some((module) =>
            module.actions.some((action) => action.column === column.key),
          ),
        )}
        count={bulkModules.length}
        onApply={(column, on) => {
          handlers.onColumn(bulkModules, column, on);
          setDialog(undefined);
        }}
      />
      <SectionDialog
        section={sectionDialog ? sectionOf(sectionDialog) : undefined}
        onOpenChange={(next) => !next && setSectionDialog(undefined)}
        onApply={applySection}
      />
    </div>
  );
}
