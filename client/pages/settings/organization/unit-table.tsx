import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Building2Icon, NetworkIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import type { To } from 'react-router';

import {
  DataTable,
  DataTableSearch,
  PersonCell,
  TileCell,
  matchesConditions,
  type DataTableConditions,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';

import {
  pathTitle,
  parentOf,
  totalMembers,
  unitMatches,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
  unitFilterValue,
} from './model.js';
import type { UnitActions } from './unit-actions.js';

interface UnitListRow {
  readonly unit: OrgUnitRow;
  readonly parentPath: string;
  readonly total: number;
  readonly children: number;
  /** Tree order, so "unsorted" reads top to bottom like the tree. */
  readonly order: number;
}

/**
 * Every unit as a table (Organization redo 2026-11-21, visual-language.md "Mẫu dòng trong bảng / Đơn vị"): the view the
 * Filter menu narrows by state, head and emptiness, and where several units are archived,
 * restored or deleted at once (UX review F1). Every data column sorts (owner's rule); the data is the whole tree,
 * already in the page, so sorting and searching happen here.
 */
export function UnitTable({
  tree,
  conditions,
  search,
  onSearch,
  onClearFilters,
  onOpen,
  openTo,
  canUpdate,
  actions,
}: {
  readonly tree: OrgTree;
  /**
   * The Filter menu: the state, "has a head" and "empty". Without a state condition the archived units stay out, as
   * the tree hides them until "show archived".
   */
  readonly conditions: DataTableConditions;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly onClearFilters: () => void;
  readonly onOpen: (id: string) => void;
  /** Where a unit's name links, so Ctrl or Cmd + click and a middle click open it in a new tab (drawer.md item 4). */
  readonly openTo?: (id: string) => To;
  readonly canUpdate: boolean;
  readonly actions: UnitActions;
}): ReactElement {
  const { t } = useTranslation();
  const rows = useMemo(() => {
    const ordered: OrgUnitRow[] = [];
    const walk = (parent: string) => {
      for (const unit of tree.children.get(parent) ?? []) {
        ordered.push(unit);
        walk(unit.id);
      }
    };
    walk('');
    return ordered
      .map((unit, order) => ({ unit, order }))
      .filter(
        ({ unit }) =>
          (conditions.value.some((item) => item.field === 'state') ||
            unit.effective) &&
          matchesConditions(conditions.value, conditions.fields, (field) =>
            unitFilterValue(tree, unit, field),
          ) &&
          unitMatches(unit, search),
      )
      .map(({ unit, order }): UnitListRow => ({
        unit,
        order,
        parentPath: parentOf(tree, unit.id)
          ? pathTitle(tree, parentOf(tree, unit.id) as string)
          : '',
        total: totalMembers(tree, unit.id),
        children: (tree.children.get(unit.id) ?? []).filter(
          (child) => child.effective,
        ).length,
      }));
  }, [conditions.value, conditions.fields, search, tree]);

  const statusOf = (unit: OrgUnitRow) =>
    !unit.effective ? (
      <StatusBadge tone='neutral'>
        {unit.active ? t('org.status.archivedAbove') : t('org.status.archived')}
      </StatusBadge>
    ) : unit.head === null ? (
      <StatusBadge tone='warning'>{t('org.status.noHead')}</StatusBadge>
    ) : (
      <StatusBadge tone='success'>{t('org.status.active')}</StatusBadge>
    );
  const nameOf = (unit: OrgUnitRow) => (
    <RecordLink
      to={
        openTo?.(unit.id) ?? { search: `?unit=${encodeURIComponent(unit.id)}` }
      }
      onClick={(event) => {
        // A new tab or window opens the link's address itself.
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.button)
          return;
        event.preventDefault();
        onOpen(unit.id);
      }}
    >
      {unit.title}
    </RecordLink>
  );

  const columns: ColumnDef<UnitListRow>[] = [
    {
      id: 'title',
      accessorFn: (row) => row.unit.title,
      header: t('org.table.unit'),
      meta: { label: t('org.table.unit') },
      enableHiding: false,
      sortingFn: (a, b) =>
        a.original.unit.title.localeCompare(b.original.unit.title, 'vi'),
      cell: ({ row }) => (
        <TileCell
          icon={Building2Icon}
          tone={unitTone(tree, row.original.unit.id)}
          size={24}
          primary={nameOf(row.original.unit)}
          secondary={<span className='font-mono'>{row.original.unit.id}</span>}
        />
      ),
    },
    {
      id: 'parent',
      accessorFn: (row) => row.parentPath,
      header: t('org.table.parent'),
      meta: { label: t('org.table.parent') },
      sortingFn: (a, b) =>
        a.original.parentPath.localeCompare(b.original.parentPath, 'vi'),
      cell: ({ row }) =>
        row.original.parentPath ? (
          // Wraps (two lines at most, breaking at the spaces around " / ") rather than running out of a narrow cell or card.
          <span
            className='line-clamp-2 max-w-full min-w-0 break-words xl:max-w-56'
            title={row.original.parentPath}
          >
            {row.original.parentPath}
          </span>
        ) : (
          <span className='text-muted-foreground'>
            {t('org.form.topLevel')}
          </span>
        ),
    },
    {
      id: 'head',
      accessorFn: (row) => row.unit.head?.name ?? '',
      header: t('org.table.head'),
      meta: { label: t('org.table.head') },
      sortingFn: (a, b) =>
        (a.original.unit.head?.name ?? '').localeCompare(
          b.original.unit.head?.name ?? '',
          'vi',
        ),
      cell: ({ row }) =>
        row.original.unit.head ? (
          <PersonCell
            id={row.original.unit.head.id}
            name={row.original.unit.head.name}
            size={24}
          />
        ) : (
          <span className='text-muted-foreground'>{t('org.table.none')}</span>
        ),
    },
    {
      id: 'members',
      accessorFn: (row) => row.unit.memberCount,
      header: t('org.table.members'),
      meta: { label: t('org.table.members'), align: 'end' },
      cell: ({ row }) => (
        <span className='tabular-nums'>{row.original.unit.memberCount}</span>
      ),
    },
    {
      id: 'total',
      accessorFn: (row) => row.total,
      header: t('org.table.total'),
      meta: { label: t('org.table.total'), align: 'end' },
      cell: ({ row }) => (
        <span className='tabular-nums'>{row.original.total}</span>
      ),
    },
    {
      id: 'children',
      accessorFn: (row) => row.children,
      header: t('org.table.children'),
      meta: { label: t('org.table.children'), align: 'end' },
      cell: ({ row }) => (
        <span className='tabular-nums'>{row.original.children}</span>
      ),
    },
    {
      id: 'status',
      accessorFn: (row) =>
        !row.unit.effective ? 2 : row.unit.head === null ? 1 : 0,
      header: t('org.table.status'),
      meta: { label: t('org.table.status') },
      cell: ({ row }) => statusOf(row.original.unit),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('org.table.actions')}</span>,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <RowActions
          label={t('org.actions.menuFor', { name: row.original.unit.title })}
          actions={actions.menuFor(row.original.unit, {
            open: () => onOpen(row.original.unit.id),
          })}
        />
      ),
    },
  ];

  return (
    <DataTable<UnitListRow>
      tableId='settings.org.units'
      columns={columns}
      // Cards below 1280px: beside the sidebar no tablet fits the columns (owner rule 2026-11-21).
      cardsBelow='xl'
      data={rows}
      getRowId={(row) => row.unit.id}
      search={
        <DataTableSearch
          value={search}
          onSearch={onSearch}
          label={t('org.tree.search')}
          placeholder={t('org.tree.search')}
        />
      }
      conditions={conditions}
      filtered={conditions.value.length > 0 || search.trim().length > 0}
      onClearFilters={onClearFilters}
      noResultsState={
        <EmptyState
          variant='filtered'
          icon={NetworkIcon}
          tone='teal'
          description={
            conditions.value.length > 0
              ? t('dataTable.noMatch.filters')
              : t('org.tree.noMatch')
          }
          onClearFilters={onClearFilters}
        />
      }
      bulkActions={
        canUpdate
          ? (selected) => {
              const units = selected.map((row) => row.original.unit);
              const active = units.filter((unit) => unit.active);
              const archived = units.filter((unit) => !unit.active);
              return [
                ...(archived.length
                  ? [
                      {
                        key: 'restore',
                        label: t('org.table.restoreMany', {
                          count: archived.length,
                        }),
                        onSelect: () => void actions.restore(archived),
                      },
                    ]
                  : []),
                ...(active.length
                  ? [
                      {
                        key: 'archive',
                        label: t('org.table.archiveMany', {
                          count: active.length,
                        }),
                        onSelect: () => actions.archive(active),
                      },
                    ]
                  : []),
                {
                  key: 'delete',
                  label: t('org.table.deleteMany', { count: units.length }),
                  destructive: {
                    title: t('org.table.deleteTitle', { count: units.length }),
                    description: t('org.table.deleteDescription'),
                    confirmLabel: t('org.table.deleteConfirm', {
                      count: units.length,
                    }),
                  },
                  onSelect: async () => {
                    await actions.deleteUnits(units.map((unit) => unit.id));
                  },
                },
              ];
            }
          : undefined
      }
      renderCard={(row, parts) => (
        <div className='flex items-start gap-3 rounded-lg border bg-card p-3 text-sm'>
          <IconTile
            icon={Building2Icon}
            tone={unitTone(tree, row.original.unit.id)}
            size={32}
          />
          <div className='flex min-w-0 flex-1 flex-col gap-1'>
            <span className='truncate font-semibold'>
              {nameOf(row.original.unit)}
            </span>
            <span className='font-mono text-xs break-all text-muted-foreground'>
              {row.original.unit.id}
            </span>
            {row.original.parentPath ? (
              <span
                className='line-clamp-2 min-w-0 text-xs break-words text-muted-foreground'
                title={row.original.parentPath}
              >
                {row.original.parentPath}
              </span>
            ) : null}
            <span className='flex flex-wrap items-center gap-2'>
              {statusOf(row.original.unit)}
              <span className='text-muted-foreground tabular-nums'>
                {t('org.detail.childFigures', {
                  direct: row.original.unit.memberCount,
                  total: row.original.total,
                })}
              </span>
            </span>
          </div>
          {parts.actions}
        </div>
      )}
    />
  );
}
