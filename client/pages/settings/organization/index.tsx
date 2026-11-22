import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ListIcon,
  Network,
  NetworkIcon,
  PlusIcon,
  WorkflowIcon,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Outlet, useNavigate, useSearchParams } from 'react-router';

import {
  DataTableConditionFilter,
  serializeConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useIsMobile } from '#hooks/use-mobile';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { searchWords } from '#lib/search-text';

import { useSettingsData, useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import {
  buildTree,
  DETAIL_TABS,
  orgFigures,
  ORG_SETTINGS,
  TOUCH_BUTTONS,
  visibleUnits,
  type OrgTree,
  type DetailTab,
  type OrgUnitRow,
} from './model.js';
import { useUnitActions } from './unit-actions.js';
import { NoUnitSelected, UnitDetail } from './unit-detail.js';
import type { OrganizationOutlet } from './unit-form.js';
import { UnitTable } from './unit-table.js';
import { UnitTree } from './unit-tree.js';
import { SINGLE_PANE_QUERY, useMediaQuery } from './use-media-query.js';

// The chart brings React Flow; it loads only when the chart is opened.
const OrgChart = lazy(() => import('./org-chart.js'));

const VIEWS = ['tree', 'chart', 'list'] as const;
type View = (typeof VIEWS)[number];

/** Branches folded when the page opens: everything below the first level, except the chain to the selected unit. */
function initialFolds(tree: OrgTree, selected?: string): Set<string> {
  const folds = new Set<string>();
  for (const unit of tree.byId.values())
    if (unit.parentId !== null && (tree.children.get(unit.id) ?? []).length)
      folds.add(unit.id);
  let up = selected ? tree.byId.get(selected)?.parentId : undefined;
  while (up) {
    folds.delete(up);
    up = tree.byId.get(up)?.parentId;
  }
  return folds;
}

/** What the unit presets of an older link stand for now (the owner dropped presets on 2026-11-22). */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  noHead: [{ field: 'hasHead', op: 'eq', value: false }],
  empty: [{ field: 'empty', op: 'eq', value: true }],
  archived: [{ field: 'state', op: 'in', value: ['archived'] }],
};

/**
 * System settings → Organisation, redone 2026-11-21 (storage/ui-workflow/redo-organization/design.md): one workspace
 * in three views: the tree beside the selected unit, the organisation chart, and the table for bulk work. The view,
 * the table's conditions, selected unit, its tab and "show archived" live in the address; adding and editing are route dialogs
 * (`units/new`, `units/:unitId/edit`) over the page.
 *
 * No figures over the views (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22): the three filter tiles
 * are fields of the table's "Filter" menu (state, "has a head", "empty"; presets were dropped the same day); from the
 * tree or the chart the same menu opens the table filtered, as the tiles did. A unit's head and state are on its row and its tree node.
 */
export default function OrganizationPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const isMobile = useIsMobile();
  // Below 1280px (phones and tablets in either orientation) the tree and the unit take turns in one pane; side by side
  // above it. Two panes in the ~1000px a landscape tablet leaves cut names and codes (responsive audit 2026-11-21).
  const singlePane = useMediaQuery(SINGLE_PANE_QUERY);
  // In one pane the picked unit replaces the tree below the view tabs; bring it into view, so a phone shows it at once
  // rather than the page header (UX review F26).
  const paneRef = useRef<HTMLElement>(null);
  // A finger cannot drag a tree row; the row menu's Move to, Move up and Move down do the same (owner rule 2026-11-21).
  const coarse = useMediaQuery('(pointer: coarse)');
  const canUpdate = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  // The Roles tab, to see and to change (organization.md): the Users permission "Gán vai trò", not the Roles one.
  const canAssignRoles = useUserPermission('assign-role');
  const request = useSettingsData<{ data: OrgUnitRow[] }>('org/units', true);
  const reloadUnits = request.reload;
  const reload = useCallback(() => reloadUnits(), [reloadUnits]);
  const units = request.data?.data;
  const tree = useMemo(() => buildTree(units ?? []), [units]);
  const figures = useMemo(() => orgFigures(tree), [tree]);
  const [search, setSearch] = useState('');
  const [folds, setFolds] = useState<ReadonlySet<string>>();
  // The unit whose drawer is open over the table (docs/design/drawer.md): its dialogs render inside the drawer.
  const [drawerUnit, setDrawerUnit] = useState<string>();
  const navigate = useNavigate();

  const requestedView =
    VIEWS.find((item) => item === params.get('view')) ?? 'tree';
  // A phone has no room for the chart; the address keeps asking for it, the page shows the tree (review).
  const view: View =
    requestedView === 'chart' && isMobile ? 'tree' : requestedView;
  const unitFields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'state',
        label: t('org.filters.state'),
        kind: 'string',
        options: [
          { value: 'active', label: t('org.filters.active') },
          { value: 'archived', label: t('org.filters.archived') },
        ],
        operators: ['in'],
      },
      { name: 'hasHead', label: t('org.filters.hasHead'), kind: 'boolean' },
      { name: 'empty', label: t('org.filters.empty'), kind: 'boolean' },
    ],
    [t],
  );
  const unitFilter = useTableFilterUrlState({
    fields: unitFields,
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  const showArchived = params.get('archived') === '1';
  const selectedId = params.get('unit') ?? undefined;
  const selected = selectedId ? tree.byId.get(selectedId) : undefined;
  const tab: DetailTab =
    DETAIL_TABS.find((item) => item === params.get('tab')) ?? 'overview';
  const searching = searchWords(search).length > 0;
  const visible = useMemo(
    () => visibleUnits(tree, search, showArchived, selectedId),
    [search, selectedId, showArchived, tree],
  );
  const collapsed =
    folds ?? (units ? initialFolds(tree, selectedId) : new Set<string>());

  const patch = useCallback(
    (changes: Record<string, string | undefined>, replace = false) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes))
            if (value === undefined) next.delete(key);
            else next.set(key, value);
          return next;
        },
        { replace },
      ),
    [setParams],
  );
  // Picking a unit adds a history entry, so the browser's back returns to the previous one, or to the tree on a phone.
  const select = useCallback(
    (id: string | undefined) => patch({ unit: id }),
    [patch],
  );
  const openUnit = (id: string) => {
    setFolds((current) => {
      const next = new Set(current ?? collapsed);
      let up = tree.byId.get(id)?.parentId;
      while (up) {
        next.delete(up);
        up = tree.byId.get(up)?.parentId;
      }
      return next;
    });
    patch({
      unit: id,
      view: view === 'list' ? undefined : (params.get('view') ?? undefined),
      filter: undefined,
    });
  };
  const actions = useUnitActions({
    tree,
    canUpdate,
    reload,
    select,
    selected: selectedId,
    drawerUnit,
  });
  // Application change (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module"): a row of the table opens the unit
  // in the right-hand drawer over the table, which stays as it was; the tree and the chart keep the unit beside them.
  const openDrawer = (id: string) =>
    void navigate({
      pathname: `units/${encodeURIComponent(id)}`,
      search: params.size ? `?${params.toString()}` : '',
    });
  const outlet: OrganizationOutlet = {
    tree: units ? tree : undefined,
    reload,
    select: openUnit,
    drawer: {
      actions,
      canUpdate,
      canAssignRoles,
      setOpen: setDrawerUnit,
      open: openDrawer,
    },
  };

  // From the tree or the chart a condition opens the table filtered by it, as the figure tiles did.
  const openFiltered = (conditions: readonly FilterCondition[]) =>
    patch({
      view: 'list',
      filter: serializeConditions(conditions) ?? undefined,
    });
  const fold = (id: string, open: boolean) =>
    setFolds((current) => {
      const next = new Set(current ?? collapsed);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  const expandAll = () => setFolds(new Set());
  const collapseAll = () =>
    setFolds(
      new Set(
        [...tree.byId.values()]
          .filter((unit) => (tree.children.get(unit.id) ?? []).length)
          .map((unit) => unit.id),
      ),
    );

  const createParent = selected?.effective ? selected.id : null;
  const header = (
    <PageHeader
      icon={Network}
      tone='teal'
      title={t('org.title')}
      description={t('org.description')}
      primaryAction={
        canUpdate && units
          ? {
              label: t('org.actions.add'),
              icon: PlusIcon,
              onClick: () => actions.create(createParent),
            }
          : undefined
      }
    />
  );

  const loaded = units !== undefined;
  useEffect(() => {
    if (singlePane && view === 'tree' && selectedId !== undefined && loaded)
      paneRef.current?.scrollIntoView?.({ block: 'start' });
  }, [singlePane, view, selectedId, loaded]);

  if (!units)
    return (
      <PageContainer className={TOUCH_BUTTONS}>
        {header}
        {request.error ? (
          <SettingsError error={request.error} retry={request.reload} />
        ) : (
          <Loading />
        )}
      </PageContainer>
    );

  if (!units.length)
    return (
      <PageContainer className={TOUCH_BUTTONS}>
        {header}
        <div className='rounded-xl border bg-card p-6'>
          <EmptyState
            icon={NetworkIcon}
            tone='teal'
            title={t('org.empty.title')}
            description={
              canUpdate ? t('org.empty.description') : t('org.empty.readOnly')
            }
          />
        </div>
        {actions.dialog}
        <Outlet context={outlet} />
      </PageContainer>
    );

  const detail = selected ? (
    <UnitDetail
      unit={selected}
      tree={tree}
      tab={tab}
      onTab={(next) =>
        patch({ tab: next === 'overview' ? undefined : next }, true)
      }
      onSelect={openUnit}
      onBack={singlePane ? () => select(undefined) : undefined}
      canUpdate={canUpdate}
      canAssignRoles={canAssignRoles}
      actions={actions}
      reload={reload}
    />
  ) : (
    <NoUnitSelected missing={selectedId !== undefined} />
  );

  const treeTools = (
    <div className='flex flex-col gap-2'>
      <Input
        type='search'
        value={search}
        placeholder={t('org.tree.search')}
        aria-label={t('org.tree.search')}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className='flex items-center gap-1'>
        <div className='flex min-w-0 flex-1 items-center gap-2'>
          <Switch
            id='org-show-archived'
            checked={showArchived}
            onCheckedChange={(checked) =>
              patch({ archived: checked ? '1' : undefined }, true)
            }
          />
          <Label htmlFor='org-show-archived' className='font-normal'>
            {t('org.tree.showArchived', { count: figures.archived })}
          </Label>
        </div>
        <ToolButton
          label={t('org.tree.expandAll')}
          icon={ChevronsUpDownIcon}
          onClick={expandAll}
          disabled={searching}
        />
        <ToolButton
          label={t('org.tree.collapseAll')}
          icon={ChevronsDownUpIcon}
          onClick={collapseAll}
          disabled={searching}
        />
      </div>
    </div>
  );
  const treePane = (
    <>
      {treeTools}
      {visible && !visible.size ? (
        <EmptyState
          variant='filtered'
          icon={NetworkIcon}
          tone='teal'
          description={t('org.tree.noMatch')}
          onClearFilters={() => setSearch('')}
        />
      ) : (
        <UnitTree
          tree={tree}
          visible={visible}
          selected={selectedId}
          search={search}
          collapsed={collapsed}
          onToggle={fold}
          onSelect={openUnit}
          canMove={canUpdate && !searching && !isMobile && !coarse}
          actions={actions}
          compact={isMobile}
        />
      )}
      {canUpdate && !isMobile && !coarse ? (
        <p className='text-xs text-muted-foreground'>
          {searching
            ? t('org.tree.dragOffWhileSearching')
            : t('org.tree.dragHint')}
        </p>
      ) : null}
    </>
  );

  return (
    <PageContainer className={TOUCH_BUTTONS}>
      {header}
      <SettingsError error={request.error} retry={request.reload} />
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Tabs
          value={view}
          onValueChange={(next) =>
            patch({
              view: next === 'tree' ? undefined : (next as string),
              filter:
                next === 'list'
                  ? (params.get('filter') ?? undefined)
                  : undefined,
            })
          }
        >
          <TabsList aria-label={t('org.views.label')}>
            <TabsTrigger value='tree'>
              <NetworkIcon />
              {t('org.views.tree')}
            </TabsTrigger>
            {!isMobile ? (
              <TabsTrigger value='chart'>
                <WorkflowIcon />
                {t('org.views.chart')}
              </TabsTrigger>
            ) : null}
            <TabsTrigger value='list'>
              <ListIcon />
              {t('org.views.list')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {view === 'list' ? null : (
          <DataTableConditionFilter
            conditions={{
              fields: unitFields,
              value: [],
              onChange: openFiltered,
            }}
          />
        )}
      </div>
      {view === 'list' ? (
        <UnitTable
          tree={tree}
          conditions={{
            fields: unitFields,
            value: unitFilter.conditions,
            onChange: unitFilter.setConditions,
          }}
          search={search}
          onSearch={setSearch}
          onClearFilters={() => {
            setSearch('');
            patch({ filter: undefined });
          }}
          onOpen={openDrawer}
          openTo={(id) => ({
            pathname: `units/${encodeURIComponent(id)}`,
            search: params.size ? `?${params.toString()}` : '',
          })}
          canUpdate={canUpdate}
          actions={actions}
        />
      ) : singlePane && view === 'tree' ? (
        // A phone or a tablet shows one pane: the tree, or the picked unit in its place (UX review F26). The unit keeps
        // the same named region as beside the tree.
        selectedId !== undefined ? (
          <section
            ref={paneRef}
            className='flex scroll-mt-16 flex-col gap-3 rounded-xl border bg-card p-3'
            aria-label={t('org.detail.label')}
          >
            {detail}
          </section>
        ) : (
          <div className='flex flex-col gap-3 rounded-xl border bg-card p-3'>
            {treePane}
          </div>
        )
      ) : view === 'chart' ? (
        <div className='grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]'>
          <Suspense fallback={<Loading />}>
            <OrgChart
              tree={tree}
              selected={selectedId}
              onSelect={openUnit}
              showArchived={showArchived}
            />
          </Suspense>
          <section
            className='min-w-0 rounded-xl border bg-card p-4'
            aria-label={t('org.detail.label')}
          >
            {detail}
          </section>
        </div>
      ) : (
        // One workspace frame split in two: the tree, a pane divider (a layout line, not a card border), the unit.
        <div
          data-slot='org-workspace'
          className='grid overflow-hidden rounded-xl border bg-card xl:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]'
        >
          <aside
            aria-label={t('org.tree.label')}
            className='flex min-w-0 flex-col gap-3 border-b p-3 md:border-r md:border-b-0'
          >
            {treePane}
          </aside>
          <section
            className='min-w-0 p-4 md:p-6'
            aria-label={t('org.detail.label')}
          >
            {detail}
          </section>
        </div>
      )}
      <div aria-live='polite' className='sr-only'>
        {actions.announcement}
      </div>
      {/* While a unit's drawer is open its confirmations stack on it, rendered inside it. */}
      {drawerUnit ? null : actions.dialog}
      <Outlet context={outlet} />
    </PageContainer>
  );
}

function ToolButton({
  label,
  icon: Icon,
  onClick,
  disabled,
}: {
  readonly label: string;
  readonly icon: typeof PlusIcon;
  readonly onClick: () => void;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        <Icon />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
