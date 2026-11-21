import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { UsersRoundIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable, DataTableSearch, PersonCell } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { matchesSearch } from '#lib/search-text';

import { useSettingsData } from '../hooks.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import {
  orgErrorKey,
  PHONE_FULL_SCREEN,
  TOUCH_BUTTONS,
  type OrgMemberRow,
  type OrgPerson,
  type OrgUnitRow,
} from './model.js';
import { UserPicker } from './user-picker.js';

interface Replaced {
  readonly userId: string;
  readonly unitId: string | null;
  readonly title: string | null;
}

/** People about to lose another primary unit, with the name each goes by here. */
interface Losing extends Replaced {
  readonly name: string;
}

type Ask =
  | {
      readonly kind: 'add';
      readonly people: readonly OrgPerson[];
      readonly losing: readonly Losing[];
    }
  | {
      readonly kind: 'primary';
      readonly member: OrgMemberRow;
      readonly losing: Losing;
    }
  | { readonly kind: 'remove'; readonly members: readonly OrgMemberRow[] }
  | { readonly kind: 'title'; readonly member: OrgMemberRow };

/**
 * The Members tab (Organization redo 2026-11-21): the unit's direct members with avatar, job title, primary unit and
 * account state; adding several people at once with a title; removing several; and a question before anyone's primary
 * unit moves here from another unit (UX review F22).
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
  /** The tree's member counts follow. */
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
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
  const own = (member: OrgMemberRow) => (member.unitId ?? unit.id) === unit.id;
  const [adding, setAdding] = useState<readonly OrgPerson[]>([]);
  const [jobTitle, setJobTitle] = useState('');
  const [primary, setPrimary] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [ask, setAsk] = useState<Ask>();
  const [titleDraft, setTitleDraft] = useState('');
  const members = request.data?.data;
  const shown = useMemo(
    () =>
      (members ?? []).filter((member) =>
        matchesSearch(
          `${member.name} ${member.email} ${member.title ?? ''}`,
          search,
        ),
      ),
    [members, search],
  );
  const message = orgErrorKey(error);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      request.reload();
      onChanged();
      return true;
    } catch (next) {
      setError(next);
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** Who would lose another primary unit if this unit became theirs. */
  const losingOf = async (people: readonly OrgPerson[]): Promise<Losing[]> => {
    const response = await api.request<{ data: Replaced[] }>({
      path: 'org/primaryUnits',
      query: { userIds: people.map((person) => person.id).join(',') },
    });
    const names = new Map(people.map((person) => [person.id, person.name]));
    return response.data
      .filter((row) => row.unitId !== null && row.unitId !== unit.id)
      .map((row) => ({ ...row, name: names.get(row.userId) ?? row.userId }));
  };
  const replacedNote = (replaced: readonly Replaced[] | undefined) => {
    const moved = (replaced ?? []).filter(
      (row) => row.unitId !== null && row.unitId !== unit.id,
    );
    return moved.length
      ? t('org.members.primaryMoved', { count: moved.length })
      : undefined;
  };

  const add = async (people: readonly OrgPerson[]) => {
    const done = await run(async () => {
      const response = await api.request<{
        data?: { replacedPrimary?: Replaced[] };
      }>({
        path: base,
        method: 'POST',
        json: {
          userIds: people.map((person) => person.id),
          primary,
          ...(jobTitle.trim() ? { title: jobTitle.trim() } : {}),
        },
      });
      toaster.show({
        type: 'success',
        title: t('org.members.added', { count: people.length }),
        description: replacedNote(response?.data?.replacedPrimary),
      });
    });
    if (done) {
      setAdding([]);
      setJobTitle('');
      setPrimary(false);
      setAsk(undefined);
    }
  };
  const startAdd = async () => {
    if (!adding.length) return;
    if (!primary) return add(adding);
    setBusy(true);
    setError(undefined);
    try {
      const losing = await losingOf(adding);
      setBusy(false);
      if (losing.length) setAsk({ kind: 'add', people: adding, losing });
      else await add(adding);
    } catch (next) {
      setBusy(false);
      setError(next);
    }
  };
  const makePrimary = async (member: OrgMemberRow) => {
    const done = await run(async () => {
      const response = await api.request<{
        data?: { replacedPrimary?: Replaced[] };
      }>({
        path: `${base}/${encodeURIComponent(member.id)}/primary`,
        method: 'PUT',
      });
      toaster.show({
        type: 'success',
        title: t('org.members.primarySet', { name: member.name }),
        description: replacedNote(response?.data?.replacedPrimary),
      });
    });
    if (done) setAsk(undefined);
  };
  const startPrimary = async (member: OrgMemberRow) => {
    setBusy(true);
    setError(undefined);
    try {
      const [losing] = await losingOf([member]);
      setBusy(false);
      if (losing) setAsk({ kind: 'primary', member, losing });
      else await makePrimary(member);
    } catch (next) {
      setBusy(false);
      setError(next);
    }
  };
  const remove = async (people: readonly OrgMemberRow[]) => {
    const done = await run(async () => {
      await api.request({
        path: `${base}/remove`,
        method: 'POST',
        json: { userIds: people.map((person) => person.id) },
      });
      toaster.show({
        type: 'success',
        title: t('org.members.removedMany', { count: people.length }),
      });
    });
    if (done) setAsk(undefined);
  };
  const saveTitle = async (member: OrgMemberRow) => {
    const done = await run(async () => {
      await api.request({
        path: `${base}/${encodeURIComponent(member.id)}`,
        method: 'PATCH',
        json: { title: titleDraft.trim() || null },
      });
      toaster.show({
        type: 'success',
        title: t('org.members.titleSaved', { name: member.name }),
      });
    });
    if (done) setAsk(undefined);
  };

  const rowActions = (member: OrgMemberRow) =>
    canUpdate && own(member) ? (
      <RowActions
        label={t('org.members.actionsFor', { name: member.name })}
        actions={[
          !member.isPrimary && {
            key: 'primary',
            label: t('org.members.makePrimary'),
            disabled: busy,
            onClick: () => void startPrimary(member),
          },
          {
            key: 'title',
            label: t('org.members.editTitle'),
            disabled: busy,
            onClick: () => {
              setTitleDraft(member.title ?? '');
              setAsk({ kind: 'title', member });
            },
          },
          {
            key: 'remove',
            label: t('org.members.remove'),
            destructive: true,
            disabled: busy,
            onClick: () => setAsk({ kind: 'remove', members: [member] }),
          },
        ]}
      />
    ) : null;
  const nameCell = (member: OrgMemberRow) => (
    <PersonCell
      id={member.id}
      name={member.name}
      primary={
        canReadUsers ? (
          <RecordLink to={`/settings/users/${encodeURIComponent(member.id)}`}>
            {member.name}
          </RecordLink>
        ) : (
          member.name
        )
      }
      secondary={member.email}
    />
  );

  const columns: ColumnDef<OrgMemberRow>[] = [
    {
      id: 'name',
      accessorFn: (row) => row.name,
      header: t('org.members.name'),
      meta: { label: t('org.members.name') },
      enableHiding: false,
      cell: ({ row }) => nameCell(row.original),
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
            {t('org.members.noTitle')}
          </span>
        ),
    },
    ...(wide
      ? [
          {
            id: 'unit',
            accessorFn: (row: OrgMemberRow) => row.unitTitle ?? '',
            header: t('org.members.unit'),
            meta: { label: t('org.members.unit') },
            cell: ({ row }: { row: { original: OrgMemberRow } }) => (
              <span className='line-clamp-2 break-words'>
                {row.original.unitTitle}
              </span>
            ),
          } satisfies ColumnDef<OrgMemberRow>,
        ]
      : []),
    {
      id: 'primary',
      accessorFn: (row) => (row.isPrimary ? 0 : 1),
      header: t('org.members.primary'),
      meta: { label: t('org.members.primary') },
      cell: ({ row }) =>
        row.original.isPrimary ? (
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
        row.original.disabled ? (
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

  const askBlock = message ? (
    <Alert variant='destructive'>
      <AlertDescription>{t(message)}</AlertDescription>
    </Alert>
  ) : (
    <SettingsError error={error} />
  );

  return (
    <div className='flex flex-col gap-4'>
      {ask ? null : askBlock}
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
                disabled={busy}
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
                disabled={busy}
                onChange={(event) => setJobTitle(event.target.value)}
              />
            </div>
            {/* The header's "Add unit" is the view's one primary action (L2): this one is outlined. */}
            <PendingButton
              variant='outline'
              busy={busy && !ask}
              disabled={!adding.length}
              onClick={() => void startAdd()}
            >
              {t('org.members.add')}
            </PendingButton>
          </div>
          <div className='flex items-start gap-2'>
            <Checkbox
              id='org-member-primary'
              checked={primary}
              disabled={busy}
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
      <DataTable<OrgMemberRow>
        tableId='settings.org.members'
        columns={columns}
        // Cards below 1280px: the pane beside the tree is too narrow for the columns on a tablet.
        cardsBelow='xl'
        data={shown}
        getRowId={(row) => (wide ? `${row.id}:${row.unitId}` : row.id)}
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
          // Removing applies to this unit's members, so the whole-branch list has no bulk actions.
          canUpdate && !wide
            ? () => [
                {
                  key: 'remove',
                  label: t('org.members.remove'),
                  destructive: {
                    title: t('org.members.removeManyTitle'),
                    description: t('org.members.removeDescription', {
                      unit: unit.title,
                    }),
                    confirmLabel: t('org.members.remove'),
                  },
                  onSelect: (rows) => remove(rows.map((row) => row.original)),
                },
              ]
            : undefined
        }
        // A phone shows each member as a card, the row menu at its corner (mobile.md M3.1).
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
              <span className='truncate text-muted-foreground'>
                {row.original.email}
              </span>
              {wide ? (
                <span className='line-clamp-2 break-words'>
                  {row.original.unitTitle}
                </span>
              ) : null}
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
      {ask?.kind === 'add' || ask?.kind === 'primary' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setAsk(undefined);
          }}
        >
          <AlertDialogContent className={TOUCH_BUTTONS}>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('org.members.replaceTitle', {
                  count: ask.kind === 'add' ? ask.losing.length : 1,
                })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('org.members.replaceDescription', { unit: unit.title })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {askBlock}
            <ul className='flex max-h-56 flex-col gap-2 overflow-y-auto text-sm'>
              {(ask.kind === 'add' ? ask.losing : [ask.losing]).map((row) => (
                <li key={row.userId} className='flex items-center gap-2'>
                  <PersonAvatar
                    id={row.userId}
                    name={row.name}
                    size={24}
                    decorative
                  />
                  <span className='min-w-0'>
                    {t('org.members.replaceLine', {
                      name: row.name,
                      from: row.title ?? row.unitId,
                      to: unit.title,
                    })}
                  </span>
                </li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>
                {t('settings.cancel')}
              </AlertDialogCancel>
              <PendingButton
                busy={busy}
                onClick={() =>
                  void (ask.kind === 'add'
                    ? add(ask.people)
                    : makePrimary(ask.member))
                }
              >
                {t('org.members.replaceConfirm')}
              </PendingButton>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
      {ask?.kind === 'title' ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setAsk(undefined);
          }}
        >
          <DialogContent
            className={cn('sm:max-w-md', PHONE_FULL_SCREEN, TOUCH_BUTTONS)}
          >
            <DialogHeader>
              <DialogTitle>
                {t('org.members.editTitleFor', { name: ask.member.name })}
              </DialogTitle>
              <DialogDescription>
                {t('org.members.titleHint')}
              </DialogDescription>
            </DialogHeader>
            {askBlock}
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='org-member-title-edit'>
                {t('org.members.jobTitle')}
              </Label>
              <Input
                id='org-member-title-edit'
                value={titleDraft}
                maxLength={100}
                autoFocus
                onChange={(event) => setTitleDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveTitle(ask.member);
                }}
              />
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setAsk(undefined)}
              >
                {t('settings.cancel')}
              </Button>
              <PendingButton
                busy={busy}
                onClick={() => void saveTitle(ask.member)}
              >
                {t('org.members.saveTitle')}
              </PendingButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmAction
        open={ask?.kind === 'remove'}
        title={
          ask?.kind === 'remove' && ask.members.length === 1
            ? t('org.members.removeTitle', { name: ask.members[0]?.name ?? '' })
            : t('org.members.removeManyTitle')
        }
        description={t('org.members.removeDescription', { unit: unit.title })}
        confirmLabel={t('org.members.remove')}
        error={ask?.kind === 'remove' ? askBlock : undefined}
        busy={busy}
        onCancel={() => setAsk(undefined)}
        onConfirm={() => {
          if (ask?.kind === 'remove') void remove(ask.members);
        }}
      />
    </div>
  );
}
