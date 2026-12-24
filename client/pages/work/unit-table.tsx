/**
 * "Việc phòng Kho" (mockups cv-phong, cv-chia-tung-mon): what nobody holds first, then by deadline. The "Người làm"
 * cell gives, changes and splits the work; a split document stands as one row with its lines under it.
 */
import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { cn } from 'cn';

import type { WorkItem } from '#components/assignment/model';
import { useWorkLinks } from '#components/assignment/use-work-links';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableCardParts,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { ItemThumb } from '#components/item-photo';
import { useMediaQuery } from '#components/list-detail/layout';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { ListChecks } from 'lucide-react';

import { AssigneePicker, type PickerChoice } from './assignee.js';
import {
  useItemLines,
  useUnitPeople,
  useWorkItems,
  type ItemLine,
} from './data.js';
import { GiveDialog, ReturnDialog } from './dialogs.js';
import {
  isFiltered,
  matches,
  NO_FILTER,
  type WorkFilterValue,
} from './filter-model.js';
import { WorkFilter } from './filter.js';
import {
  dueTime,
  workDue,
  goodsText,
  lookOf,
  numberText,
  partyText,
  shortDate,
  shortName,
  TABLE_CLASS,
  useWorkAction,
  type Post,
  type WorkTab,
  stepName,
} from './model.js';
import {
  DueText,
  GoodsCell,
  MakeButton,
  MoreMenu,
  ReturnedNote,
  SourceLink,
  TaskCell,
  ViewSwitch,
} from './shared.js';

interface UnitRow {
  readonly key: string;
  /** `group` heads the lines under it; `line` is one of them. */
  readonly kind: 'item' | 'group' | 'line';
  readonly item: WorkItem;
  readonly pieces: readonly WorkItem[];
  readonly line?: ItemLine;
  readonly lineCount?: number;
}

const dispatchPath = 'work/items/dispatch';

export function UnitTable({
  tab,
  view,
  onView,
  onOpen,
  splitRequest,
  now,
}: {
  /** An item the drawer asked to split: it shows line by line. */
  readonly splitRequest?: string | null | undefined;
  readonly tab: WorkTab;
  readonly view: 'open' | 'done';
  readonly onView: (view: 'open' | 'done') => void;
  readonly onOpen: (itemId: string) => void;
  readonly now: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const navigate = useNavigate();
  const links = useWorkLinks();
  const toaster = useToaster();
  const me = useAuthentication().session?.user.id;
  const action = useWorkAction();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const wide = useMediaQuery('(min-width: 1360px)');
  const listing = useWorkItems(view === 'open' ? 'unit' : 'unitDone', tab.id);
  const dispatcher = tab.role === 'dispatch';
  const people = useUnitPeople(tab.id, dispatcher);
  const [filter, setFilter] = useState<WorkFilterValue>(NO_FILTER);
  const [person, setPerson] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [sorting, setSorting] = useState<SortingState>([]);
  const [returning, setReturning] = useState<WorkItem | null>(null);
  const [giving, setGiving] = useState<readonly WorkItem[] | null>(null);

  const kindLabel = useCallback((item: WorkItem) => stepName(item, t), [t]);
  const textOf = useCallback(
    (item: WorkItem) =>
      [
        kindLabel(item),
        item.summary?.party,
        item.summary?.goods?.name,
        item.source.number,
      ]
        .filter(Boolean)
        .join(' '),
    [kindLabel],
  );
  const kinds = useMemo(
    () => [
      ...new Map(
        (listing.rows ?? []).map((item) => [item.stepId, kindLabel(item)]),
      ),
    ].map(([id, label]) => ({ id, label })),
    [listing.rows, kindLabel],
  );

  // One entry per document and step: the pieces of a split one stand together.
  const groups = useMemo(() => {
    const map = new Map<string, WorkItem[]>();
    for (const item of listing.rows ?? []) {
      const key =
        view === 'open' && item.lineIds
          ? `${item.source.type}:${item.source.id}:${item.stepId}`
          : item.id;
      const held = map.get(key);
      if (held) held.push(item);
      else map.set(key, [item]);
    }
    const all = [...map].map(([key, pieces]) => ({
      key,
      pieces,
      item:
        pieces.find((piece) => piece.status === 'queued') ??
        [...pieces].sort((a, b) => dueTime(a) - dueTime(b))[0],
    }));
    const shown = all.filter(
      ({ pieces }) =>
        pieces.some((item) =>
          matches(filter, {
            text: textOf(item),
            kind: item.stepId,
            late: dueTime(item) < now,
          }),
        ) &&
        (!person || pieces.some((item) => item.assignee?.id === person)),
    );
    const sort = sorting[0];
    const by = (item: WorkItem): number | string => {
      switch (sort?.id) {
        case 'work':
          return `${kindLabel(item)} ${item.summary?.party ?? ''}`;
        case 'goods':
          return item.summary?.goods?.name ?? '';
        case 'source':
          return item.source.number ?? '';
        case 'due':
          return dueTime(item);
        case 'assignee':
          return item.assignee?.name ?? '';
        default:
          return '';
      }
    };
    return shown.sort((a, b) => {
      if (sort) {
        const left = by(a.item);
        const right = by(b.item);
        const order =
          typeof left === 'number'
            ? left - (right as number)
            : left.localeCompare(right as string, language);
        return sort.desc ? -order : order;
      }
      if (view === 'done')
        return (b.item.doneAt ?? b.item.updatedAt).localeCompare(
          a.item.doneAt ?? a.item.updatedAt,
        );
      // What is late first, then what nobody has, then the soonest.
      return (
        Number(dueTime(a.item) >= now) - Number(dueTime(b.item) >= now) ||
        Number(a.item.status !== 'queued') -
          Number(b.item.status !== 'queued') ||
        dueTime(a.item) - dueTime(b.item) ||
        a.item.arrivedAt.localeCompare(b.item.arrivedAt)
      );
    });
  }, [
    listing.rows,
    view,
    filter,
    person,
    sorting,
    textOf,
    kindLabel,
    language,
    now,
  ]);

  const byLine = groups.filter(
    (group) =>
      view === 'open' &&
      (group.pieces.length > 1 ||
        expanded.has(group.key) ||
        group.key === splitRequest),
  );
  const lines = useItemLines(byLine.map((group) => group.item.id));
  const rows = useMemo(
    () =>
      groups.flatMap(({ key, item, pieces }): UnitRow[] => {
        const held =
          view === 'open' &&
          (pieces.length > 1 || expanded.has(key) || key === splitRequest)
            ? lines.get(item.id)
            : undefined;
        if (!held) return [{ key, kind: 'item', item, pieces }];
        return [
          { key, kind: 'group', item, pieces },
          ...held.map((line): UnitRow => ({
            key: `${key}:${line.lineId}`,
            kind: 'line',
            item: pieces.find((piece) => piece.id === line.pieceId) ?? item,
            pieces,
            line,
            lineCount: held.length,
          })),
        ];
      }),
    [groups, lines, expanded, splitRequest, view],
  );

  const gave = (name: string, count: number) =>
    toaster.show({
      type: 'success',
      title:
        count > 1
          ? t('workPage.toast.gaveMany', { count, name })
          : t('workPage.toast.gave', { name }),
    });
  const stampOf = (items: readonly WorkItem[]) =>
    items.map((item) => `${item.id}@${item.updatedAt}`).join(',');

  const give = async (items: readonly WorkItem[], choice: PickerChoice) => {
    const open = items.filter(
      (item) =>
        (item.status === 'queued' || item.status === 'assigned') &&
        item.assignee?.id !== choice.userId,
    );
    if (!open.length) return;
    const allQueued = open.every((item) => item.status === 'queued');
    const ok = await action.send(
      `give:${open.map((item) => item.id).join(',')}`,
      `${choice.userId}:${stampOf(open)}`,
      choice.self && allQueued ? 'work/items/selfAssign' : dispatchPath,
      choice.self && allQueued
        ? { itemIds: open.map((item) => item.id) }
        : {
            itemIds: open.map((item) => item.id),
            userId: choice.userId,
            reassign: !allQueued,
          },
    );
    if (ok) {
      if (choice.self)
        toaster.show({ type: 'success', title: t('workPage.toast.self') });
      else gave(choice.name, open.length);
    }
  };

  // One line to one person: the line leaves its piece, and whoever held the rest keeps the rest.
  const giveLine = async (row: UnitRow, choice: PickerChoice) => {
    const line = row.line!;
    const held = line.assignee?.id;
    if (held === choice.userId) return;
    const alone = line.alone || row.lineCount === 1;
    if (alone) return give([row.item], choice);
    const stamp = `${line.lineId}:${choice.userId}:${row.item.updatedAt}`;
    const ok = await action.run(async (post: Post) => {
      if (line.status === 'assigned')
        await post(
          `takeBack:${line.pieceId}`,
          stamp,
          `work/items/${line.pieceId}/takeBack`,
          {},
        );
      const made = (await post(
        `split:${line.pieceId}`,
        stamp,
        `work/items/${line.pieceId}/split`,
        { lineIds: [line.lineId] },
      )) as { itemId: string };
      await post(`give:${made.itemId}`, stamp, dispatchPath, {
        itemIds: [made.itemId],
        userId: choice.userId,
      });
      if (held)
        await post(`give:${line.pieceId}`, stamp, dispatchPath, {
          itemIds: [line.pieceId],
          userId: held,
        });
    });
    if (ok) gave(choice.name, 1);
  };

  const claim = (item: WorkItem) =>
    void action.send(
      `claim:${item.id}`,
      item.updatedAt,
      `work/items/${item.id}/claim`,
      {},
      t('workPage.toast.claimed'),
    );

  const splitByLine = (key: string) =>
    setExpanded((old) => new Set([...old, key]));

  const assigneeCell = (row: UnitRow) => {
    const { item, line } = row;
    if (row.kind === 'group')
      return (
        <span className='px-2 text-muted-foreground'>
          {t('workPage.picker.perLine')}
        </span>
      );
    const assignee = line ? line.assignee : item.assignee;
    const status = line ? line.status : item.status;
    if (dispatcher && (status === 'queued' || status === 'assigned'))
      return (
        <AssigneePicker
          unitId={tab.id}
          assignee={assignee}
          returnedById={item.note ? item.returnedBy?.id : null}
          disabled={action.busy}
          question={t('workPage.drawer.assignTo')}
          onPick={(choice) =>
            void (line ? giveLine(row, choice) : give([item], choice))
          }
          onSplit={
            !line && item.splitLines ? () => splitByLine(row.key) : undefined
          }
        />
      );
    if (status === 'queued' && !line)
      // Text in the column as in the mockup `dv-q10`: ten outlined boxes down a table read as ten separate alarms.
      return (
        <Button
          variant='link'
          className='min-h-9 justify-start px-2 font-semibold pointer-coarse:min-h-11'
          disabled={action.busy}
          onClick={(event) => {
            event.stopPropagation();
            claim(item);
          }}
        >
          {t('workPage.actions.claim')}
        </Button>
      );
    // What I just took I start from here, with the same button as in "Việc của tôi".
    if (status === 'assigned' && !line && assignee?.id === me)
      return <MakeButton item={item} className='w-full' />;
    return assignee ? (
      <span className='flex min-w-0 items-center gap-2.5 px-2'>
        <PersonAvatar
          id={assignee.id}
          name={assignee.name}
          size={24}
          className='size-7'
          decorative
        />
        <span className='truncate'>{assignee.name}</span>
      </span>
    ) : (
      <span className='px-2 text-muted-foreground'>—</span>
    );
  };

  const menu = (row: UnitRow) => {
    if (row.kind === 'line') return null;
    const { item } = row;
    const source = t(item.source.typeTitle, {
      defaultValue: item.source.type,
    });
    const assigned = row.kind === 'item' && item.status === 'assigned';
    const open = item.status === 'queued' || item.status === 'assigned';
    return (
      <MoreMenu
        name={`${kindLabel(item)}, ${item.source.number ?? ''}`}
        actions={[
          {
            key: 'detail',
            label: t('workPage.actions.openDetail'),
            onClick: () => onOpen(item.id),
          },
          {
            key: 'source',
            label: t('workPage.actions.openSource', {
              type: source.toLocaleLowerCase(i18n.language),
            }),
            onClick: () =>
              void navigate(
                links.record(
                  item.source.type,
                  item.source.id,
                  item.source.number,
                ),
              ),
          },
          dispatcher &&
            open &&
            row.kind === 'item' &&
            item.splitLines && {
              key: 'split',
              label: t('workPage.actions.splitLines'),
              onClick: () => splitByLine(row.key),
            },
          dispatcher &&
            open && {
              key: 'give',
              label: t('workPage.actions.giveTo'),
              onClick: () => setGiving(row.pieces),
            },
          dispatcher &&
            assigned &&
            item.assignee?.id !== me && {
              key: 'takeBack',
              label: t('workPage.actions.takeBack'),
              onClick: () =>
                void action.send(
                  `takeBack:${item.id}`,
                  item.updatedAt,
                  `work/items/${item.id}/takeBack`,
                  {},
                  t('workPage.toast.takenBack'),
                ),
            },
          assigned &&
            item.assignee?.id === me && {
              key: 'return',
              label: t('workPage.actions.giveBack'),
              onClick: () => setReturning(item),
            },
        ]}
      />
    );
  };

  const title = (item: WorkItem) => kindLabel(item);
  const workCell = (row: UnitRow) => {
    if (row.kind === 'line')
      return (
        <span className='block text-right text-muted-foreground/60' aria-hidden>
          └
        </span>
      );
    const { item } = row;
    const party = partyText(item, t);
    if (!narrow)
      return (
        <TaskCell
          look={lookOf(item.stepId)}
          title={title(item)}
          sub={party}
          onOpen={() => onOpen(item.id)}
        />
      );
    return (
      <TaskCell
        look={lookOf(item.stepId)}
        title={[title(item), party].filter(Boolean).join(', ')}
        sub={goodsText(item, t, i18n.language).main}
        extra={<ReturnedNote item={item} />}
        onOpen={() => onOpen(item.id)}
      />
    );
  };

  const lineCell = (line: ItemLine) => (
    <span className='flex min-w-0 items-center gap-2.5 font-semibold'>
      <ItemThumb
        itemId={line.itemId ?? ''}
        fileId={line.imageFileId}
        size={32}
      />
      <span className='min-w-0 flex-1 truncate' title={line.name}>
        {line.name}
      </span>
      <span className='shrink-0 tabular-nums'>
        {numberText(line.qty, i18n.language)}{' '}
        <span className='font-normal text-muted-foreground'>{line.uom}</span>
      </span>
    </span>
  );

  // Every column wraps, so the table gives it the larger of its content and `width` (the mock's) and no column takes
  // the spare room of the others.
  const column = (
    id: string,
    label: string,
    width: number,
    minWidth: number,
    cell: (row: UnitRow) => ReactElement | null,
  ): ColumnDef<UnitRow> => ({
    id,
    accessorFn: (row) => row.key,
    header: ({ column: held }) => (
      <DataTableColumnHeader column={held} title={label} />
    ),
    cell: ({ row }) => cell(row.original),
    meta: { label, fitWidth: width, minWidth, wrap: true },
  });

  const columns: ColumnDef<UnitRow>[] = [
    column(
      'work',
      t('workPage.columns.work'),
      wide ? 300 : narrow ? 240 : 204,
      wide ? 300 : narrow ? 240 : 204,
      workCell,
    ),
    ...(narrow
      ? []
      : [
          column(
            'goods',
            t('workPage.columns.goods'),
            wide ? 350 : 198,
            wide ? 300 : 198,
            (row) =>
              row.line ? (
                lineCell(row.line)
              ) : (
                <GoodsCell item={row.item} withNote />
              ),
          ),
          column(
            'source',
            t('workPage.columns.source'),
            wide ? 190 : 150,
            150,
            (row) =>
              row.line ? null : (
                <SourceLink
                  type={row.item.source.type}
                  id={row.item.source.id}
                  number={row.item.source.number}
                />
              ),
          ),
        ]),
    column(
      'due',
      t('workPage.columns.due'),
      wide ? 150 : narrow ? 93 : 90,
      90,
      (row) =>
        row.line ? (
          narrow ? (
            <span className='truncate'>{row.line.name}</span>
          ) : null
        ) : view === 'done' ? (
          <span>{shortDate(row.item.doneAt ?? row.item.updatedAt)}</span>
        ) : (
          <DueText due={workDue(row.item, t, now)} />
        ),
    ),
    column(
      'assignee',
      t('workPage.columns.assignee'),
      wide ? 257 : narrow ? 184 : 186,
      narrow ? 184 : 186,
      assigneeCell,
    ),
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: () => <span className='sr-only'>{t('workPage.actions.more')}</span>,
      cell: ({ row }) => menu(row.original),
    },
  ];

  // A new function each render on purpose: the cells read this render's people and clock.
  const card = (row: { original: UnitRow }, parts: DataTableCardParts) => {
      const held = row.original;
      const { item } = held;
      if (held.line)
        return (
          <div className='ml-6 grid gap-2 rounded-xl border bg-card p-4'>
            {lineCell(held.line)}
            {assigneeCell(held)}
          </div>
        );
      return (
        <div className='grid gap-2.5 rounded-xl border bg-card p-4' onClick={() => onOpen(item.id)}>
          <div className='flex items-start gap-2'>
            <div className='min-w-0 flex-1'>
              <TaskCell
                look={lookOf(item.stepId)}
                title={title(item)}
                sub={partyText(item, t)}
              />
            </div>
            <DueText
              due={view === 'done' ? null : workDue(item, t, now)}
            />
            <span onClick={(event) => event.stopPropagation()}>
              {parts.actions}
            </span>
          </div>
          <GoodsCell item={item} withNote />
          {/* The document's number: a phone has no column for it. */}
          <SourceLink
            type={item.source.type}
            id={item.source.id}
            number={item.source.number}
          />
          <div onClick={(event) => event.stopPropagation()}>
            {assigneeCell(held)}
          </div>
        </div>
      );
  };

  const open = view === 'open';
  const sortedPeople = useMemo(
    () =>
      people
        ? [...people].sort(
            (a, b) =>
              rank(a.role) - rank(b.role) ||
              b.open - a.open ||
              a.name.localeCompare(b.name, 'vi'),
          )
        : [],
    [people],
  );
  const filtered = isFiltered(filter) || person !== null;
  const empty = (
    <EmptyState
      icon={ListChecks}
      tone='blue'
      title={t(
        filtered
          ? 'workPage.empty.filtered'
          : open
            ? 'workPage.empty.unit'
            : 'workPage.empty.unitDone',
      )}
      action={
        filtered ? (
          <Button
            variant='outline'
            onClick={() => {
              setFilter(NO_FILTER);
              setPerson(null);
            }}
          >
            {t('workPage.actions.clearFilter')}
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-3'>
        <ViewSwitch
          value={view}
          onChange={onView}
          options={[
            {
              value: 'open',
              label: t('workPage.views.open'),
              count: tab.open,
            },
            { value: 'done', label: t('workPage.views.done') },
          ]}
        />
        <WorkFilter value={filter} kinds={kinds} onChange={setFilter} />
        {dispatcher && open ? (
          <div className='flex flex-wrap gap-2 max-lg:basis-full max-sm:hidden lg:ml-auto'>
            {sortedPeople.map((one) => (
              <button
                key={one.id}
                type='button'
                aria-pressed={person === one.id}
                onClick={() =>
                  setPerson((old) => (old === one.id ? null : one.id))
                }
                className='flex h-9 items-center gap-2 rounded-lg border bg-card pr-3 pl-1.5 outline-none pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/10'
                title={one.name}
              >
                <PersonAvatar
                  id={one.id}
                  name={one.name}
                  size={24}
                  className='size-[26px]'
                  decorative
                />
                <span className='font-semibold'>{shortName(one.name)}</span>
                <span className='text-[0.8125rem] font-medium text-muted-foreground'>
                  {one.open
                    ? t('workPage.picker.open', { count: one.open })
                    : t('workPage.picker.free')}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {listing.failed ? (
        <Failed onRetry={listing.retry} />
      ) : !listing.rows ? (
        <Skeleton className='h-72 w-full' />
      ) : (
        <DataTable
          tableId={`work.unit.${view}`}
          tableLabel={t('workPage.tabs.unit', { name: tab.title })}
          columns={columns}
          data={rows}
          getRowId={(row) => row.key}
          pagination={false}
          manualSorting
          sortingState={sorting}
          onSortingChange={setSorting}
          getColumnLabel={(held) => held.columnDef.meta?.label ?? held.id}
          renderCard={card}
          // The mockup's phone list is cards alone: no sort row, and boxes only once "Chọn nhiều" is asked for.
          noPhoneSort
          selectOnDemand
          rowData={(row) => ({
            'work-row': row.kind,
            'work-item': row.item.id,
          })}
          onRowClick={(row) => {
            if (row.original.kind !== 'line') onOpen(row.original.item.id);
          }}
          className={cn(
            TABLE_CLASS,
            '[&_tr[data-work-row=line]]:bg-muted/40',
            '[&_tr[data-work-row=line]_[data-slot=checkbox]]:invisible',
          )}
          emptyState={empty}
          {...(dispatcher && open
            ? {
                bulkActions: (held: readonly { original: UnitRow }[]) => [
                  {
                    key: 'give',
                    label: t('workPage.actions.giveTo'),
                    onSelect: () => {
                      const items = new Map(
                        held
                          .filter((row) => row.original.kind !== 'line')
                          .flatMap((row) => row.original.pieces)
                          .map((item) => [item.id, item]),
                      );
                      setGiving([...items.values()]);
                    },
                  },
                ],
              }
            : {})}
        />
      )}
      {listing.more ? (
        <Button
          variant='outline'
          className='w-fit pointer-coarse:min-h-11'
          disabled={listing.loadingMore}
          onClick={listing.loadMore}
        >
          {t('workPage.actions.loadMore')}
        </Button>
      ) : null}
      <ReturnDialog
        open={returning !== null}
        busy={action.busy}
        onClose={() => setReturning(null)}
        onConfirm={(reason) => {
          const item = returning!;
          setReturning(null);
          void action.send(
            `return:${item.id}`,
            item.updatedAt,
            `work/items/${item.id}/return`,
            { reason },
            t('workPage.toast.returned'),
          );
        }}
      />
      <GiveDialog
        open={giving !== null}
        unitId={tab.id}
        count={giving?.length ?? 0}
        onClose={() => setGiving(null)}
        onPick={(choice) => {
          const items = giving!;
          setGiving(null);
          void give(items, choice);
        }}
      />
    </>
  );
}

const rank = (role: string) => (role === 'head' ? 0 : role === 'deputy' ? 1 : 2);

export function Failed({
  onRetry,
}: {
  readonly onRetry: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='alert'
      className='flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4'
    >
      <span className='flex-1'>{t('workPage.loadFailed')}</span>
      <Button variant='outline' onClick={onRetry}>
        {t('workPage.actions.retry')}
      </Button>
    </div>
  );
}
