import { useId, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

/** One framed block of the home page: its title, a note beside it, and rows or figures under a rule. */
export function HomeBlock({
  title,
  note,
  children,
  busy = false,
  slot,
  className,
}: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly children: ReactNode;
  readonly busy?: boolean;
  readonly slot: string;
  readonly className?: string;
}): ReactElement {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      aria-busy={busy || undefined}
      data-slot={slot}
      className={cn('min-w-0 rounded-xl border bg-card', className)}
    >
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-3'>
        <h2 id={id} className='font-heading text-base font-semibold'>
          {title}
        </h2>
        {note ? <p className='text-sm text-muted-foreground'>{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A row of a block that opens something: a whole-width link, at least 44px under a finger. */
export const ROW_LINK =
  'flex min-h-14 min-w-0 items-center gap-3 px-4 py-2 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset';
