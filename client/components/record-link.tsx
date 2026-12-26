import { useLayoutEffect, useRef } from 'react';
import type { ComponentProps, ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { keepRecordPreview } from './record-preview.js';

// A table cell or card that holds a record link is marked `data-has-record-link`, which styles.css reads on touch
// screens to stretch the link over the whole cell. It was a `:has([data-slot='record-link'])` rule, tried on every
// cell on every change under the table (perf-client4a). Several links in one cell share the mark.
const HOLDER = "[data-slot='table-cell'], [data-slot='data-table-card']";
const holders = new WeakMap<Element, number>();

/** A record name or identifier that opens its route from a list or table. */
export function RecordLink({
  className,
  onClick,
  to,
  ...props
}: Omit<ComponentProps<typeof Link>, 'to'> & {
  /** Absent for who may not open the record: its number is then plain words (#305). */
  readonly to?: ComponentProps<typeof Link>['to'] | undefined;
}): ReactElement {
  const ref = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const holder = ref.current?.closest(HOLDER);
    if (!holder) return;
    holders.set(holder, (holders.get(holder) ?? 0) + 1);
    holder.setAttribute('data-has-record-link', '');
    return () => {
      const left = (holders.get(holder) ?? 1) - 1;
      holders.set(holder, left);
      if (left <= 0) holder.removeAttribute('data-has-record-link');
    };
  }, []);
  if (to === undefined)
    return (
      <span className={cn('font-medium', className, 'text-foreground')}>
        {props.children}
      </span>
    );
  return (
    <Link
      {...props}
      to={to}
      ref={ref}
      onClick={(event) => {
        keepRecordPreview(event.currentTarget);
        onClick?.(event);
      }}
      data-slot='record-link'
      className={cn(
        'cursor-pointer font-medium text-foreground no-underline decoration-1 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
    />
  );
}
