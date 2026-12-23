import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, PlusIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Outlet, useOutlet, useSearchParams } from 'react-router';

import {
  DetailHeader,
  DetailPane,
  DetailSkeleton,
  EmptyLine,
  ListDetail,
  ListSkeleton,
  TabBody,
  useListDetailWidth,
  useMediaQuery,
} from '#components/list-detail';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';

import { useSettingsData } from '../hooks.js';
import { OrgChart } from './chart/index.js';
import {
  buildTree,
  DETAIL_TABS,
  NO_FILTERS,
  openToDepth,
  ORG_SETTINGS,
  unitTone,
  upgradeParams,
  withChainOpen,
  type DetailTab,
  type OrgPersonRef,
  type OrgUnitRow,
  type TreeFilters,
} from './model.js';
import { NoUnitView } from './no-unit-view.js';
import type { OverviewGo } from './overview/index.js';
import { LOG_PARAMS } from './overview/model.js';
import { useUnitActions } from './unit-actions.js';
import { UnitDetail } from './unit-detail.js';
import type { OrganizationOutlet } from './unit-form.js';
import { UnitTreePane } from './unit-tree.js';
import { PersonSheet } from './user-units.js';

/** The keys a unit's tabs keep in the address; they belong to the unit and go when another is picked. */
// The tabs' own filters, cleared when another unit is selected: Thành viên, Đơn vị con, and Nhật ký (`LOG_PARAMS`).
const UNIT_KEYS = {
  mpos: null,
  msub: null,
  all: null,
  f: null,
  ...Object.fromEntries(LOG_PARAMS.map((key) => [key, null])),
} as Readonly<Record<string, null>>;

/**
 * System settings › Tổ chức, redone on the list-and-detail pattern (docs/design/organization-ui.md, session T-C1): the
 * unit tree on the left (dragged wider up to 440px, kept per browser), the selected unit on the right with its tabs,
 * the whole-tree chart in place of the unit (`v=chart`), and "Người chưa có đơn vị" (`v=nounit`) from the tree's foot.
 *
 * The address holds `u` (unit), `t` (tab, kept across units), `v` (chart | nounit), `q` (the tree's search, shared
 * with the chart), `hl` (the chart's highlight) and the tabs' own keys (`mpos`, `msub`, `all`, `f`, Nhật ký's `LOG_PARAMS`); an older link's
 * `unit`, `tab` and `view=chart` are rewritten on arrival. The tree's filters and which branches are open stay in the
 * page. A phone shows the tree and the unit as two screens; a tablet keeps the tree in a sheet from the unit header.
 * Adding and editing units are route dialogs over the page (`units/new`, `units/edit/:unitId`); a line of Nhật ký
 * opens the audit trail's "Chi tiết thao tác" drawer over it (`log/:eventId`).
 */
export default function OrganizationPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const width = useListDetailWidth();
  const phone = width === 'phone';
  // A finger cannot drag a tree row; ⋯ › Chuyển cấp trên… does the same everywhere (organization-ui.md, mục 5).
  const fine = useMediaQuery('(pointer: fine)');
  const canEdit = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  const request = useSettingsData<{ data: OrgUnitRow[] }>('org/units', true);
  const units = request.data?.data;
  const reloadUnits = request.reload;
  const reload = useCallback(() => reloadUnits(), [reloadUnits]);
  const tree = useMemo(() => buildTree(units ?? []), [units]);

  // An older link (`?unit=&tab=`, `view=chart`) lands on the current keys. Not under a child route: the old unit
  // address (`units/:unitId`) redirects with the keys upgraded itself, and rewriting here would race it.
  const child = useOutlet() !== null;
  useEffect(() => {
    if (child) return;
    const next = upgradeParams(params);
    if (next) setParams(next, { replace: true });
  }, [child, params, setParams]);

  const go = useCallback(
    (patch: Record<string, string | null>, replace = false) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          for (const [key, value] of Object.entries(patch))
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          return next;
        },
        { replace },
      ),
    [setParams],
  );
  const goReplace = useCallback(
    (patch: Record<string, string | null>) => go(patch, true),
    [go],
  );

  const view = params.get('v');
  const chart = view === 'chart';
  const noUnitView = view === 'nounit';
  const requested = params.get('u');
  const tab: DetailTab =
    DETAIL_TABS.find((item) => item === params.get('t')) ?? 'overview';
  const roots = tree.children.get('') ?? [];
  const firstRoot = roots.find((unit) => unit.active) ?? roots[0];
  // Wide and tablet open on the first top-level unit; a phone opens on the tree.
  const selectedId = requested ?? (phone ? null : (firstRoot?.id ?? null));
  const selected = selectedId ? tree.byId.get(selectedId) : undefined;
  const missing = Boolean(units && requested && !selected);
  const search = params.get('q') ?? '';

  // `?f=nohead` opens with the units without a head picked out, as the front page of System settings links here.
  const [filters, setFilters] = useState<TreeFilters>(() =>
    params.get('f') === 'nohead'
      ? { ...NO_FILTERS, noHead: true }
      : NO_FILTERS,
  );
  // Until the person opens or closes a branch, the first two levels are open with the chain down to the selected
  // unit, worked out while rendering so the tree never shows folded first.
  const [touched, setTouched] = useState<ReadonlySet<string> | null>(null);
  const initialOpen = useMemo(() => {
    const base = openToDepth(tree, 1);
    return selectedId && tree.byId.has(selectedId)
      ? withChainOpen(tree, base, selectedId)
      : base;
  }, [tree, selectedId]);
  const open = touched ?? initialOpen;
  // Adjusted while rendering when the selection changes (React's "adjusting state when a prop changes"): a unit
  // picked elsewhere (a result, the chart, Tổng quan, a path link) shows in the tree, and an archived one turns on
  // "show archived units" so it is not hidden.
  const [shownFor, setShownFor] = useState(selectedId);
  if (shownFor !== selectedId && units) {
    setShownFor(selectedId);
    if (touched && selectedId && tree.byId.has(selectedId)) {
      const next = withChainOpen(tree, touched, selectedId);
      if (next.size !== touched.size) setTouched(next);
    }
    if (selected && !selected.active && !filters.archived)
      setFilters({ ...filters, archived: true });
  }

  const [person, setPerson] = useState<OrgPersonRef | null>(null);
  // Names known on the page, for a person opened by id alone (Tổng quan hands only the id).
  const names = useMemo(() => {
    const known = new Map<string, string>();
    for (const unit of tree.byId.values()) {
      if (unit.head) known.set(unit.head.id, unit.head.name);
      for (const deputy of unit.deputies) known.set(deputy.id, deputy.name);
    }
    return known;
  }, [tree]);
  const openPerson = useCallback(
    (next: OrgPersonRef) =>
      setPerson({ ...next, name: next.name ?? names.get(next.id) }),
    [names],
  );

  const select = useCallback(
    (id: string | undefined) =>
      go({ u: id ?? null, v: chart ? 'chart' : null, ...UNIT_KEYS }),
    [go, chart],
  );
  const openChart = useCallback(
    (unitId?: string) => go({ v: 'chart', u: unitId ?? selectedId, hl: null }),
    [go, selectedId],
  );
  const actions = useUnitActions({
    tree,
    canUpdate: canEdit,
    reload,
    select,
    selected: selectedId ?? undefined,
    onChart: (unitId) => openChart(unitId),
  });

  const onGo = (next: OverviewGo) => {
    if ('noUnit' in next) go({ v: 'nounit' });
    else if ('chart' in next) go({ v: 'chart', hl: next.chart });
    else if ('open' in next) go({ ...UNIT_KEYS, t: next.open });
    else if (next.tab === 'children')
      go({ t: 'children', all: '1', f: next.filter });
    else
      go({
        t: 'members',
        mpos: next.position,
        msub: next.subtree ? '1' : null,
      });
  };

  const [chartList, setChartList] = useState(false);
  const outlet: OrganizationOutlet = {
    tree: units ? tree : undefined,
    reload,
    select: (id) => select(id),
  };

  const treePane = units ? (
    <UnitTreePane
      tree={tree}
      selectedId={noUnitView ? null : (selected?.id ?? null)}
      search={search}
      onSearch={(value) => goReplace({ q: value || null })}
      filters={filters}
      onFilters={setFilters}
      open={open}
      onOpen={setTouched}
      canEdit={canEdit}
      canDrag={canEdit && fine && !phone}
      onSelect={(id) => select(id)}
      onCreate={() => actions.create(selected?.id ?? null)}
      onChart={() => openChart()}
      onPerson={(hit) =>
        openPerson({
          id: hit.id,
          name: hit.name,
          email: hit.email,
          disabled: hit.disabled,
        })
      }
      onMove={(unitId, target, position) => {
        actions.move(unitId, target, position);
      }}
      noUnitSelected={noUnitView}
      onNoUnit={() => go({ v: 'nounit', u: null, ...UNIT_KEYS })}
    />
  ) : (
    <div className='p-3' aria-busy='true'>
      <ListSkeleton />
    </div>
  );

  let detail: ReactElement;
  if (request.error && !units)
    detail = (
      <DetailPane>
        <TabBody>
          <EmptyLine
            tone='error'
            action={
              <Button variant='outline' size='sm' onClick={reload}>
                {t('settings.retry')}
              </Button>
            }
          >
            {t('org.loadFailed')}
          </EmptyLine>
        </TabBody>
      </DetailPane>
    );
  else if (!units) detail = <DetailSkeleton />;
  else if (chart)
    detail = (
      <DetailPane label={t('org.chart.label')}>
        <OrgChart
          units={units}
          selectedId={selected?.id ?? null}
          params={params}
          go={goReplace}
          showArchived={filters.archived}
          listShown={chartList}
          onToggleList={() => setChartList((shown) => !shown)}
          onSelect={(id) => go({ u: id }, true)}
          onOpen={(unitId, next) =>
            go({
              v: null,
              hl: null,
              u: unitId,
              t: next === 'overview' ? null : next,
              ...UNIT_KEYS,
            })
          }
          onClose={() => go({ v: null, hl: null })}
        />
      </DetailPane>
    );
  else if (noUnitView)
    detail = (
      <NoUnitView
        tree={tree}
        canEdit={canEdit}
        onPerson={openPerson}
        onBack={phone ? () => go({ v: null }) : undefined}
        onChanged={reload}
      />
    );
  else if (selected)
    detail = (
      <UnitDetail
        key={selected.id}
        unit={selected}
        tree={tree}
        units={units}
        tab={tab}
        onTab={(next) => go({ t: next === 'overview' ? null : next }, true)}
        onSelect={(id) => select(id)}
        canEdit={canEdit}
        actions={actions}
        onChart={(unitId) => openChart(unitId)}
        onPerson={openPerson}
        onGo={onGo}
        params={params}
        go={goReplace}
        onBack={phone ? () => select(undefined) : undefined}
        reload={reload}
      />
    );
  else
    detail = (
      <DetailPane>
        <DetailHeader
          tile={<IconTile icon={Building2Icon} tone='teal' size={32} />}
          title={missing ? t('org.detail.missingTitle') : t('org.title')}
          switchLabel={t('org.head.switch')}
          back={
            phone && missing
              ? {
                  label: t('org.detail.backToTree'),
                  onClick: () => select(undefined),
                }
              : undefined
          }
        />
        <TabBody>
          <EmptyLine
            tone={missing ? 'error' : 'muted'}
            action={
              !missing && !units.length && canEdit ? (
                <Button size='sm' onClick={() => actions.create(null)}>
                  <PlusIcon />
                  {t('org.actions.add')}
                </Button>
              ) : undefined
            }
          >
            {missing
              ? t('org.notFound')
              : units.length
                ? t('org.pick')
                : canEdit
                  ? t('org.empty.description')
                  : t('org.empty.readOnly')}
          </EmptyLine>
        </TabBody>
      </DetailPane>
    );

  // A phone: the tree is a screen of its own until a unit (or the people in no unit, or the chart) is opened.
  const treeScreen = phone && !requested && !chart && !noUnitView;

  return (
    <>
      {treeScreen ? (
        <section
          aria-label={t('org.tree.label')}
          className='flex min-h-0 flex-1 flex-col'
        >
          {treePane}
        </section>
      ) : (
        <ListDetail
          list={treePane}
          listLabel={t('org.tree.label')}
          listHidden={chart && !chartList}
          resizableList={{
            storageKey: 'org.tree',
            // Wide enough for a unit name such as "Phòng Kinh doanh Đà Nẵng" on one line (docs/design/soat-phien-truoc-lam.md).
            initial: 336,
            label: t('org.tree.resize'),
          }}
        >
          {detail}
        </ListDetail>
      )}
      <PersonSheet
        person={person}
        toneOf={(unitId) => unitTone(tree, unitId)}
        onClose={() => setPerson(null)}
        onSelectUnit={(unitId) =>
          go({ u: unitId, v: null, hl: null, ...UNIT_KEYS })
        }
        onChanged={reload}
      />
      <div aria-live='polite' className='sr-only'>
        {actions.announcement}
      </div>
      {actions.dialog}
      <Outlet context={outlet} />
    </>
  );
}
