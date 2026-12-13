import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import {
  ArchiveIcon,
  Building2Icon,
  FolderInputIcon,
  PlusIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  DataTable,
  DataTableSearch,
  PersonCell,
  TileCell,
  type DataTableBulkAction,
} from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { EmptyLine, InfoTip, SegmentedFilter } from '#components/list-detail';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Toggle } from '#components/ui/toggle';
import { useListData } from '#hooks/use-list-data';

import { buildTree, unitTone, type OrgUnitRow } from '../model.js';
import {
  LOCAL_FILTERS,
  SERVER_FILTERS,
  attentionOf,
  branchRows,
  filterCounts,
  isChildFilter,
  isServerFilter,
  shownRows,
  unitFlags,
  type ChildFilter,
  type ChildRow,
  type FlaggedUnit,
} from './children-model.js';

export interface UnitChildrenProps {
  readonly unit: OrgUnitRow;
  readonly units: readonly OrgUnitRow[];
  readonly canEdit: boolean;
  /** `all` (every level) and `f` (the chip filters). */
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
  /** T-C1's "Chuyển cấp trên…" dialog. */
  readonly onMove: (unitIds: readonly string[]) => void;
  /** T-C1's "Lưu trữ…" dialog. */
  readonly onArchive: (unitIds: readonly string[]) => void;
  readonly onCreate: (parentId: string) => void;
}

const PAGE_SIZE = 100;
const peopleOf = (row: OrgUnitRow) => row.subtreeMemberCount ?? row.memberCount;
/** The unit list with each unit's noDisp / noRecv / archSteps flags; read only while this tab shows. */
const FLAGGED_UNITS = 'org/units?issues=true';

/**
 * Tab Đơn vị con (organization-ui.md, mục 5): the direct sub-units or every unit below, chips that narrow them, and
 * several at once moved or archived through the page's dialogs. Mọi cấp at the top level is the whole organisation as
 * a table. The list is the page's (`GET /org/units`); filtering, sorting and the 100-row pages happen here.
 */
export function UnitChildren({
  unit,
  units,
  canEdit,
  params,
  go,
  onSelect,
  onMove,
  onArchive,
  onCreate,
}: UnitChildrenProps): ReactElement {
  const { t } = useTranslation();
  const all = params.get('all') === '1';
  const requested = params.get('f');
  const filter: ChildFilter | null = isChildFilter(requested)
    ? requested
    : null;
  const serverFilter = isServerFilter(filter) ? filter : null;

  // The search belongs to the unit: another unit starts with an empty box.
  const [searchState, setSearchState] = useState({ unitId: unit.id, text: '' });
  const search = searchState.unitId === unit.id ? searchState.text : '';
  const [sorting, setSorting] = useState<SortingState>([]);

  const tree = useMemo(() => buildTree(units), [units]);
  const direct = useMemo(
    () => branchRows(tree, unit.id, false),
    [tree, unit.id],
  );
  const everyLevel = useMemo(
    () => branchRows(tree, unit.id, true),
    [tree, unit.id],
  );
  const base = all ? everyLevel : direct;

  // The three server chips read the unit list once more with each unit's flags (organization.md, "The reworked
  // page"). Only this tab asks for them, so the page and its other tabs never pay for the steps read; the same path
  // for every unit, so moving between units reads nothing more. Read again when the page's list changes (a move,
  // an archive, an intake change), since the flags follow it.
  const flagged = useListData<{ data: FlaggedUnit[] }>(FLAGGED_UNITS);
  const flaggedList = flagged.data?.data;
  const flags = useMemo(
    () => (flaggedList ? unitFlags(flaggedList) : undefined),
    [flaggedList],
  );
  const reloadFlags = flagged.reload;
  const flagsReadForRef = useRef(units);
  useEffect(() => {
    if (flagsReadForRef.current === units) return;
    flagsReadForRef.current = units;
    reloadFlags();
  }, [reloadFlags, units]);

  const counts = useMemo(() => filterCounts(base, flags), [base, flags]);
  const rows = useMemo(
    () =>
      shownRows(base, {
        unitEffective: unit.effective,
        filter,
        flags,
        search,
      }).map((row) => ({ ...row, attention: attentionOf(row.unit, flags) })),
    [base, filter, flags, search, unit.effective],
  );
  const withIntake = units.some(
    (row) => (row as FlaggedUnit).intake !== undefined,
  );
  const indent = all && sorting.length === 0;
  const filtered = filter !== null || search.trim().length > 0;

  const setFilter = (next: ChildFilter | null) => go({ f: next });
  const clearFilters = () => {
    setSearchState({ unitId: unit.id, text: '' });
    go({ f: null });
  };

  const open = useCallback(
    (event: MouseEvent, id: string) => {
      // A new tab or window opens the link's address itself.
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.button)
        return;
      event.preventDefault();
      onSelect(id);
    },
    [onSelect],
  );

  const stateBadge = useCallback(
    (row: OrgUnitRow): ReactNode =>
      !row.active ? (
        <StatusBadge tone='neutral' size='sm'>
          {t('orgChart.children.archived')}
        </StatusBadge>
      ) : !row.effective ? (
        <StatusBadge tone='neutral' size='sm'>
          {t('orgChart.children.outOfEffect')}
        </StatusBadge>
      ) : null,
    [t],
  );
  const headCell = useCallback(
    (row: OrgUnitRow): ReactNode =>
      row.head ? (
        <PersonCell id={row.head.id} name={row.head.name} size={24} />
      ) : (
        <span className='text-muted-foreground'>
          {t('orgChart.children.none')}
        </span>
      ),
    [t],
  );
  const nameLink = useCallback(
    (row: OrgUnitRow) => (
      <RecordLink
        to={{ search: `?u=${encodeURIComponent(row.id)}` }}
        onClick={(event) => open(event, row.id)}
        className='min-w-0 wrap-anywhere'
      >
        {row.title}
      </RecordLink>
    ),
    [open],
  );

  const rowActions = useCallback(
    (row: OrgUnitRow) => (
      <RowActions
        label={t('orgChart.children.menuFor', { name: row.title })}
        actions={[
          {
            key: 'open',
            label: t('orgChart.children.open'),
            onClick: () => onSelect(row.id),
          },
          row.active && {
            key: 'create',
            label: t('orgChart.children.addChild'),
            onClick: () => onCreate(row.id),
          },
          {
            key: 'move',
            label: t('orgChart.children.move'),
            onClick: () => onMove([row.id]),
          },
          row.active && {
            key: 'archive',
            label: t('orgChart.children.archive'),
            onClick: () => onArchive([row.id]),
          },
        ]}
      />
    ),
    [onArchive, onCreate, onMove, onSelect, t],
  );

  // Kept while nothing they show changed: TanStack renders each cell function as a component, so new functions on
  // every render would remount every cell (a click landing as the flags arrive would be lost).
  const columns = useMemo<ColumnDef<ChildRow>[]>(
    () => [
      {
        id: 'title',
        accessorFn: (row) => row.unit.title,
        header: t('orgChart.children.columns.unit'),
        meta: { label: t('orgChart.children.columns.unit') },
        enableHiding: false,
        sortingFn: (a, b) =>
          a.original.unit.title.localeCompare(b.original.unit.title, 'vi'),
        cell: ({ row }) => (
          <div
            className='flex min-w-0 items-center gap-2'
            // Mọi cấp indents by level while the table keeps the tree's order; a sort flattens it.
            style={
              indent
                ? {
                    paddingInlineStart: `${Math.min(row.original.level, 8)}rem`,
                  }
                : undefined
            }
          >
            <TileCell
              icon={Building2Icon}
              tone={unitTone(tree, row.original.unit.id)}
              size={24}
              primary={nameLink(row.original.unit)}
              className='min-w-0'
            />
            {stateBadge(row.original.unit)}
          </div>
        ),
      },
      {
        id: 'head',
        accessorFn: (row) => row.unit.head?.name ?? '',
        header: t('orgChart.children.columns.head'),
        meta: { label: t('orgChart.children.columns.head') },
        sortingFn: (a, b) =>
          (a.original.unit.head?.name ?? '').localeCompare(
            b.original.unit.head?.name ?? '',
            'vi',
          ),
        cell: ({ row }) => headCell(row.original.unit),
      },
      {
        id: 'people',
        accessorFn: (row) => peopleOf(row.unit),
        header: t('orgChart.children.columns.people'),
        meta: { label: t('orgChart.children.columns.people'), align: 'end' },
        cell: ({ row }) => {
          const people = peopleOf(row.original.unit);
          return (
            <span
              className={
                people ? 'tabular-nums' : 'text-muted-foreground tabular-nums'
              }
            >
              {people}
            </span>
          );
        },
      },
      ...(withIntake
        ? [
            {
              id: 'intake',
              accessorFn: (row: ChildRow) =>
                (row.unit as FlaggedUnit).intake?.mode ?? 'dispatch',
              header: t('orgChart.children.columns.intake'),
              meta: { label: t('orgChart.children.columns.intake') },
              cell: ({ row }: { row: { original: ChildRow } }) =>
                t(
                  `assignment.intake.modes.${(row.original.unit as FlaggedUnit).intake?.mode ?? 'dispatch'}.title`,
                ),
            } satisfies ColumnDef<ChildRow>,
          ]
        : []),
      {
        id: 'attention',
        accessorFn: (row: ChildRow) => row.attention?.length ?? 0,
        header: t('orgChart.children.columns.attention'),
        meta: { label: t('orgChart.children.columns.attention') },
        cell: ({ row }: { row: { original: ChildRow } }) => {
          const [first, ...rest] = row.original.attention ?? [];
          return first ? (
            <span className='flex min-w-0 flex-wrap items-center gap-1'>
              <StatusBadge tone='warning' size='sm'>
                {t(`orgChart.children.attention.${first}`)}
              </StatusBadge>
              {rest.length ? (
                <span className='text-xs text-muted-foreground'>
                  {t('orgChart.children.attention.more', {
                    count: rest.length,
                  })}
                </span>
              ) : null}
            </span>
          ) : null;
        },
      } satisfies ColumnDef<ChildRow>,
      ...(canEdit
        ? [
            {
              id: 'actions',
              header: () => (
                <span className='sr-only'>
                  {t('orgChart.children.columns.actions')}
                </span>
              ),
              enableSorting: false,
              enableHiding: false,
              cell: ({ row }: { row: { original: ChildRow } }) =>
                rowActions(row.original.unit),
            } satisfies ColumnDef<ChildRow>,
          ]
        : []),
    ],
    [
      canEdit,
      headCell,
      indent,
      nameLink,
      rowActions,
      stateBadge,
      t,
      tree,
      withIntake,
    ],
  );

  const bulkActions = canEdit
    ? (selected: readonly { original: ChildRow }[]) => {
        const ids = selected.map((row) => row.original.unit.id);
        const active = selected
          .filter((row) => row.original.unit.active)
          .map((row) => row.original.unit.id);
        const list: DataTableBulkAction<ChildRow>[] = [
          {
            key: 'move',
            label: t('orgChart.children.moveMany', { count: ids.length }),
            icon: FolderInputIcon,
            onSelect: () => onMove(ids),
          },
        ];
        if (active.length)
          list.push({
            key: 'archive',
            icon: ArchiveIcon,
            label: t('orgChart.children.archiveMany', {
              count: active.length,
            }),
            onSelect: () => onArchive(active),
          });
        return list;
      }
    : undefined;

  const renderCard = useCallback(
    (row: { original: ChildRow }, parts: { actions: ReactNode }) => {
      const item = row.original.unit;
      // A card has no indent: below the first level it names the unit it sits under.
      const parent =
        row.original.level > 0 && item.parentId
          ? tree.byId.get(item.parentId)?.title
          : undefined;
      return (
        <div className='flex min-h-16 items-start gap-3 rounded-lg border bg-card p-3 text-sm'>
          <IconTile
            icon={Building2Icon}
            tone={unitTone(tree, item.id)}
            size={32}
          />
          <div className='flex min-w-0 flex-1 flex-col gap-1'>
            <span className='flex min-w-0 items-center gap-2 font-semibold'>
              {nameLink(item)}
              {stateBadge(item)}
            </span>
            {parent ? (
              <span className='truncate text-xs text-muted-foreground'>
                {t('orgChart.children.under', { parent })}
              </span>
            ) : null}
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground'>
              {headCell(item)}
              <span className='tabular-nums'>
                {t('orgChart.chart.people', { count: peopleOf(item) })}
              </span>
            </span>
          </div>
          {parts.actions}
        </div>
      );
    },
    [headCell, nameLink, stateBadge, t, tree],
  );

  const createButton = unit.active ? (
    canEdit ? (
      <Button onClick={() => onCreate(unit.id)}>
        <PlusIcon />
        {t('orgChart.children.create')}
      </Button>
    ) : (
      <span className='inline-flex items-center gap-1'>
        <Button disabled>
          <PlusIcon />
          {t('orgChart.children.create')}
        </Button>
        <InfoTip label={t('orgChart.children.readOnlyLabel')}>
          {t('orgChart.children.readOnly')}
        </InfoTip>
      </span>
    )
  ) : null;

  if (!everyLevel.length)
    return (
      <EmptyLine action={canEdit ? createButton : undefined}>
        {t('orgChart.children.empty')}
      </EmptyLine>
    );

  const chip = (key: ChildFilter, count: number | null) => (
    <Toggle
      key={key}
      variant='outline'
      pressed={filter === key}
      onPressedChange={(pressed) => setFilter(pressed ? key : null)}
      className='h-8 gap-1.5 px-2.5 font-normal data-pressed:border-tone-amber data-pressed:bg-tone-amber-surface data-pressed:text-tone-amber-foreground'
    >
      {t(`orgChart.children.filters.${key}`)}
      {count === null ? null : (
        <span className='text-xs tabular-nums opacity-80'>{count}</span>
      )}
    </Toggle>
  );
  // A chip at 0 is left out unless it is on; the server ones wait for their flags.
  const chips = [...LOCAL_FILTERS, ...(flags ? SERVER_FILTERS : [])]
    .filter((key) => counts[key] > 0 || filter === key)
    .map((key) => chip(key, counts[key]));
  // A server chip opened from Tổng quan shows at once, its figure once the flags arrive.
  if (serverFilter && !flags) chips.push(chip(serverFilter, null));

  const scope = (
    <SegmentedFilter
      label={t('orgChart.children.scope')}
      value={all ? 'all' : 'direct'}
      options={[
        {
          value: 'direct',
          label: t('orgChart.children.direct'),
          count: direct.length,
        },
        {
          value: 'all',
          label: t('orgChart.children.all'),
          count: everyLevel.length,
        },
      ]}
      onChange={(value) => go({ all: value === 'all' ? '1' : null })}
    />
  );
  const clearButton = (
    <Button variant='outline' size='sm' onClick={clearFilters}>
      {t('orgChart.children.clear')}
    </Button>
  );

  return (
    <div className='flex flex-col gap-3'>
      <DataTable<ChildRow>
        tableId='settings.org.children'
        columns={columns}
        data={rows}
        getRowId={(row) => row.unit.id}
        pageSize={PAGE_SIZE}
        pageSizeOptions={[PAGE_SIZE]}
        sortingState={sorting}
        onSortingChange={setSorting}
        // The rows are filtered here, not by the table: say which empty it is.
        listState={
          serverFilter !== null && !flags && !flagged.error
            ? 'loading'
            : rows.length
              ? 'ready'
              : filtered
                ? 'no-results'
                : 'empty'
        }
        search={
          <DataTableSearch
            value={search}
            onSearch={(text) => setSearchState({ unitId: unit.id, text })}
            label={t('orgChart.children.search')}
            placeholder={t('orgChart.children.search')}
          />
        }
        filtered={filtered}
        onClearFilters={clearFilters}
        toolbar={() => (
          <>
            {scope}
            {chips}
            {createButton ? (
              <span className='ml-auto'>{createButton}</span>
            ) : null}
          </>
        )}
        noResultsState={
          <EmptyLine action={clearButton}>
            {t('orgChart.children.noMatch')}
          </EmptyLine>
        }
        // Nothing hidden by a chip or the search, yet no row: every sub-unit here is out of effect.
        emptyState={
          <EmptyLine
            action={
              <Button
                variant='outline'
                size='sm'
                onClick={() => setFilter('arch')}
              >
                {t('orgChart.children.showArchived')}
              </Button>
            }
          >
            {t('orgChart.children.allArchived')}
          </EmptyLine>
        }
        actionsColumnId={canEdit ? 'actions' : null}
        bulkActions={bulkActions}
        renderCard={renderCard}
      />
    </div>
  );
}
