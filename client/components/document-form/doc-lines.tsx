import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Keyboard,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

/** What a column holds; the card of a narrow screen lays them out by it. */
export type DocLineRole =
  'name' | 'quantity' | 'rate' | 'percent' | 'amount' | 'text';

export interface DocLineColumn {
  readonly key: string;
  readonly header: string;
  readonly role: DocLineRole;
  /** The CSS track of the column; a sensible default by role (spec: qty 128, rate 112, percent 64, amount 132). */
  readonly width?: string;
}

export interface DocLineRow {
  readonly id: string;
}

/** The edit table turns into cards below 48rem of its own width, the read table below 40rem. */
export const EDIT_CARD_BELOW_PX = 768;
export const VIEW_CARD_BELOW_PX = 640;

/**
 * Default tracks. Number columns never cut a figure: the amount column is as wide as its widest figure
 * (`max-content`, at least 8.5rem, room for 15 digits and their dots), and the grid is one grid for every row, so the
 * track is the widest row's. Input columns have fixed widths so the controls stay a size.
 */
const TRACK: Record<DocLineRole, string> = {
  name: 'minmax(9rem,1fr)',
  quantity: '7rem',
  rate: '8rem',
  percent: '3.5rem',
  amount: 'minmax(8.5rem,max-content)',
  text: '8rem',
};

/** The tracks of the figure row of a card: the figures keep their room, the rest shares what is left. */
const CARD_TRACK: Record<DocLineRole, string> = {
  name: 'minmax(0,1fr)',
  quantity: '6.75rem',
  rate: 'minmax(0,1fr)',
  percent: '4.5rem',
  amount: 'minmax(0,1fr)',
  text: 'minmax(0,1fr)',
};

const ALIGN: Record<DocLineRole, string> = {
  name: 'text-left',
  quantity: 'justify-end text-right',
  rate: 'justify-end text-right',
  percent: 'justify-end text-right',
  amount: 'justify-end text-right',
  text: 'text-left',
};

/**
 * Whether the pane the element sits in is `px` or more wide, kept up to date. It is the pane's width (the frame's
 * `@container/doc`, else the element's parent), not the table's own, because the table narrows by the totals column
 * beside it while the pane is the same width the rest of the frame answers to. `force` fixes it (tests, where nothing
 * measures).
 */
function useWideEnough(
  ref: { readonly current: HTMLElement | null },
  px: number,
  force?: boolean,
): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || force !== undefined) return;
    const pane =
      node.closest<HTMLElement>('[data-slot="document-frame"]') ??
      node.parentElement ??
      node;
    const measure = (): void =>
      setWide(pane.clientWidth >= px || pane.clientWidth === 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ref, px, force]);
  return force ?? wide;
}

export interface DocLinesProps<Row extends DocLineRow> {
  /** `edit`: cells are controls, rows can be added and removed. `view`: text, one row open at a time, nothing to change. */
  readonly mode: 'edit' | 'view';
  readonly rows: readonly Row[];
  readonly columns: readonly DocLineColumn[];
  /** The content of one cell: a control when editing, text when reading. */
  readonly renderCell: (
    row: Row,
    column: DocLineColumn,
    index: number,
  ) => ReactNode;
  /** The ⌄ strip's fields; `null` when this row has nothing more. */
  readonly renderExpansion?: (row: Row, index: number) => ReactNode;
  /** The label of the add row ("Thêm mặt hàng"); without `onAdd` the row is not drawn. */
  readonly addLabel?: string;
  readonly onAdd?: () => void;
  /** Why a row cannot be added yet ("Chọn khách hàng trước"): shown in place of the add button. */
  readonly addBlockedReason?: string;
  readonly onDuplicate?: (row: Row, index: number) => void;
  readonly onRemove?: (row: Row, index: number) => void;
  /** Error text by row id; the row tints and the text sits under it. */
  readonly rowErrors?: Readonly<Record<string, string>>;
  /** One row open at a time; controlled, so the error strip can open the row of an error. */
  readonly openRowId?: string | null;
  readonly onOpenRowChange?: (id: string | null) => void;
  /** Fixes the layout (tests); otherwise it follows the table's own width. */
  readonly layout?: 'table' | 'card';
  /** What a row is called in the buttons' names ("Mặt hàng 2"). */
  readonly rowLabel?: (row: Row, index: number) => string;
  readonly className?: string;
}

/**
 * The editable lines of a document (docs/design/accounting-ui.md, "Bảng dòng sửa tại chỗ"). One CSS grid for every row,
 * so the figure columns are as wide as their widest figure and never cut a digit; hairline column rules; no EmptyState:
 * an empty table is its header and one 40px add row. A row opens in place, not in a dialog: ⌄ (or Ctrl Enter) opens a
 * `--muted` strip under it with the rarely used fields, one strip at a time. Below 48rem (read: 40rem) every row is a
 * card.
 *
 * Keys: Tab in the last cell of the last row adds a row and puts the cursor in its first cell; Enter in a cell marked
 * `data-doc-next` goes to the next such cell, like a sheet; Ctrl Enter opens or closes the row; Ctrl D copies it;
 * Alt Delete removes it.
 */
export function DocLines<Row extends DocLineRow>({
  mode,
  rows,
  columns,
  renderCell,
  renderExpansion,
  addLabel,
  onAdd,
  addBlockedReason,
  onDuplicate,
  onRemove,
  rowErrors,
  openRowId,
  onOpenRowChange,
  layout,
  rowLabel,
  className,
}: DocLinesProps<Row>): ReactElement {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const editing = mode === 'edit';
  const wide = useWideEnough(
    rootRef,
    editing ? EDIT_CARD_BELOW_PX : VIEW_CARD_BELOW_PX,
    layout === undefined ? undefined : layout === 'table',
  );
  const cards = !wide;
  const [ownOpen, setOwnOpen] = useState<string | null>(null);
  const open = openRowId !== undefined ? openRowId : ownOpen;
  const setOpen = useCallback(
    (id: string | null) => {
      setOwnOpen(id);
      onOpenRowChange?.(id);
    },
    [onOpenRowChange],
  );
  // A Tab off the last cell adds a row; once it exists the cursor goes to its first cell.
  const focusNewRef = useRef<number | null>(null);
  useEffect(() => {
    if (focusNewRef.current === null || rows.length <= focusNewRef.current)
      return;
    focusNewRef.current = null;
    const last =
      rootRef.current?.querySelectorAll<HTMLElement>('[data-doc-row]');
    const cell =
      last?.[last.length - 1]?.querySelector<HTMLElement>('[data-doc-first]');
    cell
      ?.querySelector<HTMLElement>('input,select,textarea,button,[tabindex]')
      ?.focus();
  }, [rows.length]);

  const dataColumns = columns;
  const template = [
    '2.5rem',
    ...dataColumns.map((column) => column.width ?? TRACK[column.role]),
    ...(editing ? ['4.5rem'] : renderExpansion ? ['2.75rem'] : []),
  ].join(' ');
  const actionsColumn = editing || Boolean(renderExpansion);

  const add = useCallback(() => {
    focusNewRef.current = rows.length;
    onAdd?.();
  }, [onAdd, rows.length]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    const rowNode = target.closest<HTMLElement>('[data-doc-row]');
    const id = rowNode?.dataset.docRow;
    const index = rows.findIndex((row) => row.id === id);
    const row = index >= 0 ? rows[index] : undefined;
    if (event.key === 'Tab' && !event.shiftKey && editing && onAdd && row) {
      const lastRow = index === rows.length - 1;
      // The last cell is the last field of the row (the amount and the buttons are not fields to type in).
      const fields = rowNode!.querySelectorAll<HTMLElement>(
        '[data-doc-cell] input,[data-doc-cell] select,[data-doc-cell] textarea,[data-doc-cell] [role="combobox"]',
      );
      if (lastRow && fields.length && fields[fields.length - 1] === target) {
        event.preventDefault();
        add();
      }
      return;
    }
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      if (target.matches('[data-doc-next]')) {
        const nexts = Array.from(
          rootRef.current?.querySelectorAll<HTMLElement>('[data-doc-next]') ??
            [],
        );
        const next = nexts[nexts.indexOf(target) + 1];
        if (next) {
          event.preventDefault();
          next.focus();
        }
      }
      return;
    }
    if (!row) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      setOpen(open === row.id ? null : row.id);
    } else if (
      editing &&
      event.key === 'd' &&
      (event.ctrlKey || event.metaKey) &&
      onDuplicate
    ) {
      event.preventDefault();
      onDuplicate(row, index);
    } else if (editing && event.key === 'Delete' && event.altKey && onRemove) {
      event.preventDefault();
      onRemove(row, index);
    }
  };

  const rowName = (row: Row, index: number): string =>
    rowLabel?.(row, index) ?? String(index + 1);

  const expander = (row: Row, index: number): ReactNode =>
    renderExpansion ? (
      <IconAction
        label={t(open === row.id ? 'doc.lines.collapse' : 'doc.lines.expand')}
        suffix={rowName(row, index)}
        shortcut='Ctrl Enter'
        expanded={open === row.id}
        onClick={() => setOpen(open === row.id ? null : row.id)}
      >
        {open === row.id ? <ChevronUp /> : <ChevronDown />}
      </IconAction>
    ) : null;

  const remover = (row: Row, index: number): ReactNode =>
    editing && onRemove ? (
      <IconAction
        label={t('doc.lines.remove')}
        suffix={rowName(row, index)}
        shortcut='Alt Delete'
        onClick={() => onRemove(row, index)}
      >
        <Trash2 />
      </IconAction>
    ) : null;

  const strip = (row: Row, index: number): ReactNode => {
    if (open !== row.id || !renderExpansion) return null;
    const content = renderExpansion(row, index);
    if (content === null || content === undefined) return null;
    return (
      <div
        data-slot='doc-line-strip'
        className={cn(
          'bg-muted p-4 [&_[data-slot=input]]:bg-card',
          cards ? 'rounded-b-xl' : 'border-t border-(--column-line)',
          !cards && '[grid-column:1/-1]',
        )}
      >
        <div className='grid gap-x-4 gap-y-3.5 @min-[56rem]/doc:grid-cols-4 @min-[40rem]/doc:grid-cols-3 grid-cols-2'>
          {content}
        </div>
        <div className='mt-3 flex flex-wrap items-center justify-end gap-2'>
          {editing && onDuplicate ? (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className='pointer-coarse:h-11'
              onClick={() => onDuplicate(row, index)}
            >
              <Copy data-icon='inline-start' />
              {t('doc.lines.duplicate')}
            </Button>
          ) : null}
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='pointer-coarse:h-11'
            onClick={() => setOpen(null)}
          >
            {t('doc.lines.collapse')}
          </Button>
        </div>
      </div>
    );
  };

  const errorLine = (row: Row): ReactNode =>
    rowErrors?.[row.id] ? (
      <p
        role='alert'
        data-slot='doc-line-error'
        className={cn(
          'px-3 py-1.5 text-xs text-destructive',
          !cards && '[grid-column:1/-1]',
        )}
      >
        {rowErrors[row.id]}
      </p>
    ) : null;

  const addRow =
    editing && onAdd ? (
      <div
        data-slot='doc-line-add'
        className={cn(
          'flex min-h-10 items-center gap-3',
          cards
            ? 'pointer-coarse:min-h-11'
            : 'border-t px-2 [grid-column:1/-1]',
        )}
      >
        {addBlockedReason ? (
          <span className='px-1 text-[13px] text-muted-foreground'>
            {addBlockedReason}
          </span>
        ) : (
          <>
            <Button
              type='button'
              variant={cards ? 'secondary' : 'ghost'}
              size='sm'
              className={cn(
                'text-primary pointer-coarse:h-11',
                cards && 'w-full text-secondary-foreground',
              )}
              onClick={add}
            >
              <Plus data-icon='inline-start' />
              {addLabel ?? t('doc.lines.add')}
            </Button>
            {!cards ? (
              <span className='text-xs text-muted-foreground'>
                {t('doc.lines.addHint')}
              </span>
            ) : null}
          </>
        )}
      </div>
    ) : null;

  if (cards) {
    return (
      <div
        ref={rootRef}
        data-slot='doc-lines'
        data-layout='card'
        data-mode={mode}
        onKeyDown={onKeyDown}
        className={cn('grid gap-2', className)}
      >
        {rows.map((row, index) => {
          const name = columns.find((column) => column.role === 'name');
          const amount = columns.find((column) => column.role === 'amount');
          const others = columns.filter(
            (column) => column !== name && column !== amount,
          );
          return (
            <div
              key={row.id}
              data-doc-row={row.id}
              data-invalid={rowErrors?.[row.id] ? true : undefined}
              className={cn(
                'rounded-xl border bg-card',
                rowErrors?.[row.id] && 'border-destructive/60 bg-destructive/5',
              )}
            >
              <div className='grid gap-2 p-3'>
                <div className='flex items-start gap-2'>
                  <span className='mt-2 w-6 shrink-0 text-xs text-muted-foreground tabular-nums'>
                    {index + 1}
                  </span>
                  <div
                    data-doc-cell
                    data-doc-first
                    className='min-w-0 flex-1 text-sm'
                  >
                    {name ? renderCell(row, name, index) : null}
                  </div>
                  {expander(row, index)}
                  {remover(row, index)}
                </div>
                {others.length ? (
                  <div
                    className='grid gap-2'
                    style={{
                      gridTemplateColumns: others
                        .map((column) => CARD_TRACK[column.role])
                        .join(' '),
                    }}
                  >
                    {others.map((column) => (
                      <div key={column.key} data-doc-cell className='min-w-0'>
                        <div className='mb-1 text-xs text-muted-foreground'>
                          {column.header}
                        </div>
                        <div className='text-sm tabular-nums'>
                          {renderCell(row, column, index)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
                {amount ? (
                  <div
                    data-doc-cell
                    className='flex items-baseline justify-between gap-3 border-t pt-2'
                  >
                    <span className='text-xs text-muted-foreground'>
                      {amount.header}
                    </span>
                    <span className='text-sm font-semibold whitespace-nowrap tabular-nums'>
                      {renderCell(row, amount, index)}
                    </span>
                  </div>
                ) : null}
              </div>
              {errorLine(row)}
              {strip(row, index)}
            </div>
          );
        })}
        {addRow}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-slot='doc-lines'
      data-layout='table'
      data-mode={mode}
      role='table'
      onKeyDown={onKeyDown}
      className={cn(
        'grid overflow-x-auto rounded-xl border bg-card text-sm',
        className,
      )}
      style={{ gridTemplateColumns: template }}
    >
      <div role='row' className='contents'>
        <HeaderCell>{t('doc.lines.index')}</HeaderCell>
        {columns.map((column) => (
          <HeaderCell key={column.key} className={ALIGN[column.role]} column>
            {column.header}
          </HeaderCell>
        ))}
        {actionsColumn ? (
          <HeaderCell column>
            <span className='sr-only'>{t('doc.lines.expand')}</span>
          </HeaderCell>
        ) : null}
      </div>
      {rows.map((row, index) => (
        <Fragment key={row.id}>
          <div
            role='row'
            data-doc-row={row.id}
            data-invalid={rowErrors?.[row.id] ? true : undefined}
            className='contents'
          >
            <Cell
              className='justify-center text-muted-foreground tabular-nums'
              error={!!rowErrors?.[row.id]}
            >
              {index + 1}
            </Cell>
            {columns.map((column) => (
              <Cell
                key={column.key}
                data-doc-cell
                data-doc-first={column.role === 'name' ? true : undefined}
                className={cn(
                  ALIGN[column.role],
                  column.role === 'amount' &&
                    'justify-end font-semibold whitespace-nowrap tabular-nums',
                  column.role !== 'name' &&
                    column.role !== 'amount' &&
                    'tabular-nums',
                )}
                error={!!rowErrors?.[row.id]}
                column
              >
                {renderCell(row, column, index)}
              </Cell>
            ))}
            {actionsColumn ? (
              <Cell
                className='justify-end gap-0.5 px-1'
                error={!!rowErrors?.[row.id]}
                column
              >
                {expander(row, index)}
                {remover(row, index)}
              </Cell>
            ) : null}
          </div>
          {errorLine(row)}
          {strip(row, index)}
        </Fragment>
      ))}
      {addRow}
    </div>
  );
}

function HeaderCell({
  children,
  className,
  column,
}: {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly column?: boolean;
}): ReactElement {
  return (
    <div
      role='columnheader'
      className={cn(
        'flex h-8 items-center bg-muted px-3 text-xs font-medium whitespace-nowrap text-muted-foreground first:justify-center first:rounded-tl-xl last:rounded-tr-xl',
        column && 'border-l border-(--column-line)',
        className?.includes('text-right') && 'justify-end',
        className,
      )}
    >
      {children}
    </div>
  );
}

function Cell({
  children,
  className,
  column,
  error,
  ...rest
}: {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly column?: boolean;
  readonly error?: boolean;
} & Record<string, unknown>): ReactElement {
  return (
    <div
      role='cell'
      {...rest}
      className={cn(
        'flex min-h-11 items-center border-t px-2 py-1',
        column && 'border-l border-(--column-line)',
        error && 'bg-destructive/5',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A square ghost button of a row: 28px, 44px under a finger, named, with its shortcut after the name. */
function IconAction({
  label,
  suffix,
  shortcut,
  expanded,
  onClick,
  children,
}: {
  readonly label: string;
  readonly suffix: string;
  readonly shortcut: string;
  readonly expanded?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={`${label} ${suffix}`}
            aria-expanded={expanded}
            className='size-7 shrink-0 text-muted-foreground pointer-coarse:size-11'
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {label} ({shortcut})
      </TooltipContent>
    </Tooltip>
  );
}

/** The "Phím tắt" button at the end of a lines section's title: opens the list of keys. Hidden under a finger. */
export function DocShortcuts(): ReactElement {
  const { t } = useTranslation();
  const keys = [
    'tab',
    'addRow',
    'enter',
    'expand',
    'duplicate',
    'remove',
    'save',
  ] as const;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary pointer-coarse:hidden'
          />
        }
      >
        <Keyboard data-icon='inline-start' />
        {t('doc.shortcuts.title')}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-72'>
        <ul className='grid gap-1.5 text-[13px]'>
          {keys.map((key) => (
            <li key={key}>{t(`doc.shortcuts.${key}`)}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
