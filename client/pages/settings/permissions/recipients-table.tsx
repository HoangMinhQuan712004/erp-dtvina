import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { Pencil, X } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DataTable,
  PersonCell,
  type DataTableCardParts,
} from '#components/data-table';
import { RecordLink } from '#components/record-link';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { useFeatureOff } from '#lib/features';
import { cn } from 'cn';

import { useTitle, useViaChipLabel, VIA_TONES } from './data.js';
import type { AssignmentVia, RoleRecipient, UnitRef } from './model.js';
import { useProfileLink } from '../user-admin/profile-link.js';

const NO_UNITS: readonly UnitRef[] = [];
const ORG_UNITS = { type: 'settings', id: 'org.units' } as const;
const USERS = { type: 'user', id: '*' } as const;

export interface RecipientActions {
  /** Changes may be made: the Gỡ button and the ✎ on a direct label. */
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onRemove: (person: RoleRecipient, units: readonly UnitRef[]) => void;
  readonly onEditUnits: (
    person: RoleRecipient,
    units: readonly UnitRef[],
  ) => void;
}

const viaKey = (via: AssignmentVia) =>
  via.kind === 'unit' ? `unit-${via.unitId}` : via.kind;

/** Where the way a person receives a role is changed: a unit, or the unit a head or deputy holds. */
function placeOf(via: AssignmentVia): string | undefined {
  if (via.kind === 'unit') return via.unitId;
  if ((via.kind === 'head' || via.kind === 'deputy') && via.units?.length)
    return via.units[0].id;
  return undefined;
}

/**
 * Người nhận (roles-page-ui.md, mục 5): one table of everyone who actually receives the role, one row per person,
 * from `GET …/recipients` (searched, filtered and paged by the server). Each way is a chip in its fixed tone; a direct
 * one has ✎ for its units and the row a Gỡ button, any other way links to the unit where it is changed. The name opens
 * the person's profile at Quyền; the address is in its tooltip, never under the name. A phone shows cards.
 */
export function RecipientsTable({
  rows,
  total,
  pagination,
  onPaginationChange,
  loading,
  loadingIdentity,
  error,
  onRetry,
  filtered,
  onClearFilters,
  actions,
}: {
  readonly rows: readonly RoleRecipient[];
  readonly total: number;
  readonly pagination: PaginationState;
  readonly onPaginationChange: (next: PaginationState) => void;
  readonly loading: boolean;
  readonly loadingIdentity: string;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly filtered: boolean;
  readonly onClearFilters: () => void;
  readonly actions: RecipientActions;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const short = useFeatureOff('fullEntry');
  const titleOf = useTitle();
  const chipLabel = useViaChipLabel();
  const canOpenProfile = useCan({ resource: USERS, action: 'read' }).can;
  const profileLink = useProfileLink();
  const canOpenUnit = useCan({ resource: ORG_UNITS, action: 'read' }).can;
  const { editable, busy, onRemove, onEditUnits } = actions;
  // Two people with one name on the page are told apart by their address, the only second line a row gets.
  const repeated = useMemo(() => {
    const seen = new Map<string, number>();
    for (const row of rows) seen.set(row.name, (seen.get(row.name) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([key]) => key));
  }, [rows]);
  const secondary = useCallback(
    (person: RoleRecipient) =>
      repeated.has(person.name) ? (person.email ?? undefined) : undefined,
    [repeated],
  );

  const chips = useCallback(
    (person: RoleRecipient) => (
      <span className='flex flex-wrap items-center gap-1'>
        {person.via.map((via) => {
          const label = chipLabel(via);
          const tone = VIA_TONES[via.kind];
          if (via.kind === 'direct')
            return editable ? (
              <button
                key={viaKey(via)}
                type='button'
                disabled={busy}
                aria-label={t('permissionAdmin.units.editFor', {
                  name: person.name,
                })}
                title={t('permissionAdmin.units.editFor', {
                  name: person.name,
                })}
                className='rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60'
                onClick={() => onEditUnits(person, via.units ?? NO_UNITS)}
              >
                <ToneChip tone={tone} className='cursor-pointer'>
                  <span className='inline-flex items-center gap-1'>
                    {label}
                    <Pencil aria-hidden='true' className='size-3' />
                  </span>
                </ToneChip>
              </button>
            ) : (
              <ToneChip key={viaKey(via)} tone={tone}>
                {label}
              </ToneChip>
            );
          const place = canOpenUnit ? placeOf(via) : undefined;
          return place ? (
            <Link
              key={viaKey(via)}
              to={{
                pathname: '/settings/organization',
                search: `?unit=${encodeURIComponent(place)}`,
              }}
              className='rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'
              title={t('permissionAdmin.recipients.openUnit')}
            >
              <ToneChip tone={tone}>{label}</ToneChip>
            </Link>
          ) : (
            <ToneChip key={viaKey(via)} tone={tone}>
              {label}
            </ToneChip>
          );
        })}
      </span>
    ),
    [busy, canOpenUnit, chipLabel, editable, onEditUnits, t],
  );

  const removeButton = useCallback(
    (person: RoleRecipient) => {
      const direct = person.via.find((via) => via.kind === 'direct');
      if (!direct || !editable) return null;
      const label = t('permissionAdmin.assign.remove', { name: person.name });
      // At the right end of the row, under the column settings button, where every table keeps its row actions.
      return (
        <div className='flex justify-end'>
          <Button
            variant='ghost'
            size='icon-sm'
            disabled={busy}
            aria-label={label}
            title={label}
            onClick={() =>
              onRemove(
                person,
                direct.kind === 'direct'
                  ? (direct.units ?? NO_UNITS)
                  : NO_UNITS,
              )
            }
          >
            <X />
          </Button>
        </div>
      );
    },
    [busy, editable, onRemove, t],
  );

  const name = useCallback(
    (person: RoleRecipient) =>
      canOpenProfile ? (
        <RecordLink
          to={profileLink(person.userId, 'access')}
          title={person.email ?? undefined}
        >
          {person.name}
        </RecordLink>
      ) : (
        <span title={person.email ?? undefined}>{person.name}</span>
      ),
    [canOpenProfile, profileLink],
  );

  const columns = useMemo<ColumnDef<RoleRecipient>[]>(
    () => [
      {
        id: 'person',
        accessorFn: (row) => row.name,
        header: t('permissionAdmin.assignees.person'),
        enableSorting: false,
        cell: ({ row }) => (
          <PersonCell
            id={row.original.userId}
            name={row.original.name}
            size={24}
            primary={name(row.original)}
            secondary={secondary(row.original)}
          />
        ),
      },
      {
        id: 'via',
        accessorFn: (row) => row.via.map((via) => via.kind).join(','),
        header: t('permissionAdmin.assignees.source'),
        enableSorting: false,
        meta: { plain: true },
        cell: ({ row }) => chips(row.original),
      },
      {
        id: 'actions',
        header: () => (
          <span className='sr-only'>
            {t('permissionAdmin.recipients.actions')}
          </span>
        ),
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => removeButton(row.original),
      },
    ],
    [chips, name, removeButton, secondary, t],
  );

  // The short edition reads like a staff list (mo-vt-9-nguoi): who, where, what else they hold, since when. How a
  // person receives the role stays a column to switch on, and is what stands in place of "Bỏ vai trò" when it came
  // through a group.
  const otherRoles = useCallback(
    (person: RoleRecipient) =>
      person.otherRoles?.length ? (
        person.otherRoles
          .map((role) => titleOf(role.title as never, role.key))
          .join(', ')
      ) : (
        <span className='text-muted-foreground'>
          {t('shortForms.rolePage.holders.none')}
        </span>
      ),
    [t, titleOf],
  );
  const day = useCallback(
    (person: RoleRecipient) =>
      person.since
        ? new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          }).format(new Date(person.since))
        : '',
    [i18n.language],
  );
  const position = useCallback(
    (person: RoleRecipient) =>
      person.position
        ? t(`shortForms.userCells.positions.${person.position}`)
        : '',
    [t],
  );
  const takeAway = useCallback(
    (person: RoleRecipient) => {
      const direct = person.via.find((via) => via.kind === 'direct');
      if (!direct || !editable) return chips(person);
      return (
        <Button
          variant='link'
          disabled={busy}
          className='h-auto p-0 font-semibold text-destructive pointer-coarse:min-h-11'
          aria-label={t('permissionAdmin.assign.remove', { name: person.name })}
          onClick={() =>
            onRemove(
              person,
              direct.kind === 'direct' ? (direct.units ?? NO_UNITS) : NO_UNITS,
            )
          }
        >
          {t('shortForms.rolePage.holders.remove')}
        </Button>
      );
    },
    [busy, chips, editable, onRemove, t],
  );
  const shortColumns = useMemo<ColumnDef<RoleRecipient>[]>(() => {
    const text = (
      id: string,
      label: string,
      cell: (person: RoleRecipient) => React.ReactNode,
      width: number,
    ): ColumnDef<RoleRecipient> => ({
      id,
      header: label,
      enableSorting: false,
      meta: { label, minWidth: width, fitWidth: width },
      cell: ({ row }) => cell(row.original),
    });
    return [
      columns[0],
      text(
        'unit',
        t('shortForms.userCells.unit'),
        (person) =>
          person.unit ?? (
            <span className='text-(--status-warning)'>
              {t('shortForms.userCells.noRoomShort')}
            </span>
          ),
        140,
      ),
      text('position', t('shortForms.userCells.position'), position, 130),
      text(
        'otherRoles',
        t('shortForms.rolePage.holders.otherRoles'),
        otherRoles,
        180,
      ),
      text('since', t('shortForms.rolePage.holders.since'), day, 120),
      {
        ...columns[1],
        meta: {
          plain: true,
          label: t('permissionAdmin.assignees.source'),
          defaultHidden: true,
        },
      },
      {
        ...columns[2],
        meta: { minWidth: 130, fitWidth: 150 },
        cell: ({ row }) => takeAway(row.original),
      },
    ];
  }, [columns, day, otherRoles, position, t, takeAway]);
  const shortCard = useCallback(
    (row: { original: RoleRecipient }) => (
      <div className='flex flex-col gap-1.5'>
        <PersonCell
          id={row.original.userId}
          name={row.original.name}
          size={32}
          primary={name(row.original)}
          secondary={
            <>
              {row.original.unit ?? (
                <span className='text-(--status-warning)'>
                  {t('shortForms.userCells.noRoomShort')}
                </span>
              )}
              {position(row.original) ? `, ${position(row.original)}` : null}
            </>
          }
        />
        {/* The table puts its actions cell, "Bỏ vai trò", on the card itself. */}
        <span className='pl-9 text-13 text-muted-foreground'>
          {day(row.original)}
        </span>
        {row.original.otherRoles?.length ? (
          <span className='pl-9 text-13'>{otherRoles(row.original)}</span>
        ) : null}
      </div>
    ),
    [day, name, otherRoles, position, t],
  );

  const renderCard = useCallback(
    (row: { original: RoleRecipient }, card: DataTableCardParts) => (
      <div className='flex items-start gap-2'>
        <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
          <PersonCell
            id={row.original.userId}
            name={row.original.name}
            size={24}
            primary={name(row.original)}
            secondary={secondary(row.original)}
          />
          <div className={cn('pl-8')}>{chips(row.original)}</div>
        </div>
        {card.actions}
      </div>
    ),
    [chips, name, secondary],
  );

  return (
    <DataTable<RoleRecipient>
      tableId={
        short
          ? 'settings.permissions.holders'
          : 'settings.permissions.recipients'
      }
      columns={short ? shortColumns : columns}
      data={rows}
      getRowId={(row) => row.userId}
      manualPagination
      rowCount={total}
      paginationState={pagination}
      onPaginationChange={(updater) =>
        onPaginationChange(
          typeof updater === 'function' ? updater(pagination) : updater,
        )
      }
      pageSizeOptions={[50, 100, 200]}
      loading={loading}
      loadingIdentity={loadingIdentity}
      listState={
        error ? (rows.length ? 'refresh-failed' : 'failed') : undefined
      }
      onRetry={onRetry}
      filtered={filtered}
      onClearFilters={onClearFilters}
      emptyMessage={t(
        filtered
          ? 'permissionAdmin.assignees.noMatch'
          : 'permissionAdmin.assignees.noRecipients',
      )}
      renderCard={short ? shortCard : renderCard}
    />
  );
}
