/**
 * The overview of a subsystem on the short screens: the process as cards, and under it the work of the step picked
 * (de-bai-tong-quan.md). The server says every count, filter, row and button; nothing is worked out here.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Plus } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { ItemThumb } from '#components/item-photo/item-thumb';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../pages/catalogs/form-model.js';
import './board.css';
import { flowOf } from './flow.js';
import { BoardStart, type StartItem } from './start.js';

interface Row {
  readonly step: string;
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  readonly late: number;
  readonly party: string | null;
  readonly item: {
    readonly id: string;
    readonly name: string;
    readonly imageFileId: string | null;
    readonly more: number;
  } | null;
  readonly qty: number | null;
  readonly uom: string | null;
  readonly amount?: number;
  readonly total?: number;
  readonly paid?: number;
  readonly received?: { readonly done: number; readonly of: number };
  readonly note?: string;
  readonly warehouse?: string;
  readonly have?: number;
  /** What is already asked for or on its way against the row's quantity. */
  readonly supply?: readonly {
    readonly kind: 'asked' | 'coming' | 'draft';
    readonly qty: number;
    readonly papers: readonly {
      readonly number: string;
      readonly to?: string;
    }[];
  }[];
  readonly group?: string;
  /** Who the row's work is assigned to, when it is not the reader. */
  readonly holder?: string;
  readonly to: string;
  readonly action: { readonly key: string; readonly to: string } | null;
}

interface Step {
  readonly key: string;
  readonly count: number;
  readonly late: number;
  readonly filter: readonly object[];
  readonly list?: string;
  readonly extra?: number;
  readonly extraList?: string;
}

interface Board {
  readonly today: string;
  readonly total: number;
  readonly late: number;
  readonly steps: readonly Step[];
  readonly open: string;
  readonly rows: readonly Row[];
  /** Set while the company has no document yet; `done` says which first steps are already behind it. */
  readonly start:
    readonly { readonly key: string; readonly done: boolean }[] | null;
}

export type Column =
  | 'date'
  | 'party'
  | 'item'
  | 'qty'
  | 'uom'
  | 'usedFor'
  | 'received'
  | 'have'
  | 'value'
  | 'total'
  | 'paid'
  | 'outstanding'
  | 'reason'
  | 'suggest'
  | 'record';

export interface StepView {
  readonly list: string;
  /** Grid column of the 9-column flow. */
  readonly column: string;
  readonly side?: boolean;
  readonly wide?: boolean;
  /** Said under the date: days left or late. */
  readonly due?: boolean;
  readonly dateTitle: string;
  readonly columns: readonly Column[];
  readonly titles?: Partial<Record<Column, string>>;
  /** The words of the link to the step's list, where the mock names what the list holds. */
  readonly openWords?: string;
  /** The done column says what is left, and "chưa làm" before anything is done (mock `tq-cuoi-san-xuat`). */
  readonly leftWords?: boolean;
}

const NUMERIC: ReadonlySet<Column> = new Set([
  'qty',
  'value',
  'total',
  'paid',
  'outstanding',
  'suggest',
]);

/**
 * Below 1100px (a tablet lying down) every column but the item gives room back, so the item's name keeps two or three
 * words a line (#248); below 800px they give more.
 */
const WIDTHS: Partial<Record<Column, string>> = {
  date: 'w-29 @max-[1100px]/board:w-27 @max-[800px]/board:w-25',
  party: 'w-64 @max-[1150px]/board:w-40 @max-[1100px]/board:w-36',
  qty: 'w-28 @max-[1100px]/board:w-22',
  uom: 'w-15',
  usedFor: 'w-48 @max-[1100px]/board:w-36 @max-[800px]/board:w-32',
  received: 'w-40 @max-[1100px]/board:w-40 @max-[800px]/board:w-28',
  have: 'w-36 @max-[1100px]/board:w-32 @max-[800px]/board:w-28',
  value: 'w-36 @max-[1100px]/board:w-30',
  total: 'w-36 @max-[1100px]/board:w-30',
  paid: 'w-36',
  outstanding: 'w-36 @max-[1100px]/board:w-30',
  reason: 'w-44',
  suggest: 'w-36 @max-[1100px]/board:w-32 @max-[800px]/board:w-28',
};

const DAY = 86_400_000;

function DateChip({
  row,
  today,
  dueStep,
}: {
  readonly row: Row;
  readonly today: string;
  readonly dueStep: boolean;
}): ReactElement {
  const { t } = useTranslation();
  if (!row.date) return <span>—</span>;
  const days = Math.round((Date.parse(row.date) - Date.parse(today)) / DAY);
  const [, month, day] = row.date.split('-');
  return (
    <span
      title={dayText(row.date)}
      className={cn(
        'flex h-11.5 w-22 @max-[800px]/board:w-18 flex-col items-center justify-center rounded-[9px] bg-muted',
        dueStep && days < 0 && 'bg-destructive/10 text-destructive',
        dueStep &&
          days === 0 &&
          'bg-tone-amber-surface text-tone-amber-foreground',
      )}
    >
      <b className='text-[15px] leading-5 tabular-nums'>
        {day}/{month}
      </b>
      {dueStep ? (
        <span className='text-xs leading-4'>
          {days < 0
            ? t('homeBoard.lateDays', { count: -days })
            : days === 0
              ? t('homeBoard.today')
              : t('homeBoard.inDays', { count: days })}
        </span>
      ) : null}
    </span>
  );
}

/** "Đã yêu cầu 53 (YCVT-2026-00042)": the paper is a link only for who may open it. */
function SupplyLines({ row }: { readonly row: Row }): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!row.supply?.length) return null;
  return (
    <span className='block text-[13px]' data-slot='board-supply'>
      {row.supply.map((part) => (
        <span key={part.kind} className='flex flex-wrap items-baseline gap-x-2'>
          <span
            className={cn(
              'font-semibold',
              part.kind === 'draft'
                ? 'text-(--status-warning)'
                : 'text-(--status-info)',
            )}
          >
            {t(`homeBoard.supply.${part.kind}`, {
              qty: formatAmount(String(part.qty), i18n.language),
              uom: row.uom ?? '',
            })}
          </span>
          {part.papers.map((paper) =>
            paper.to ? (
              <Link
                key={paper.number}
                to={paper.to}
                className='whitespace-nowrap text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                onClick={(event) => event.stopPropagation()}
              >
                {paper.number}
              </Link>
            ) : (
              <span
                key={paper.number}
                className='whitespace-nowrap text-muted-foreground'
              >
                {paper.number || t('homeBoard.supply.machine')}
              </span>
            ),
          )}
        </span>
      ))}
    </span>
  );
}

function ItemCell({
  row,
  numbered,
  party,
  below,
}: {
  readonly row: Row;
  /** The paper's number stands here when no party column carries it. */
  readonly numbered: boolean;
  /** Who it is for, under the item on a board too narrow for a column of its own. */
  readonly party?: { readonly name: string; readonly number: string };
  /** What a column says, under the item on a board too narrow for that column. */
  readonly below?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 items-center gap-3'>
      {row.item ? (
        <ItemThumb
          itemId={row.item.id}
          fileId={row.item.imageFileId}
          size={44}
          // A narrow table gives the picture's room to the name.
          className='rounded-[10px] @min-[700px]/board:@max-[800px]/board:hidden'
        />
      ) : null}
      <span className='min-w-0'>
        <span
          className='line-clamp-2 font-semibold sm:line-clamp-1 sm:@max-[1150px]/board:line-clamp-2'
          title={row.item?.name}
        >
          {row.item?.name ?? row.number}
        </span>
        <span className='block truncate text-[13px] text-muted-foreground @max-[1150px]/board:line-clamp-2 @max-[1150px]/board:whitespace-normal'>
          {[
            numbered ? row.number : '',
            row.item?.more ? t('homeBoard.more', { count: row.item.more }) : '',
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
        {row.holder ? (
          <span className='block truncate text-[13px] font-semibold text-tone-amber-foreground'>
            {t('homeBoard.assignedTo', { name: row.holder })}
          </span>
        ) : null}
        <SupplyLines row={row} />
        {party ? (
          <span className='block text-[13px] text-muted-foreground @min-[800px]/board:hidden'>
            <span className='block'>{party.name}</span>
            {/* The paper's number stands whole on a line of its own (#248). */}
            <span className='block whitespace-nowrap'>{party.number}</span>
          </span>
        ) : null}
        {below ? (
          <span className='block text-[13px] @min-[1000px]/board:hidden'>
            {below}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** Whether a row has something to show in a column; the date, the party ("not chosen"), the item and paper always do. */
function filled(row: Row, column: Column): boolean {
  switch (column) {
    case 'qty':
      return row.qty !== null;
    case 'uom':
      return Boolean(row.uom);
    case 'usedFor':
      return Boolean(row.warehouse);
    case 'received':
      return Boolean(row.received);
    case 'have':
      return row.have !== undefined && row.qty !== null;
    case 'value':
    case 'outstanding':
      return row.amount !== undefined;
    case 'total':
    case 'suggest':
      return row.total !== undefined;
    case 'paid':
      return row.paid !== undefined;
    case 'reason':
      return Boolean(row.note);
    default:
      return true;
  }
}

export function ModuleBoard({
  module,
  steps: STEPS,
  art,
  createStep,
  createPath,
  canCreate,
  scopes,
  fallback,
  start,
  drops = [3, 5, 7],
  dotted = true,
  noteText,
  map,
  createLabel,
}: {
  readonly module: 'purchasing' | 'sales' | 'manufacturing' | 'stock';
  /** A drawing of its own in place of the flow of cards. */
  readonly map?: (
    board: {
      readonly steps: readonly Step[];
      readonly open: string;
    },
    pick: (step: string) => void,
  ) => ReactNode;
  /** The words of the "new" button, where they are not the step's name. */
  readonly createLabel?: string;
  readonly steps: Readonly<Record<string, StepView>>;
  readonly art: Readonly<Record<string, ReactElement>>;
  /** The step whose name the "new" button says, and the form it opens. */
  readonly createStep: string;
  readonly createPath: string;
  /** Whether this person may make one: the button is for them alone. */
  readonly canCreate: boolean;
  readonly scopes: readonly string[];
  /** Shown when the board cannot be read. */
  readonly fallback: ReactElement;
  /** The first steps, shown in place of the rows while there is no document. */
  readonly start: (done: ReadonlySet<string>) => readonly StartItem[];
  /** The columns a branch hangs under, and whether the dotted line to the last branch is drawn. */
  readonly drops?: readonly number[];
  readonly dotted?: boolean;
  /** The words of a row's note where the server sends a code. */
  readonly noteText?: (note: string) => ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get('step') ?? '';
  const known = asked === 'late' || asked in STEPS;
  const read = useListData<{ data: Board }>(
    `${module}/home/board${known ? `?step=${asked}` : ''}`,
    {
      keepPreviousData: true,
      scopes: [...scopes],
    },
  );
  const board = read.data?.data;
  // On a phone the cards are a strip to swipe: it opens on the step picked.
  const flow = useRef<HTMLDivElement>(null);
  const shown = board?.open;
  useEffect(() => {
    const strip = flow.current;
    const card = strip?.querySelector('[aria-pressed=true]');
    if (!strip || !card || strip.scrollWidth <= strip.clientWidth) return;
    const at = card.getBoundingClientRect();
    const box = strip.getBoundingClientRect();
    strip.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
  }, [shown]);
  // A board this person may not read: the page they had.
  if (!board && read.error) return fallback;
  const fresh = Boolean(board?.start && board.total === 0);
  const firstSteps = fresh
    ? start(
        new Set(
          board!.start!.filter((step) => step.done).map((step) => step.key),
        ),
      )
    : [];

  const number = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), i18n.language);
  const money = (value: number | undefined): string =>
    value === undefined
      ? ''
      : formatAmount(String(Math.round(value)), i18n.language);
  const pick = (step: string): void =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('step', step);
        return next;
      },
      { replace: true },
    );
  const open = board?.open ?? '';
  // Only the cards there are: a step the person does not see takes its arrows with it.
  const drawn = flowOf(
    STEPS,
    (board ? board.steps.map((step) => step.key) : Object.keys(STEPS)).filter(
      (key) => STEPS[key],
    ),
    drops,
    dotted,
  );
  const view = STEPS[open];
  const listOf = (step: Step): string =>
    step.list ??
    `${STEPS[step.key].list}?${new URLSearchParams({ filter: JSON.stringify(step.filter) }).toString()}`;
  const words = (step: string, word: 'name' | 'word' | 'title'): string =>
    t(`homeBoard.${module}.${step}.${word}`);
  const opened = board?.steps.find((step) => step.key === open);
  // The late rows come from several steps: they share the columns every step has.
  // The store column needs the right to see the stores: without it the progress stands there.
  const stocked = board?.rows.some((row) => row.have !== undefined);
  const columns: readonly Column[] = (
    view?.columns ?? (['date', 'party', 'item', 'qty', 'uom'] as const)
  )
    .map((column) => (column === 'have' && !stocked ? 'received' : column))
    // A column no row has anything for is not drawn: its room is the item's (#203).
    .filter(
      (column) =>
        !board?.rows.length || board.rows.some((row) => filled(row, column)),
    );
  // With no button on any row there is no column for buttons.
  const buttons = Boolean(board?.rows.some((row) => row.action));
  const title = (column: Column): string =>
    column === 'date'
      ? t(`homeBoard.columns.${view?.dateTitle ?? 'due'}`)
      : column === 'party'
        ? t(
            `homeBoard.columns.${view?.titles?.party ?? (module === 'purchasing' ? 'supplier' : 'customer')}`,
          )
        : t(`homeBoard.columns.${view?.titles?.[column] ?? column}`);

  /** The line over the first row of a part: "Đang làm, 3 lệnh". */
  const groupOf = (row: Row, index: number): string => {
    const rows = board?.rows ?? [];
    if (!row.group || rows[index - 1]?.group === row.group) return '';
    return t(`homeBoard.${module}.group.${row.group}`, {
      count: rows.filter((one) => one.group === row.group).length,
    });
  };

  // A tablet standing up has no room for both: the party moves under the item, as on the mock (tq-cuoi-768).
  const merged = (column: Column) =>
    column === 'party' &&
    columns.includes('item') &&
    '@max-[800px]/board:hidden';

  // A tablet keeps the item's name readable: the note stands under the item (#203).
  const folded = (column: Column) =>
    (column === 'reason' &&
      columns.includes('item') &&
      '@max-[1000px]/board:hidden') ||
    // Beside the total and what is still owed, what was paid is the one a narrow table can leave out.
    (column === 'paid' &&
      columns.includes('total') &&
      columns.includes('outstanding') &&
      '@max-[1100px]/board:hidden');

  const cell = (row: Row, column: Column): ReactNode => {
    switch (column) {
      case 'date':
        return (
          <DateChip
            row={row}
            today={board!.today}
            dueStep={STEPS[row.step]?.due === true}
          />
        );
      case 'item':
        return (
          <ItemCell
            row={row}
            below={columns.includes('reason') ? cell(row, 'reason') : undefined}
            // With a "Chứng từ" column the number is already there: not again under the name.
            numbered={!columns.includes('party') && !columns.includes('record')}
            party={
              columns.includes('party')
                ? {
                    name: row.party ?? t('homeBoard.notChosen'),
                    number: row.number,
                  }
                : undefined
            }
          />
        );
      case 'record':
        return row.number;
      case 'party':
        return (
          <span className='block min-w-0'>
            <span
              className={cn(
                'line-clamp-2 break-words',
                !row.party && 'text-tone-amber-foreground',
              )}
            >
              {row.party ?? t('homeBoard.notChosen')}
            </span>
            {columns.includes('record') ? null : (
              <span className='block truncate text-[13px] text-muted-foreground'>
                {row.number}
              </span>
            )}
          </span>
        );
      case 'qty':
        return (
          <b className='tabular-nums'>
            {row.qty === null ? '' : number(row.qty)}
          </b>
        );
      case 'uom':
        return <span className='text-muted-foreground'>{row.uom}</span>;
      case 'usedFor':
        return row.warehouse;
      case 'received':
        if (row.received && STEPS[open]?.leftWords)
          return row.received.done > 0 ? (
            <span className='block'>
              {/* "còn 1.505" stays whole beside the figure done. */}
              <span className='flex justify-between gap-1.5 text-[13px] whitespace-nowrap tabular-nums'>
                <span className='text-muted-foreground'>
                  {number(row.received.done)}
                </span>
                <b>
                  {t('homeBoard.stillLeft', {
                    qty: number(
                      Math.max(0, row.received.of - row.received.done),
                    ),
                  })}
                </b>
              </span>
              <span className='mt-1 block h-1.75 overflow-hidden rounded bg-muted'>
                <span
                  className={cn(
                    'block h-full',
                    row.received.done >= row.received.of
                      ? 'bg-(--status-success)'
                      : 'bg-amber-500',
                  )}
                  style={{
                    width: `${Math.min(100, (row.received.done / (row.received.of || 1)) * 100)}%`,
                  }}
                />
              </span>
            </span>
          ) : (
            <span>{t('homeBoard.notStarted')}</span>
          );
        if (row.received && row.received.done <= 0)
          return (
            <span>
              {t(`homeBoard.none.${view?.titles?.received ?? 'received'}`)}
            </span>
          );
        return row.received ? (
          <span className='block'>
            <span className='text-[13px] text-muted-foreground tabular-nums'>
              {t('homeBoard.outOf', {
                done: number(row.received.done),
                of: number(row.received.of),
              })}
            </span>
            <span className='mt-1 block h-1.75 overflow-hidden rounded bg-muted'>
              <span
                className='block h-full bg-amber-500'
                style={{
                  width: `${Math.min(100, (row.received.done / (row.received.of || 1)) * 100)}%`,
                }}
              />
            </span>
          </span>
        ) : null;
      case 'have':
        if (row.have === undefined || row.qty === null) return null;
        return row.have >= row.qty ? (
          <b className='text-(--status-success)'>{t('homeBoard.enough')}</b>
        ) : (
          <span className='block'>
            <b className='text-tone-amber-foreground tabular-nums'>
              {t('homeBoard.inStore', {
                qty: number(Math.max(row.have, 0)),
              })}
            </b>
            <span className='block text-[13px] text-muted-foreground tabular-nums'>
              {t('homeBoard.short', {
                qty: number(row.qty - Math.max(row.have, 0)),
              })}{' '}
              {row.uom}
            </span>
          </span>
        );
      case 'value':
        return <span className='tabular-nums'>{money(row.amount)}</span>;
      case 'total':
        return <span className='tabular-nums'>{money(row.total)}</span>;
      case 'paid':
        return <span className='tabular-nums'>{money(row.paid)}</span>;
      case 'outstanding':
        return <b className='tabular-nums'>{money(row.amount)}</b>;
      case 'suggest':
        return row.total === undefined ? null : (
          <b className='tabular-nums'>
            {number(row.total)} {row.uom}
          </b>
        );
      case 'reason':
        return (
          <span className='line-clamp-2'>
            {row.note && noteText ? noteText(row.note) : row.note}
          </span>
        );
    }
  };

  /** Under the quantity of a phone card: whether the store has it, or how much has come. */
  const stock = (row: Row): ReactNode => {
    if (row.have !== undefined && row.qty !== null)
      return row.have >= row.qty ? (
        <span className='block text-[13px] text-(--status-success)'>
          {t('homeBoard.enough')}
        </span>
      ) : (
        <span className='block text-[13px] text-tone-amber-foreground'>
          {t('homeBoard.short', {
            qty: number(row.qty - Math.max(row.have, 0)),
          })}
        </span>
      );
    if ((module !== 'stock' && module !== 'purchasing') || !row.received)
      return null;
    return (
      <span className='block text-[13px] text-muted-foreground'>
        {row.received.done <= 0
          ? t(`homeBoard.none.${view?.titles?.received ?? 'received'}`)
          : t('homeBoard.outOf', {
              done: number(row.received.done),
              of: number(row.received.of),
            })}
      </span>
    );
  };

  const action = (row: Row, first: boolean): ReactNode =>
    row.action ? (
      <Button
        type='button'
        variant={first ? 'default' : 'ghost'}
        className={cn(
          'h-9 w-full pointer-coarse:h-11 @max-[700px]/board:h-11',
          // A button is one line: a narrow table says "Nhập kho" for "Nhập thành phẩm".
          !first &&
            'font-semibold text-primary @max-[700px]/board:border @max-[700px]/board:border-border',
        )}
        onClick={(event) => {
          event.stopPropagation();
          void navigate(row.action!.to);
        }}
      >
        {row.action.key === 'receiveMade' ? (
          <>
            <span className='@min-[700px]/board:@max-[800px]/board:hidden'>
              {t('homeBoard.actions.receiveMade')}
            </span>
            <span className='hidden @min-[700px]/board:@max-[800px]/board:inline'>
              {t('homeBoard.actions.receiveMadeShort')}
            </span>
          </>
        ) : (
          t(`homeBoard.actions.${row.action.key}`)
        )}
      </Button>
    ) : null;

  return (
    <div className='module-board' data-module={module}>
      <div className='mb-inner'>
        <div className='mb-4 flex min-h-10 items-center justify-between gap-3'>
          <h1 className='text-xl font-bold tracking-tight @min-[700px]/board:text-[28px] @min-[700px]/board:leading-9'>
            {board ? (
              <>
                <span className='@max-[700px]/board:hidden'>
                  {t('homeBoard.waiting', { count: board.total })}
                </span>
                {/* A phone has no room for the whole sentence. */}
                <span className='@min-[700px]/board:hidden'>
                  {t('homeBoard.waitingShort', { count: board.total })}
                </span>
                {board.late ? (
                  <>
                    {', '}
                    <button
                      type='button'
                      aria-pressed={open === 'late'}
                      className='rounded-[9px] text-destructive pointer-coarse:min-h-11 aria-pressed:bg-destructive/10 aria-pressed:px-2'
                      onClick={() => pick('late')}
                    >
                      {t('homeBoard.late', { count: board.late })}
                    </button>
                  </>
                ) : null}
              </>
            ) : (
              <Skeleton className='h-7 w-56' />
            )}
          </h1>
          {canCreate ? (
            <Button
              type='button'
              variant='outline'
              className='h-10 rounded-[10px] bg-card px-4 text-primary @max-[700px]/board:size-11 @max-[700px]/board:px-0'
              onClick={() => void navigate(createPath)}
            >
              <Plus data-icon='inline-start' />
              <span className='@max-[700px]/board:sr-only'>
                {createLabel ?? words(createStep, 'name')}
              </span>
            </Button>
          ) : null}
        </div>

        <div
          ref={flow}
          className='mb-flow'
          style={map ? undefined : { gridTemplateColumns: drawn.template }}
          data-few={!map && drawn.few ? '' : undefined}
          data-one={!map && drawn.one ? '' : undefined}
        >
          {map ? (
            board ? (
              map(board, pick)
            ) : (
              <Skeleton className='mb-card' />
            )
          ) : board ? (
            board.steps.flatMap((step) => {
              const at = STEPS[step.key];
              const card = (
                <button
                  key={step.key}
                  type='button'
                  data-step={step.key}
                  aria-pressed={open === step.key}
                  className={cn(
                    'mb-card',
                    drawn.side(step.key) ? 'mb-side-step' : 'mb-main-step',
                    at.wide &&
                      drawn.column(step.key).includes('/') &&
                      'mb-wide',
                    open === 'late' && step.late > 0 && 'border-destructive',
                  )}
                  style={{
                    gridColumn: drawn.column(step.key),
                    gridRow: drawn.side(step.key) ? 3 : 1,
                  }}
                  onClick={() => pick(step.key)}
                >
                  <span className='mb-art'>{art[step.key]}</span>
                  <span className='mb-words'>
                    <span className='mb-name'>{words(step.key, 'name')}</span>
                    <span className='mb-count'>
                      <b>{step.count}</b>
                      {words(step.key, 'word')}
                    </span>
                  </span>
                  {step.late ? (
                    <span className='mb-late-tag bg-destructive/10 text-destructive'>
                      {t('homeBoard.lateTag', { count: step.late })}
                    </span>
                  ) : null}
                </button>
              );
              return card;
            })
          ) : (
            Object.keys(STEPS).map((key) =>
              STEPS[key].side ? null : (
                <Skeleton
                  key={key}
                  className='mb-card'
                  style={{ gridColumn: drawn.column(key), gridRow: 1 }}
                />
              ),
            )
          )}
          {(map ? [] : drawn.joins).map((column) => (
            <span
              key={column}
              aria-hidden
              className='mb-join'
              style={{ gridColumn: column }}
            />
          ))}
          {(map ? [] : drawn.drops).map(({ column, under }) => (
            <span
              key={column}
              aria-hidden
              className='mb-drop'
              data-under={under}
              style={{ gridColumn: column }}
            />
          ))}
          {drawn.dotted && !map ? (
            <span
              aria-hidden
              className='mb-join'
              data-dotted
              style={{ gridColumn: drawn.dotted }}
            />
          ) : null}
        </div>

        {firstSteps.length ? (
          <BoardStart steps={firstSteps} />
        ) : board ? (
          <section className='overflow-hidden rounded-2xl border bg-card shadow-sm @max-[700px]/board:overflow-visible @max-[700px]/board:rounded-none @max-[700px]/board:border-0 @max-[700px]/board:bg-transparent @max-[700px]/board:shadow-none'>
            <header className='flex min-h-13.5 items-center gap-3 border-b py-2 pr-4.5 pl-3.5 @max-[700px]/board:border-0 @max-[700px]/board:p-0'>
              {view ? (
                <span className='size-11 shrink-0 @max-[700px]/board:hidden [&_svg]:size-full'>
                  {art[open]}
                </span>
              ) : null}
              <h2 className='min-w-0 flex-1 text-16 font-bold'>
                {view ? words(open, 'title') : t('homeBoard.lateAll')}
              </h2>
              {open === 'late' ? (
                <Button type='button' variant='ghost' onClick={() => pick('')}>
                  {t('homeBoard.clear')}
                </Button>
              ) : opened ? (
                <>
                  {opened.extraList ? (
                    <Link
                      to={opened.extraList}
                      className='mr-3 inline-flex items-center text-sm font-semibold text-primary pointer-coarse:min-h-11'
                    >
                      {t('homeBoard.stock.openLots')}
                    </Link>
                  ) : null}
                  <Link
                    to={listOf(opened)}
                    className='inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary pointer-coarse:min-h-11'
                  >
                    <span className='@max-[700px]/board:hidden'>
                      {t(`homeBoard.${module}.${opened.key}.openList`, {
                        defaultValue: t(
                          `homeBoard.${STEPS[opened.key].openWords ?? 'open'}`,
                        ),
                      })}
                    </span>
                    {/* A phone has no room for what the list holds: the heading beside it says so. */}
                    <span className='@min-[700px]/board:hidden'>
                      {t('homeBoard.openShort')}
                    </span>
                    <ChevronRight className='size-4' />
                  </Link>
                </>
              ) : null}
            </header>
            {board.rows.length === 0 ? (
              <p className='p-6 text-center text-muted-foreground'>
                {t('homeBoard.empty')}
              </p>
            ) : (
              <>
                <table className='w-full table-fixed text-sm @max-[700px]/board:hidden'>
                  <thead className='bg-muted/60 text-xs text-muted-foreground'>
                    <tr className='h-9'>
                      {columns.map((column) => (
                        <th
                          key={column}
                          className={cn(
                            'border-r border-(--table-column-line) px-3.5 text-left font-semibold @max-[1100px]/board:px-2.5',
                            WIDTHS[column],
                            NUMERIC.has(column) && 'text-right',
                            merged(column),
                            folded(column),
                          )}
                        >
                          {title(column)}
                        </th>
                      ))}
                      {buttons ? (
                        <th
                          className={
                            // "Nhập thành phẩm" needs more room than the other row buttons.
                            module === 'manufacturing'
                              ? 'w-48 @max-[1000px]/board:w-42 @max-[800px]/board:w-36'
                              : 'w-40 @max-[1100px]/board:w-36 @max-[800px]/board:w-34'
                          }
                        />
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {board.rows.map((row, index) => (
                      <Fragment key={`${row.step}:${row.id}`}>
                        {groupOf(row, index) ? (
                          <tr className='border-t bg-muted/40'>
                            {/* One cell per column, not a span: a folded column spanned over would still take its share. */}
                            <th className='h-9 px-3.5 text-left text-xs font-semibold whitespace-nowrap text-muted-foreground'>
                              {groupOf(row, index)}
                            </th>
                            {columns.slice(1).map((column) => (
                              <td
                                key={column}
                                className={cn(merged(column), folded(column))}
                              />
                            ))}
                            {buttons ? <td /> : null}
                          </tr>
                        ) : null}
                        <tr
                          className='h-16 cursor-pointer border-t hover:bg-(--hover)'
                          onClick={() => void navigate(row.to)}
                        >
                          {columns.map((column) => (
                            <td
                              key={column}
                              className={cn(
                                'overflow-hidden border-r border-(--table-column-line) px-3.5 py-2 @max-[1100px]/board:px-2.5',
                                NUMERIC.has(column) && 'text-right',
                                merged(column),
                                folded(column),
                              )}
                            >
                              {column === 'item' || column === 'record' ? (
                                <Link
                                  to={row.to}
                                  className='block min-w-0'
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  {cell(row, column)}
                                </Link>
                              ) : (
                                cell(row, column)
                              )}
                            </td>
                          ))}
                          {buttons ? (
                            <td className='px-2.5'>
                              {action(row, index === 0)}
                            </td>
                          ) : null}
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
                <ul className='space-y-2.75 pt-2 @min-[700px]/board:hidden'>
                  {board.rows.map((row, index) => (
                    <li key={`${row.step}:${row.id}`}>
                      {groupOf(row, index) ? (
                        <p className='pb-2 text-xs font-semibold text-muted-foreground'>
                          {groupOf(row, index)}
                        </p>
                      ) : null}
                      <div className='space-y-2 rounded-[14px] border bg-card p-3'>
                        <Link to={row.to} className='block space-y-2.5'>
                          <span className='flex items-center gap-3'>
                            {row.date ? cell(row, 'date') : null}
                            <span className='min-w-0 flex-1'>
                              {columns.includes('party') ? (
                                <b
                                  className={cn(
                                    'line-clamp-2 text-[15px] break-words',
                                    !row.party && 'text-tone-amber-foreground',
                                  )}
                                >
                                  {row.party ?? t('homeBoard.notChosen')}
                                </b>
                              ) : null}
                              <span className='block truncate text-[13px] text-muted-foreground'>
                                {row.number}
                              </span>
                              {row.holder ? (
                                <span className='block truncate text-[13px] font-semibold text-tone-amber-foreground'>
                                  {t('homeBoard.assignedTo', {
                                    name: row.holder,
                                  })}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <span className='flex items-center gap-3 border-t pt-2.5'>
                            {row.item ? (
                              <ItemThumb
                                itemId={row.item.id}
                                fileId={row.item.imageFileId}
                                size={44}
                                className='rounded-[10px]'
                              />
                            ) : null}
                            <span className='min-w-0 flex-1'>
                              <b className='line-clamp-2'>{row.item?.name}</b>
                              {row.item?.more ? (
                                <span className='block text-[13px] text-muted-foreground'>
                                  {t('homeBoard.more', {
                                    count: row.item.more,
                                  })}
                                </span>
                              ) : null}
                            </span>
                            {/* A step about money says the money, even when the row has goods. */}
                            {row.qty !== null &&
                            STEPS[row.step]?.columns.includes('qty') ? (
                              <span className='shrink-0 text-right'>
                                {cell(row, 'qty')} {row.uom}
                                {stock(row)}
                              </span>
                            ) : (
                              <b className='shrink-0 tabular-nums'>
                                {money(row.amount)}
                              </b>
                            )}
                          </span>
                          {/* A work order says how far it is, with its bar (mock `tq-cuoi-dien-thoai`). */}
                          {module === 'manufacturing' && row.received ? (
                            <span className='block'>
                              <span className='block text-[13px] text-muted-foreground'>
                                {t('homeBoard.madeOf', {
                                  done: number(row.received.done),
                                  of: number(row.received.of),
                                })}
                              </span>
                              <span
                                aria-hidden
                                className='mt-1 block h-1.5 overflow-hidden rounded-full bg-muted'
                              >
                                <span
                                  className='block h-full rounded-full bg-amber-500'
                                  style={{
                                    width: `${Math.min(100, (row.received.done / (row.received.of || 1)) * 100)}%`,
                                  }}
                                />
                              </span>
                            </span>
                          ) : null}
                        </Link>
                        <SupplyLines row={row} />
                        {action(row, index === 0)}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ) : (
          <Skeleton className='h-72 w-full rounded-2xl' />
        )}
      </div>
    </div>
  );
}
