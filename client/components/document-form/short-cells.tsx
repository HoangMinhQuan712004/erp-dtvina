/** Small parts of the line tables of the short forms, shared by the purchase and the sales invoice. */
import type { ReactElement, ReactNode } from 'react';

/** A box that cannot be typed in on this line. */
export function Off({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <span
      data-slot='cell-off'
      aria-disabled
      className='flex h-8 w-full min-w-0 items-center truncate rounded-lg border border-border bg-muted/60 px-2.5 text-muted-foreground pointer-coarse:h-11'
    >
      {children}
    </span>
  );
}

/** The quiet line under a figure that says what the figure is worked from. */
export function Sub({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <span className='block truncate text-12 text-muted-foreground tabular-nums'>
      {children}
    </span>
  );
}
