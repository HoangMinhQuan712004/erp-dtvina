import { useTranslation } from '@nocobase/i18n/client';
import {
  AlarmClockIcon,
  ChevronRightIcon,
  FilePenLineIcon,
  UserCheckIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Skeleton } from '#components/ui/skeleton';
import { companyToday } from '#lib/company-day';

import { BlockError, Line, Tile } from './block.js';
import { useFailedAt, usePrimaryNearBad } from './hooks.js';
import { useFormats, useMoney } from './format.js';
import {
  barShares,
  daysBetween,
  type Arranged,
  type Figure,
  type HomeGroup,
  type HomeSummary,
  type WorkKey,
} from './model.js';
import { WORK, useWorkTarget } from './work.js';

/** The read of `accounting/homeSummary?detail=true`, as `useListData` gives it. */
export interface SummaryRead {
  readonly data: { readonly data: HomeSummary } | undefined;
  readonly error: unknown;
  readonly reload: () => void | Promise<unknown>;
}

const GROUP_ICON: Record<HomeGroup, LucideIcon> = {
  overdue: AlarmClockIcon,
  waiting: UserCheckIcon,
  open: FilePenLineIcon,
};

/**
 * The waiting frame has the height the real cards will have, so nothing moves when the answer arrives. A real card is its
 * border (2) and padding (2 x 16), its head line (tile 32 + 8 below) and one 48 px row per kind of work (`min-h-12`); the
 * red card "Quá hạn" also has its total under a rule (8 + 1 + 12 + a 28 px line). The groups and rows of each card are the
 * ones of the last visit (kept in this browser); with none known, three cards of one row each.
 */
const ROWS_KEY = 'home.todo.cards';
const CARD_CHROME = 74;
const ROW_HEIGHT = 48;
const OVERDUE_FOOTER = 49;
const MIN_ROWS = 1;

interface Shape {
  readonly group: HomeGroup;
  readonly rows: number;
}
const GROUP_NAMES: readonly HomeGroup[] = ['overdue', 'waiting', 'open'];

const cardHeight = ({ group, rows }: Shape): number =>
  CARD_CHROME + rows * ROW_HEIGHT + (group === 'overdue' ? OVERDUE_FOOTER : 0);

function placeholderShapes(): readonly Shape[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(ROWS_KEY) ?? 'null',
    );
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.length <= 3 &&
      parsed.every(
        (shape: Shape) =>
          GROUP_NAMES.includes(shape?.group) &&
          Number.isInteger(shape.rows) &&
          shape.rows >= MIN_ROWS &&
          shape.rows <= 12,
      )
    )
      return parsed as Shape[];
  } catch {
    // Storage blocked or the value is not ours: the minimum below.
  }
  return GROUP_NAMES.map((group) => ({ group, rows: MIN_ROWS }));
}

function rememberShapes(shapes: readonly Shape[]): void {
  try {
    if (shapes.length > 0)
      window.localStorage.setItem(ROWS_KEY, JSON.stringify(shapes));
  } catch {
    // Not kept: the next visit shows the minimum.
  }
}

/** The grid of the cards, shared by the real cards and the placeholder: the same columns at every width. */
const CARDS_GRID = cn(
  'grid grid-cols-1 items-start gap-4',
  'min-[760px]:grid-cols-[repeat(min(var(--n),2),minmax(0,1fr))]',
  'min-[1280px]:grid-cols-[repeat(var(--n),minmax(0,1fr))]',
);

/**
 * "Cần xử lý" (ghi-chu.md, "P2 đủ trạng thái"): the work in up to three cards, "Quá hạn", "Đang chờ bạn" and "Còn dở",
 * one column for each group that has any. Every row opens the list narrowed to exactly its records, and carries the
 * amount in its title for whoever rests the pointer on it. The card "làm trước" is in the greeting strip, not here.
 */
export function HomeTodo({
  read,
  arranged,
}: {
  readonly read: SummaryRead;
  readonly arranged: Arranged;
}): ReactElement | null {
  const { t } = useTranslation();
  const failedAt = useFailedAt(Boolean(read.error) && !read.data);
  const title = t('homeDashboard.todo.title');
  const data = read.data?.data;
  const shape = arranged.groups
    .map((g) => `${g.group}:${g.keys.length}`)
    .join();
  useEffect(() => {
    if (data && shape)
      rememberShapes(
        shape.split(',').map((part) => {
          const [group, rows] = part.split(':');
          return { group: group as HomeGroup, rows: Number(rows) };
        }),
      );
  }, [data, shape]);
  if (!data)
    return read.error ? (
      <BlockError
        title={t('homeDashboard.todo.failed')}
        at={failedAt}
        onRetry={() => void read.reload()}
      />
    ) : (
      <section data-slot='home-todo' aria-busy aria-label={title}>
        <div className='mb-3 flex flex-wrap items-center gap-x-3 gap-y-1'>
          <h2 className='font-heading text-[1rem] font-semibold'>
            <Line className='w-28' />
          </h2>
        </div>
        <PlaceholderCards />
      </section>
    );
  // The only work there is sits in the card "làm trước" of the greeting strip: the cards below would say "1 việc" with a
  // full bar over a line that says there is none.
  if (arranged.groups.length === 0 && arranged.focus) return null;
  return (
    <section data-slot='home-todo' aria-label={title} className='min-w-0'>
      <Heading arranged={arranged} />
      {arranged.groups.length === 0 ? (
        <p className='rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground'>
          {t('homeDashboard.todo.none')}
        </p>
      ) : (
        <Cards data={data} arranged={arranged} />
      )}
    </section>
  );
}

function PlaceholderCards(): ReactElement {
  const [shapes] = useState(placeholderShapes);
  return (
    <div
      style={{ '--n': shapes.length } as CSSProperties}
      className={CARDS_GRID}
    >
      {shapes.map((shape, at) => (
        <Skeleton
          key={shape.group}
          style={{ height: cardHeight(shape) }}
          className={cn(
            'rounded-xl',
            at === 2 && 'max-[1279px]:min-[760px]:col-span-2',
          )}
        />
      ))}
    </div>
  );
}

function Heading({ arranged }: { readonly arranged: Arranged }): ReactElement {
  const { t } = useTranslation();
  const near = usePrimaryNearBad();
  const shares = barShares(arranged.byGroup);
  return (
    <div className='mb-3 flex flex-wrap items-center gap-x-3 gap-y-1'>
      <h2 className='font-heading text-[1rem] font-semibold'>
        {t('homeDashboard.todo.title')}
      </h2>
      <p className='text-sm text-muted-foreground'>
        {t('homeDashboard.todo.count', { count: arranged.total })}
      </p>
      {shares.length ? (
        <div
          role='img'
          aria-label={t('homeDashboard.todo.bar')}
          className='flex h-2 w-40 gap-0.5 overflow-hidden rounded-full sm:w-56'
        >
          {shares.map(({ group, percent }) => (
            <i
              key={group}
              data-group={group}
              style={{ width: `${percent}%` }}
              className={cn(
                'block h-full',
                group === 'overdue' && 'bg-(--status-cancelled)',
                group === 'waiting' &&
                  (near
                    ? 'bg-[color-mix(in_srgb,var(--foreground)_62%,var(--card))]'
                    : 'bg-primary'),
                group === 'open' && 'bg-border',
              )}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Cards at the top by default; a card that is shorter than the tallest of its row by no more than one row is stretched to
 * the same bottom, a shorter-by-more card keeps the top (ghi-chu.md, "Luật bố cục").
 */
function useStretch(
  ref: RefObject<HTMLElement | null>,
  signature: string,
): void {
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const fit = () => {
      const cards = [
        ...grid.querySelectorAll<HTMLElement>(':scope > [data-card]'),
      ];
      for (const card of cards) card.style.alignSelf = '';
      const one =
        grid.querySelector<HTMLElement>('[data-row]')?.offsetHeight ?? 54;
      const rows = new Map<number, HTMLElement[]>();
      for (const card of cards) {
        const top = Math.round(card.offsetTop);
        rows.set(top, [...(rows.get(top) ?? []), card]);
      }
      for (const row of rows.values()) {
        const tallest = Math.max(...row.map((card) => card.offsetHeight));
        for (const card of row)
          if (tallest - card.offsetHeight <= one)
            card.style.alignSelf = 'stretch';
      }
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [ref, signature]);
}

function Cards({
  data,
  arranged,
}: {
  readonly data: HomeSummary;
  readonly arranged: Arranged;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const count = arranged.groups.length;
  useStretch(ref, arranged.groups.map((g) => g.keys.join()).join('|'));
  return (
    <div
      ref={ref}
      style={{ '--n': count } as CSSProperties}
      className={CARDS_GRID}
    >
      {arranged.groups.map(({ group, keys }, at) => (
        <GroupCard
          key={group}
          group={group}
          keys={keys}
          data={data}
          // The third card runs the whole width of a two-column grid.
          wide={at === 2}
        />
      ))}
    </div>
  );
}

function GroupCard({
  group,
  keys,
  data,
  wide,
}: {
  readonly group: HomeGroup;
  readonly keys: readonly WorkKey[];
  readonly data: HomeSummary;
  readonly wide: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const formats = useFormats();
  const money = useMoney(data.currency);
  const near = usePrimaryNearBad();
  const target = useWorkTarget();
  const [today] = useState(() => companyToday());
  const total = keys.reduce((sum, key) => sum + (data[key]?.count ?? 0), 0);
  const overdueMoney = keys.reduce(
    (sum, key) => sum + (data[key]?.amount ?? 0),
    0,
  );
  const red = group === 'overdue';
  const note = useMemo(() => {
    const dayMonth = new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
    });
    return (key: WorkKey, figure: Figure): string | undefined => {
      if (key === 'assigned' && figure.dueToday)
        return t('homeDashboard.todo.dueToday', { count: figure.dueToday });
      if (figure.oldestDue) {
        // Overdue: how long the earliest of them has been past due. Due soon: the nearest due day.
        if (key === 'purchaseDueSoon')
          return t('homeDashboard.todo.nearest', {
            day: dayMonth.format(new Date(`${figure.oldestDue}T00:00:00`)),
          });
        const late = daysBetween(figure.oldestDue, today);
        if (late > 0)
          return t('homeDashboard.todo.overdueDays', { count: late });
      }
      if (figure.amount !== undefined)
        return t('homeDashboard.todo.total', {
          amount: money.withUnit(figure.amount),
        });
      if (!figure.oldest) return undefined;
      const days = daysBetween(companyToday(new Date(figure.oldest)), today);
      if (days <= 0) return t('homeDashboard.todo.oldestToday');
      return days === 1
        ? t('homeDashboard.todo.oldestYesterday')
        : t('homeDashboard.todo.oldest', { count: days });
    };
  }, [t, i18n.language, money, today]);
  return (
    <section
      data-card={group}
      data-group={group}
      aria-label={t(`homeDashboard.todo.groups.${group}`)}
      className={cn(
        'min-w-0 rounded-xl border bg-card p-5',
        red &&
          'border-[color-mix(in_srgb,var(--status-cancelled)_35%,var(--border))] bg-[color-mix(in_srgb,var(--status-cancelled)_5%,var(--card))]',
        wide && 'min-[760px]:max-[1279px]:col-span-2',
      )}
    >
      <div className='flex items-center gap-3 pb-2'>
        <Tile
          icon={GROUP_ICON[group]}
          className={
            red
              ? 'bg-[color-mix(in_srgb,var(--status-cancelled)_12%,var(--card))] text-(--status-cancelled-foreground)'
              : undefined
          }
        />
        <h3 className='flex-1 font-heading text-[0.9375rem] font-semibold'>
          {t(`homeDashboard.todo.groups.${group}`)}
        </h3>
        {/* `text-28` stays in a plain string: `cn` takes the custom size for a colour and drops it when a colour class follows,
            which made the totals of "Quá hạn" and "Đang chờ bạn" 17px beside a 28px "Còn dở". */}
        <span
          className={`text-28 ${cn(
            'font-heading font-semibold tabular-nums',
            red && 'text-(--status-cancelled-foreground)',
            group === 'waiting' && !near && 'text-primary',
          )}`}
        >
          {formats.number.format(total)}
        </span>
      </div>
      <ul
        className={cn(
          wide &&
            'min-[760px]:max-[1279px]:grid min-[760px]:max-[1279px]:grid-cols-2 min-[760px]:max-[1279px]:gap-x-8',
        )}
      >
        {keys.map((key) => {
          const figure = data[key]!;
          const to = target(key);
          const sub = note(key, figure);
          const meta = WORK[key];
          const body = (
            <>
              <Tile icon={meta.icon} size='sm' className='bg-transparent' />
              <span className='min-w-0 flex-1'>
                <span className='block text-sm'>
                  {t(`homeDashboard.todo.items.${key}`)}
                </span>
                {sub ? (
                  <span
                    className={cn(
                      'block text-xs text-muted-foreground',
                      red && 'text-(--status-cancelled-foreground)',
                    )}
                  >
                    {sub}
                  </span>
                ) : null}
              </span>
              <span className='text-sm font-semibold tabular-nums'>
                {formats.number.format(figure.count)}
                {figure.capped ? '+' : ''}
              </span>
              <ChevronRightIcon
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            </>
          );
          const className =
            'flex min-h-13 min-w-0 items-center gap-3 rounded-md px-1 py-1.5 outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';
          return (
            <li key={key} data-row={key}>
              {to ? (
                <Link
                  to={to}
                  data-todo={key}
                  title={
                    figure.amount !== undefined
                      ? money.withUnit(figure.amount)
                      : undefined
                  }
                  className={className}
                >
                  {body}
                </Link>
              ) : (
                <div className={className}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {red && overdueMoney > 0 ? (
        <div className='mt-2 flex items-baseline justify-between gap-3 border-t border-[color-mix(in_srgb,var(--status-cancelled)_20%,var(--border))] pt-3'>
          <span className='text-sm text-muted-foreground'>
            {t('homeDashboard.todo.overdueTotal')}
          </span>
          <span
            data-total='overdue'
            className='font-heading text-xl font-semibold text-(--status-cancelled-foreground) tabular-nums'
          >
            {money.withUnit(overdueMoney)}
          </span>
        </div>
      ) : null}
    </section>
  );
}
