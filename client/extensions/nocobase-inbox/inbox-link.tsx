import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { useOriginState } from '#lib/return-origin';

import type { InboxRow } from './rows.js';

/** A link to a record from the drawer or the pane (see `recordLink` in `DrawerBody`). */
export function RecordLink({
  to,
  row,
  origin,
  onGo,
  className,
  children,
  ...rest
}: Omit<
  ComponentProps<typeof Link>,
  'to' | 'state' | 'onClick' | 'className' | 'children'
> & {
  readonly to: string;
  readonly row: InboxRow;
  readonly origin?: ReturnType<typeof useOriginState> | undefined;
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  readonly className?: string | undefined;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <Link
      {...rest}
      to={to}
      state={onGo ? undefined : origin}
      className={className}
      onClick={(event) => {
        if (
          !onGo ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onGo(row, to);
      }}
    >
      {children}
    </Link>
  );
}
