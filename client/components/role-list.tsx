import { useCallback, useMemo, type ReactElement } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import type { To } from 'react-router';
import { RecordLink } from '#components/record-link';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableCardParts,
  type DataTableProps,
} from '#components/data-table';
import { Badge } from '#components/ui/badge';

export interface RoleListRole {
  readonly key: string;
  readonly title: string;
  readonly to: To;
  readonly protected: boolean;
}

export interface RoleListProps {
  readonly roles: readonly RoleListRole[];
  readonly labels: {
    readonly name: string;
    readonly key: string;
    readonly type: string;
    readonly protected: string;
    readonly custom: string;
  };
  readonly ariaLabel?: string;
  /**
   * The host is refreshing these current roles. Pass false while another
   * control, such as a retry after a refresh failure, already announces the wait.
   */
  readonly loading?: boolean;
  readonly tableState?: Pick<
    DataTableProps<RoleListRole>,
    | 'paginationState'
    | 'onPaginationChange'
    | 'sortingState'
    | 'onSortingChange'
    | 'pageSizeOptions'
  >;
}

/** Standard role table; the host owns authorization, loading and filtering. */
export function RoleList({
  roles,
  labels,
  ariaLabel,
  loading = false,
  tableState,
}: RoleListProps): ReactElement {
  const columns = useMemo<ColumnDef<RoleListRole>[]>(
    () => [
      {
        accessorKey: 'title',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={labels.name} />
        ),
        cell: ({ row }) => (
          <RecordLink
            to={row.original.to}
            className='inline-block max-w-72 truncate align-middle'
            title={row.original.title}
          >
            {row.original.title}
          </RecordLink>
        ),
      },
      {
        accessorKey: 'key',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={labels.key} />
        ),
        cell: ({ row }) => (
          <span
            className='inline-block max-w-64 truncate align-middle text-muted-foreground'
            title={row.original.key}
          >
            {row.original.key}
          </span>
        ),
      },
      {
        accessorKey: 'protected',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={labels.type} />
        ),
        cell: ({ row }) => (
          <Badge variant='secondary'>
            {row.original.protected ? labels.protected : labels.custom}
          </Badge>
        ),
      },
    ],
    [labels],
  );
  // A phone shows each role as a card (components.md, "Phone lists give renderCard"): the name leads, the key and the
  // type under it, the selection tick (none here) in the title row.
  const renderCard = useCallback(
    (row: { readonly original: RoleListRole }, card: DataTableCardParts) => (
      <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
        <div className='flex items-start gap-2'>
          {card.select}
          <RecordLink
            to={row.original.to}
            className='min-w-0 flex-1 text-16 font-semibold break-words'
          >
            {row.original.title}
          </RecordLink>
          {card.actions}
        </div>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
          <Badge variant='secondary'>
            {row.original.protected ? labels.protected : labels.custom}
          </Badge>
          <span className='min-w-0 text-xs break-all text-muted-foreground'>
            {row.original.key}
          </span>
        </div>
      </div>
    ),
    [labels],
  );
  return (
    <div role='region' aria-label={ariaLabel}>
      <DataTable
        tableId='settings.roles'
        {...tableState}
        columns={columns}
        data={roles}
        getRowId={(role) => role.key}
        showSelectedCount={false}
        loading={loading}
        renderCard={renderCard}
      />
    </div>
  );
}
