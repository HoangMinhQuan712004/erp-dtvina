import type { ReactElement, ReactNode } from 'react';

import { Alert, AlertTitle } from '#components/ui/alert';

/** What the server refused, over the fields; no room is kept while it refused nothing. */
export function Refusal({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement | null {
  return children ? (
    <Alert variant='destructive'>
      <AlertTitle>{children}</AlertTitle>
    </Alert>
  ) : null;
}
