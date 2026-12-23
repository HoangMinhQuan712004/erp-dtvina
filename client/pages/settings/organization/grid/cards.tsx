/**
 * One card per unit (mocks `mo-tc-1`, `3`, `4`): the head stands out, everyone is listed, sub-units sit inside their
 * unit's card, and a person is dragged from card to card.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { CheckList, EditCell } from '#components/cell-edit/index';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import type { RowAction } from '#components/row-actions';
import { TONE_CLASSES } from '#components/tone';

import { UnitMenu } from '../unit-menu.js';

import { AddPeople } from './add.js';
import {
  companyTop,
  fold,
  ordered,
  unitsUnder,
  type GridUnit,
} from './data.js';
import {
  isSubUnit,
  toneOfUnit,
  unitIcon,
  useOrgScreen,
  useSeatWords,
} from './model.js';
import { DRAG_TYPE, PersonTrigger } from './person.js';

export interface UnitActionsOf {
  (unit: GridUnit): RowAction[];
}

/** Everyone in a unit and under it. */
function useCount(unit: GridUnit): number {
  const { grid, draft } = useOrgScreen();
  const all = new Set<string>();
  const walk = (id: string) => {
    for (const userId of draft.units.get(id)?.members ?? []) all.add(userId);
    for (const child of unitsUnder(grid.units, id)) walk(child.id);
  };
  walk(unit.id);
  return all.size;
}

function useDrop(unitId: string) {
  const { push, grid } = useOrgScreen();
  const [over, setOver] = useState(false);
  if (!grid.can.edit) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (event: React.DragEvent) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      },
      onDragLeave: (event: React.DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      },
      onDrop: (event: React.DragEvent) => {
        const data = event.dataTransfer.getData(DRAG_TYPE);
        if (!data) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        const { userId, from } = JSON.parse(data) as {
          userId: string;
          from: string | null;
        };
        if (from !== unitId)
          push({ kind: 'move', userId, from, to: unitId });
      },
    },
  };
}

/** "3 người, vai trò Thủ kho": the roles part opens the roles the unit gives its people. */
function UnitLine({
  unit,
  count,
  withRoles,
}: {
  readonly unit: GridUnit;
  readonly count: number;
  readonly withRoles: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, push, roleTitle, ops } = useOrgScreen();
  const roles = draft.units.get(unit.id)?.roles ?? new Set<string>();
  const words = [...roles].map(roleTitle).join(', ');
  const people = t('orgGrid.count', { count });
  if (!withRoles)
    return (
      <span className='text-[0.8125rem] text-muted-foreground'>{people}</span>
    );
  const text = words ? t('orgGrid.withRole', { people, role: words }) : people;
  if (!grid.can.roles)
    return (
      <span className='block text-[0.8125rem] break-words text-muted-foreground'>
        {text}
      </span>
    );
  return (
    <EditCell
      label={t('orgGrid.rolesOf', { unit: unit.title })}
      changed={ops.some(
        (op) => op.kind === 'unitRole' && op.unitId === unit.id,
      )}
      className='!min-h-5 !w-auto max-w-full !gap-1 !p-0 text-muted-foreground pointer-coarse:!min-h-11 [&>svg]:size-3'
      content={
        <span className='text-left text-[0.8125rem] break-words whitespace-normal'>
          {text}
        </span>
      }
    >
      {() => (
        <CheckList
          groups={[
            grid.roles
              .filter((role) => role.assignable)
              .map((role) => ({ value: role.key, title: roleTitle(role.key) })),
          ]}
          values={roles}
          onToggle={(role, on) =>
            push({ kind: 'unitRole', unitId: unit.id, role, on })
          }
        />
      )}
    </EditCell>
  );
}

function HeadBlock({
  unit,
  inline = false,
}: {
  readonly unit: GridUnit;
  readonly inline?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, push, ops } = useOrgScreen();
  const seatWords = useSeatWords();
  const own = draft.units.get(unit.id)!;
  const sub = isSubUnit(grid, unit.id);
  const head = own.head;
  if (!head)
    return (
      <EditCell
        label={t(sub ? 'orgGrid.pickSubHead' : 'orgGrid.pickHead')}
        readOnly={!grid.can.edit}
        className={cn(
          'mb-1 !min-h-13 gap-3 rounded-xl border border-(--status-warning)/50 bg-(--status-warning-background) !text-(--status-warning)',
          inline && 'w-auto',
        )}
        content={
          <>
            <span className='grid size-9 shrink-0 place-items-center rounded-full border border-dashed border-current bg-card'>
              <PlusIcon aria-hidden className='size-4' />
            </span>
            <b className='text-sm'>
              {t(sub ? 'orgGrid.pickSubHead' : 'orgGrid.pickHead')}
            </b>
          </>
        }
      >
        {(close) => (
          <ul className='grid gap-0.5'>
            {ordered(own, users).map((userId) => (
              <li key={userId}>
                <button
                  type='button'
                  className='flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm font-medium hover:bg-muted'
                  onClick={() => {
                    push({
                      kind: 'seat',
                      userId,
                      unitId: unit.id,
                      seat: 'head',
                    });
                    close();
                  }}
                >
                  <PersonAvatar
                    id={userId}
                    name={users.get(userId)?.name}
                    size={32}
                    decorative
                    className='size-6.5'
                  />
                  {users.get(userId)?.name ?? userId}
                </button>
              </li>
            ))}
            {own.members.size ? null : (
              <li className='px-2 py-3 text-sm text-muted-foreground'>
                {t('orgGrid.addFirst')}
              </li>
            )}
          </ul>
        )}
      </EditCell>
    );
  const changed = ops.some(
    (op) =>
      (op.kind === 'seat' || op.kind === 'title') &&
      op.unitId === unit.id &&
      op.userId === head,
  );
  const tone = toneOfUnit(grid.units, unit.id);
  return (
    <PersonTrigger
      userId={head}
      unitId={unit.id}
      draggable={grid.can.edit}
      className={cn(
        'mb-1 flex min-h-13 min-w-0 items-center gap-3 rounded-xl px-2.5',
        TONE_CLASSES[tone].soft,
        '!text-foreground',
        changed && '!bg-(--status-warning-background)',
        inline ? 'min-w-52' : 'w-full',
      )}
    >
      <PersonAvatar
        id={head}
        name={users.get(head)?.name}
        size={40}
        decorative
        className='size-9'
      />
      <span className='min-w-0'>
        <b className='block truncate text-sm'>
          {users.get(head)?.name ?? head}
        </b>
        <span className='block truncate text-xs text-muted-foreground'>
          {own.titles.get(head) || seatWords('head', sub)}
        </span>
      </span>
    </PersonTrigger>
  );
}

function Members({ unit }: { readonly unit: GridUnit }): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, ops, search, unitTitle } = useOrgScreen();
  const seatWords = useSeatWords();
  const own = draft.units.get(unit.id)!;
  const needle = fold(search.trim());
  const sub = isSubUnit(grid, unit.id);
  return (
    <ul>
      {ordered(own, users)
        .filter((userId) => userId !== own.head)
        .map((userId) => {
          const user = users.get(userId);
          const move = ops.find(
            (op) =>
              op.kind === 'move' && op.userId === userId && op.to === unit.id,
          );
          const changed =
            Boolean(move) ||
            ops.some(
              (op) =>
                (op.kind === 'seat' || op.kind === 'title') &&
                op.unitId === unit.id &&
                op.userId === userId,
            );
          const note =
            move?.kind === 'move'
              ? move.from
                ? t('orgGrid.from', { unit: unitTitle(move.from) })
                : t('orgGrid.joining')
              : own.titles.get(userId) ||
                (own.deputies.has(userId) ? seatWords('deputy', sub) : '');
          const hit = needle && fold(user?.name ?? '').includes(needle);
          return (
            <li key={userId}>
              <PersonTrigger
                userId={userId}
                unitId={unit.id}
                draggable={grid.can.edit}
                className={cn(
                  'flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-3 text-sm hover:bg-muted/60 pointer-coarse:min-h-11',
                  hit && 'bg-primary/10',
                  changed &&
                    'bg-(--status-warning-background) hover:bg-(--status-warning-background)',
                )}
              >
                <PersonAvatar
                  id={userId}
                  name={user?.name}
                  size={32}
                  decorative
                  className='size-6.5'
                />
                <span className='min-w-0 flex-1 truncate'>
                  {user?.name ?? userId}
                </span>
                {note ? (
                  <span
                    className={cn(
                      'max-w-[45%] truncate text-xs text-muted-foreground',
                      move && 'font-semibold text-(--status-warning)',
                    )}
                  >
                    {note}
                  </span>
                ) : null}
              </PersonTrigger>
            </li>
          );
        })}
    </ul>
  );
}

function Menu({
  unit,
  actions,
}: {
  readonly unit: GridUnit;
  readonly actions: UnitActionsOf;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='ml-auto shrink-0 self-start text-muted-foreground'>
      <UnitMenu
        label={t('orgGrid.moreOf', { unit: unit.title })}
        actions={actions(unit)}
      />
    </span>
  );
}

/** A unit with nothing under it, or a sub-unit inside its parent's card. */
function PlainCard({
  unit,
  actions,
  nested = false,
}: {
  readonly unit: GridUnit;
  readonly actions: UnitActionsOf;
  readonly nested?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, unitTitle } = useOrgScreen();
  const count = useCount(unit);
  const drop = useDrop(unit.id);
  const under =
    unit.parentId && grid.units.some((other) => other.id === unit.parentId)
      ? unitTitle(unit.parentId)
      : null;
  return (
    <section
      {...drop.props}
      data-unit={unit.id}
      aria-label={unit.title}
      className={cn(
        'min-w-0 rounded-2xl border bg-card p-2 pt-3',
        nested && 'rounded-xl bg-muted/30 pt-2',
        drop.over && 'border-primary bg-primary/5 ring-4 ring-primary/15',
      )}
    >
      <header className='flex items-center gap-2.5 px-1.5 pb-2.5'>
        {nested ? null : (
          <IconTile
            icon={unitIcon(unit.title)}
            tone={toneOfUnit(grid.units, unit.id)}
            size={40}
            className='size-9'
          />
        )}
        <div
          className={cn(
            'min-w-0 flex-1',
            nested && 'flex items-baseline gap-2',
          )}
        >
          <b className='block text-[0.9375rem] leading-snug break-words'>
            {unit.title}
          </b>
          <UnitLine unit={unit} count={count} withRoles={!nested} />
          {!nested && under ? (
            <span className='block text-xs text-muted-foreground'>
              {t('orgGrid.under', { unit: under })}
            </span>
          ) : null}
        </div>
        <Menu unit={unit} actions={actions} />
      </header>
      <HeadBlock unit={unit} />
      <Members unit={unit} />
      {drop.over ? (
        <p className='mx-1 rounded-lg border border-dashed border-primary bg-primary/10 px-3 py-2 text-sm font-semibold text-primary'>
          {t('orgGrid.dropInto', { unit: unit.title })}
        </p>
      ) : null}
      {grid.can.edit ? (
        <AddPeople unitId={unit.id} className='w-full px-3' />
      ) : null}
    </section>
  );
}

/** A unit with units under it: a card across the board. */
export function WideCard({
  unit,
  actions,
  onAddUnder,
  top = false,
}: {
  readonly unit: GridUnit;
  readonly actions: UnitActionsOf;
  readonly onAddUnder: (parentId: string) => void;
  /** The company's top unit: its own people only, its units have their own cards. */
  readonly top?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft } = useOrgScreen();
  const everyone = useCount(unit);
  const drop = useDrop(unit.id);
  const count = top
    ? (draft.units.get(unit.id)?.members.size ?? 0)
    : everyone;
  const head = companyTop(grid.units);
  const under =
    !top && head && unit.parentId === head.id ? head.title : null;
  const others = [...(draft.units.get(unit.id)?.members ?? [])].filter(
    (id) => id !== draft.units.get(unit.id)?.head,
  ).length;
  return (
    <section
      {...drop.props}
      data-unit={unit.id}
      aria-label={unit.title}
      className={cn(
        'col-span-full min-w-0 rounded-2xl border bg-card p-2 pt-3',
        drop.over && 'border-primary bg-primary/5 ring-4 ring-primary/15',
      )}
    >
      <header className='flex flex-wrap items-center gap-x-4 gap-y-2 px-1.5 pb-3'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <IconTile
            icon={unitIcon(unit.title)}
            tone={toneOfUnit(grid.units, unit.id)}
            size={40}
            className='size-9'
          />
          <div className='min-w-0'>
            <b className='block text-[0.9375rem] leading-snug break-words'>
            {unit.title}
          </b>
            <UnitLine unit={unit} count={count} withRoles />
            {under ? (
              <span className='block text-xs text-muted-foreground'>
                {t('orgGrid.under', { unit: under })}
              </span>
            ) : null}
          </div>
        </div>
        <HeadBlock unit={unit} inline />
        <span className='ml-auto' />
        {grid.can.edit ? (
          <>
            <AddPeople unitId={unit.id} className='px-2' />
            <button
              type='button'
              className='flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/5 pointer-coarse:min-h-11'
              onClick={() => onAddUnder(unit.id)}
            >
              <PlusIcon aria-hidden className='size-4' />
              {t(top ? 'orgGrid.add' : 'orgGrid.addSub')}
            </button>
          </>
        ) : null}
        <Menu unit={unit} actions={actions} />
      </header>
      {others ? (
        <div className='grid gap-x-3 px-1.5 pb-2 @min-[46rem]:grid-cols-3'>
          <div className='col-span-full grid gap-x-3 @min-[46rem]:[&>ul]:grid @min-[46rem]:[&>ul]:grid-cols-3'>
            <Members unit={unit} />
          </div>
        </div>
      ) : null}
      <div className='grid items-start gap-3 px-1.5 pb-1.5 empty:hidden @min-[46rem]:grid-cols-3'>
        {(top ? [] : unitsUnder(grid.units, unit.id)).map((child) =>
          unitsUnder(grid.units, child.id).length ? (
            <WideCard
              key={child.id}
              unit={child}
              actions={actions}
              onAddUnder={onAddUnder}
            />
          ) : (
            <PlainCard key={child.id} unit={child} actions={actions} nested />
          ),
        )}
      </div>
    </section>
  );
}

/** The board: units of their own in columns, each unit with sub-units across the whole width. */
export function Board({
  units,
  actions,
  onAddUnder,
  first,
}: {
  readonly units: readonly GridUnit[];
  readonly actions: UnitActionsOf;
  readonly onAddUnder: (parentId: string) => void;
  /** The new-unit card, in the first place. */
  readonly first?: ReactNode;
}): ReactElement {
  const { grid } = useOrgScreen();
  const head = companyTop(grid.units);
  // The company's top stands first on its own; its units are cards like any other.
  const cards = units.flatMap((unit) =>
    unit.id === head?.id ? unitsUnder(grid.units, unit.id) : [unit],
  );
  const shown = head && units.some((unit) => unit.id === head.id);
  const wide = cards.filter((unit) => unitsUnder(grid.units, unit.id).length);
  const leaf = cards.filter((unit) => !unitsUnder(grid.units, unit.id).length);
  return (
    <div className='@container flex shrink-0 flex-col gap-3.5'>
      {shown && head ? (
        <WideCard unit={head} actions={actions} onAddUnder={onAddUnder} top />
      ) : null}
      <div className='columns-1 gap-3.5 md:@min-[30rem]:columns-2 @min-[46rem]:columns-3 @min-[62rem]:columns-4 *:mb-3.5 *:break-inside-avoid'>
        {first}
        {leaf.map((unit) => (
          <PlainCard key={unit.id} unit={unit} actions={actions} />
        ))}
      </div>
      {wide.map((unit) => (
        <WideCard
          key={unit.id}
          unit={unit}
          actions={actions}
          onAddUnder={onAddUnder}
        />
      ))}
    </div>
  );
}
