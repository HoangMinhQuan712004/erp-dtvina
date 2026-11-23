import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { UsersRoundIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import type { UnitIntake } from '#components/assignment/model';
import { DataTable, DataTableSearch, PersonCell } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import { RowActions, type RowAction } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { matchesSearch } from '#lib/search-text';
import { useListData } from '#hooks/use-list-data';

import { useSettingsData } from '../hooks.js';
import { useUndoableChange } from '../permissions/undo-change.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { useMembershipEditor, type Membership } from './membership.js';
import {
  orgErrorKey,
  type OrgMemberRow,
  type OrgPerson,
  type OrgUnitRow,
} from './model.js';
import { UserPicker } from './user-picker.js';

/** A position in the unit (access-redesign.md, "Từ ngữ": Vị trí). Thành viên is shown when none of these. */
export type UnitPosition = 'head' | 'deputy' | 'dispatcher';

/** A row of the tab: a membership, or a head, deputy or dispatcher who is not a member. */
interface PeopleRow extends OrgMemberRow {
  readonly member: boolean;
  readonly positions: readonly UnitPosition[];
}

const POSITION_TONE = {
  head: 'info',
  deputy: 'info',
  dispatcher: 'warning',
} as const;

type PositionAsk = {
  readonly kind: 'head';
  readonly row: PeopleRow;
  readonly old: OrgPerson;
} | null;

/**
 * Thành viên (access-redesign.md, "Tab Thành viên"): the one place that answers "who is here, in which position". One
 * row per person with their Vị trí (Trưởng, Phó, Điều phối, Thành viên; several at once), job title and primary unit; a
 * head, deputy or dispatcher who is not a member still has a row, marked so. Each row's menu sets the positions
 * (`PATCH /org/units/:id` for head and deputies, the unit's intake for dispatchers) and the membership (the shared
 * editor of the profile's Đơn vị tab). Every change is saved at once with Hoàn tác. The head is never a deputy too
 * (`HEAD_IS_DEPUTY`); head and deputies dispatch by default, so Điều phối marks only the people added.
 */
export function UnitMembers({
  unit,
  canUpdate,
  hasSubUnits = false,
  onChanged,
}: {
  readonly unit: OrgUnitRow;
  readonly canUpdate: boolean;
  /** Offers the switch that lists the members of every unit below as well. */
  readonly hasSubUnits?: boolean;
  /** The tree's member counts, head and deputies follow. */
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useUndoableChange();
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  const base = `org/units/${encodeURIComponent(unit.id)}/members`;
  // The whole branch: one row per membership, each naming its unit. Only this unit's rows are changed here.
  const [branch, setBranch] = useState(false);
  const wide = branch && hasSubUnits;
  const request = useSettingsData<{ data: OrgMemberRow[] }>(
    wide ? `${base}?scope=subtree` : base,
  );
  const intakePath = `work/units/${encodeURIComponent(unit.id)}/intake`;
  const intake = useListData<{ data: UnitIntake }>(intakePath);
  const reload = () => {
    request.reload();
    intake.reload();
    onChanged();
  };
  const editor = useMembershipEditor({ onChanged: reload });
  const own = (row: OrgMemberRow) => (row.unitId ?? unit.id) === unit.id;
  const [adding, setAdding] = useState<readonly OrgPerson[]>([]);
  const [jobTitle, setJobTitle] = useState('');
  const [primary, setPrimary] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [ask, setAsk] = useState<PositionAsk>(null);
  const members = request.data?.data;
  const dispatchers = useMemo(
    () =>
      (intake.data?.data.dispatchers ?? []).filter((person) => !person.default),
    [intake.data],
  );

  const rows = useMemo<PeopleRow[]>(() => {
    if (!members) return [];
    const positionsOf = (id: string): UnitPosition[] => [
      ...(unit.head?.id === id ? (['head'] as const) : []),
      ...(unit.deputies.some((person) => person.id === id)
        ? (['deputy'] as const)
        : []),
      ...(dispatchers.some((person) => person.id === id)
        ? (['dispatcher'] as const)
        : []),
    ];
    const here = (row: OrgMemberRow) => (row.unitId ?? unit.id) === unit.id;
    const list: PeopleRow[] = members.map((row) => ({
      ...row,
      member: true,
      positions: here(row) ? positionsOf(row.id) : [],
    }));
    const listed = new Set(
      members.filter((row) => here(row)).map((row) => row.id),
    );
    // Heads, deputies and dispatchers who are not members still have a row (access-redesign.md).
    for (const person of [
      ...(unit.head ? [unit.head] : []),
      ...unit.deputies,
      ...dispatchers,
    ]) {
      if (listed.has(person.id)) continue;
      listed.add(person.id);
      list.push({
        id: person.id,
        name: person.name,
        email: '',
        isPrimary: false,
        title: null,
        disabled: false,
        unitId: unit.id,
        unitTitle: unit.title,
        member: false,
        positions: positionsOf(person.id),
      });
    }
    return list;
  }, [members, dispatchers, unit.head, unit.deputies, unit.id, unit.title]);
  const shown = useMemo(
    () =>
      rows.filter((row) =>
        matchesSearch(`${row.name} ${row.email} ${row.title ?? ''}`, search),
      ),
    [rows, search],
  );
  const membershipOf = (row: PeopleRow): Membership => ({
    unitId: row.unitId ?? unit.id,
    unitTitle: row.unitTitle ?? unit.title,
    userId: row.id,
    name: row.name,
    isPrimary: row.isPrimary,
    title: row.title ?? null,
  });

  // Positions: saved at once, Hoàn tác writes back what was there.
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
      setAsk(null);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  const leaders =
    (headId: string | null, deputyIds: readonly string[]) => async () => {
      await api.request({
        path: `org/units/${encodeURIComponent(unit.id)}`,
        method: 'PATCH',
        json: { headId, deputyIds },
      });
    };
  const before = leaders(
    unit.head?.id ?? null,
    unit.deputies.map((person) => person.id),
  );
  const deputyIds = unit.deputies.map((person) => person.id);
  /** The unit's intake with another list of dispatchers; everything else as stored now. */
  const withDispatchers =
    (ids: (current: string[]) => string[]) => async () => {
      const { data } = await api.request<{ data: UnitIntake }>({
        path: intakePath,
      });
      const current = data.dispatchers
        .filter((person) => !person.default)
        .map((person) => person.id);
      await api.request({
        path: intakePath,
        method: 'PUT',
        json: {
          mode: data.mode,
          assigneeId:
            data.mode === 'direct' ? (data.assignee?.id ?? null) : null,
          autoMode: data.mode === 'auto' ? data.autoMode : null,
          dispatcherIds: [...new Set(ids(current))],
          autoAssigneeIds:
            data.mode === 'auto'
              ? data.autoAssignees.map((person) => person.id)
              : [],
        },
      });
    };
  const makeHead = (row: PeopleRow) =>
    run(
      leaders(
        row.id,
        deputyIds.filter((id) => id !== row.id),
      ),
      before,
      t('org.positions.headSet', { name: row.name, unit: unit.title }),
    );
  const positionMenu = (row: PeopleRow): RowAction[] => {
    const isHead = row.positions.includes('head');
    const isDeputy = row.positions.includes('deputy');
    const isDispatcher = row.positions.includes('dispatcher');
    const items: RowAction[] = [];
    if (!isHead)
      items.push({
        key: 'head',
        label: t('org.positions.makeHead'),
        disabled: busy,
        onClick: () => {
          if (unit.head) setAsk({ kind: 'head', row, old: unit.head });
          else void makeHead(row);
        },
      });
    if (!isHead && !isDeputy)
      items.push({
        key: 'deputy',
        label: t('org.positions.addDeputy'),
        disabled: busy,
        onClick: () =>
          void run(
            leaders(unit.head?.id ?? null, [...deputyIds, row.id]),
            before,
            t('org.positions.deputyAdded', {
              name: row.name,
              unit: unit.title,
            }),
          ),
      });
    if (!isHead && !isDeputy && !isDispatcher)
      items.push({
        key: 'dispatcher',
        label: t('org.positions.addDispatcher'),
        disabled: busy,
        onClick: () =>
          void run(
            withDispatchers((current) => [...current, row.id]),
            withDispatchers((current) => current.filter((id) => id !== row.id)),
            t('org.positions.dispatcherAdded', {
              name: row.name,
              unit: unit.title,
            }),
          ),
      });
    for (const position of row.positions)
      items.push({
        key: `drop-${position}`,
        label: t('org.positions.drop', {
          position: t(`org.positions.names.${position}`),
        }),
        disabled: busy,
        onClick: () =>
          void (position === 'dispatcher'
            ? run(
                withDispatchers((current) =>
                  current.filter((id) => id !== row.id),
                ),
                withDispatchers((current) => [...current, row.id]),
                t('org.positions.dropped', {
                  name: row.name,
                  position: t(`org.positions.names.${position}`),
                }),
              )
            : run(
                position === 'head'
                  ? leaders(null, deputyIds)
                  : leaders(
                      unit.head?.id ?? null,
                      deputyIds.filter((id) => id !== row.id),
                    ),
                before,
                t('org.positions.dropped', {
                  name: row.name,
                  position: t(`org.positions.names.${position}`),
                }),
              )),
      });
    return items;
  };

  const rowActions = (row: PeopleRow) =>
    canUpdate && own(row) ? (
      <RowActions
        label={t('org.members.actionsFor', { name: row.name })}
        actions={[
          ...positionMenu(row),
          ...(row.member ? editor.menu(membershipOf(row)) : []),
        ]}
      />
    ) : null;
  const nameCell = (row: PeopleRow) => (
    <PersonCell
      id={row.id}
      name={row.name}
      primary={
        canReadUsers ? (
          <RecordLink to={`/settings/users/${encodeURIComponent(row.id)}`}>
            {row.name}
          </RecordLink>
        ) : (
          row.name
        )
      }
      secondary={row.email || undefined}
    />
  );
  const positionsCell = (row: PeopleRow) => (
    <span className='flex flex-wrap items-center gap-1'>
      {row.positions.map((position) => (
        <StatusBadge key={position} tone={POSITION_TONE[position]} size='sm'>
          {t(`org.positions.names.${position}`)}
        </StatusBadge>
      ))}
      {row.member ? (
        row.positions.length ? null : (
          <StatusBadge tone='neutral' size='sm'>
            {t('org.positions.names.member')}
          </StatusBadge>
        )
      ) : (
        <span className='text-xs text-muted-foreground'>
          {t('org.positions.notMember')}
        </span>
      )}
    </span>
  );

  const columns: ColumnDef<PeopleRow>[] = [
    {
      id: 'name',
      accessorFn: (row) => row.name,
      header: t('org.members.name'),
      meta: { label: t('org.members.name') },
      enableHiding: false,
      cell: ({ row }) => nameCell(row.original),
    },
    {
      id: 'position',
      accessorFn: (row) =>
        row.positions.includes('head')
          ? 0
          : row.positions.includes('deputy')
            ? 1
            : row.positions.includes('dispatcher')
              ? 2
              : 3,
      header: t('org.positions.column'),
      meta: { label: t('org.positions.column') },
      cell: ({ row }) => positionsCell(row.original),
    },
    {
      id: 'title',
      accessorFn: (row) => row.title ?? '',
      header: t('org.members.jobTitle'),
      meta: { label: t('org.members.jobTitle') },
      cell: ({ row }) =>
        row.original.title ? (
          <span className='truncate'>{row.original.title}</span>
        ) : (
          <span className='text-muted-foreground'>
            {row.original.member ? t('org.members.noTitle') : ''}
          </span>
        ),
    },
    ...(wide
      ? [
          {
            id: 'unit',
            accessorFn: (row: PeopleRow) => row.unitTitle ?? '',
            header: t('org.members.unit'),
            meta: { label: t('org.members.unit') },
            cell: ({ row }: { row: { original: PeopleRow } }) => (
              <span className='line-clamp-2 break-words'>
                {row.original.unitTitle}
              </span>
            ),
          } satisfies ColumnDef<PeopleRow>,
        ]
      : []),
    {
      id: 'primary',
      accessorFn: (row) => (row.isPrimary ? 0 : 1),
      header: t('org.members.primary'),
      meta: { label: t('org.members.primary') },
      cell: ({ row }) =>
        !row.original.member ? null : row.original.isPrimary ? (
          <StatusBadge tone='info'>{t('org.members.primaryUnit')}</StatusBadge>
        ) : (
          <span className='text-muted-foreground'>
            {t('org.members.otherUnit')}
          </span>
        ),
    },
    {
      id: 'account',
      accessorFn: (row) => (row.disabled ? 1 : 0),
      header: t('org.members.account'),
      meta: { label: t('org.members.account') },
      cell: ({ row }) =>
        !row.original.member ? null : row.original.disabled ? (
          <StatusBadge tone='danger'>{t('org.members.disabled')}</StatusBadge>
        ) : (
          <StatusBadge tone='success'>{t('org.members.enabled')}</StatusBadge>
        ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('org.members.actions')}</span>,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => rowActions(row.original),
    },
  ];

  const message = orgErrorKey(error ?? editor.error);
  const refusal = error ?? editor.error;

  return (
    <div className='flex flex-col gap-4'>
      {message ? (
        <Alert variant='destructive'>
          <AlertDescription>{t(message)}</AlertDescription>
        </Alert>
      ) : (
        <SettingsError error={refusal} />
      )}
      {request.error ? (
        <SettingsError error={request.error} retry={request.reload} />
      ) : null}
      {canUpdate ? (
        <div className='flex flex-col gap-3 rounded-xl border p-3'>
          <div className='grid gap-2 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] @2xl:items-end'>
            <div className='flex min-w-0 flex-col gap-1.5'>
              <Label htmlFor='org-member-pick'>{t('org.members.pick')}</Label>
              <UserPicker
                id='org-member-pick'
                label={t('org.members.pick')}
                placeholder={t('org.members.pickPlaceholder')}
                multiple
                purpose='member'
                unitId={unit.id}
                value={adding}
                exclude={members?.map((member) => member.id)}
                disabled={editor.busy}
                onChange={setAdding}
              />
            </div>
            <div className='flex min-w-0 flex-col gap-1.5'>
              <Label htmlFor='org-member-title'>
                {t('org.members.jobTitle')}
              </Label>
              <Input
                id='org-member-title'
                value={jobTitle}
                maxLength={100}
                placeholder={t('org.members.titlePlaceholder')}
                disabled={editor.busy}
                onChange={(event) => setJobTitle(event.target.value)}
              />
            </div>
            {/* The header's "Add unit" is the view's one primary action (L2): this one is outlined. */}
            <PendingButton
              variant='outline'
              busy={editor.busy}
              disabled={!adding.length}
              onClick={() =>
                void editor
                  .add({ id: unit.id, title: unit.title }, adding, {
                    primary,
                    title: jobTitle,
                  })
                  .then((added) => {
                    if (!added) return;
                    setAdding([]);
                    setJobTitle('');
                    setPrimary(false);
                  })
              }
            >
              {t('org.members.add')}
            </PendingButton>
          </div>
          <div className='flex items-start gap-2'>
            <Checkbox
              id='org-member-primary'
              checked={primary}
              disabled={editor.busy}
              onCheckedChange={(checked) => setPrimary(checked === true)}
            />
            <Label
              htmlFor='org-member-primary'
              className='flex-col items-start gap-0.5 font-normal'
            >
              <span>{t('org.members.asPrimary')}</span>
              <span className='text-xs text-muted-foreground'>
                {t('org.members.hint')}
              </span>
            </Label>
          </div>
        </div>
      ) : null}
      {hasSubUnits ? (
        <div className='flex items-center gap-2'>
          <Switch
            id={`org-members-branch-${unit.id}`}
            checked={branch}
            onCheckedChange={setBranch}
          />
          <Label
            htmlFor={`org-members-branch-${unit.id}`}
            className='font-normal'
          >
            {t('org.members.includeSubUnits')}
          </Label>
        </div>
      ) : null}
      <DataTable<PeopleRow>
        tableId='settings.org.members'
        columns={columns}
        // Cards below 1280px: the pane beside the tree is too narrow for the columns on a tablet.
        cardsBelow='xl'
        data={shown}
        getRowId={(row) =>
          `${row.id}:${row.unitId ?? unit.id}:${row.member ? 'm' : 'p'}`
        }
        loading={!members && !request.error}
        loadingIdentity={wide ? `${base}?scope=subtree` : base}
        search={
          <DataTableSearch
            value={search}
            onSearch={setSearch}
            label={t('org.members.search')}
            placeholder={t('org.members.search')}
          />
        }
        filtered={search.trim().length > 0}
        onClearFilters={() => setSearch('')}
        emptyState={
          <EmptyState
            icon={UsersRoundIcon}
            tone='teal'
            title={t('org.members.emptyTitle')}
            description={
              canUpdate
                ? t('org.members.emptyDescription')
                : t('org.members.emptyReadOnly')
            }
          />
        }
        bulkActions={
          // Leaving applies to this unit's members, so the whole-branch list has no bulk actions.
          canUpdate && !wide
            ? () => [
                {
                  key: 'remove',
                  label: t('org.membership.leave'),
                  onSelect: (selected) =>
                    editor.askRemove(
                      selected
                        .map((row) => row.original)
                        .filter((row) => row.member)
                        .map(membershipOf),
                    ),
                },
              ]
            : undefined
        }
        // A phone shows each person as a card, the row menu at its corner (mobile.md M3.1).
        renderCard={(row, parts) => (
          <div className='flex items-start gap-3 rounded-lg border bg-card p-3 text-sm'>
            <PersonAvatar
              id={row.original.id}
              name={row.original.name}
              size={32}
              decorative
            />
            <div className='flex min-w-0 flex-1 flex-col gap-1'>
              <span className='truncate font-semibold'>
                {row.original.name}
              </span>
              {row.original.email ? (
                <span className='truncate text-muted-foreground'>
                  {row.original.email}
                </span>
              ) : null}
              {wide ? (
                <span className='line-clamp-2 break-words'>
                  {row.original.unitTitle}
                </span>
              ) : null}
              {positionsCell(row.original)}
              <span className='flex flex-wrap items-center gap-2'>
                {row.original.title ? <span>{row.original.title}</span> : null}
                {row.original.isPrimary ? (
                  <StatusBadge tone='info' size='sm'>
                    {t('org.members.primaryUnit')}
                  </StatusBadge>
                ) : null}
                {row.original.disabled ? (
                  <StatusBadge tone='danger' size='sm'>
                    {t('org.members.disabled')}
                  </StatusBadge>
                ) : null}
              </span>
            </div>
            {parts.actions}
          </div>
        )}
      />
      {editor.dialogs}
      <ConfirmAction
        open={ask?.kind === 'head'}
        destructive={false}
        title={t('org.positions.replaceHeadTitle', {
          unit: unit.title,
        })}
        description={
          ask
            ? t('org.positions.replaceHeadDescription', {
                old: ask.old.name,
                name: ask.row.name,
              })
            : ''
        }
        confirmLabel={t('org.positions.makeHead')}
        busy={busy}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          if (ask) void makeHead(ask.row);
        }}
      />
    </div>
  );
}
