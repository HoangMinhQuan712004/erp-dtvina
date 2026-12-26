/** The report table: `DataTable` with two-tier headings, fold-away groups, a total line that stays in view and cell picking. */
import { cn } from 'cn';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  DataTable,
  type DataTableColumnActions,
  type DataTableLine,
} from '#components/data-table';
import { ItemThumb } from '#components/item-photo/item-thumb';
import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import { CellValue } from './cells.js';
import { groupTone } from '../manufacturing/from-order/group-tone.js';
import {
  cellText,
  isFigure,
  PARTY_COLUMNS,
  shortName,
  TONE_TEXT,
  type LinkTo,
} from './words.js';
import { HeadMenu } from './head-menu.js';
import {
  num,
  type Column,
  type ColumnFilter,
  type Formats,
  type Line,
} from './model.js';
import { useCellSelection, type SelectionStats } from './selection.js';
import type { CardSpec, Say, TFunction } from './specs.js';
import { barMax, type Group, type View, type ViewState } from './view.js';
import './report.css';

export interface ReportTableProps {
  readonly tableId: string | null;
  readonly view: View;
  readonly columns: readonly Column[];
  readonly state: ViewState;
  readonly language: string;
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly linkTo: LinkTo;
  readonly loading?: boolean;
  /** The phone's card: which figure stands large and the words under the name. */
  readonly card: CardSpec;
  readonly countWords: string;
  /** What the lines under a group heading are, a key under `reportsUi.count`. */
  readonly groupNoun: string;
  /** The filter row; told which columns are on screen, for print and Excel. */
  readonly toolbar?: (
    actions: DataTableColumnActions | undefined,
    visible: readonly string[],
  ) => ReactNode;
  /** The groups folded away, held by the page so print and Excel leave them folded too. */
  readonly collapsed?: ReadonlySet<string>;
  readonly onToggle?: (key: string) => void;
  /** Group and total figures open the drawer; not where the server reads one item at a time. */
  readonly lineDrill?: boolean;
  readonly empty?: ReactNode;
  readonly onSort: (id: string, desc: boolean) => void;
  readonly onColumnFilter: (
    id: string,
    filter: ColumnFilter | undefined,
  ) => void;
  readonly onDrill: (column: Column, line: Line) => void;
}

const DOT = 'size-2.5 shrink-0 rounded-[3px]';
/** Lines drawn at once; more are turned page by page at the table's foot. */
const PAGE = 200;
/** Said once on the line of the document when the rows are grouped by it, never again on each of its rows. */
const ONCE = new Set(['actions', 'customerName', 'supplierName', 'requester']);

export function ReportTable(props: ReportTableProps): ReactElement {
  const {
    view,
    columns,
    state,
    t,
    fmt,
    linkTo,
    language,
    onDrill,
    onSort,
    onColumnFilter,
    card,
  } = props;
  const [own, setOwn] = useState<ReadonlySet<string>>(new Set());
  const collapsed = props.collapsed ?? own;
  const [open, setOpen] = useState<Line>();
  const container = useRef<HTMLDivElement>(null);
  const statsRef = useRef<(stats: SelectionStats | undefined) => void>(
    () => undefined,
  );
  const onStats = useCallback(
    (stats: SelectionStats | undefined) => statsRef.current(stats),
    [],
  );
  const [turned, setTurned] = useState(0);
  const pages = Math.max(1, Math.ceil(view.rows.length / PAGE));
  const page = Math.min(turned, pages - 1);
  const rows = useMemo(
    () => view.rows.slice(page * PAGE, (page + 1) * PAGE),
    [view.rows, page],
  );
  useCellSelection(container, {
    rows,
    columns,
    t,
    fmt,
    language,
    onStats,
    onDrill,
  });
  const byDocument = view.groups.length > 0 && view.groupBy.id === 'doc';
  const scope = useId();
  // What the heading of each group already says is not a column of its own.
  const shown = useMemo(() => {
    const hides = view.groups.length ? view.groupBy.hides : undefined;
    return hides
      ? columns.filter((column) => !hides.includes(column.id))
      : columns;
  }, [columns, view.groups.length, view.groupBy]);
  // A firmer line where each cluster of columns starts and ends, from the head down to the total.
  const edges = useMemo(() => {
    const visible = shown.filter((column) => !column.hidden);
    const ids = visible.flatMap((column, at) =>
      column.group !== visible[at - 1]?.group &&
      (column.group || visible[at - 1]?.group)
        ? [column.id, ...(column.group ? [`group-${column.id}`] : [])]
        : [],
    );
    return ids
      .map((id) => `[data-rt="${scope}"] [data-column="${id}"]`)
      .join(',');
  }, [shown, scope]);
  useWholeRows(
    container,
    `${rows.length}|${shown.length}|${view.groups.length}|${props.loading ? 1 : 0}`,
  );

  const max = useMemo(() => barMax(view, columns), [view, columns]);
  const titleOf = useCallback((column: Column) => t(column.title), [t]);

  const toggle = (key: string) => {
    if (props.onToggle) return props.onToggle(key);
    setOwn((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  const defs = useMemo(() => {
    type Def = Parameters<
      typeof DataTable<Line, unknown>
    >[0]['columns'][number];
    // Only the name of the goods (and a customer or supplier's name) gives way and grows; every other column is as
    // wide as its own longest text, heading included (#227, #234).
    // With no name among them (the grouping says it), the columns of words take the room left instead.
    const named = shown.some(
      (column) => column.kind === 'name' && !column.hidden,
    );
    const gives = (column: Column) =>
      column.kind === 'name' ||
      !!column.spill ||
      (!named && column.kind === 'text' && column.id !== 'uom');
    const leaf = (column: Column): Def => ({
      id: column.id,
      accessorFn: (line) => line.v[column.id],
      enableSorting: false,
      header: ({ table }) =>
        column.kind === 'action' ? (
          ''
        ) : (
          <HeadMenu
            column={column}
            title={titleOf(column)}
            rows={view.rows}
            words={(line) => cellText(column, line, t, fmt)}
            sort={state.sort}
            filter={state.columnFilters[column.id]}
            onSort={(desc) => onSort(column.id, desc)}
            onFilter={(filter) => onColumnFilter(column.id, filter)}
            actions={table.options.meta as DataTableColumnActions | undefined}
          />
        ),
      cell: ({ row }) =>
        byDocument && ONCE.has(column.id) ? null : (
          <CellValue
            column={column}
            line={row.original}
            t={t}
            fmt={fmt}
            linkTo={linkTo}
            max={max[column.id]}
          />
        ),
      meta: {
        label: column.group
          ? `${titleOf(column)} (${column.group})`
          : titleOf(column),
        align: isFigure(column) ? 'end' : 'start',
        ownHead: true,
        plain: true,
        defaultPinned: column.pinned,
        // A column that says what it needs is never squeezed below it (#233).
        fitWidth: column.width ?? 60,
        // The goods' name always says enough to tell two lines apart; a wider table scrolls under the pinned columns (#252).
        minWidth:
          column.minWidth ??
          (column.kind === 'name'
            ? 200
            : column.spill
              ? 180
              : gives(column)
                ? 180
                : undefined),
        defaultHidden: column.hidden,
        wrap: gives(column),
        tight: !gives(column),
      },
    });
    const number: Def = {
      id: 'n',
      enableSorting: false,
      header: () => <span className='sr-only'>{t('reportsUi.col.n')}</span>,
      cell: ({ row }) => (
        <span className='text-12 text-muted-foreground tabular-nums'>
          {page * PAGE + row.index + 1}
        </span>
      ),
      meta: {
        label: t('reportsUi.col.n'),
        ownHead: true,
        plain: true,
        defaultPinned: true,
        fitWidth: 44,
        tight: true,
      },
    };
    const list: Def[] = [number];
    let at = 0;
    while (at < shown.length) {
      const group = shown[at].group;
      if (!group) {
        list.push(leaf(shown[at++]));
        continue;
      }
      const own: Def[] = [];
      const first = shown[at].id;
      while (at < shown.length && shown[at].group === group)
        own.push(leaf(shown[at++]));
      list.push({ id: `group-${first}`, header: group, columns: own });
    }
    return list;
  }, [
    shown,
    byDocument,
    page,
    view.rows,
    state.sort,
    state.columnFilters,
    t,
    fmt,
    linkTo,
    max,
    titleOf,
    onSort,
    onColumnFilter,
  ]);

  const lineCells = (line: Line, group?: boolean): Record<string, ReactNode> =>
    Object.fromEntries(
      shown.flatMap((column) => {
        // The line of one document also says who it is for, when it is due, and holds its one button.
        if (
          group &&
          byDocument &&
          (ONCE.has(column.id) || column.id === 'due' || column.id === 'late')
        ) {
          const value =
            column.kind === 'action'
              ? column.action?.(line)
              : cellText(column, line, t, fmt);
          return value
            ? [
                [
                  column.id,
                  <CellValue
                    key={column.id}
                    column={column}
                    line={line}
                    t={t}
                    fmt={fmt}
                    linkTo={linkTo}
                  />,
                ],
              ]
            : [];
        }
        if (!column.total) return [];
        const text = cellText(column, line, t, fmt);
        if (!text) return [];
        const tone = column.tone?.(line);
        const body = (
          <span className={cn(tone && TONE_TEXT[tone])}>{text}</span>
        );
        return [
          [
            column.id,
            column.drill && line.v[column.id] && props.lineDrill !== false ? (
              <button
                type='button'
                className='tabular-nums hover:underline'
                onClick={(event) => {
                  event.stopPropagation();
                  onDrill(column, line);
                }}
              >
                {body}
              </button>
            ) : (
              body
            ),
          ],
        ];
      }),
    );

  const groupLine = (group: Group): DataTableLine => {
    const closed = collapsed.has(group.key);
    const main = columns.find((column) => column.id === card.main);
    const action = columns.find((column) => column.kind === 'action');
    // A phone's group row is one line: the name and the figure, no count (#211).
    const headingOf = (phone: boolean) => (
      <span className='flex min-w-0 items-center gap-2'>
        {view.groupBy.dot ? (
          <span
            aria-hidden
            className={DOT}
            style={{
              background: `var(--tone-${groupTone({ id: group.toneKey, name: group.title }).toString()})`,
            }}
          />
        ) : null}
        <span className='truncate font-bold'>
          {view.groupBy.id === 'customer' || view.groupBy.id === 'supplier'
            ? shortName(group.title)
            : group.title}
        </span>
        {phone ? null : (
          <span className='shrink-0 text-12 font-normal text-muted-foreground'>
            {t(`reportsUi.count.${props.groupNoun}`, { count: group.count })}
          </span>
        )}
      </span>
    );
    const Chevron = closed ? ChevronRight : ChevronDown;
    return {
      key: group.key,
      tone: 'group',
      label: (
        <button
          type='button'
          aria-expanded={!closed}
          className='flex w-full min-w-0 items-center gap-2 text-left'
          onClick={(event) => {
            event.stopPropagation();
            toggle(group.key);
          }}
        >
          <Chevron aria-hidden className='w-5 shrink-0' />
          {headingOf(false)}
        </button>
      ),
      cells: lineCells(group.line, true),
      onClick: () => toggle(group.key),
      card: (
        <div className='report-group-card flex flex-wrap items-center justify-end'>
          <button
            type='button'
            aria-expanded={!closed}
            className='flex min-h-11 min-w-max flex-1 items-center gap-2 px-3 text-left'
            onClick={() => toggle(group.key)}
          >
            <Chevron aria-hidden className='size-4 shrink-0' />
            <span className='min-w-0 flex-1'>{headingOf(true)}</span>
            {main ? (
              <span className='font-semibold tabular-nums'>
                {cellText(main, group.line, t, fmt)}
              </span>
            ) : null}
          </button>
          {byDocument && action?.action?.(group.line) ? (
            <div className='flex shrink-0 py-1 pr-2'>
              <CellValue
                column={action}
                line={group.line}
                t={t}
                fmt={fmt}
                linkTo={linkTo}
              />
            </div>
          ) : null}
        </div>
      ),
    };
  };

  const totalLabel = `${t('reportsUi.total')} ${props.countWords}`;
  const main = columns.find((column) => column.id === card.main);
  const totalLines: DataTableLine[] = view.rows.length
    ? [
        {
          key: 'total',
          tone: 'grand',
          label: <span className='block pl-7 font-bold'>{totalLabel}</span>,
          cells: lineCells(view.total),
          card: (
            <div className='report-total-card flex min-h-10 items-center justify-between gap-3 px-3 py-2 font-semibold'>
              <span>{totalLabel}</span>
              {main ? (
                <span className='tabular-nums'>
                  {cellText(main, view.total, t, fmt)}
                </span>
              ) : null}
            </div>
          ),
        },
      ]
    : [];

  const byKey = useMemo(
    () => new Map(view.groups.map((group) => [group.key, group])),
    [view.groups],
  );
  // The phone's thin bar measures the large figure against the largest of the table.
  const mainMax = useMemo(
    () =>
      view.rows.reduce(
        (top, line) => Math.max(top, Math.abs(num(line.v[card.main]))),
        0,
      ),
    [view.rows, card.main],
  );
  const empty = (
    <EmptyFrame
      columns={shown.filter((column) => !column.hidden)}
      title={titleOf}
    >
      {props.empty}
    </EmptyFrame>
  );

  return (
    <div className='report-table' ref={container} tabIndex={0} data-rt={scope}>
      {edges ? (
        <style>{`${edges}{border-left:2px solid var(--border)}`}</style>
      ) : null}
      <DataTable<Line, unknown>
        // A change of what the columns are draws afresh.
        key={shown.map((column) => column.id).join()}
        tableId={props.tableId}
        columns={defs}
        data={rows}
        loading={props.loading}
        pagination={false}
        getRowId={(line) => line.key}
        rowData={(line) => ({ 'report-row': line.key })}
        {...(view.groups.length
          ? {
              groups: {
                by: (line: Line) => view.groupOf.get(line.key) ?? '',
                head: (key: string) => {
                  const group = byKey.get(key);
                  return group ? [groupLine(group)] : [];
                },
                collapsed,
              },
            }
          : {})}
        bottomLines={totalLines}
        emptyState={empty}
        noResults={empty}
        toolbar={
          props.toolbar
            ? (table) =>
                props.toolbar!(
                  table.options.meta as DataTableColumnActions | undefined,
                  table.getVisibleLeafColumns().map((column) => column.id),
                )
            : undefined
        }
        noPhoneSort
        // A line's button stands on the card's foot, never over its words (#235).
        renderCard={(row, parts) => (
          <ReportCard
            line={row.original}
            columns={columns}
            card={card}
            max={mainMax}
            t={t}
            fmt={fmt}
            onOpen={setOpen}
            actions={parts.actions}
            once={byDocument}
          />
        )}
      />
      {view.rows.length ? (
        <Foot
          view={view}
          countWords={props.countWords}
          t={t}
          fmt={fmt}
          statsRef={statsRef}
        >
          {pages > 1 ? (
            <span className='flex items-center gap-2'>
              <Button
                variant='ghost'
                size='icon-sm'
                disabled={page === 0}
                aria-label={t('reportsUi.pagePrevious')}
                onClick={() => setTurned(page - 1)}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <span className='tabular-nums'>
                {t('reportsUi.pageOf', { page: page + 1, pages })}
              </span>
              <Button
                variant='ghost'
                size='icon-sm'
                disabled={page === pages - 1}
                aria-label={t('reportsUi.pageNext')}
                onClick={() => setTurned(page + 1)}
              >
                <ChevronRight aria-hidden />
              </Button>
            </span>
          ) : null}
        </Foot>
      ) : null}
      <Sheet
        open={open !== undefined}
        onOpenChange={(next) => !next && setOpen(undefined)}
      >
        <SheetContent side='bottom' className='max-h-[85dvh] overflow-y-auto'>
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle>
                  {String(open.v.name ?? open.first.name ?? open.v.batch ?? '')}
                </SheetTitle>
              </SheetHeader>
              <dl className='flex flex-col px-4 pb-6 text-sm'>
                {columns.map((column) => {
                  const text =
                    column.kind === 'action'
                      ? column.action?.(open)?.label
                      : cellText(column, open, t, fmt);
                  if (!text) return null;
                  return (
                    <div
                      key={column.id}
                      className='flex min-h-10 items-center justify-between gap-4 border-b'
                    >
                      <dt className='text-muted-foreground'>
                        {column.group
                          ? `${titleOf(column)} (${column.group})`
                          : titleOf(column)}
                      </dt>
                      <dd className='min-w-0 text-right tabular-nums'>
                        {column.drill && open.v[column.id] ? (
                          <Button
                            variant='link'
                            className='h-auto p-0'
                            onClick={() => onDrill(column, open)}
                          >
                            {text}
                          </Button>
                        ) : (
                          <CellValue
                            column={column}
                            line={open}
                            t={t}
                            fmt={fmt}
                            linkTo={linkTo}
                          />
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ReportCard({
  line,
  columns,
  card,
  max,
  t,
  fmt,
  onOpen,
  actions,
  once,
}: {
  readonly actions: ReactNode;
  /** The document's line holds the button, not each of its lines. */
  readonly once: boolean;
  readonly line: Line;
  readonly columns: readonly Column[];
  readonly card: CardSpec;
  readonly max: number;
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly onOpen: (line: Line) => void;
}): ReactElement {
  const find = (id: string) => columns.find((column) => column.id === id);
  const name = columns.find((column) => column.kind === 'name')!;
  const main = find(card.main);
  const side = card.side ? find(card.side) : undefined;
  const sideText = side ? cellText(side, line, t, fmt) : '';
  const sideTone = side?.tone?.(line);
  const cell = (id: string) => {
    const column = find(id);
    const text = column ? cellText(column, line, t, fmt) : '';
    return PARTY_COLUMNS.has(id) ? shortName(text) : text;
  };
  const say: Say = {
    t,
    cell,
    qty: (id) =>
      cell(id) && line.v.uom
        ? `${cell(id)} ${String(line.v.uom).toLocaleLowerCase()}`
        : cell(id),
  };
  const parts: ReturnType<NonNullable<CardSpec['words']>> =
    card.words?.(line, say) ?? (card.sub ?? []).map(cell);
  const words: { text: string; tone?: 'bad' | 'warn' }[] = parts.flatMap(
    (part) =>
      !part
        ? []
        : typeof part === 'string'
          ? [{ text: part }]
          : part.text
            ? [part]
            : [],
  );
  const title = cellText(name, line, t, fmt);
  const share =
    main && max && typeof line.v[main.id] === 'number'
      ? Math.min(1, Math.abs(num(line.v[main.id])) / max)
      : 0;
  const note = card.note?.(line, say);
  const noteTone = card.noteTone?.(line);
  const button =
    !once &&
    !!columns.find((column) => column.kind === 'action')?.action?.(line);
  return (
    <div className='report-card'>
      <button
        type='button'
        className='flex w-full items-center gap-3 px-3 py-2 text-left'
        onClick={() => onOpen(line)}
      >
        {'image' in line.first && line.first.item ? (
          <ItemThumb
            itemId={String(line.first.item)}
            fileId={line.first.image as string | null}
            size={32}
          />
        ) : null}
        <span className='min-w-0 flex-1'>
          <span className='flex items-baseline justify-between gap-3'>
            <span className='min-w-0 truncate font-medium'>
              {line.first.item || line.first.batch ? title : shortName(title)}
            </span>
            {main ? (
              <span className='shrink-0 font-semibold tabular-nums'>
                {cellText(main, line, t, fmt) || '0'}
              </span>
            ) : null}
          </span>
          <span className='flex items-start justify-between gap-3 text-12 text-muted-foreground'>
            <span className='min-w-0'>
              {words.map((part, at) => (
                <span
                  key={part.text}
                  className={cn(part.tone && TONE_TEXT[part.tone])}
                >
                  {at ? ', ' : ''}
                  {at
                    ? part.text
                    : part.text.charAt(0).toLocaleUpperCase() +
                      part.text.slice(1)}
                </span>
              ))}
            </span>
            {sideText ? (
              <span className={cn('shrink-0', sideTone && TONE_TEXT[sideTone])}>
                {sideText}
              </span>
            ) : null}
          </span>
          {share ? (
            <span
              aria-hidden
              className='report-card-bar'
              style={{ width: `${share * 100}%` }}
            />
          ) : null}
        </span>
      </button>
      {note || button ? (
        <div className='-mt-1 flex items-center justify-between gap-3 px-3 pb-2'>
          <span
            className={cn(
              'min-w-0 text-12 text-muted-foreground',
              noteTone && TONE_TEXT[noteTone],
            )}
          >
            {note ? wholeNumbers(note) : null}
          </span>
          {button ? actions : null}
        </div>
      ) : null}
    </div>
  );
}

/** A paper's number goes to the next line whole, never split at its hyphens. */
function wholeNumbers(text: string): ReactNode {
  return text.split(/([A-Z]{2,}-\d{4}-\d+)/).map((part, at) =>
    at % 2 ? (
      <span key={part} className='whitespace-nowrap'>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** The headings stay over an empty table, so the page still says what would stand there. */
function EmptyFrame({
  columns,
  title,
  children,
}: {
  readonly columns: readonly Column[];
  readonly title: (column: Column) => string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='report-empty'>
      <div className='report-empty-head'>
        {columns.map((column) => (
          <span key={column.id}>
            {column.kind === 'action' ? '' : title(column)}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

/** A table that ends on a whole line: its height is cut to the rows that fit above the foot of the window. */
function useWholeRows(
  container: React.RefObject<HTMLDivElement | null>,
  signature: string,
): void {
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const fit = () => {
      const box = root.querySelector<HTMLElement>(
        '[data-slot="table-container"]',
      );
      const head = box?.querySelector<HTMLElement>('thead');
      const total = box?.querySelector<HTMLElement>('[data-line="grand"]');
      const row = box?.querySelector<HTMLElement>('tbody tr[data-report-row]');
      if (!box || !head || !total || !row) return;
      // The foot under the table and the page's bottom margin.
      const room = window.innerHeight - box.getBoundingClientRect().top - 52;
      const rows = Math.max(
        6,
        Math.floor(
          (room - head.offsetHeight - total.offsetHeight - 2) /
            row.offsetHeight,
        ),
      );
      box.style.maxHeight = `${head.offsetHeight + rows * row.offsetHeight + total.offsetHeight + 2}px`;
    };
    const frame = requestAnimationFrame(fit);
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    window.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [container, signature]);
}

function Foot({
  view,
  countWords,
  t,
  fmt,
  statsRef,
  children,
}: {
  readonly children?: ReactNode;
  readonly view: View;
  readonly countWords: string;
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly statsRef: React.RefObject<
    (stats: SelectionStats | undefined) => void
  >;
}): ReactElement {
  const [stats, setStats] = useState<SelectionStats>();
  useEffect(() => {
    statsRef.current = setStats;
  }, [statsRef]);
  return (
    <div className='report-foot'>
      <span>
        {view.groups.length
          ? t('reportsUi.inGroups', {
              what: countWords,
              count: view.groups.length,
            })
          : countWords}
      </span>
      {stats ? (
        <span
          className='flex flex-wrap items-center gap-x-6'
          aria-live='polite'
        >
          <span>
            {t('reportsUi.selected')}{' '}
            <b>{t('reportsUi.cells', { count: stats.cells })}</b>
          </span>
          {stats.sum !== null ? (
            <>
              <span>
                {t('reportsUi.sum')} <b>{fmt.money(stats.sum)}</b>
              </span>
              <span>
                {t('reportsUi.average')} <b>{fmt.money(stats.average!)}</b>
              </span>
            </>
          ) : null}
        </span>
      ) : null}
      {children}
    </div>
  );
}
