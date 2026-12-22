import { useTranslation } from '@nocobase/i18n/client';
import {
  Fragment,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { TONE_CLASSES, type Tone } from '#components/tone';

import type { useProcess } from './use-process.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Sơ đồ từng phân hệ"; owner 2026-12-11, direction B): one card
 * per flow, each step a large icon with its name under it, on a grid of equal cells with right-angle arrows between.
 *
 * The arrows are boxes placed with `calc()` from the grid alone: every column is the same share of the width, every row
 * is `--row` high and a step's icon is `--tile` square at the top of its cell. Nothing is measured, so there is no layout
 * effect, no second paint and nothing that moves when the window is resized.
 */
type Lane = ReturnType<typeof useProcess>[number];

const WIRE = 'pointer-events-none absolute border-muted-foreground/60';
/** The space between an icon and the end of an arrow. */
const GAP = '(var(--tile) / 2 + 5px)';

function Arrows({ lane }: { readonly lane: Lane }): ReactElement {
  const cells = new Map(lane.steps.map((step) => [step.id, step]));
  /** The middle of a column, in per cent of the width. */
  const x = (col: number) => ((col + 0.5) / lane.columns) * 100;
  /** The middle of a row's icons. */
  const y = (row: number) =>
    `calc(var(--row) * ${row} + var(--tile) / 2 + 0.25rem)`;
  return (
    <div aria-hidden>
      {lane.edges.map(([fromId, toId]) => {
        const from = cells.get(fromId)!;
        const to = cells.get(toId)!;
        // Arrows that fan out turn right after their source; the others turn just before their target, so
        // several arrows into one step share the same upright.
        const fans = lane.edges.filter(([id]) => id === fromId).length > 1;
        const turn = ((fans ? from.col + 1 : to.col) / lane.columns) * 100;
        const start = `calc(${x(from.col)}% + ${GAP})`;
        const end = `calc(${100 - x(to.col)}% + ${GAP})`;
        return (
          <span key={`${fromId}-${toId}`} data-edge={`${fromId}-${toId}`}>
            {from.row === to.row ? (
              <span
                className={cn(WIRE, 'border-t-[1.5px]')}
                style={{ top: y(to.row), left: start, right: end }}
              />
            ) : (
              <>
                <span
                  className={cn(WIRE, 'border-t-[1.5px]')}
                  style={{
                    top: y(from.row),
                    left: start,
                    right: `${100 - turn}%`,
                  }}
                />
                <span
                  className={cn(WIRE, 'border-l-[1.5px]')}
                  style={{
                    top: y(Math.min(from.row, to.row)),
                    left: `${turn}%`,
                    height: `calc(var(--row) * ${Math.abs(to.row - from.row)})`,
                  }}
                />
                <span
                  className={cn(WIRE, 'border-t-[1.5px]')}
                  style={{ top: y(to.row), left: `${turn}%`, right: end }}
                />
              </>
            )}
            <span
              className={cn(
                WIRE,
                'size-[7px] -translate-x-full -translate-y-1/2 rotate-45 border-t-[1.5px] border-r-[1.5px]',
              )}
              style={{
                top: y(to.row),
                marginTop: '0.75px',
                left: `calc(${x(to.col)}% - ${GAP})`,
              }}
            />
          </span>
        );
      })}
    </div>
  );
}

export function ProcessDiagram({
  lanes,
  tone,
  afterFirst,
}: {
  readonly lanes: ReturnType<typeof useProcess>;
  readonly tone: Tone;
  /** What stands between the first card and the second (the card of a module's own figures). */
  readonly afterFirst?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {lanes.map((lane, index) => {
        const colour = TONE_CLASSES[lane.tone ?? tone].soft;
        const card = (
          <section
            key={lane.title}
            aria-label={t(lane.title)}
            data-slot='process-lane'
            className='@container min-w-0 rounded-xl border bg-card px-2 pt-3 pb-2 sm:px-4'
          >
            <h2 className='px-2 text-sm font-semibold sm:px-0'>
              {t(lane.title)}
            </h2>
            {/* Rows are taller than their content, so two rows never touch. */}
            <div className='relative mt-3 [--row:5.75rem] [--tile:2.75rem] @[30rem]:[--row:6rem] @[30rem]:[--tile:3.5rem]'>
              <Arrows lane={lane} />
              <ul
                className='grid'
                style={{
                  gridTemplateColumns: `repeat(${lane.columns}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${lane.rows}, var(--row))`,
                }}
              >
                {lane.steps.map(
                  ({
                    page,
                    label,
                    icon,
                    search,
                    col,
                    row,
                    alone,
                    periodic,
                    id,
                  }) => {
                    const { route } = page;
                    const title = route.navigation?.title ?? '';
                    const pageName = t(title, {
                      ns: route.packageName,
                      defaultValue: title,
                    });
                    // A step that opens a narrowed page is named by itself: the page's name would say less than it does.
                    const name = search && label ? t(label) : pageName;
                    const Icon = icon ?? route.navigation?.icon;
                    const cell: CSSProperties = {
                      gridColumn: col + 1,
                      gridRow: row + 1,
                    };
                    return (
                      <li
                        key={id}
                        style={cell}
                        className='flex min-w-0 items-start justify-center'
                      >
                        {/* The card may call a step by a shorter name; the page's own name is what is read out and shown on hover. */}
                        <Link
                          to={search ? { pathname: page.to, search } : page.to}
                          aria-label={name}
                          title={name}
                          data-alone={alone || periodic || undefined}
                          className='group relative flex min-h-11 w-full max-w-44 min-w-0 flex-col items-center gap-1 rounded-xl pt-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 @[30rem]:gap-1.5'
                        >
                          <span
                            className={cn(
                              'flex size-(--tile) shrink-0 items-center justify-center rounded-xl ring-current group-hover:ring-2 @[30rem]:rounded-2xl',
                              colour,
                              (alone || periodic) &&
                                'outline-1 outline-offset-3 outline-current outline-dashed',
                            )}
                          >
                            {Icon ? (
                              <Icon className='size-5 @[30rem]:size-6' />
                            ) : null}
                          </span>
                          <span className='line-clamp-2 max-w-full text-center text-12 leading-4 font-medium underline-offset-2 group-hover:underline @[30rem]:text-[0.8125rem] @[30rem]:leading-[1.125rem]'>
                            {label ? t(label) : pageName}
                          </span>
                        </Link>
                      </li>
                    );
                  },
                )}
              </ul>
            </div>
          </section>
        );
        return index === 0 && afterFirst ? (
          <Fragment key={lane.title}>
            {card}
            {afterFirst}
          </Fragment>
        ) : (
          card
        );
      })}
    </>
  );
}
