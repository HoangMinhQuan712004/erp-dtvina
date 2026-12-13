import { Plus } from 'lucide-react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { CutText } from '#components/cut-text';
import { DataTableSearch } from '#components/data-table';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#components/ui/tooltip';

import { useListDetail } from './layout.js';

export interface PaneSearch {
  readonly value: string;
  readonly onSearch: (value: string) => void;
  /** The box's accessible name, and its placeholder unless `placeholder` says otherwise. */
  readonly label: string;
  /** A shorter hint for a narrow pane, where the label would be cut. */
  readonly placeholder?: string;
  readonly debounceMs?: number;
}

/**
 * A search box of the pattern: the shared list search without its own "/" handler, since `ListDetail` sends "/" to
 * the pane in use.
 */
export function PaneSearchBox({
  search,
  className,
}: {
  readonly search: PaneSearch;
  readonly className?: string;
}): ReactElement {
  return (
    <div data-list-detail-search='' className={cn('min-w-0 flex-1', className)}>
      <DataTableSearch
        value={search.value}
        onSearch={search.onSearch}
        label={search.label}
        placeholder={search.placeholder}
        debounceMs={search.debounceMs ?? 0}
        shortcut={false}
      />
    </div>
  );
}

/** Moves the focus between the rows with ↑ and ↓ (Enter opens, as a button does). */
function onRowKeys(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[data-list-row]'),
  ];
  const index = rows.findIndex((row) => row === document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = rows[event.key === 'ArrowDown' ? index + 1 : index - 1];
  next?.focus();
}

/**
 * The list side (mục 4, `ListPane`): a head with the search, the Filter button, an optional ⋯ menu of the whole list
 * (`actions`, such as "Mở hết" of a tree) and the create button (an icon +), then whatever stands under the head
 * (`below`, such as "3/12 khớp ↑ ↓"), the rows, then special entries after a rule. The rows and the foot scroll
 * together; the head stays.
 */
export function ListPane({
  label,
  search,
  filter,
  actions,
  create,
  below,
  footer,
  children,
}: {
  /** Names the list for assistive technology. */
  readonly label: string;
  readonly search: PaneSearch;
  /** The Filter button, shown beside the search. */
  readonly filter?: ReactNode;
  /** A menu of the whole list (a ⋯ button), after the Filter button. */
  readonly actions?: ReactNode;
  /**
   * The create button; left out when the viewer may not create, or `disabled` to keep it in place (a reader of a
   * page where creating needs another permission).
   */
  readonly create?: {
    readonly label: string;
    readonly onClick: () => void;
    readonly disabled?: boolean;
    /** Why it is off, as its tooltip. */
    readonly disabledReason?: string;
  };
  /** A line under the head that does not scroll with the rows. */
  readonly below?: ReactNode;
  /** Special entries under the rows, after a rule (such as "Theo module" and "Lịch sử chung"). */
  readonly footer?: ReactNode;
  /** `ListRow`s, or a line saying nothing matched. */
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-list-pane='' className='flex min-h-0 flex-1 flex-col'>
      <div className='flex shrink-0 flex-wrap items-center gap-1.5 p-3 pb-2'>
        <PaneSearchBox search={search} />
        {filter}
        {actions}
        {create ? (
          <Button
            size='icon-sm'
            className='size-8'
            aria-label={create.label}
            title={
              create.disabled && create.disabledReason
                ? create.disabledReason
                : create.label
            }
            disabled={create.disabled}
            onClick={create.onClick}
          >
            <Plus />
          </Button>
        ) : null}
      </div>
      {below ? <div className='shrink-0 px-3 pb-2'>{below}</div> : null}
      <nav
        aria-label={label}
        className='min-h-0 flex-1 overflow-y-auto px-2 pb-3'
        onKeyDown={onRowKeys}
      >
        <ul className='flex flex-col gap-0.5'>{children}</ul>
        {footer ? (
          <div className='mt-3 flex flex-col gap-0.5 border-t px-0 pt-3'>
            {footer}
          </div>
        ) : null}
      </nav>
    </div>
  );
}

/**
 * One row of the list (mục 4): a 24px identity tile, the name on up to two lines, one figure on the right whose
 * meaning is in its tooltip. The selected row has the `--accent` background. A pick closes the list's sheet.
 */
export function ListRow({
  tile,
  label,
  count,
  countLabel,
  mark,
  active,
  onSelect,
  asItem = true,
}: {
  readonly tile: ReactNode;
  readonly label: string;
  readonly count?: number;
  /** What the figure is, such as "13 người nhận": its tooltip and accessible text. */
  readonly countLabel?: string;
  /** A small sign before the figure, such as a ⚠ on a role that holds risky actions; it names itself for assistive tech. */
  readonly mark?: ReactNode;
  readonly active: boolean;
  readonly onSelect: () => void;
  /** False for an entry of the foot, which is not in the list's `ul`. */
  readonly asItem?: boolean;
}): ReactElement {
  const { closeList } = useListDetail();
  const button = (
    <button
      type='button'
      data-list-row=''
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        onSelect();
        closeList();
      }}
      className={cn(
        'flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
        active &&
          'bg-accent font-medium text-accent-foreground hover:bg-accent',
      )}
    >
      {tile}
      {/* A long name wraps to a second line before anything is cut, and a cut one is whole in a tooltip (a press held,
          under a finger): a `title` alone never shows by touch (kc4, rule 22). */}
      <TooltipProvider>
        <CutText text={label} className='flex-1'>
          {label}
        </CutText>
      </TooltipProvider>
      {mark}
      {count !== undefined ? (
        <CountFigure count={count} label={countLabel} />
      ) : null}
    </button>
  );
  return asItem ? <li>{button}</li> : button;
}

function CountFigure({
  count,
  label,
}: {
  readonly count: number;
  readonly label?: string;
}): ReactElement {
  if (!label)
    return (
      <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
        {count}
      </span>
    );
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span className='shrink-0 text-xs text-muted-foreground tabular-nums' />
          }
        >
          <span aria-hidden='true'>{count}</span>
          <span className='sr-only'>{label}</span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** A line in the list body when nothing matches the search or filter, with the action that clears it. */
export function ListNoMatch({
  children,
  action,
}: {
  readonly children: ReactNode;
  readonly action?: ReactNode;
}): ReactElement {
  return (
    <li className='flex flex-col items-start gap-1 px-2 py-3 text-sm text-muted-foreground'>
      <span>{children}</span>
      {action}
    </li>
  );
}
