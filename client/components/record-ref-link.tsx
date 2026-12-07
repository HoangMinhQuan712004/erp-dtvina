import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

/**
 * A link to another document that reads as its number, never as its id (owner rule, 2026-11-29: a payment request showed the
 * invoice's UUID). `number` is what the page has read for it:
 *
 * - `undefined`: still being read, a muted bar holds the place, so the id never flashes;
 * - `''`: it could not be read, the link says `fallback` (the kind of document: "Hoá đơn bán");
 * - otherwise the number.
 *
 * The id is only ever in the `to` address. `tests/client/record-ref-link.test.tsx` holds the three cases.
 */
export function RecordRefLink({
  to,
  number,
  fallback,
  className,
}: {
  readonly to: string;
  readonly number: string | undefined;
  readonly fallback: string;
  readonly className?: string;
}): ReactElement {
  if (number === undefined)
    return (
      <span
        data-slot='record-ref-pending'
        aria-hidden
        className='inline-block h-4 w-28 animate-pulse rounded bg-muted align-middle'
      />
    );
  return (
    <Link
      to={to}
      data-slot='record-ref-link'
      className={cn(
        // Under a finger an invisible ::after widens the target to 44px high (the line is 16px; UI audit wave5a).
        "relative font-medium break-words text-primary hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5 pointer-coarse:after:content-['']",
        className,
      )}
    >
      {number || fallback}
    </Link>
  );
}
