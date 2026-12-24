import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  PaginationState,
  Updater,
} from '@tanstack/react-table';
import {
  ArrowRightLeftIcon,
  CheckIcon,
  PencilLineIcon,
  PlusIcon,
  UserMinusIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable, type DataTableCardParts } from '#components/data-table';
import {
  EmptyLine,
  InfoTip,
  SegmentedFilter,
  TabToolbar,
  useListDetail,
  type SegmentOption,
} from '#components/list-detail';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PersonAvatar } from '#components/person-avatar';
import { RowActions, type RowAction } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  FormDialog,
  FormField,
  FormSection,
  MoveDialog,
  OverlayFooter,
  OverlayHeader,
  StackLead,
} from '#components/overlay';
import { ToneChip } from '#components/tone-chip';
import { Building2 } from 'lucide-react';
import { Input } from '#components/ui/input';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { useUndoableChange } from '../permissions/undo-change.js';
import { PeopleChipsField, type ChipPerson } from '../people-chips-field.js';
import { useUnitTone } from '../user-admin/hooks.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { AddPeopleDialog, updateDispatchers } from './add-people-dialog.js';
import { useMembershipEditor, type Membership } from './membership.js';
import {
  MEMBER_FILTERS,
  orgErrorKey,
  TOUCH_BUTTONS,
  type MemberCounts,
  type MemberFilter,
  type MemberPage,
  type MemberRow,
  type OrgPersonRef,
  type OrgPosition,
  type OrgUnitRow,
} from './model.js';

type MoveSeat = 'member' | 'head' | 'deputy' | 'dispatcher';
const MOVE_SEATS: readonly MoveSeat[] = [
  'member',
  'head',
  'deputy',
  'dispatcher',
];

const PAGE_SIZE = 50;
const FIRST_PAGE: PaginationState = { pageIndex: 0, pageSize: PAGE_SIZE };

const POSITION_TONE = {
  head: 'info',
  deputy: 'info',
  dispatcher: 'warning',
} as const;

/** The row menu's questions and dialogs. */
type Ask =
  | { readonly kind: 'head'; readonly row: MemberRow; readonly old: string }
  | { readonly kind: 'transfer'; readonly rows: readonly MemberRow[] }
  | { readonly kind: 'titles'; readonly rows: readonly MemberRow[] }
  | {
      readonly kind: 'primaries';
      readonly rows: readonly MemberRow[];
      readonly losing: readonly {
        readonly userId: string;
        readonly unitId: string;
        readonly title: string | null;
        readonly name: string;
      }[];
    };

const membershipOf = (row: MemberRow): Membership => ({
  unitId: row.unitId,
  unitTitle: row.unitTitle,
  userId: row.id,
  name: row.name,
  isPrimary: row.isPrimary,
  title: row.title,
});

/**
 * Thành viên (organization-ui.md, mục 5 "Tab Thành viên"): the people of the unit, 50 a page from the server
 * (`GET /org/units/:unitId/members`, page mode), searched and filtered by position there, with the counts of each
 * position on the first page. Holders of a seat come first (head, deputy, dispatcher), then by name; a head who is not
 * a member still has a row. Each row's ⋯ sets positions and the membership, saved at once with Hoàn tác; changing the
 * head asks once. A reader sees the same table without checkboxes or menus, "Thêm người" off with ⓘ, and no address.
 */
export function UnitMembers({
  unit,
  canEdit,
  hasSubUnits,
  params,
  go,
  onSelect,
  onPerson,
  onChanged,
}: {
  readonly unit: OrgUnitRow;
  readonly canEdit: boolean;
  readonly hasSubUnits: boolean;
  /** `mpos` (the position filter) and `msub` (with the units below). */
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
  readonly onPerson: (person: OrgPersonRef) => void;
  /** The tree's counts, head and deputies follow. */
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useUndoableChange();
  const { width } = useListDetail();
  const phone = width === 'phone';
  const editable = canEdit && unit.active;
  const requested = params.get('mpos');
  const filter: MemberFilter =
    MEMBER_FILTERS.find((value) => value === requested) ?? 'all';
  const subtree = hasSubUnits && params.get('msub') === '1';
  const [search, setSearch] = useState('');
  // A new search, position or scope starts at the first page.
  const pageKey = `${search}|${filter}|${subtree}`;
  const [pageAt, setPageAt] = useState({ key: pageKey, page: FIRST_PAGE });
  const page = pageAt.key === pageKey ? pageAt.page : FIRST_PAGE;
  const setPage = (next: Updater<PaginationState>) =>
    setPageAt((old) => {
      const current = old.key === pageKey ? old.page : FIRST_PAGE;
      return {
        key: pageKey,
        page: typeof next === 'function' ? next(current) : next,
      };
    });
  const base = `org/units/${encodeURIComponent(unit.id)}/members`;
  const path = buildListPath(base, {
    limit: PAGE_SIZE,
    offset: page.pageIndex * PAGE_SIZE,
    q: search.trim(),
    position: filter === 'all' ? undefined : filter,
    scope: subtree ? 'subtree' : undefined,
  });
  const request = useListData<MemberPage>(path, true);
  // The counts come with the first page; later pages keep those of the same search.
  const countsKey = `${search.trim()}|${subtree}`;
  const [counts, setCounts] = useState<{
    key: string;
    value: MemberCounts;
  }>();
  const answered = request.data?.meta?.counts;
  // Kept while rendering (React's "adjusting state when a prop changes"), so paging on shows the same figures.
  if (answered && (counts?.key !== countsKey || counts.value !== answered))
    setCounts({ key: countsKey, value: answered });
  const shownCounts = counts?.key === countsKey ? counts.value : undefined;
  const reload = useCallback(() => {
    request.reload();
    onChanged();
  }, [request, onChanged]);
  const editor = useMembershipEditor({ onChanged: reload });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [ask, setAsk] = useState<Ask>();
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<{
    readonly id: string;
    readonly title: string;
    /** The units above it, muted beside its name in the picker. */
    readonly above?: string;
  } | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  // "Người" of the move dialog: the chips as edited there, kept with the rows they were edited from.
  const [chipEdit, setChipEdit] = useState<{
    /** The question it was edited under: a new question starts from its own rows. */
    readonly key: unknown;
    readonly list: readonly ChipPerson[];
  }>();
  // "Rời <đơn vị cũ>" of the move dialog (02-xep-don-vi): on moves them; off adds the target and keeps them here too.
  const [leave, setLeave] = useState(true);
  // The rest of "Xếp vào đơn vị": the seat in the new unit, the job title there ('' keeps theirs) and whether it becomes
  // their primary unit (ticked, as in the reference; fixed on when the unit they leave is already their primary one).
  const [seat, setSeat] = useState<MoveSeat>('member');
  const [moveTitle, setMoveTitle] = useState('');
  const [makePrimary, setMakePrimary] = useState(true);

  const rows = request.data?.data ?? [];
  const deputyIds = unit.deputies.map((person) => person.id);

  const run = async (
    apply: () => Promise<void>,
    undo: () => Promise<void>,
    title: string,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      await change({
        apply,
        undo,
        title,
        undone: t('org.membership.undone'),
        onDone: reload,
        onUndoError: setError,
      });
      setAsk(undefined);
      return true;
    } catch (failure) {
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const leaders =
    (headId: string | null, deputies: readonly string[]) => async () => {
      await api.request({
        path: `org/units/${encodeURIComponent(unit.id)}`,
        method: 'PATCH',
        json: { headId, deputyIds: deputies },
      });
    };
  const before = leaders(unit.head?.id ?? null, deputyIds);
  /** The unit's intake with another list of dispatchers; everything else as stored now. */
  const withDispatchers =
    (ids: (current: string[]) => string[]) => async () => {
      await updateDispatchers(api, unit.id, ids);
    };
  const post = (unitId: string, suffix: string, json: unknown) =>
    api.request<{ data?: { moved?: string[] } }>({
      path: `org/units/${encodeURIComponent(unitId)}/members${suffix}`,
      method: 'POST',
      json,
    });

  /** "A", "A và B", "A, B và 3 người khác": the people a sentence is about. */
  const summaryNames = (people: readonly { name: string }[]): string => {
    const [first, second] = people;
    if (!first) return '';
    if (!second) return first.name;
    if (people.length === 2)
      return t('org.transfer.namesTwo', { a: first.name, b: second.name });
    return t('org.transfer.namesMore', {
      a: first.name,
      b: second.name,
      count: people.length - 2,
    });
  };
  const makeHead = (row: MemberRow) =>
    run(
      leaders(
        row.id,
        deputyIds.filter((id) => id !== row.id),
      ),
      before,
      t('org.positions.headSet', { name: row.name, unit: unit.title }),
    );
  const positionItems = (row: MemberRow): RowAction[] => {
    const has = (position: OrgPosition) => row.positions.includes(position);
    const name = (position: OrgPosition) =>
      t(`org.positions.names.${position}`);
    const dropped = (position: OrgPosition) =>
      t('org.positions.dropped', { name: row.name, position: name(position) });
    return [
      has('head')
        ? {
            key: 'unhead',
            label: t('org.positions.dropHead'),
            disabled: busy,
            onClick: () =>
              void run(leaders(null, deputyIds), before, dropped('head')),
          }
        : {
            key: 'head',
            label: t('org.positions.makeHead'),
            disabled: busy,
            onClick: () => {
              if (unit.head) setAsk({ kind: 'head', row, old: unit.head.name });
              else void makeHead(row);
            },
          },
      has('deputy')
        ? {
            key: 'undeputy',
            label: t('org.positions.dropDeputy'),
            disabled: busy,
            onClick: () =>
              void run(
                leaders(
                  unit.head?.id ?? null,
                  deputyIds.filter((id) => id !== row.id),
                ),
                before,
                dropped('deputy'),
              ),
          }
        : {
            key: 'deputy',
            label: t('org.positions.addDeputy'),
            // The head is never a deputy too (HEAD_IS_DEPUTY).
            disabled: busy || has('head'),
            onClick: () =>
              void run(
                leaders(unit.head?.id ?? null, [...deputyIds, row.id]),
                before,
                t('org.positions.deputyAdded', {
                  name: row.name,
                  unit: unit.title,
                }),
              ),
          },
      has('dispatcher')
        ? {
            key: 'undispatcher',
            label: t('org.positions.dropDispatcher'),
            disabled: busy,
            onClick: () =>
              void run(
                withDispatchers((current) =>
                  current.filter((id) => id !== row.id),
                ),
                withDispatchers((current) => [...current, row.id]),
                dropped('dispatcher'),
              ),
          }
        : {
            key: 'dispatcher',
            label: t('org.positions.addDispatcher'),
            // The head and deputies dispatch already.
            disabled: busy || has('head') || has('deputy'),
            onClick: () =>
              void run(
                withDispatchers((current) => [...current, row.id]),
                withDispatchers((current) =>
                  current.filter((id) => id !== row.id),
                ),
                t('org.positions.dispatcherAdded', {
                  name: row.name,
                  unit: unit.title,
                }),
              ),
          },
    ];
  };
  const rowMenu = (row: MemberRow): RowAction[] => {
    const items = positionItems(row);
    if (!row.isMember)
      return [
        ...items,
        {
          key: 'member',
          label: t('org.membersTab.makeMember'),
          disabled: busy,
          onClick: () =>
            void run(
              async () => {
                await post(unit.id, '', { userIds: [row.id], primary: false });
              },
              async () => {
                await post(unit.id, '/remove', { userIds: [row.id] });
              },
              t('org.membership.added', { name: row.name, unit: unit.title }),
            ),
        },
      ];
    const membership = editor.menu(membershipOf(row));
    const remove = membership.filter((item) => item.key === 'remove');
    return [
      ...items,
      ...membership.filter((item) => item.key !== 'remove'),
      {
        key: 'transfer',
        label: t('org.transfer.action'),
        disabled: busy,
        onClick: () => {
          setTarget(null);
          setError(undefined);
          setLeave(true);
          setSeat('member');
          setMoveTitle('');
          setMakePrimary(true);
          setAsk({ kind: 'transfer', rows: [row] });
        },
      },
      ...remove,
    ];
  };

  /** Moves people to another unit in one transaction; Hoàn tác puts back what the move changed (`transfer/undo`). */
  const transfer = (
    people: readonly MemberRow[],
    targetId: string,
    targetTitle: string,
    leaving: boolean,
    extra: {
      readonly position: MoveSeat;
      /** The job title in the target; undefined keeps theirs. */
      readonly title: string | undefined;
      readonly primary: boolean;
    },
  ) => {
    let moved: string[] = [];
    const ids = people.map((row) => row.id);
    return run(
      async () => {
        if (leaving) {
          const answer = await post(unit.id, '/transfer', {
            userIds: ids,
            targetId,
            ...(extra.position !== 'member'
              ? { position: extra.position }
              : {}),
            ...(extra.title !== undefined ? { title: extra.title } : {}),
            ...(extra.primary ? { primary: true } : {}),
          });
          moved = answer.data?.moved ?? ids;
        } else {
          // Kiêm nhiệm: they join the target and stay here; Hoàn tác takes them out of the target again.
          await post(targetId, '', {
            userIds: ids,
            ...(extra.title !== undefined ? { title: extra.title } : {}),
            ...(extra.primary ? { primary: true } : {}),
          });
          moved = ids;
        }
      },
      async () => {
        // The server puts back exactly what the move changed (join date, title, primary unit), not a move back.
        if (!moved.length) return;
        if (leaving)
          await post(unit.id, '/transfer/undo', { userIds: moved, targetId });
        else await post(targetId, '/remove', { userIds: moved });
      },
      people.length === 1 && people[0]
        ? t(leaving ? 'org.transfer.doneOne' : 'org.transfer.alsoOne', {
            name: people[0].name,
            unit: targetTitle,
          })
        : t(leaving ? 'org.transfer.done' : 'org.transfer.also', {
            count: people.length,
            unit: targetTitle,
          }),
    );
  };
  const saveTitles = (people: readonly MemberRow[]) => {
    const next = titleDraft.trim() || null;
    const patch = (title: (row: MemberRow) => string | null) => async () => {
      for (const row of people)
        await api.request({
          path: `org/units/${encodeURIComponent(row.unitId)}/members/${encodeURIComponent(row.id)}`,
          method: 'PATCH',
          json: { title: title(row) },
        });
    };
    return run(
      patch(() => next),
      patch((row) => row.title),
      t('org.membersTab.titlesSaved', { count: people.length }),
    );
  };
  /** Makes this unit primary for several people; asks first when it takes the place of another unit's. */
  const startPrimaries = async (people: readonly MemberRow[]) => {
    const missing = people.filter((row) => !row.isPrimary);
    if (!missing.length) return;
    setBusy(true);
    setError(undefined);
    try {
      const answer = await api.request<{
        data: { userId: string; unitId: string | null; title: string | null }[];
      }>({
        path: 'org/primaryUnits',
        query: { userIds: missing.map((row) => row.id).join(',') },
      });
      const names = new Map(missing.map((row) => [row.id, row.name]));
      const losing = answer.data
        .filter((row) => row.unitId !== null && row.unitId !== unit.id)
        .map((row) => ({
          userId: row.userId,
          unitId: row.unitId as string,
          title: row.title,
          name: names.get(row.userId) ?? row.userId,
        }));
      setBusy(false);
      if (losing.length) setAsk({ kind: 'primaries', rows: missing, losing });
      else await savePrimaries(missing, []);
    } catch (failure) {
      setBusy(false);
      setError(failure);
    }
  };
  const savePrimaries = (
    people: readonly MemberRow[],
    losing: readonly { userId: string; unitId: string }[],
  ) =>
    run(
      async () => {
        for (const row of people)
          await api.request({
            path: `${base}/${encodeURIComponent(row.id)}/primary`,
            method: 'PUT',
          });
      },
      async () => {
        for (const row of losing)
          await api.request({
            path: `org/units/${encodeURIComponent(row.unitId)}/members/${encodeURIComponent(row.userId)}/primary`,
            method: 'PUT',
          });
      },
      t('org.membersTab.primariesSet', {
        count: people.length,
        unit: unit.title,
      }),
    );

  const own = (row: MemberRow) => row.unitId === unit.id;
  const nameCell = useCallback(
    (row: MemberRow) => (
      <span className='flex min-w-0 items-center gap-2'>
        <PersonAvatar id={row.id} name={row.name} size={24} decorative />
        <button
          type='button'
          // A record link's hit area: under a finger the whole cell or card opens the person, not a 20px line.
          data-slot='record-link'
          className='min-w-0 cursor-pointer wrap-anywhere text-left font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
          // The address only for an editor: a reader's rows carry none (decision 4).
          title={row.email ?? undefined}
          onClick={() =>
            onPerson({
              id: row.id,
              name: row.name,
              email: row.email,
              disabled: row.disabled,
            })
          }
        >
          {row.name}
        </button>
        {row.disabled ? (
          <StatusBadge tone='danger' size='sm' className='shrink-0'>
            {t('org.members.disabled')}
          </StatusBadge>
        ) : null}
      </span>
    ),
    [onPerson, t],
  );
  const positionsCell = useCallback(
    (row: MemberRow) => (
      <span className='flex flex-wrap items-center gap-1'>
        {row.positions.map((position) => (
          <StatusBadge key={position} tone={POSITION_TONE[position]} size='sm'>
            {t(`org.positions.names.${position}`)}
          </StatusBadge>
        ))}
        {row.isMember ? (
          row.positions.length ? null : (
            <span className='text-muted-foreground'>
              {t('org.positions.names.member')}
            </span>
          )
        ) : (
          <StatusBadge
            tone='neutral'
            size='sm'
            title={t('org.membersTab.notMemberHint')}
          >
            {t('org.positions.notMember')}
          </StatusBadge>
        )}
      </span>
    ),
    [t],
  );
  const primaryCell = useCallback(
    (row: MemberRow) => {
      if (row.isMember && row.isPrimary)
        return (
          <CheckIcon
            className='size-4 text-(--status-success)'
            role='img'
            aria-label={t('org.membersTab.primaryHere')}
          />
        );
      if (!row.primaryUnit)
        return row.isMember ? null : (
          <span className='text-muted-foreground'>
            {t('org.membersTab.noPrimary')}
          </span>
        );
      const primary = row.primaryUnit;
      return (
        <button
          type='button'
          className='max-w-full wrap-anywhere text-left text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'
          title={t('org.members.primary')}
          onClick={() => onSelect(primary.id)}
        >
          {primary.title}
        </button>
      );
    },
    [onSelect, t],
  );

  const columns = useMemo<ColumnDef<MemberRow>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: t('org.membersTab.person'),
        meta: { label: t('org.membersTab.person'), wrap: true, minWidth: 180 },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => nameCell(row.original),
      },
      {
        id: 'position',
        accessorFn: (row) => row.positions.join(','),
        header: t('org.positions.column'),
        meta: { label: t('org.positions.column') },
        enableSorting: false,
        cell: ({ row }) => positionsCell(row.original),
      },
      ...(subtree
        ? [
            {
              id: 'unit',
              accessorFn: (row: MemberRow) => row.unitTitle,
              header: t('org.members.unit'),
              meta: { label: t('org.members.unit') },
              enableSorting: false,
              cell: ({ row }: { row: { original: MemberRow } }) => (
                <button
                  type='button'
                  className='max-w-full wrap-anywhere text-left underline-offset-4 hover:underline'
                  onClick={() => onSelect(row.original.unitId)}
                >
                  {row.original.unitTitle}
                </button>
              ),
            } satisfies ColumnDef<MemberRow>,
          ]
        : []),
      {
        id: 'title',
        accessorFn: (row) => row.title ?? '',
        header: t('org.members.jobTitle'),
        meta: { label: t('org.members.jobTitle'), wrap: true },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal wrap-anywhere'>
            {row.original.title ?? ''}
          </span>
        ),
      },
      ...(subtree
        ? []
        : [
            {
              id: 'primary',
              accessorFn: (row: MemberRow) => (row.isPrimary ? 0 : 1),
              header: t('org.members.primary'),
              meta: { label: t('org.members.primary') },
              enableSorting: false,
              cell: ({ row }: { row: { original: MemberRow } }) =>
                primaryCell(row.original),
            } satisfies ColumnDef<MemberRow>,
          ]),
      {
        id: 'actions',
        header: () => (
          <span className='sr-only'>{t('org.members.actions')}</span>
        ),
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) =>
          editable && own(row.original) ? (
            <RowActions
              label={t('org.members.actionsFor', { name: row.original.name })}
              actions={rowMenu(row.original)}
            />
          ) : null,
      },
    ],
    // rowMenu reads the unit, the editor and busy; listing them keeps the menus current.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- as said above
    [
      t,
      subtree,
      editable,
      nameCell,
      positionsCell,
      primaryCell,
      onSelect,
      unit,
      busy,
      editor,
    ],
  );

  const renderCard = useCallback(
    (row: { original: MemberRow }, parts: DataTableCardParts) => (
      // The name cell brings its own avatar, so the card adds none.
      <div className='flex items-start gap-3 rounded-lg border bg-card p-3 text-sm'>
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          {nameCell(row.original)}
          {positionsCell(row.original)}
          {subtree ? (
            <span className='truncate text-muted-foreground'>
              {row.original.unitTitle}
            </span>
          ) : null}
          {row.original.title ? <span>{row.original.title}</span> : null}
          {row.original.isMember &&
          !row.original.isPrimary &&
          row.original.primaryUnit ? (
            <span className='truncate text-xs text-muted-foreground'>
              {t('org.membersTab.primaryElsewhere', {
                unit: row.original.primaryUnit.title,
              })}
            </span>
          ) : null}
        </div>
        {parts.actions}
      </div>
    ),
    [nameCell, positionsCell, subtree, t],
  );

  const options = useMemo<SegmentOption<MemberFilter>[]>(() => {
    const label = (value: MemberFilter) =>
      phone && value === 'lead'
        ? t('org.membersTab.filters.leadShort')
        : t(`org.membersTab.filters.${value}`);
    return MEMBER_FILTERS.filter(
      (value) =>
        value === 'all' ||
        value === filter ||
        (shownCounts !== undefined && shownCounts[value] > 0),
    ).map((value) => ({
      value,
      label: label(value),
      count: shownCounts?.[value],
    }));
  }, [filter, phone, shownCounts, t]);
  const total = shownCounts ? shownCounts[filter] : undefined;
  const filtered = search.trim() !== '' || filter !== 'all';
  const noOne =
    !filtered && !subtree && request.data !== undefined && rows.length === 0;
  const message = orgErrorKey(error ?? editor.error);
  const refusal = error ?? editor.error;
  const errorBlock = message ? (
    <Alert variant='destructive'>
      <AlertDescription>{t(message)}</AlertDescription>
    </Alert>
  ) : (
    <SettingsError error={refusal} />
  );
  const addButton = unit.active ? (
    canEdit ? (
      <Button
        variant='outline'
        className='!border-primary !text-primary'
        size={phone ? 'icon' : 'default'}
        aria-label={phone ? t('org.add.open') : undefined}
        title={phone ? t('org.add.open') : undefined}
        onClick={() => setAdding(true)}
      >
        <PlusIcon />
        {phone ? null : t('org.add.open')}
      </Button>
    ) : (
      <span className='inline-flex items-center gap-1'>
        <Button
          disabled
          size={phone ? 'icon' : 'default'}
          aria-label={t('org.add.open')}
        >
          <PlusIcon />
          {phone ? null : t('org.add.open')}
        </Button>
        <InfoTip label={t('org.readOnly.label')}>
          {t('org.readOnly.hint')}
        </InfoTip>
      </span>
    )
  ) : null;

  const askedRows = ask?.kind === 'transfer' ? ask.rows : [];
  // "Người": the people asked for as chips, which may lose some and gain others from elsewhere. The members of this
  // unit among them move as before ("Rời" decides whether they leave); the others only join the target.
  const chipList: readonly ChipPerson[] =
    chipEdit && chipEdit.key === ask
      ? chipEdit.list
      : askedRows.map((row) => ({ id: row.id, name: row.name }));
  const askedById = new Map(askedRows.map((row) => [row.id, row]));
  const transferRows = chipList.flatMap(
    (person) => askedById.get(person.id) ?? [],
  );
  const joiners = chipList.filter((person) => !askedById.has(person.id));
  // Everyone leaving a primary unit takes the new one as primary anyway (the server's rule), so the box stays ticked.
  const primaryForced =
    leave &&
    !joiners.length &&
    transferRows.length > 0 &&
    transferRows.every((row) => row.isPrimary);
  const primaryChecked = primaryForced || makePrimary;
  const moveTitleValue = moveTitle.trim() === '' ? undefined : moveTitle.trim();
  // What the summary says besides who goes where: the job title, the seat, the primary unit.
  const moveDetail = [
    moveTitleValue === undefined
      ? t('org.transfer.detailKeep')
      : t('org.transfer.detailTitle', { title: moveTitleValue }),
    leave && seat !== 'member'
      ? t('org.transfer.detailSeat', {
          position: t(`org.positions.names.${seat}`).toLowerCase(),
        })
      : '',
    primaryChecked ? t('org.transfer.detailPrimary') : '',
  ].join('');
  const titleRows = ask?.kind === 'titles' ? ask.rows : [];

  return (
    <>
      {/* An empty unit has nothing to search or filter: the table's own line carries the one "Thêm người". */}
      {noOne ? null : (
        <TabToolbar
          search={{
            value: search,
            onSearch: setSearch,
            label: shownCounts
              ? t('org.membersTab.searchIn', { count: shownCounts.all })
              : t('org.members.search'),
            debounceMs: 250,
          }}
          end={addButton}
        >
          <SegmentedFilter
            label={t('org.positions.column')}
            value={filter}
            options={options}
            onChange={(next) => go({ mpos: next === 'all' ? null : next })}
          />
          {hasSubUnits ? (
            <span className='flex items-center gap-2'>
              <Switch
                id={`org-members-subtree-${unit.id}`}
                checked={subtree}
                onCheckedChange={(checked) =>
                  go({ msub: checked ? '1' : null })
                }
              />
              <Label
                htmlFor={`org-members-subtree-${unit.id}`}
                className='font-normal whitespace-nowrap'
              >
                {t('org.members.includeSubUnits')}
              </Label>
            </span>
          ) : null}
        </TabToolbar>
      )}
      <div
        data-slot='tab-body'
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-5',
          TOUCH_BUTTONS,
        )}
      >
        {refusal && !ask ? errorBlock : null}
        <DataTable<MemberRow>
          tableId='settings.org.members'
          columns={columns}
          data={rows}
          cardsBelow='md'
          getRowId={(row) =>
            `${row.id}:${row.unitId}:${row.isMember ? 'm' : 'p'}`
          }
          manualPagination
          rowCount={total}
          paginationState={page}
          onPaginationChange={setPage}
          pageSize={PAGE_SIZE}
          pageSizeOptions={[PAGE_SIZE]}
          pageBounds={{
            hasPrevious: page.pageIndex > 0,
            hasNext: request.data?.meta?.hasMore ?? false,
            countCapped: total === undefined,
          }}
          loading={!request.data && !request.error ? true : undefined}
          loadingIdentity={path}
          onRetry={request.reload}
          filtered={filtered}
          onClearFilters={() => {
            setSearch('');
            go({ mpos: null });
          }}
          emptyState={
            <EmptyLine
              action={
                editable ? (
                  <Button
                    variant='outline'
                    size='sm'
                    className='!border-primary !text-primary'
                    onClick={() => setAdding(true)}
                  >
                    <PlusIcon />
                    {t('org.add.open')}
                  </Button>
                ) : undefined
              }
            >
              {t('org.membersTab.empty')}
            </EmptyLine>
          }
          noResultsState={
            <EmptyLine
              action={
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => {
                    setSearch('');
                    go({ mpos: null });
                  }}
                >
                  {t('org.tree.clearFilters')}
                </Button>
              }
            >
              {t('org.membersTab.noMatch')}
            </EmptyLine>
          }
          bulkActions={
            editable && !subtree
              ? () => [
                  // Owner's review 2026-11-24 (components.md rule 8): moving, the job title and removal are the
                  // buttons; making this the primary unit is seldom used and waits under ⋯.
                  {
                    key: 'transfer',
                    label: t('org.membersTab.bulkTransfer'),
                    icon: ArrowRightLeftIcon,
                    onSelect: (selected) => {
                      setTarget(null);
                      setLeave(true);
                      setSeat('member');
                      setMoveTitle('');
                      setMakePrimary(true);
                      setAsk({
                        kind: 'transfer',
                        rows: selected
                          .map((row) => row.original)
                          .filter((row) => row.isMember),
                      });
                    },
                  },
                  {
                    key: 'title',
                    label: t('org.membersTab.bulkTitle'),
                    icon: PencilLineIcon,
                    onSelect: (selected) => {
                      setTitleDraft('');
                      setAsk({
                        kind: 'titles',
                        rows: selected
                          .map((row) => row.original)
                          .filter((row) => row.isMember),
                      });
                    },
                  },
                  {
                    key: 'remove',
                    label: t('org.membersTab.bulkRemove'),
                    icon: UserMinusIcon,
                    onSelect: (selected) =>
                      editor.askRemove(
                        selected
                          .map((row) => row.original)
                          .filter((row) => row.isMember)
                          .map(membershipOf),
                      ),
                  },
                  {
                    key: 'primary',
                    label: t('org.membersTab.bulkPrimary'),
                    icon: CheckIcon,
                    menu: true,
                    onSelect: (selected) =>
                      void startPrimaries(
                        selected
                          .map((row) => row.original)
                          .filter((row) => row.isMember),
                      ),
                  },
                ]
              : undefined
          }
          renderCard={renderCard}
        />
      </div>
      {editor.dialogs}
      {adding ? (
        <AddPeopleDialog
          unit={unit}
          onClose={() => setAdding(false)}
          onDone={reload}
        />
      ) : null}
      <ConfirmAction
        open={ask?.kind === 'head'}
        destructive={false}
        title={t('org.positions.replaceHeadTitle', { unit: unit.title })}
        description={
          ask?.kind === 'head'
            ? t('org.positions.replaceHeadDescription', {
                old: ask.old,
                name: ask.row.name,
              })
            : ''
        }
        confirmLabel={t('org.positions.replaceHeadConfirm')}
        error={ask?.kind === 'head' ? errorBlock : undefined}
        busy={busy}
        onCancel={() => setAsk(undefined)}
        onConfirm={() => {
          if (ask?.kind === 'head') void makeHead(ask.row);
        }}
      />
      <ConfirmAction
        open={ask?.kind === 'primaries'}
        destructive={false}
        title={t('org.members.replaceTitle', {
          count: ask?.kind === 'primaries' ? ask.losing.length : 0,
        })}
        description={
          ask?.kind === 'primaries' ? (
            <span className='flex flex-col gap-1'>
              <span>
                {t('org.members.replaceDescription', { unit: unit.title })}
              </span>
              {ask.losing.slice(0, 6).map((row) => (
                <span key={row.userId}>
                  {t('org.members.replaceLine', {
                    name: row.name,
                    from: row.title ?? row.unitId,
                    to: unit.title,
                  })}
                </span>
              ))}
            </span>
          ) : (
            ''
          )
        }
        confirmLabel={t('org.members.replaceConfirm')}
        error={ask?.kind === 'primaries' ? errorBlock : undefined}
        busy={busy}
        onCancel={() => setAsk(undefined)}
        onConfirm={() => {
          if (ask?.kind === 'primaries')
            void savePrimaries(ask.rows, ask.losing);
        }}
      />
      {ask?.kind === 'transfer' ? (
        <MoveDialog
          open
          onClose={() => setAsk(undefined)}
          busy={busy}
          eyebrow={t('org.dialog.transfer')}
          title={t('org.transfer.dialogTitle')}
          meta={<UnitToneChip id={unit.id} title={unit.title} />}
          subjects={chipList}
          subjectsField={
            <PeopleChipsField
              label={t('usersRedo.peopleField.label', {
                count: chipList.length,
              })}
              people={chipList}
              disabled={busy}
              onChange={(list) => setChipEdit({ key: ask, list })}
            />
          }
          subjectsDescription={t('org.transfer.description', {
            unit: unit.title,
          })}
          target={
            <FormField
              id='org-transfer-target'
              label={t('org.transfer.target')}
              error={
                target?.id === unit.id
                  ? t('org.errors.PARENT_CYCLE')
                  : undefined
              }
            >
              <OrgUnitPicker
                id='org-transfer-target'
                label={t('org.transfer.target')}
                value={target?.id ?? null}
                valueLabel={target?.title}
                valueHint={target?.above}
                onChange={(id, option) =>
                  setTarget(
                    id
                      ? {
                          id,
                          title: option?.title ?? id,
                          above: option?.path
                            .split(' / ')
                            .slice(0, -1)
                            .join(' / '),
                        }
                      : null,
                  )
                }
                invalid={target?.id === unit.id}
              />
            </FormField>
          }
          preview={
            target && target.id !== unit.id
              ? {
                  from: <UnitToneChip id={unit.id} title={unit.title} />,
                  to: <UnitToneChip id={target.id} title={target.title} />,
                  // The sentence names who goes where before the button is pressed (rule 13 of the settings redo).
                  note: t(
                    leave ? 'org.transfer.summary' : 'org.transfer.summaryAlso',
                    {
                      names: summaryNames(chipList),
                      from: unit.title,
                      to: target.title,
                      detail: moveDetail,
                    },
                  ),
                }
              : undefined
          }
          footer={{
            primary: {
              label: t(
                leave ? 'org.transfer.confirm' : 'org.transfer.confirmAlso',
              ),
              busy,
              disabled:
                !target || target.id === unit.id || chipList.length === 0,
              onClick: () => {
                if (!target) return;
                void (async () => {
                  // The members of this unit move (or are also added), then the others join the target.
                  const moved = transferRows.length
                    ? await transfer(
                        transferRows,
                        target.id,
                        target.title,
                        leave,
                        {
                          position: leave ? seat : 'member',
                          title: moveTitleValue,
                          primary: primaryChecked,
                        },
                      )
                    : true;
                  if (!moved || !joiners.length) return;
                  await editor.add(
                    { id: target.id, title: target.title },
                    joiners,
                    { primary: primaryChecked, title: moveTitle },
                  );
                  setAsk(undefined);
                })();
              },
            },
          }}
        >
          <div className='flex flex-col gap-2'>
            <span className='text-sm font-medium'>
              {t('org.positions.column')}
            </span>
            {leave ? (
              <SegmentedFilter
                label={t('org.positions.column')}
                value={seat}
                onChange={setSeat}
                options={MOVE_SEATS.map((value) => ({
                  value,
                  label: t(`org.positions.names.${value}`),
                }))}
              />
            ) : (
              <span className='text-sm text-muted-foreground'>
                {t('org.transfer.seatNeedsLeave', { unit: unit.title })}
              </span>
            )}
            {leave && seat === 'head' && transferRows.length > 1 ? (
              <p className='text-sm text-(--status-warning)'>
                {t('org.add.oneHead')}
              </p>
            ) : null}
          </div>
          <FormField
            id='org-transfer-title'
            label={t('org.transfer.titleLabel')}
          >
            <Input
              id='org-transfer-title'
              value={moveTitle}
              maxLength={100}
              placeholder={t('org.transfer.titlePlaceholder')}
              onChange={(event) => setMoveTitle(event.target.value)}
            />
          </FormField>
          <div className='flex items-start gap-2'>
            <Checkbox
              id='org-transfer-leave'
              className='mt-0.5'
              checked={leave}
              onCheckedChange={(checked) => setLeave(checked === true)}
            />
            <div className='flex flex-col gap-0.5'>
              <Label htmlFor='org-transfer-leave' className='font-normal'>
                {t('org.transfer.leave', { unit: unit.title })}
              </Label>
              <span className='text-sm text-muted-foreground'>
                {t('org.transfer.leaveHint')}
              </span>
            </div>
          </div>
          <div className='flex items-center gap-2'>
            <Checkbox
              id='org-transfer-primary'
              checked={primaryChecked}
              disabled={primaryForced}
              onCheckedChange={(checked) => setMakePrimary(checked === true)}
            />
            <Label htmlFor='org-transfer-primary' className='font-normal'>
              {t('org.transfer.primary')}
            </Label>
          </div>
        </MoveDialog>
      ) : null}
      {ask?.kind === 'titles' ? (
        <FormDialog
          open
          onClose={() => setAsk(undefined)}
          busy={busy}
          dirty={titleDraft.trim() !== ''}
          header={
            <OverlayHeader
              lead={
                <StackLead
                  people={titleRows.map((row) => ({
                    id: row.id,
                    name: row.name,
                  }))}
                />
              }
              eyebrow={t('org.dialog.titles')}
              title={t('org.membersTab.titlesTitle', {
                count: titleRows.length,
              })}
              description={t('org.membership.titleHint', { unit: unit.title })}
              meta={<UnitToneChip id={unit.id} title={unit.title} />}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: t('org.members.saveTitle'),
                form: 'org-members-titles-form',
                busy,
              }}
            />
          }
        >
          {errorBlock}
          <form
            id='org-members-titles-form'
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void saveTitles(titleRows);
            }}
          >
            <FormSection>
              <FormField
                id='org-members-titles'
                label={t('org.members.jobTitle')}
                hint={t('org.membership.titleHint', { unit: unit.title })}
              >
                <Input
                  id='org-members-titles'
                  value={titleDraft}
                  maxLength={100}
                  onChange={(event) => setTitleDraft(event.target.value)}
                />
              </FormField>
            </FormSection>
          </form>
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * A unit's chip in its identity tone. The tone needs the organisation's tree, so the read happens here and only while
 * a dialog that shows the chip is open, never on the members table itself (a re-render there would close a row menu).
 */
function UnitToneChip({
  id,
  title,
}: {
  readonly id: string;
  readonly title: string;
}): ReactElement {
  const unitTone = useUnitTone();
  return (
    <ToneChip tone={unitTone(id)} icon={Building2}>
      {title}
    </ToneChip>
  );
}
