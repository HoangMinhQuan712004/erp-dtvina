import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

/**
 * The foot of a short form (`storage/ui-workflow/qt-bo-o`): the note, what is paid or taken off, and the money, in one row
 * from 64rem of pane and stacked below. Shared by the purchase invoice, the payment and the return.
 */
export function ShortFoot({
  note,
  middle,
  totals,
  totalsFirst = false,
}: {
  readonly note?: ReactNode;
  readonly middle?: ReactNode;
  readonly totals?: ReactNode;
  /** Stacked, the money stands before the other two (a payment: how much, then the rest). */
  readonly totalsFirst?: boolean;
}): ReactElement {
  return (
    <div data-slot='short-foot' className='@container/foot mt-4 min-w-0'>
      <div
        className={cn(
          'grid min-w-0 items-stretch gap-5',
          middle
            ? '@min-[64rem]/foot:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1.15fr)]'
            : '@min-[64rem]/foot:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]',
        )}
      >
        {note ? <div className='grid min-w-0 content-start'>{note}</div> : null}
        {middle ? (
          <div className='grid min-w-0 content-start'>{middle}</div>
        ) : null}
        {totals ? (
          <div
            className={cn(
              'grid min-w-0 content-start',
              totalsFirst && '@max-[64rem]/foot:order-first',
            )}
          >
            {totals}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A framed block of the foot; `tone="money"` for the block of totals. */
export function FootCard({
  title,
  tone,
  slot,
  children,
  className,
}: {
  readonly title?: ReactNode;
  readonly tone?: 'money';
  readonly slot?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className={cn(
        'grid h-full min-w-0 content-start gap-3 rounded-xl border p-4 text-sm',
        tone === 'money' ? 'bg-muted/40' : 'bg-card',
        className,
      )}
    >
      {title ? <h3 className='text-sm font-semibold'>{title}</h3> : null}
      {children}
    </section>
  );
}

/** A figure of the money block: the words left, the figure right. */
export function FootRow({
  name,
  label,
  children,
  strong = false,
}: {
  readonly name?: string;
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly strong?: boolean;
}): ReactElement {
  return (
    <div
      data-row={name}
      className={cn(
        'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1',
        strong && 'font-semibold',
      )}
    >
      <span className='min-w-0'>{label}</span>
      <span className='ml-auto min-w-0 text-right font-medium tabular-nums'>
        {children}
      </span>
    </div>
  );
}

/** The one figure that matters, under a line. */
export function FootTotal({
  name,
  label,
  value,
}: {
  readonly name?: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
}): ReactElement {
  return (
    <div
      data-row={name}
      className='flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-3'
    >
      <span className='font-semibold'>{label}</span>
      <span
        data-slot='foot-total'
        className='ml-auto text-2xl font-bold whitespace-nowrap tabular-nums'
      >
        {value}
      </span>
    </div>
  );
}
