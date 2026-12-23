/** The cells of one unit, used by the table and by the phone's unit screen. */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  CheckList,
  ChoiceList,
  EditCell,
  type CellEdits,
} from '#components/cell-edit/index';
import { PersonAvatar } from '#components/person-avatar';
import { Input } from '#components/ui/input';

import { useTitle } from '../../permissions/data.js';
import {
  draftOf,
  savedOf,
  sortPeople,
  type Grid,
  type GridUnit,
  type Person,
} from './data.js';

export interface CellProps {
  readonly grid: Grid;
  readonly unit: GridUnit;
  readonly edits: CellEdits;
}

/** The people of the unit first; typing searches everyone who may be picked. */
function PeoplePick({
  unitId,
  first,
  value,
  onPick,
}: {
  readonly unitId: string;
  readonly first: readonly Person[];
  readonly value: string | null;
  readonly onPick: (person: Person) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{
    search: string;
    people: readonly Person[];
  }>();
  useEffect(() => {
    const word = search.trim();
    if (!word) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{ data: Person[] }>({
          path: `org/userOptions?unitId=${encodeURIComponent(unitId)}&search=${encodeURIComponent(word)}`,
          signal: controller.signal,
        })
        .then(
          (answer) =>
            setFound({
              search: word,
              people: answer.data.map(({ id, name }) => ({ id, name })),
            }),
          () => undefined,
        );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, unitId, search]);
  const people = !search.trim()
    ? first
    : found?.search === search.trim()
      ? found.people
      : [];
  return (
    <div className='grid gap-1'>
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('orgGrid.findPerson')}
        aria-label={t('orgGrid.findPerson')}
      />
      <ChoiceList
        value={value}
        options={people.map((person) => ({
          value: person.id,
          title: person.name,
          icon: (
            <PersonAvatar
              id={person.id}
              name={person.name}
              size={24}
              decorative
            />
          ),
        }))}
        onPick={(id) => onPick(people.find((person) => person.id === id)!)}
      />
    </div>
  );
}

const NoHead = ({ words }: { readonly words: string }) => (
  <>
    <span className='grid size-8 shrink-0 place-items-center rounded-full bg-(--status-warning-background)'>
      <TriangleAlertIcon aria-hidden className='size-4 text-(--status-warning)' />
    </span>
    <span className='truncate font-medium text-(--status-warning)'>{words}</span>
  </>
);

export function HeadCell({
  grid,
  unit,
  edits,
  className,
}: CellProps & { readonly className?: string }): ReactElement {
  const { t } = useTranslation();
  const saved = savedOf(unit);
  const draft = draftOf(unit, edits);
  return (
    <EditCell
      label={t('orgGrid.headOf', { unit: unit.title })}
      className={className}
      readOnly={!grid.can.edit}
      changed={edits.changed(`${unit.id}:head`)}
      content={
        draft.head ? (
          <>
            <PersonAvatar
              id={draft.head.id}
              name={draft.head.name}
              size={32}
              decorative
            />
            <span className='truncate'>{draft.head.name}</span>
          </>
        ) : (
          <NoHead words={t('orgGrid.pickHead')} />
        )
      }
    >
      {(close) => (
        <PeoplePick
          unitId={unit.id}
          first={draft.members}
          value={draft.head?.id ?? null}
          onPick={(person) => {
            edits.set(`${unit.id}:head`, person, saved.head);
            if (draft.deputies.some((item) => item.id === person.id))
              edits.set(
                `${unit.id}:deputies`,
                draft.deputies.filter((item) => item.id !== person.id),
                saved.deputies,
              );
            close();
          }}
        />
      )}
    </EditCell>
  );
}

export function RolesCell({
  grid,
  unit,
  edits,
  className,
}: CellProps & { readonly className?: string }): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const saved = savedOf(unit);
  const draft = draftOf(unit, edits);
  const name = (key: string) =>
    title(grid.roles.find((role) => role.key === key)?.title ?? key, key);
  const words = draft.roles.map(name).join(', ') || t('orgGrid.noRole');
  return (
    <EditCell
      label={t('orgGrid.rolesOf', { unit: unit.title })}
      className={className}
      readOnly={!grid.can.roles}
      changed={edits.changed(`${unit.id}:roles`)}
      content={
        <span
          className={cn(
            'truncate',
            !draft.roles.length && 'text-muted-foreground',
          )}
          title={words}
        >
          {words}
        </span>
      }
    >
      {() => (
        <CheckList
          values={new Set(draft.roles)}
          groups={[
            grid.roles
              .filter(
                (role) =>
                  role.assignable && !grid.everyoneRoles.includes(role.key),
              )
              .map((role) => ({
                value: role.key,
                title: title(role.title, role.key),
              })),
          ]}
          onToggle={(key, on) =>
            edits.set(
              `${unit.id}:roles`,
              on
                ? [...draft.roles, key].sort()
                : draft.roles.filter((item) => item !== key),
              saved.roles,
            )
          }
        />
      )}
    </EditCell>
  );
}

type Seat = 'head' | 'deputy' | 'member' | 'remove';

/** The people of a unit as cards, each with its seat picker, and the card that adds someone. */
export function MemberCards({
  grid,
  unit,
  edits,
  layout = 'cards',
}: CellProps & { readonly layout?: 'cards' | 'rows' }): ReactElement {
  const { t } = useTranslation();
  const saved = savedOf(unit);
  const draft = draftOf(unit, edits);
  const seatOf = (id: string): Seat =>
    draft.head?.id === id
      ? 'head'
      : draft.deputies.some((item) => item.id === id)
        ? 'deputy'
        : 'member';
  const seat = (person: Person, next: Seat) => {
    const without = draft.deputies.filter((item) => item.id !== person.id);
    if (next === 'head') edits.set(`${unit.id}:head`, person, saved.head);
    else if (draft.head?.id === person.id)
      edits.set(`${unit.id}:head`, null, saved.head);
    edits.set(
      `${unit.id}:deputies`,
      next === 'deputy' ? sortPeople([...without, person]) : without,
      saved.deputies,
    );
    edits.set(
      `${unit.id}:members`,
      next === 'remove'
        ? draft.members.filter((item) => item.id !== person.id)
        : draft.members,
      saved.members,
    );
  };
  const order: Record<Seat, number> = {
    head: 0,
    deputy: 1,
    member: 2,
    remove: 3,
  };
  const people = [...draft.members].sort(
    (a, b) =>
      order[seatOf(a.id)] - order[seatOf(b.id)] ||
      a.name.localeCompare(b.name, 'vi'),
  );
  const box =
    layout === 'cards'
      ? 'flex min-w-0 items-center gap-3 rounded-lg border bg-card py-1 pr-1 pl-3'
      : 'flex min-w-0 items-center gap-3 border-b py-1 pl-3 last:border-b-0';
  return (
    <div
      data-slot='org-members'
      className={cn(
        layout === 'cards'
          ? 'grid gap-2 py-1 whitespace-normal sm:grid-cols-2 xl:grid-cols-3'
          : 'grid',
      )}
    >
      {people.map((person) => (
        <div key={person.id} className={box}>
          <PersonAvatar
            id={person.id}
            name={person.name}
            size={32}
            decorative
          />
          <span className='min-w-0 flex-1 truncate font-semibold'>
            {person.name}
          </span>
          <div className='w-36 shrink-0'>
            <EditCell
              label={t('orgGrid.seatOf', { name: person.name })}
              readOnly={!grid.can.edit}
              changed={
                !saved.members.some((item) => item.id === person.id) ||
                seatOf(person.id) !==
                  (saved.head?.id === person.id
                    ? 'head'
                    : saved.deputies.some((item) => item.id === person.id)
                      ? 'deputy'
                      : 'member')
              }
              popupClassName='w-52'
              content={
                <span className='w-full truncate text-right text-muted-foreground'>
                  {t(`orgGrid.seat.${seatOf(person.id)}`)}
                </span>
              }
            >
              {(close) => (
                <ChoiceList
                  value={seatOf(person.id)}
                  options={(
                    ['head', 'deputy', 'member', 'remove'] as const
                  ).map((value) => ({
                    value,
                    title: t(`orgGrid.seat.${value}`),
                  }))}
                  onPick={(value) => {
                    seat(person, value as Seat);
                    close();
                  }}
                />
              )}
            </EditCell>
          </div>
        </div>
      ))}
      {grid.can.edit ? (
        <EditCell
          label={t('orgGrid.addPerson', { unit: unit.title })}
          className='justify-center rounded-lg border border-dashed bg-transparent'
          content={
            <span className='flex w-full items-center gap-2 font-semibold text-primary'>
              <PlusIcon aria-hidden className='size-4' />
              {t('orgGrid.addPerson', { unit: unit.title })}
            </span>
          }
        >
          {(close) => (
            <PeoplePick
              unitId={unit.id}
              first={[]}
              value={null}
              onPick={(person) => {
                if (!draft.members.some((item) => item.id === person.id))
                  edits.set(
                    `${unit.id}:members`,
                    sortPeople([...draft.members, person]),
                    saved.members,
                  );
                close();
              }}
            />
          )}
        </EditCell>
      ) : null}
    </div>
  );
}
