import type { ComponentType, ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

/**
 * Pieces shared by the System status and AI screens (docs/design/vong-3-tinh-trang-ai.md): a line saying what the page is
 * for, a card with a titled head (one layer of frame, groups inside it split by rules), and a list of dated events.
 * Words help (vong-3-day-dan.md, principle 15): `PageNote` is welcome under every tab.
 */

type Icon = ComponentType<{ readonly className?: string }>;

/** One short paragraph under the tab strip: what this page is for. */
export function PageNote({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <p className='max-w-[78ch] text-sm text-pretty text-muted-foreground'>
      {children}
    </p>
  );
}

/** A card with a head (icon tile, title, a quiet sub line, actions at the end) and a body split by rules. */
export function Panel({
  icon,
  tone,
  title,
  sub,
  actions,
  children,
  className,
  bodyClassName,
}: {
  readonly icon?: Icon;
  readonly tone?: Tone;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly bodyClassName?: string;
}): ReactElement {
  return (
    <section
      className={cn('overflow-hidden rounded-lg border bg-card', className)}
    >
      <header className='flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3'>
        {icon && tone ? <IconTile icon={icon} tone={tone} size={24} /> : null}
        <h2 className='text-sm font-semibold'>{title}</h2>
        {sub ? (
          <span className='min-w-0 text-xs text-pretty text-muted-foreground'>
            {sub}
          </span>
        ) : null}
        {actions ? <div className='ml-auto flex gap-2'>{actions}</div> : null}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** A row of a list in a panel: tile, text, an optional action at the end, a rule between rows. */
export function ListRow({
  icon,
  tone,
  children,
  action,
  className,
}: {
  readonly icon?: Icon;
  readonly tone?: Tone;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0',
        className,
      )}
    >
      {icon && tone ? <IconTile icon={icon} tone={tone} size={32} /> : null}
      <div className='min-w-[12rem] flex-1 text-sm'>{children}</div>
      {action}
    </div>
  );
}

/** A dated line of "what happened": the time on the left, the sentence and a quiet detail on the right. */
export function EventRow({
  time,
  children,
  detail,
}: {
  readonly time: ReactNode;
  readonly children: ReactNode;
  readonly detail?: ReactNode;
}): ReactElement {
  return (
    <div className='flex gap-3 border-b px-4 py-2.5 text-sm last:border-b-0'>
      <span className='w-[4.75rem] shrink-0 pt-px text-xs text-muted-foreground tabular-nums'>
        {time}
      </span>
      <div className='min-w-0 flex-1'>
        <div className='text-pretty'>{children}</div>
        {detail ? (
          <div className='text-xs text-pretty text-muted-foreground'>
            {detail}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Grid of the figures of one record: label above value, thin rules between cells (never a one-sided card border). */
export function Facts({
  items,
  className,
}: {
  readonly items: readonly {
    readonly label: ReactNode;
    readonly value: ReactNode;
  }[];
  readonly className?: string;
}): ReactElement {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 border-t text-sm sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] [&>div]:border-l [&>div]:px-4 [&>div]:py-2.5 [&>div:nth-child(odd)]:max-sm:border-l-0',
        className,
      )}
    >
      {items.map((item, index) => (
        <div key={index} className='min-w-0'>
          <dt className='text-xs text-muted-foreground'>{item.label}</dt>
          <dd className='font-medium text-pretty'>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
