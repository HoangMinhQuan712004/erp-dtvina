/**
 * System settings › Tổ chức as cards (storage/ui-workflow/qt-bo-o/de-bai-ba-man.md, mocks `mo-tc-*`). What the cards
 * do not carry (a unit's log and overview, archived units) stays on the unit screen, reached from ⋯ of a card.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  GripVerticalIcon,
  ListIcon,
  NetworkIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  XIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { DiscardScope } from '#components/discard-guard';
import { IconTile } from '#components/icon-tile';
import {
  EmptyLine,
  ListSkeleton,
  SaveBar,
  useMediaQuery,
} from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { useSettingsData } from '../../hooks.js';
import { buildTree, type OrgUnitRow } from '../model.js';
import { useUnitActions } from '../unit-actions.js';
import type { OrganizationOutlet } from '../unit-form.js';
import { UnitMenu } from '../unit-menu.js';
import { AddPeople, NewUnitCard } from './add.js';
import { Board } from './cards.js';
import {
  addOp,
  companyTop,
  draftWith,
  fold,
  isUnder,
  ordered,
  savePayload,
  unitsUnder,
  type Grid,
  type GridUnit,
  type Op,
} from './data.js';
import { Diagram } from './diagram.js';
import {
  isSubUnit,
  OrgScreenContext,
  toneOfUnit,
  unitIcon,
  useOrgScreen,
  useSeatWords,
  type OrgScreen,
} from './model.js';
import { PersonTrigger } from './person.js';
import { Pick } from './pick.js';
import { useUnitOptions } from './unit-options.js';

/** The people in no unit: dragged into a card, or clicked. */
function Tray(): ReactElement | null {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  // A phone shows four and folds the rest, so the departments stay near the top.
  const phone = useMediaQuery('(max-width: 767px)');
  const [all, setAll] = useState(false);
  const inUnits = new Set(
    [...draft.units.values()].flatMap((unit) => [...unit.members]),
  );
  const free = [...users.values()]
    .filter((user) => !user.disabled && !inUnits.has(user.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  if (!free.length) return null;
  const shown = phone && !all ? free.slice(0, 4) : free;
  return (
    <section
      aria-label={t('orgGrid.noUnitTitle')}
      className='flex flex-wrap items-center gap-2.5 rounded-xl border border-(--status-warning)/40 bg-(--status-warning-background) px-4 py-2'
    >
      <b className='text-sm text-(--status-warning)'>
        {t('orgGrid.noUnitTitle')}
      </b>
      {shown.map((user) => (
        <PersonTrigger
          key={user.id}
          userId={user.id}
          unitId={null}
          draggable={grid.can.edit}
          className='flex min-h-9 items-center gap-2 rounded-lg border bg-card pr-3 pl-1.5 text-sm font-semibold pointer-coarse:min-h-11'
        >
          <PersonAvatar
            id={user.id}
            name={user.name}
            size={32}
            decorative
            className='size-6.5'
          />
          {user.name}
          <GripVerticalIcon
            aria-hidden
            className='size-4 text-muted-foreground/50 max-md:hidden'
          />
        </PersonTrigger>
      ))}
      {shown.length < free.length ? (
        <Button variant='link' onClick={() => setAll(true)}>
          {t('orgGrid.trayMore', { count: free.length - shown.length })}
        </Button>
      ) : null}
      <span className='ml-auto text-sm text-(--status-warning) max-lg:hidden'>
        {t('orgGrid.trayHint')}
      </span>
    </section>
  );
}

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
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState<{ parentId: string | null }>();
  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [error, setError] = useState<string>();
  const phone = useMediaQuery('(max-width: 767px)');
  const diagram = params.get('d') === '1' && !phone;

  const select = useCallback(
    (id: string | undefined) => {
      if (id) setParams({ u: id });
    },
    [setParams],
  );
  const short = useFeatureOff('fullEntry');
  const actionsOf = useUnitActions({
    tree,
    canUpdate: Boolean(data?.can.edit),
    reload,
    select,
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
      // Cards, rows and the chart follow "Trực thuộc" as changed here, before it is saved.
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
      setError(t(status === 409 ? 'orgGrid.conflict' : 'cellEdit.failed'));
      // Someone else saved: read theirs; the changes made here stay in the bar.
      if (status === 409) reload();
    } finally {
      setSaving(false);
    }
  };

  const menu = (unit: GridUnit) => {
    const row = tree.byId.get(unit.id);
    if (!row) return [];
    const actions = actionsOf.menuFor(row, {
      open: () => setParams({ u: unit.id }),
    });
    // The short edition has no tree screen to open. Adding a team and "Trực thuộc" work on the cards: the new card
    // opens in place, and the move waits in the bar like every other change.
    return [
      ...actions
        .filter((action) => !(short && action.key === 'open'))
        .map((action) =>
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
        ),
      {
        key: 'log',
        label: t('orgGrid.log'),
        onClick: () => setParams({ u: unit.id, t: 'log' }),
      },
    ];
  };
  const archived = [...tree.byId.values()].filter((row) => !row.active);

  const { units: shown } = screen.grid;
  const needle = fold(search.trim());
  const matches = (unit: GridUnit): boolean =>
    !needle ||
    fold(unit.title).includes(needle) ||
    [...(draft.units.get(unit.id)?.members ?? [])].some((id) =>
      fold(screen.users.get(id)?.name ?? '').includes(needle),
    ) ||
    unitsUnder(shown, unit.id).some(matches);
  const top = unitsUnder(shown, null).filter(matches);
  const phoneUnit = phone
    ? shown.find((unit) => unit.id === params.get('p'))
    : undefined;

  const outlet: OrganizationOutlet = {
    tree: units.data ? tree : undefined,
    reload,
    select: (id) => select(id),
  };
  const toCard = (unitId: string) => {
    setParams({});
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-unit="${CSS.escape(unitId)}"]`)
        ?.scrollIntoView({ block: 'center' }),
    );
  };
  const newCard = adding ? (
    <NewUnitCard
      key={adding.parentId ?? ''}
      parentId={adding.parentId}
      onClose={() => setAdding(undefined)}
      onMade={reload}
    />
  ) : null;
  const view = (on: boolean) =>
    cn(
      'flex min-h-8 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-muted-foreground pointer-coarse:min-h-11',
      on && 'bg-card text-foreground shadow-sm',
    );

  return (
    <OrgScreenContext.Provider value={screen}>
      <div
        className='flex min-h-full flex-col gap-3.5 p-3 md:p-5'
        data-testid='org-grid'
      >
        {phoneUnit ? (
          <PhoneUnit
            unit={phoneUnit}
            menu={menu(phoneUnit)}
            onBack={() => setParams({})}
            onSave={() => void save()}
          />
        ) : (
          <>
            <header className='flex flex-wrap items-center gap-2.5 print:hidden'>
              <h1 className='text-xl font-bold'>{t('org.title')}</h1>
              <span className='text-sm text-muted-foreground max-lg:hidden'>
                {t('orgGrid.figures', {
                  units: data.units.length,
                  people: data.users.filter((user) => !user.disabled).length,
                })}
              </span>
              <span className='ml-auto' />
              <label className='relative block w-56 max-lg:w-40 max-md:order-last max-md:w-full'>
                <SearchIcon
                  aria-hidden
                  className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
                />
                <Input
                  className='h-9 pl-9 pointer-coarse:h-11'
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('orgGrid.search')}
                  aria-label={t('orgGrid.search')}
                />
              </label>
              <span className='flex rounded-lg bg-border/60 p-1 max-md:hidden'>
                <button
                  type='button'
                  aria-pressed={!diagram}
                  className={view(!diagram)}
                  onClick={() => setParams({})}
                >
                  <ListIcon aria-hidden className='size-4' />
                  {t('orgGrid.cards')}
                </button>
                <button
                  type='button'
                  aria-pressed={diagram}
                  className={view(diagram)}
                  onClick={() => setParams({ d: '1' })}
                >
                  <NetworkIcon aria-hidden className='size-4' />
                  {t('orgGrid.chart')}
                </button>
              </span>
              {diagram ? (
                <Button
                  variant='outline'
                  className='!border-border !text-foreground'
                  onClick={() => window.print()}
                >
                  <PrinterIcon aria-hidden />
                  {t('orgGrid.print')}
                </Button>
              ) : null}
              {data.can.edit ? (
                <Button
                  className='h-9 pointer-coarse:min-h-11'
                  aria-label={t('orgGrid.add')}
                  onClick={() => {
                    setParams({});
                    setAdding({ parentId: null });
                  }}
                >
                  <PlusIcon aria-hidden />
                  <span className='max-md:hidden'>{t('orgGrid.add')}</span>
                </Button>
              ) : null}
            </header>
            {phone ? null : (
              <div className='empty:hidden print:hidden'>
                <Tray />
              </div>
            )}
            {phone ? (
              <PhoneList
                top={top}
                first={newCard}
                onOpen={(id) => setParams({ p: id })}
              />
            ) : diagram ? (
              <>
                {data.can.edit ? <Gather /> : null}
                <Diagram onPick={toCard} />
              </>
            ) : (
              <Board
                units={top}
                actions={menu}
                onAddUnder={(parentId) => setAdding({ parentId })}
                first={newCard}
              />
            )}
            {archived.length && !phone && !diagram ? (
              <section
                aria-label={t('org.status.archived')}
                className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground print:hidden'
              >
                <span>{t('org.status.archived')}</span>
                {archived.map((row) => (
                  <span
                    key={row.id}
                    className='flex items-center gap-1 rounded-lg border bg-card pl-3'
                  >
                    {row.title}
                    <UnitMenu
                      label={t('orgGrid.moreOf', { unit: row.title })}
                      actions={actionsOf.menuFor(row)}
                    />
                  </span>
                ))}
              </section>
            ) : null}
            {!top.length ? (
              <p className='text-sm text-muted-foreground'>
                {t('orgGrid.none')}
              </p>
            ) : null}
          </>
        )}
        <DiscardScope containerRef={null} dirty={held.length > 0} />
        {held.length ? (
          <div className='sticky bottom-0 z-20 -mx-3 mt-auto md:-mx-5 print:hidden'>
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
        {moving ? (
          <WithinDialog unitId={moving} onClose={() => setMoving(undefined)} />
        ) : null}
        <span className='sr-only' aria-live='polite'>
          {actionsOf.announcement}
        </span>
        <Outlet context={outlet} />
      </div>
    </OrgScreenContext.Provider>
  );
}

/** With several units at the top of the chart: put them all under one of them, waiting in the bar. */
function Gather(): ReactElement | null {
  const { t } = useTranslation();
  const { grid, push } = useOrgScreen();
  const unitOptions = useUnitOptions();
  const roots = unitsUnder(grid.units, null);
  if (roots.length < 2) return null;
  return (
    <div className='flex flex-wrap items-center gap-2 self-center text-sm print:hidden'>
      <span className='text-muted-foreground'>{t('orgGrid.gather')}</span>
      <Pick
        label={t('orgGrid.gather')}
        value={null}
        placeholder={t('orgGrid.pickUnit')}
        className='w-56'
        options={unitOptions(roots)}
        onPick={(parentId) =>
          push(
            ...roots
              .filter((unit) => unit.id !== parentId)
              .map((unit) => ({
                kind: 'parent' as const,
                unitId: unit.id,
                parentId,
              })),
          )
        }
      />
    </div>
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
  const choices = grid.units.filter(
    (unit) => !isUnder(draft, unit.id, unitId),
  );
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

/** The phone's list of units (mock `mo-tc-9`, first screen). */
function PhoneList({
  top,
  first,
  onOpen,
}: {
  readonly top: readonly GridUnit[];
  readonly first: ReactElement | null;
  readonly onOpen: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const rows = (list: readonly GridUnit[], depth: number): ReactElement[] =>
    list.flatMap((unit) => {
      const own = draft.units.get(unit.id)!;
      const sub = isSubUnit(grid, unit.id);
      return [
        <li key={unit.id} style={{ marginLeft: `${depth * 1.5}rem` }}>
          <button
            type='button'
            className='flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-card px-3 text-left'
            onClick={() => onOpen(unit.id)}
          >
            {sub ? null : (
              <IconTile
                icon={unitIcon(unit.title)}
                tone={toneOfUnit(grid.units, unit.id)}
                size={40}
              />
            )}
            <span className='min-w-0 flex-1'>
              <b className='block truncate'>{unit.title}</b>
              <span
                className={cn(
                  'block truncate text-sm text-muted-foreground',
                  !own.head && 'font-semibold text-(--status-warning)',
                )}
              >
                {own.head
                  ? users.get(own.head)?.name
                  : t(sub ? 'orgGrid.noSubHead' : 'orgGrid.noHead')}
              </span>
            </span>
            <span className='flex -space-x-1.5'>
              {ordered(own, users)
                .filter((id) => id !== own.head)
                .slice(0, 3)
                .map((id) => (
                  <PersonAvatar
                    key={id}
                    id={id}
                    name={users.get(id)?.name}
                    size={32}
                    decorative
                    className='size-7'
                  />
                ))}
            </span>
            <span className='min-w-4 text-right text-sm text-muted-foreground'>
              {own.members.size}
            </span>
          </button>
        </li>,
        ...rows(unitsUnder(grid.units, unit.id), depth + 1),
      ];
    });
  return (
    <>
      <Tray />
      <ul className='grid gap-2.5'>
        {first ? <li>{first}</li> : null}
        {rows(top, 0)}
      </ul>
    </>
  );
}

/** The phone's screen of one unit (mock `mo-tc-9`, second and third screens). */
function PhoneUnit({
  unit,
  menu,
  onBack,
  onSave,
}: {
  readonly unit: GridUnit;
  readonly menu: Parameters<typeof UnitMenu>[0]['actions'];
  readonly onBack: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, roleTitle } = useOrgScreen();
  const seatWords = useSeatWords();
  const own = draft.units.get(unit.id)!;
  const sub = isSubUnit(grid, unit.id);
  const roles = [...own.roles].map(roleTitle).join(', ');
  return (
    <div className='flex flex-1 flex-col gap-3'>
      <header className='flex items-center gap-2.5'>
        <Button
          variant='ghost'
          size='icon'
          className='size-11'
          aria-label={t('orgGrid.back')}
          onClick={onBack}
        >
          <ArrowLeftIcon aria-hidden />
        </Button>
        <IconTile
          icon={unitIcon(unit.title)}
          tone={toneOfUnit(grid.units, unit.id)}
          size={32}
        />
        <h1 className='min-w-0 flex-1 truncate text-base font-bold'>
          {unit.title}
        </h1>
        <UnitMenu
          label={t('orgGrid.moreOf', { unit: unit.title })}
          actions={menu}
        />
      </header>
      {own.members.size ? (
        <ul className='divide-y rounded-2xl border bg-card px-3.5'>
          {ordered(own, users).map((id) => (
            <li key={id}>
              <PersonTrigger
                userId={id}
                unitId={unit.id}
                onSave={onSave}
                className='flex min-h-16 w-full items-center gap-3'
              >
                <PersonAvatar
                  id={id}
                  name={users.get(id)?.name}
                  size={40}
                  decorative
                />
                <b className='min-w-0 flex-1 truncate text-sm'>
                  {users.get(id)?.name ?? id}
                </b>
                <span className='shrink-0 text-sm text-muted-foreground'>
                  {own.titles.get(id) ||
                    (own.head === id
                      ? seatWords('head', sub)
                      : own.deputies.has(id)
                        ? seatWords('deputy', sub)
                        : '')}
                </span>
                <ChevronRightIcon
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground/50'
                />
              </PersonTrigger>
            </li>
          ))}
        </ul>
      ) : null}
      <div className='flex min-h-16 items-center gap-3 rounded-2xl border bg-card px-3.5'>
        <span className='text-sm text-muted-foreground'>
          {t('orgGrid.unitRole')}
        </span>
        <b className='ml-auto text-right text-sm'>
          {roles || t('orgGrid.noRole')}
        </b>
      </div>
      {grid.can.edit ? (
        <AddPeople
          unitId={unit.id}
          className='mt-auto h-12 w-full justify-center rounded-xl border bg-card'
        >
          <PlusIcon aria-hidden className='size-4' />
          {t('orgGrid.addPersonTo', { unit: unit.title })}
        </AddPeople>
      ) : null}
    </div>
  );
}
