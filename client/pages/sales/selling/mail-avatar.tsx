import type { ReactElement } from 'react';
import { cn } from 'cn';

const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/u)
    .slice(-2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase() || '?';

/** Who wrote a letter: the customer in rose, us in blue. */
export function MailAvatar({
  name,
  customer,
  large,
}: {
  readonly name: string;
  readonly customer?: boolean;
  readonly large?: boolean;
}): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
        customer
          ? 'bg-tone-rose-surface text-tone-rose-foreground'
          : 'bg-tone-blue-surface text-tone-blue-foreground',
        large && 'size-9 text-[12px]',
      )}
    >
      {initials(name)}
    </span>
  );
}
