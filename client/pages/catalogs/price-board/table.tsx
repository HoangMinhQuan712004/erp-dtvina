/**
 * The table of "Bảng giá" from 640px up (mau-bang-gia). Hand written rather than a `DataTable` or a line table: every
 * price is a box that is typed in place, and the column widths follow the room the page leaves. A person's own column
 * settings (order, widths, hidden) work as on every table.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Settings2 } from 'lucide-react';
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
} from 'react';

import {
  clampWidth,
  resolveColumns,
  toSettings,
} from '#components/data-table/column-settings';
import { ColumnSettingsDialog } from '#components/data-table/column-settings-dialog';
import { ColumnResizer } from '#components/document-form/doc-lines';
import { Button } from '#components/ui/button';
import { useTableSettings } from '#hooks/use-table-settings';
import { marksFor, showNumber } from '#lib/grouped-number';
import { cn } from '#lib/utils';

import { PriceBox, RowMenu, type RowActions } from './cells';
import {
  draftKey,
  stockUomOf,
  type BoardRow,
  type Draft,
  type Drafts,
  type Levels,
  type Side,
} from './model';

const TABLE_ID = 'catalogs.priceBoard';
const COLUMNS = [
  'name',
  'group',
  'uom',
  'lastRate',
  'buying',
  'selling',
] as const;
type Column = (typeof COLUMNS)[number];

/** Widths by the room of the page: the mock's three sizes. `name` takes what is left. */
const SIZES = {
  wide: {
    index: 40,
    group: 150,
    uom: 76,
    lastRate: 124,
    price: 140,
  },
  mid: { index: 40, group: 140, uom: 72, lastRate: 112, price: 128 },
  narrow: { index: 36, group: 0, uom: 64, lastRate: 100, price: 116 },
} as const;
const MENU_WIDTH = 44;
/** The item's name never gets narrower than this; the table scrolls sideways instead. */
const MIN_NAME = 180;

function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

const sizeOf = (room: number): keyof typeof SIZES =>
  // The room is the table's own: the page less its padding.
  room === 0 || room >= 1040 ? 'wide' : room >= 820 ? 'mid' : 'narrow';

interface RowProps extends RowActions {
  readonly row: BoardRow;
  readonly index: number;
  readonly columns: readonly Column[];
  readonly levels: Levels;
  readonly groupLine: boolean;
  readonly indexWidth: number;
  readonly buying: Draft | undefined;
  readonly selling: Draft | undefined;
  readonly stockBuying: Draft | undefined;
  readonly stockSelling: Draft | undefined;
}

const CELL = 'border-t border-r border-border/70 bg-card align-middle';

const Row = memo(function Row({
  row,
  index,
  columns,
  levels,
  groupLine,
  indexWidth,
  buying,
  selling,
  stockBuying,
  stockSelling,
  onType,
  onAddUnit,
  onClear,
}: RowProps): ReactElement {
  const { i18n } = useTranslation();
  const height = groupLine && row.groupName ? 'h-[58px]' : 'h-[50px]';
  const box = (side: Side): ReactNode => (
    <td key={side} className={cn(CELL, 'px-[5px]')}>
      <PriceBox
        row={row}
        side={side}
        level={levels[side]}
        draft={side === 'buying' ? buying : selling}
        stockDraft={side === 'buying' ? stockBuying : stockSelling}
        onType={onType}
      />
    </td>
  );
  return (
    <tr data-row={row.code} data-uom={row.uomName} className={height}>
      <td
        className={cn(
          CELL,
          height,
          'sticky left-0 z-[1] text-center text-muted-foreground tabular-nums',
        )}
      >
        {index}
      </td>
      {columns.map((column) => {
        if (column === 'buying' || column === 'selling') return box(column);
        if (column === 'name')
          return (
            <td
              key={column}
              className={cn(CELL, 'sticky z-[1] pr-1 pl-2.5')}
              style={{ left: indexWidth }}
            >
              <div className='truncate font-semibold' title={row.name}>
                {row.name}
              </div>
              {groupLine && row.groupName ? (
                <div
                  className='mt-0.5 truncate text-[13px] text-muted-foreground'
                  title={row.groupName}
                >
                  {row.groupName}
                </div>
              ) : null}
            </td>
          );
        if (column === 'lastRate')
          return (
            <td
              key={column}
              className={cn(
                CELL,
                'truncate px-2.5 text-right text-muted-foreground tabular-nums',
              )}
            >
              {row.lastRate === null || row.lastRate === undefined
                ? null
                : showNumber(row.lastRate, marksFor(i18n.language))}
            </td>
          );
        const value = column === 'group' ? (row.groupName ?? '') : row.uomName;
        return (
          <td
            key={column}
            className={cn(CELL, 'truncate px-2.5')}
            title={value}
          >
            {value}
          </td>
        );
      })}
      <td className={cn(CELL, 'sticky right-0 z-[1] border-r-0 text-center')}>
        <RowMenu
          row={row}
          levels={levels}
          onAddUnit={onAddUnit}
          onClear={onClear}
        />
      </td>
    </tr>
  );
});

export function PriceTable({
  rows,
  first,
  levels,
  drafts,
  noGroups,
  actions,
  onColumns,
}: {
  /** Told the columns the table shows, for "Xuất Excel". */
  readonly onColumns?: (columns: readonly string[]) => void;
  readonly rows: readonly BoardRow[];
  /** The number of the first row: pages go on counting. */
  readonly first: number;
  readonly levels: Levels;
  readonly drafts: Drafts;
  readonly noGroups: boolean;
  readonly actions: RowActions;
}): ReactElement {
  const { t } = useTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const room = useWidth(frame);
  const size = sizeOf(room);
  const widths = SIZES[size];
  const table = useTableSettings(TABLE_ID);
  const resolved = resolveColumns(COLUMNS, table.settings);
  const [open, setOpen] = useState(false);
  // The widths on screen, read when the column dialog opens.
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const openColumns = (): void => {
    setMeasured(
      Object.fromEntries(
        [...(frame.current?.querySelectorAll('th[data-column]') ?? [])].map(
          (node) => [
            node.getAttribute('data-column') ?? '',
            node.getBoundingClientRect().width,
          ],
        ),
      ),
    );
    setOpen(true);
  };
  const [live, setLive] = useState<{ column: Column; width: number }>();

  const available = (column: Column): boolean => {
    if (column === 'group') return !noGroups;
    if (column === 'buying' || column === 'lastRate')
      return levels.buying === 'view' || levels.buying === 'edit';
    if (column === 'selling')
      return levels.selling === 'view' || levels.selling === 'edit';
    return true;
  };
  const offered = (resolved.order as Column[]).filter(available);
  // Below the wide sizes the group has no column of its own: it is a line under the item's name.
  const columns = offered.filter(
    (column) =>
      !resolved.hidden.has(column) &&
      !(column === 'group' && size === 'narrow'),
  );
  const groupLine =
    size === 'narrow' && !noGroups && !resolved.hidden.has('group');
  // "Xuất Excel" takes the columns as shown (the group under the name counts as shown).
  const exported = offered.filter((column) => !resolved.hidden.has(column));
  const exportedKey = exported.join();
  useEffect(() => {
    onColumns?.(exportedKey.split(','));
  }, [exportedKey, onColumns]);
  const own = (column: Column): number | undefined =>
    live?.column === column ? live.width : resolved.widths[column];
  const widthOf = (column: Column): number | undefined => {
    const set = own(column);
    if (set !== undefined) return set;
    if (column === 'name') return undefined;
    if (column === 'buying' || column === 'selling') return widths.price;
    return widths[column];
  };
  const fixed =
    widths.index +
    MENU_WIDTH +
    columns.reduce((sum, column) => sum + (widthOf(column) ?? 0), 0);
  const nameSet = own('name') !== undefined;
  const labelOf = (column: string): string =>
    column === 'name'
      ? t('priceBoard.columns.item')
      : t(`priceBoard.columns.${column}`);

  const header = (column: Column): ReactNode => (
    <th
      key={column}
      scope='col'
      role='columnheader'
      data-column={column}
      className={cn(
        'relative border-r border-border/70 bg-muted/50 px-2.5 text-left',
        (column === 'buying' ||
          column === 'selling' ||
          column === 'lastRate') &&
          'text-right',
        column === 'lastRate' && 'pr-1 pl-1.5',
        column === 'name' && 'sticky z-[2]',
      )}
      style={column === 'name' ? { left: widths.index } : undefined}
    >
      <span className='block truncate'>{labelOf(column)}</span>
      <ColumnResizer
        label={`${t('doc.lines.columns.resize')} ${labelOf(column)}`}
        measure={(node) => node.getBoundingClientRect().width}
        clamp={clampWidth}
        onLive={(width) => setLive({ column, width })}
        onEnd={(width) => {
          setLive(undefined);
          if (width === undefined) return;
          table.save(
            toSettings(COLUMNS, {
              ...resolved,
              widths: { ...resolved.widths, [column]: width },
            }),
          );
        }}
      />
    </th>
  );

  return (
    <div
      ref={frame}
      className='overflow-x-auto rounded-[13px] border border-border'
    >
      <table
        className='table-fixed border-separate border-spacing-0 text-sm'
        style={
          nameSet
            ? { width: fixed }
            : { width: '100%', minWidth: fixed + MIN_NAME }
        }
      >
        <colgroup>
          <col style={{ width: widths.index }} />
          {columns.map((column) => (
            <col key={column} style={{ width: widthOf(column) }} />
          ))}
          <col style={{ width: MENU_WIDTH }} />
        </colgroup>
        <thead>
          <tr className='h-[40px] text-[13px] font-semibold text-muted-foreground'>
            <th
              scope='col'
              className='sticky left-0 z-[2] border-r border-border/70 bg-muted/50 text-center'
            >
              #
            </th>
            {columns.map(header)}
            <th scope='col' className='sticky right-0 z-[2] bg-muted/50'>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={t('doc.lines.columns.open')}
                title={t('doc.lines.columns.open')}
                onClick={openColumns}
              >
                <Settings2 />
              </Button>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const stock = { item: row.item, uom: stockUomOf(rows, row) };
            return (
              <Row
                key={`${row.item}:${row.uom}`}
                row={row}
                index={first + index}
                columns={columns}
                levels={levels}
                groupLine={groupLine}
                indexWidth={widths.index}
                buying={drafts.get(draftKey(row, 'buying'))}
                selling={drafts.get(draftKey(row, 'selling'))}
                stockBuying={drafts.get(draftKey(stock, 'buying'))}
                stockSelling={drafts.get(draftKey(stock, 'selling'))}
                onType={actions.onType}
                onAddUnit={actions.onAddUnit}
                onClear={actions.onClear}
              />
            );
          })}
        </tbody>
      </table>
      <ColumnSettingsDialog
        open={open}
        onOpenChange={setOpen}
        resolved={{ ...resolved, order: offered }}
        measured={measured}
        labelOf={labelOf}
        canHide={(column) => column !== 'name'}
        pinnable={false}
        description={t('priceBoard.columnsHint')}
        onUpdate={(next) => table.save(toSettings(COLUMNS, next))}
        onReset={() => table.save(null)}
      />
    </div>
  );
}
