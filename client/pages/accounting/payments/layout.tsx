import { ChevronDown } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

/** A group's heading, with what the group is for in one line. */
export function Group({
  title,
  hint,
  children,
  slot,
  action,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly children: ReactNode;
  readonly slot: string;
  /** A button on the heading's right (the box "Lấy chứng từ còn nợ"). */
  readonly action?: ReactNode;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
        <div className='flex min-w-0 flex-col gap-0.5'>
          <h3 className='text-[13px] font-semibold'>{title}</h3>
          {hint ? (
            <p className='text-[13px] text-muted-foreground'>{hint}</p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A group folded away until the person opens it or its content asks for it. */
export function Fold({
  title,
  hint,
  open,
  children,
  slot,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly open: boolean;
  readonly children: ReactNode;
  readonly slot: string;
}): ReactElement {
  const [chosen, setChosen] = useState<boolean>();
  const shown = chosen ?? open;
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <button
        type='button'
        aria-expanded={shown}
        onClick={() => setChosen(!shown)}
        className='flex min-h-9 cursor-pointer items-center gap-2 self-start text-[13px] font-semibold pointer-coarse:min-h-11'
      >
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', !shown && '-rotate-90')}
        />
        {title}
      </button>
      {shown ? (
        <>
          {hint ? (
            <p className='-mt-1.5 text-[13px] text-muted-foreground'>{hint}</p>
          ) : null}
          {children}
        </>
      ) : null}
    </section>
  );
}
