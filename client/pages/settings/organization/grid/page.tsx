/**
 * System settings › Tổ chức (mocks `storage/ui-workflow/qt-bo-o/mau-to-chuc-5`): the units as a tree on the left, the
 * unit chosen on the right (Tổng quan, Nhân sự; Nhật ký from ⋯), "Danh sách / Sơ đồ" in the head. One screen: the
 * address keys of the older screens (`u`, `unit`, `p`, `v`, `d`, `view`, `q`, `f`, `t`, `tab`) still open the right
 * unit and tab. What a person drags or picks waits in the bar under the page and is written by Lưu.
 */
import { orgErrorKey } from '../model.js';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  EllipsisIcon,
  ListIcon,
  NetworkIcon,
  PlusIcon,
  XIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { DiscardScope } from '#components/discard-guard';
import {
  EmptyLine,
  ListSkeleton,
  SaveBar,
  useMediaQuery,
} from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { useListData } from '#hooks/use-list-data';

import { useSettingsData } from '../../hooks.js';
import {
  buildTree,
  unitTone,
  type OrgPersonRef,
  type OrgUnitRow,
} from '../model.js';
import { LOG_PARAMS } from '../overview/model.js';
import { useUnitActions } from '../unit-actions.js';
import { UnitMenu } from '../unit-menu.js';
import type { OrganizationOutlet } from '../unit-form.js';
import { PersonSheet } from '../user-units.js';
import { NewUnitCard } from './add.js';
import {
  addOp,
  companyTop,
  draftWith,
  isUnder,
  savePayload,
  unitsUnder,
  type Grid,
  type GridUnit,
  type Op,
} from './data.js';
import { UnitPane, type UnitTab } from './detail.js';
import { Diagram } from './diagram.js';
import {
  isSubUnit,
  OrgScreenContext,
  useOrgScreen,
  useSeatWords,
  type OrgScreen,
} from './model.js';
import { NoUnitPane } from './no-unit.js';
import { Pick } from './pick.js';
import { OrgTreePane } from './tree.js';
import { useUnitOptions } from './unit-options.js';

/** The keys a unit's tabs keep in the address; they belong to the unit and go when another is picked. */
const UNIT_KEYS = {
  mpos: null,
  msub: null,
  all: null,
  f: null,
  hl: null,
  ...Object.fromEntries(LOG_PARAMS.map((key) => [key, null])),
} as Readonly<Record<string, null>>;

/** One line of the bar for each change, each with its own way out. */
function Changes({
  onDrop,
}: {
  readonly onDrop: (op: Op) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, ops, roleTitle, unitTitle } = useOrgScreen();
  const seatWords = useSeatWords();
  const name = (id: string) => users.get(id)?.name ?? id;
  const words = (op: Op): [string, string] => {
    if (op.kind === 'move') {
      if (!op.to)
        return [
          name(op.userId),
          t('orgGrid.change.out', { unit: unitTitle(op.from!) }),
        ];
      const roles = [...(draft.units.get(op.to)?.roles ?? [])]
        .map(roleTitle)
        .join(', ');
      const base = t(`orgGrid.change.${op.from ? 'move' : 'join'}`, {
        unit: unitTitle(op.to),
      });
      return [
        name(op.userId),
        roles ? t('orgGrid.change.role', { base, role: roles }) : base,
      ];
    }
    if (op.kind === 'parent')
      return [
        unitTitle(op.unitId),
        op.parentId
          ? t('orgGrid.change.under', { unit: unitTitle(op.parentId) })
          : t('orgGrid.change.alone'),
      ];
    if (op.kind === 'seat')
      return [
        name(op.userId),
        `${seatWords(op.seat, isSubUnit(grid, op.unitId)).toLocaleLowerCase()} ${unitTitle(op.unitId)}`,
      ];
    if (op.kind === 'title')
      return [
        name(op.userId),
        op.title
          ? t('orgGrid.change.title', { title: op.title })
          : t('orgGrid.change.noTitle'),
      ];
    const role = roleTitle(op.role);
    return [
      op.kind === 'userRole' ? name(op.userId) : unitTitle(op.unitId),
      t(`orgGrid.change.${op.on ? 'give' : 'take'}`, { role }),
    ];
  };
  return (
    <ul className='flex max-h-28 min-w-0 flex-wrap gap-2 overflow-y-auto'>
      {ops.map((op) => {
        const [who, what] = words(op);
        return (
          <li
            key={JSON.stringify(op)}
            className='flex min-h-9 items-center gap-2 rounded-lg bg-muted pl-3 text-sm'
          >
            <b>{who}</b>
            <span className='text-muted-foreground'>{what}</span>
            <button
              type='button'
              aria-label={t('orgGrid.dropChange', { change: `${who} ${what}` })}
              className='grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground pointer-coarse:size-11'
              onClick={() => onDrop(op)}
            >
              <XIcon aria-hidden className='size-3.5' />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export default function OrganizationGridPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [params, setParams] = useSearchParams();
  const grid = useListData<{ data: Grid }>('org/grid', {
    keepPreviousData: true,
  });
  // The unit menu and the edit dialog read the tree the way the unit screen does.
  const units = useSettingsData<{ data: OrgUnitRow[] }>('org/units', true);
  const data = grid.data?.data;
  const tree = useMemo(
    () => buildTree(units.data?.data ?? []),
    [units.data?.data],
  );
  const reloadGrid = grid.reload;
  const reloadUnits = units.reload;
  const reload = useCallback(() => {
    reloadGrid();
    reloadUnits();
  }, [reloadGrid, reloadUnits]);
  const [held, setHeld] = useState<readonly Op[]>([]);
  const [adding, setAdding] = useState<{ parentId: string | null }>();
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [gathering, setGathering] = useState(false);
  const [error, setError] = useState<string>();
  const [person, setPerson] = useState<OrgPersonRef | null>(null);
  const phone = useMediaQuery('(max-width: 767px)');
  // Under 1024px the tree and the unit are two screens, as on a phone.
  const narrow = useMediaQuery('(max-width: 1023px)');

  // The address: an older link's keys land on the current ones when read.
  const search = params.get('q') ?? '';
  const view = params.get('v') ?? params.get('view');
  const diagram = params.get('d') === '1' || view === 'chart';
  const noUnitView = view === 'nounit';
  const requested = params.get('u') ?? params.get('unit') ?? params.get('p');
  const requestedTab = params.get('t') ?? params.get('tab');
  const tab: UnitTab = requestedTab === 'members' ? 'members' : 'overview';
  const logOpen = requestedTab === 'log';

  const go = useCallback(
    (patch: Record<string, string | null>, replace = false) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          for (const key of ['unit', 'tab', 'view', 'p'])
            if (key in patch || patch.u !== undefined) next.delete(key);
          for (const [key, value] of Object.entries(patch))
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          return next;
        },
        { replace },
      ),
    [setParams],
  );
  const select = useCallback(
    (id: string | undefined) =>
      go({
        u: id ?? null,
        v: null,
        d: null,
        // The tab is kept from unit to unit, except the log: that is opened on purpose.
        t: requestedTab === 'log' ? null : requestedTab,
        ...UNIT_KEYS,
      }),
    [go, requestedTab],
  );
  const actionsOf = useUnitActions({
    tree,
    canUpdate: Boolean(data?.can.edit),
    reload,
    select,
    selected: requested ?? undefined,
    onChart: (unitId) => go({ d: '1', u: unitId, v: null }),
  });

  // An operation someone else's save already made changes nothing and is left out of the request.
  const draft = useMemo(
    () => (data ? draftWith(data, held) : undefined),
    [data, held],
  );
  const screen = useMemo<OrgScreen | undefined>(() => {
    if (!data || !draft) return undefined;
    const roles = new Map(data.roles.map((role) => [role.key, role.title]));
    const titles = new Map(data.units.map((unit) => [unit.id, unit.title]));
    return {
      // The tree, the lists and the chart follow "Trực thuộc" as changed here, before it is saved.
      grid: {
        ...data,
        units: data.units.map((unit) => ({
          ...unit,
          parentId: draft.units.get(unit.id)!.parent,
        })),
      },
      draft,
      users: new Map(data.users.map((user) => [user.id, user])),
      ops: held,
      push: (...next) => {
        setError(undefined);
        setHeld((old) =>
          next.reduce<Op[]>((list, op) => addOp(data, list, op), [...old]),
        );
      },
      roleTitle: (key) => {
        const title = roles.get(key);
        if (!title) return key;
        return typeof title === 'string'
          ? title
          : t(title.key, title.ns ? { ns: title.ns } : {});
      },
      unitTitle: (id) => titles.get(id) ?? id,
      search,
    };
  }, [data, draft, held, search, t]);

  if (!data || !draft || !screen)
    return grid.error ? (
      <EmptyLine
        tone='error'
        action={
          <Button variant='outline' size='sm' onClick={grid.reload}>
            {t('orgGrid.retry')}
          </Button>
        }
      >
        {t('orgGrid.failed')}
      </EmptyLine>
    ) : (
      <ListSkeleton />
    );

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      await api.request({
        path: 'org/grid',
        method: 'PUT',
        json: savePayload(data, draft),
      });
      setHeld([]);
      reload();
      toaster.show({ type: 'success', title: t('orgGrid.saved') });
    } catch (refused) {
      const status = (refused as { status?: number }).status;
      const reason = orgErrorKey(refused);
      setError(
        t(reason ?? (status === 409 ? 'orgGrid.conflict' : 'cellEdit.failed')),
      );
      // Someone else saved: read theirs; the changes made here stay in the bar.
      if (status === 409) reload();
    } finally {
      setSaving(false);
    }
  };

  const { units: shown } = screen.grid;
  const menu = (unit: GridUnit) => {
    const row = tree.byId.get(unit.id);
    if (!row) return [];
    const actions = actionsOf.menuFor(row);
    // Adding a team and "Trực thuộc" work on the screen: the new unit opens in place, and the move waits in the bar
    // like every other change.
    return actions.map((action) =>
      action.key === 'child'
        ? {
            ...action,
            label: t(
              companyTop(shown)?.id === unit.id
                ? 'orgGrid.add'
                : 'orgGrid.addSub',
            ),
            onClick: action.disabled
              ? undefined
              : () => setAdding({ parentId: unit.id }),
          }
        : action.key === 'moveTo' && !action.disabled
          ? {
              key: 'within',
              label: t('orgGrid.within'),
              onClick: () => setMoving(unit.id),
            }
          : action,
    );
  };
  const archived = [...tree.byId.values()].filter((row) => !row.active);

  // Wide: the first unit of the tree is chosen when none is asked for; `?f=nohead` (the front page of System
  // settings) opens on the first unit without a head.
  const roots = unitsUnder(shown, null);
  const walk = (unit: GridUnit): GridUnit[] => [
    unit,
    ...unitsUnder(shown, unit.id).flatMap(walk),
  ];
  const inOrder = roots.flatMap(walk);
  const firstUnit =
    (params.get('f') === 'nohead'
      ? inOrder.find((unit) => !draft.units.get(unit.id)?.head)
      : undefined) ?? inOrder[0];
  const selectedId =
    requested ??
    (narrow || noUnitView || diagram ? null : (firstUnit?.id ?? null));
  const selected = selectedId
    ? shown.find((unit) => unit.id === selectedId)
    : undefined;
  const selectedRow = selectedId ? tree.byId.get(selectedId) : undefined;
  const missing = Boolean(
    selectedId && !selected && units.data && !selectedRow,
  );

  const outlet: OrganizationOutlet = {
    tree: units.data ? tree : undefined,
    reload,
    select: (id) => select(id),
  };
  const view2 = (on: boolean) =>
    cn(
      'flex min-h-7 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-muted-foreground pointer-coarse:min-h-11',
      on && 'bg-card text-foreground shadow-sm',
    );
  const addButton = data.can.edit ? (
    <Button
      className='h-9 pointer-coarse:min-h-11 max-md:size-11 max-md:p-0'
      aria-label={t('orgGrid.add')}
      onClick={() => setAdding({ parentId: null })}
    >
      <PlusIcon aria-hidden />
      <span className='max-md:hidden'>{t('orgGrid.add')}</span>
    </Button>
  ) : null;

  const treePane = (
    <OrgTreePane
      selectedId={selectedId}
      noUnitSelected={noUnitView}
      onSelect={(id) => select(id)}
      onNoUnit={() => go({ v: 'nounit', u: null, d: null, ...UNIT_KEYS })}
      search={search}
      onSearch={(value) => go({ q: value || null }, true)}
      tree={tree}
      archived={archived}
      canMove={data.can.edit && !phone}
      onMove={(unitId, target, position) =>
        actionsOf.move(unitId, target, position)
      }
      phone={narrow}
    />
  );
  const noUnitPane = (
    <NoUnitPane onBack={narrow ? () => go({ v: null }) : undefined} />
  );
  const unitPane =
    missing || (selectedId && !selected && !selectedRow && units.data) ? (
      <div className='flex flex-1 items-start rounded-[14px] border bg-card p-4'>
        <EmptyLine tone='error'>{t('org.notFound')}</EmptyLine>
      </div>
    ) : selectedId && (selected || selectedRow?.active === false) ? (
      <UnitPane
        key={selectedId}
        unit={selected}
        row={selectedRow}
        menu={
          selected
            ? menu(selected)
            : selectedRow
              ? actionsOf.menuFor(selectedRow)
              : []
        }
        canEdit={data.can.edit}
        tab={tab}
        onTab={(next) => go({ t: next === 'overview' ? null : next }, true)}
        logOpen={logOpen}
        onLog={(open) =>
          go(
            { t: open ? 'log' : null, ...(open ? {} : { ...UNIT_KEYS }) },
            true,
          )
        }
        params={params}
        go={(patch) => go(patch, true)}
        onSelect={(id) => select(id)}
        onPerson={(next) => setPerson(next)}
        onChanged={reload}
        onEdit={() => selected && actionsOf.edit(selected.id)}
        onRestore={() => selectedRow && void actionsOf.restore([selectedRow])}
        onAddTeam={() => selected && setAdding({ parentId: selected.id })}
        onBack={narrow ? () => select(undefined) : undefined}
        busy={actionsOf.busy}
      />
    ) : selectedId ? (
      <ListSkeleton />
    ) : (
      <div className='flex flex-1 items-start rounded-[14px] border bg-card p-4'>
        <EmptyLine>{t('org.pick')}</EmptyLine>
      </div>
    );

  // A narrow screen shows the list, or one unit, or the people in no unit: never two of them.
  const oneUnit = narrow && (selectedId !== null || noUnitView) && !diagram;
  const switcher = (
    <span
      role='group'
      aria-label={t('orgGrid.diagram.switchLabel')}
      className='flex rounded-lg bg-border/60 p-0.5 max-md:w-full'
    >
      <button
        type='button'
        aria-pressed={!diagram}
        className={cn(
          view2(!diagram),
          'max-md:min-h-11 max-md:flex-1 max-md:justify-center',
        )}
        onClick={() => go({ d: null, v: null })}
      >
        <ListIcon aria-hidden className='size-4' />
        {t('orgGrid.list')}
      </button>
      <button
        type='button'
        aria-pressed={diagram}
        className={cn(
          view2(diagram),
          'max-md:min-h-11 max-md:flex-1 max-md:justify-center',
        )}
        onClick={() => go({ d: '1', v: null })}
      >
        <NetworkIcon aria-hidden className='size-4' />
        {t('orgGrid.chart')}
      </button>
    </span>
  );
  const head = (
    <header className='flex shrink-0 flex-wrap items-center gap-2.5 print:hidden max-md:flex-nowrap'>
      <h1 className='text-[20px] font-semibold'>{t('org.title')}</h1>
      <span className='min-w-0 flex-1 truncate text-sm text-muted-foreground max-md:leading-tight max-md:whitespace-normal md:flex-none'>
        {t('orgGrid.figures', {
          units: data.units.length,
          people: data.users.filter((user) => !user.disabled).length,
        })}
      </span>
      <span className='ml-auto max-md:hidden' />
      <span className='max-md:hidden'>{switcher}</span>
      {diagram ? (
        <UnitMenu
          label={t('orgGrid.diagram.more')}
          actions={[
            {
              key: 'print',
              label: t('orgGrid.print'),
              onClick: () => window.print(),
            },
            ...(data.can.edit && unitsUnder(data.units, null).length > 1
              ? [
                  {
                    key: 'gather',
                    label: t('orgGrid.diagram.gatherItem'),
                    onClick: () => setGathering(true),
                  },
                ]
              : []),
          ]}
          icon={<EllipsisIcon />}
          variant='outline'
          className='size-9 !border-border !text-foreground pointer-coarse:size-11'
        />
      ) : null}
      {addButton}
    </header>
  );

  return (
    <OrgScreenContext.Provider value={screen}>
      <div
        className='laptop-zoom flex h-full min-h-0 flex-col'
        data-testid='org-grid'
      >
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-3.5 px-[18px] pt-4 pb-4',
            oneUnit && 'gap-0 p-0',
          )}
        >
          {oneUnit ? null : head}
          {phone && !oneUnit ? switcher : null}
          {diagram ? (
            <Diagram
              onPick={(unitId) =>
                go({ d: null, v: null, u: unitId, ...UNIT_KEYS })
              }
              onNoUnit={() =>
                go({ v: 'nounit', u: null, d: null, ...UNIT_KEYS })
              }
            />
          ) : narrow ? (
            oneUnit ? (
              noUnitView ? (
                noUnitPane
              ) : (
                unitPane
              )
            ) : (
              <div className='flex min-h-0 flex-1 flex-col'>{treePane}</div>
            )
          ) : (
            <div className='grid min-h-0 flex-1 grid-cols-[393px_minmax(0,1fr)] gap-3.5'>
              {treePane}
              {noUnitView ? noUnitPane : unitPane}
            </div>
          )}
        </div>
        <DiscardScope containerRef={null} dirty={held.length > 0} />
        {held.length ? (
          <div className='shrink-0 print:hidden'>
            <SaveBar
              title={t('cellEdit.changes', { count: held.length })}
              start={
                <Changes
                  onDrop={(op) => {
                    setError(undefined);
                    setHeld((old) => old.filter((other) => other !== op));
                  }}
                />
              }
              status={
                error ? (
                  <span role='alert' className='text-destructive'>
                    {error}
                  </span>
                ) : undefined
              }
              end={
                <>
                  <Button
                    variant='outline'
                    className='!border-border !text-foreground'
                    disabled={saving}
                    onClick={() => {
                      setError(undefined);
                      setHeld([]);
                    }}
                  >
                    {t('cellEdit.discard')}
                  </Button>
                  <PendingButton busy={saving} onClick={() => void save()}>
                    {t('cellEdit.save')}
                  </PendingButton>
                </>
              }
            />
          </div>
        ) : null}
        {actionsOf.dialog}
        {adding ? (
          <Dialog open onOpenChange={(open) => !open && setAdding(undefined)}>
            <DialogContent className='sm:max-w-md'>
              <DialogHeader>
                <DialogTitle>
                  {t(
                    adding.parentId && adding.parentId !== companyTop(shown)?.id
                      ? 'orgGrid.addSub'
                      : 'orgGrid.add',
                  )}
                </DialogTitle>
              </DialogHeader>
              <NewUnitCard
                key={adding.parentId ?? ''}
                parentId={adding.parentId}
                onClose={() => setAdding(undefined)}
                onMade={(id) => {
                  reload();
                  if (id) select(id);
                }}
              />
            </DialogContent>
          </Dialog>
        ) : null}
        {gathering ? (
          <GatherDialog onClose={() => setGathering(false)} />
        ) : null}
        {moving ? (
          <WithinDialog unitId={moving} onClose={() => setMoving(undefined)} />
        ) : null}
        <PersonSheet
          person={person}
          toneOf={(unitId) => unitTone(tree, unitId)}
          onClose={() => setPerson(null)}
          onSelectUnit={(unitId) => select(unitId)}
          onChanged={reload}
        />
        <span className='sr-only' aria-live='polite'>
          {actionsOf.announcement}
        </span>
        <Outlet context={outlet} />
      </div>
    </OrgScreenContext.Provider>
  );
}

/** With several units at the top of the chart: put them all under one of them, waiting in the bar. */
function GatherDialog({
  onClose,
}: {
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, push } = useOrgScreen();
  const unitOptions = useUnitOptions();
  const roots = unitsUnder(grid.units, null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('orgGrid.gather')}</DialogTitle>
        </DialogHeader>
        <Pick
          label={t('orgGrid.gather')}
          value={null}
          placeholder={t('orgGrid.pickUnit')}
          options={unitOptions(roots)}
          onPick={(parentId) => {
            push(
              ...roots
                .filter((unit) => unit.id !== parentId)
                .map((unit) => ({
                  kind: 'parent' as const,
                  unitId: unit.id,
                  parentId,
                })),
            );
            onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** "Trực thuộc": the units it may sit under, not itself nor anything below it. */
function WithinDialog({
  unitId,
  onClose,
}: {
  readonly unitId: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, push, unitTitle } = useOrgScreen();
  const now = draft.units.get(unitId)?.parent ?? null;
  const unitOptions = useUnitOptions();
  const choices = grid.units.filter((unit) => !isUnder(draft, unit.id, unitId));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>
            {t('orgGrid.withinOf', { unit: unitTitle(unitId) })}
          </DialogTitle>
        </DialogHeader>
        <Pick
          label={t('orgGrid.within')}
          value={now ?? ''}
          options={[
            { value: '', label: t('orgGrid.ownUnit') },
            ...unitOptions(choices),
          ]}
          onPick={(id) => {
            push({ kind: 'parent', unitId, parentId: id || null });
            onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
