/**
 * A unit's Tổng quan (mocks `mau-to-chuc-5/tc-1` … `tc-6`): who heads it with "Đổi", the deputy, a strip of three
 * figures, the staff of the whole branch as a list and the teams below as another. Everything is read from the draft,
 * so a change waiting in the bar shows here before it is saved; the choices push operations like the rest of the screen.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRightIcon,
  CrownIcon,
  EllipsisIcon,
  GripVerticalIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  UsersIcon,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { TONE_CLASSES } from '#components/tone';

import { AddPeople } from './add.js';
import { fold, ordered, unitsUnder, type GridUnit } from './data.js';
import {
  branchPeople,
  iconOfUnit,
  isSubUnit,
  toneOfUnit,
  useBranchCount,
  useOrgScreen,
  useSeatWords,
} from './model.js';
import { personDrag } from './drag.js';
import { PersonTrigger } from './person.js';

/** One person chosen for a seat: those in the unit first, then people in no unit, then those of other units. */
function SeatPicker({
  unit,
  seat,
  trigger,
}: {
  readonly unit: GridUnit;
  readonly seat: 'head' | 'deputy';
  readonly trigger: ReactElement;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, push, unitTitle } = useOrgScreen();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const own = draft.units.get(unit.id)!;
  const needle = fold(search.trim());
  const unitOf = (userId: string) =>
    grid.units.find((other) => draft.units.get(other.id)?.members.has(userId));
  const match = (id: string) =>
    !needle || fold(users.get(id)?.name ?? '').includes(needle);
  const inside = ordered(own, users).filter(
    (id) => match(id) && (seat === 'deputy' ? own.head !== id : true),
  );
  const rest = [...users.values()]
    .filter(
      (user) => !user.disabled && !own.members.has(user.id) && match(user.id),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const free = rest.filter((user) => !unitOf(user.id)).slice(0, 30);
  const others = rest.filter((user) => unitOf(user.id)).slice(0, 30);
  const choose = (userId: string) => {
    const ops = [] as Parameters<typeof push>;
    if (!own.members.has(userId))
      ops.push({ kind: 'move', userId, from: null, to: unit.id });
    if (seat === 'deputy')
      // "Đổi" the deputy: the one chosen takes the place of those who stood there.
      for (const old of own.deputies)
        if (old !== userId)
          ops.push({
            kind: 'seat',
            userId: old,
            unitId: unit.id,
            seat: 'member',
          });
    ops.push({ kind: 'seat', userId, unitId: unit.id, seat });
    push(...ops);
    setOpen(false);
    setSearch('');
  };
  const line = (id: string, note: string, current: boolean) => (
    <button
      key={id}
      type='button'
      className={cn(
        'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-muted',
        current && 'bg-primary/10',
      )}
      onClick={() => choose(id)}
    >
      <PersonAvatar
        id={id}
        name={users.get(id)?.name}
        size={32}
        decorative
        className='size-7'
      />
      <span className='flex min-w-0 flex-col leading-tight'>
        <b className='truncate text-sm font-semibold'>
          {users.get(id)?.name ?? id}
        </b>
        {note ? (
          <span className='truncate text-[13px] text-muted-foreground'>
            {note}
          </span>
        ) : null}
      </span>
    </button>
  );
  const group = (title: string) => (
    <p className='px-2 pt-2 pb-0.5 text-[13px] font-semibold text-muted-foreground'>
      {title}
    </p>
  );
  const current = seat === 'head' ? own.head : null;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch('');
      }}
    >
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align='end'
        className='flex max-h-[min(28rem,var(--available-height))] w-[min(19rem,calc(100vw-1.5rem))] flex-col gap-1 p-2'
      >
        <label className='relative block'>
          <SearchIcon
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            autoFocus
            className='h-9 pl-9 pointer-coarse:h-11'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('orgGrid.overview.findPerson')}
            aria-label={t('orgGrid.overview.findPerson')}
          />
        </label>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {inside.length ? group(t('orgGrid.overview.inUnit')) : null}
          {inside.map((id) =>
            line(
              id,
              own.titles.get(id) ?? '',
              id === current || (seat === 'deputy' && own.deputies.has(id)),
            ),
          )}
          {free.length ? group(t('orgGrid.noUnitTitle')) : null}
          {free.map((user) => line(user.id, '', false))}
          {others.length ? group(t('orgGrid.overview.otherUnits')) : null}
          {others.map((user) =>
            line(user.id, unitTitle(unitOf(user.id)?.id ?? ''), false),
          )}
          {!inside.length && !free.length && !others.length ? (
            <p className='px-2 py-3 text-sm text-muted-foreground'>
              {t('orgGrid.nobody')}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function HeadCard({ unit }: { readonly unit: GridUnit }): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, ops } = useOrgScreen();
  const seatWords = useSeatWords();
  const own = draft.units.get(unit.id)!;
  const sub = isSubUnit(grid, unit.id);
  const head = own.head;
  const tone = toneOfUnit(grid.units, unit.id);
  const edit = grid.can.edit;
  const changed = ops.some(
    (op) => op.kind === 'seat' && op.unitId === unit.id && op.seat === 'head',
  );
  if (!head)
    return (
      <div className='flex min-h-[89px] items-center gap-3.5 rounded-xl border border-(--status-warning)/40 bg-(--status-warning-background) px-4 py-3'>
        <span className='grid size-[52px] shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-(--status-warning) bg-card text-(--status-warning)'>
          <PlusIcon aria-hidden className='size-5' />
        </span>
        <span className='flex min-w-0 flex-1 flex-col leading-snug'>
          <small className='text-[13px] text-muted-foreground'>
            {t('orgGrid.overview.head')}
          </small>
          <b className='text-[20px] font-semibold text-(--status-warning)'>
            {t('orgGrid.overview.noHead')}
          </b>
          <small className='text-[13px] text-muted-foreground'>
            {t('orgGrid.overview.noHeadHint')}
          </small>
        </span>
        {edit ? (
          <SeatPicker
            unit={unit}
            seat='head'
            trigger={
              <Button
                variant='outline'
                className='shrink-0 !border-primary !text-primary'
              >
                {t(sub ? 'orgGrid.pickSubHead' : 'orgGrid.pickHead')}
              </Button>
            }
          />
        ) : null}
      </div>
    );
  return (
    <div
      className={cn(
        'flex min-h-[89px] items-center gap-3.5 rounded-xl px-4 py-3',
        TONE_CLASSES[tone].soft,
        changed && '!bg-(--status-warning-background)',
      )}
    >
      <span className='relative shrink-0'>
        <PersonAvatar
          id={head}
          name={users.get(head)?.name}
          size={48}
          decorative
          className='size-[52px] [&>*]:!bg-card'
        />
        <span className='absolute -right-1 -bottom-0.5 grid size-[23px] place-items-center rounded-full border-2 border-card bg-amber-500 text-white'>
          <CrownIcon aria-hidden className='size-3.5' />
        </span>
      </span>
      <span className='flex min-w-0 flex-1 flex-col leading-snug text-foreground'>
        <small className='text-[13px] text-foreground/70'>
          {t('orgGrid.overview.head')}
        </small>
        <b className='truncate text-[20px] font-semibold'>
          {users.get(head)?.name ?? head}
        </b>
        <small className='truncate text-[13px] text-foreground/70'>
          {own.titles.get(head) || seatWords('head', sub)}
        </small>
      </span>
      {edit ? (
        <SeatPicker
          unit={unit}
          seat='head'
          trigger={
            <Button
              variant='outline'
              className='h-8 shrink-0 !border-card !bg-card !text-foreground pointer-coarse:h-11'
            >
              {t('orgGrid.overview.change')}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

function DeputyCard({ unit }: { readonly unit: GridUnit }): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const own = draft.units.get(unit.id)!;
  const deputies = [...own.deputies];
  const edit = grid.can.edit;
  return (
    <div className='flex min-h-[89px] items-center gap-3 rounded-xl border bg-card px-4 py-3'>
      {deputies.length ? (
        <PersonAvatar
          id={deputies[0]}
          name={users.get(deputies[0])?.name}
          size={40}
          decorative
          className='size-10'
        />
      ) : (
        <span className='grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-muted-foreground/60 text-muted-foreground'>
          <PlusIcon aria-hidden className='size-[18px]' />
        </span>
      )}
      <span className='flex min-w-0 flex-1 flex-col leading-snug'>
        <small className='text-[13px] text-muted-foreground'>
          {t('orgGrid.overview.deputy')}
        </small>
        <b
          className={cn(
            'truncate text-base font-semibold',
            !deputies.length && 'font-normal text-muted-foreground',
          )}
        >
          {deputies.length
            ? deputies.map((id) => users.get(id)?.name ?? id).join(', ')
            : t('orgGrid.overview.noDeputy')}
        </b>
      </span>
      {edit ? (
        <SeatPicker
          unit={unit}
          seat='deputy'
          trigger={
            <Button
              variant='outline'
              className='h-8 shrink-0 !border-border !text-foreground pointer-coarse:h-11'
            >
              {t(
                deputies.length
                  ? 'orgGrid.overview.change'
                  : 'orgGrid.overview.pick',
              )}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

function Strip({
  unit,
  onSelect,
}: {
  readonly unit: GridUnit;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, unitTitle } = useOrgScreen();
  const teams = unitsUnder(grid.units, unit.id);
  const all = useBranchCount(unit.id);
  const direct = draft.units.get(unit.id)?.members.size ?? 0;
  const parent =
    unit.parentId && grid.units.some((other) => other.id === unit.parentId)
      ? unit.parentId
      : null;
  const cell = (label: string, body: ReactNode, note?: string) => (
    <div className='flex min-w-0 flex-col px-4 py-2.5 [&+&]:border-l'>
      <small className='text-[13px] text-muted-foreground'>{label}</small>
      <b className='text-base font-semibold break-words'>{body}</b>
      {note ? (
        <span className='text-[13px] text-muted-foreground'>{note}</span>
      ) : null}
    </div>
  );
  return (
    <div className='grid shrink-0 grid-cols-3 rounded-xl border bg-muted/40'>
      {cell(
        t('orgGrid.within'),
        parent ? (
          <button
            type='button'
            className='max-w-full text-left break-words text-primary hover:underline'
            onClick={() => onSelect(parent)}
          >
            {unitTitle(parent)}
          </button>
        ) : (
          t('orgGrid.overview.rootUnit')
        ),
      )}
      {cell(
        t('orgGrid.overview.people'),
        all,
        teams.length
          ? t('orgGrid.overview.split', { own: direct, teams: all - direct })
          : undefined,
      )}
      {cell(
        t('orgGrid.overview.teams'),
        teams.length || t('orgGrid.overview.noTeams'),
      )}
    </div>
  );
}

function Staff({ unit }: { readonly unit: GridUnit }): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, ops, search, unitTitle } = useOrgScreen();
  const seatWords = useSeatWords();
  const needle = fold(search.trim());
  const own = draft.units.get(unit.id)!;
  const skip = new Set([own.head, ...own.deputies]);
  const list = branchPeople(grid.units, unit.id, (id) => {
    const found = draft.units.get(id);
    return found
      ? ordered(found, users).filter((userId) => !skip.has(userId))
      : [];
  });
  const edit = grid.can.edit;
  return (
    <section className='min-w-0'>
      <header className='mb-1.5 flex items-center gap-1.5'>
        <h3 className='text-[15px] font-semibold'>
          {t('orgGrid.overview.staff')}
        </h3>
        <em className='rounded-md bg-muted px-1.5 text-[13px] font-semibold text-muted-foreground not-italic'>
          {list.length}
        </em>
      </header>
      <div className='overflow-hidden rounded-xl border bg-card'>
        {list.length ? (
          <ul>
            {list.map(({ userId, unitId }) => {
              const from = draft.units.get(unitId)!;
              const user = users.get(userId);
              const teamHead = unitId !== unit.id && from.head === userId;
              const sub = isSubUnit(grid, unitId);
              const title =
                from.titles.get(userId) ||
                (from.deputies.has(userId) ? seatWords('deputy', sub) : '');
              const changed = ops.some(
                (op) =>
                  (op.kind === 'seat' || op.kind === 'title') &&
                  op.unitId === unitId &&
                  op.userId === userId,
              );
              const found = needle && fold(user?.name ?? '').includes(needle);
              return (
                <li
                  key={userId}
                  className={cn(
                    'grid min-h-[55px] grid-cols-[14px_32px_minmax(0,1fr)_minmax(0,0.7fr)_26px] items-center gap-2.5 border-t px-3 first:border-t-0 max-md:grid-cols-[32px_minmax(0,1fr)_26px] max-md:min-h-16',
                    found && 'bg-primary/10',
                    changed && 'bg-(--status-warning-background)',
                  )}
                  {...personDrag(userId, unitId, edit)}
                >
                  <GripVerticalIcon
                    aria-hidden
                    className={cn(
                      'size-3.5 text-muted-foreground/50 max-md:hidden',
                      !edit && 'invisible',
                    )}
                  />
                  <PersonAvatar
                    id={userId}
                    name={user?.name}
                    size={32}
                    decorative
                    className='size-8'
                  />
                  <PersonTrigger
                    userId={userId}
                    unitId={unitId}
                    className='flex min-w-0 flex-col rounded-md py-1 leading-snug pointer-coarse:min-h-11 pointer-coarse:justify-center'
                  >
                    <b className='flex min-w-0 items-center gap-1.5 text-[15px] font-semibold'>
                      <span className='break-words'>
                        {user?.name ?? userId}
                      </span>
                      {teamHead ? (
                        <CrownIcon
                          aria-label={seatWords('head', sub)}
                          className='size-3.5 shrink-0 text-amber-600'
                        />
                      ) : null}
                    </b>
                    <span className='text-[13px] break-words text-muted-foreground'>
                      {title}
                    </span>
                  </PersonTrigger>
                  <span className='text-[13px] break-words text-muted-foreground max-md:hidden'>
                    {unitId === unit.id ? '' : unitTitle(unitId)}
                  </span>
                  <PersonTrigger
                    userId={userId}
                    unitId={unitId}
                    className='grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-11'
                  >
                    <EllipsisIcon aria-hidden className='size-4' />
                    <span className='sr-only'>
                      {t('orgGrid.moreOf', { unit: user?.name ?? userId })}
                    </span>
                  </PersonTrigger>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className='px-3.5 py-3 text-sm text-muted-foreground'>
            {t('orgGrid.overview.noStaff')}
          </p>
        )}
        {edit ? (
          <AddPeople
            unitId={unit.id}
            className='w-full rounded-none border-t px-3.5'
          />
        ) : null}
      </div>
    </section>
  );
}

function Teams({
  unit,
  onSelect,
  onAddTeam,
}: {
  readonly unit: GridUnit;
  readonly onSelect: (unitId: string) => void;
  readonly onAddTeam: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const teams = unitsUnder(grid.units, unit.id);
  if (!teams.length) return null;
  return (
    <section className='min-w-0'>
      <header className='mb-1.5 flex items-center gap-1.5'>
        <h3 className='text-[15px] font-semibold'>
          {t('orgGrid.overview.teams')}
        </h3>
        <em className='rounded-md bg-muted px-1.5 text-[13px] font-semibold text-muted-foreground not-italic'>
          {teams.length}
        </em>
      </header>
      <div className='overflow-hidden rounded-xl border bg-card'>
        <ul>
          {teams.map((team) => (
            <TeamLine
              key={team.id}
              team={team}
              head={draft.units.get(team.id)?.head ?? null}
              headName={
                draft.units.get(team.id)?.head
                  ? users.get(draft.units.get(team.id)!.head!)?.name
                  : undefined
              }
              onSelect={onSelect}
            />
          ))}
        </ul>
        {grid.can.edit ? (
          <button
            type='button'
            className='flex min-h-10 w-full items-center gap-2 border-t px-3.5 text-sm font-semibold text-primary hover:bg-primary/5 pointer-coarse:min-h-11'
            onClick={onAddTeam}
          >
            <PlusIcon aria-hidden className='size-4' />
            {t('orgGrid.addSub')}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function TeamLine({
  team,
  head,
  headName,
  onSelect,
}: {
  readonly team: GridUnit;
  readonly head: string | null;
  readonly headName: string | undefined;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid } = useOrgScreen();
  const count = useBranchCount(team.id);
  return (
    <li className='border-t first:border-t-0'>
      <button
        type='button'
        className='flex min-h-[55px] w-full items-center gap-2.5 px-3 text-left hover:bg-muted/50 max-md:min-h-16'
        onClick={() => onSelect(team.id)}
      >
        <IconTile
          icon={iconOfUnit(grid.units, team.id)}
          tone={toneOfUnit(grid.units, team.id)}
          size={32}
        />
        <span className='flex min-w-0 flex-1 flex-col leading-snug'>
          <b className='truncate text-[15px] font-semibold'>{team.title}</b>
          <span className='truncate text-[13px] text-muted-foreground'>
            {head ? (
              headName
            ) : (
              <span className='inline-flex items-center gap-1 font-semibold text-(--status-warning)'>
                <TriangleAlertIcon aria-hidden className='size-3.5' />
                {t('orgGrid.tree.noHead')}
              </span>
            )}
          </span>
        </span>
        <span className='flex items-center gap-1 text-sm text-muted-foreground tabular-nums'>
          <UsersIcon aria-hidden className='size-3.5' />
          {count}
        </span>
        <ChevronRightIcon
          aria-hidden
          className='size-4 shrink-0 text-muted-foreground/60'
        />
      </button>
    </li>
  );
}

/** The body of the Tổng quan tab. */
export function UnitOverviewBody({
  unit,
  onSelect,
  onAddTeam,
}: {
  readonly unit: GridUnit;
  readonly onSelect: (unitId: string) => void;
  readonly onAddTeam: () => void;
}): ReactElement {
  const hasTeams = unitsUnder(useOrgScreen().grid.units, unit.id).length > 0;
  return (
    <div className='@container flex flex-col gap-3'>
      <div className='grid gap-2.5 @2xl:grid-cols-[minmax(0,1fr)_280px]'>
        <HeadCard unit={unit} />
        <DeputyCard unit={unit} />
      </div>
      <Strip unit={unit} onSelect={onSelect} />
      <div
        className={cn(
          'grid items-start gap-2.5',
          hasTeams && '@2xl:grid-cols-[minmax(0,1fr)_280px]',
        )}
      >
        <Staff unit={unit} />
        <Teams unit={unit} onSelect={onSelect} onAddTeam={onAddTeam} />
      </div>
    </div>
  );
}
