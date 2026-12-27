import type { ReactElement } from 'react';

export function Locked({
  children,
}: {
  readonly children: string;
}): ReactElement {
  return <p className='text-13 text-muted-foreground'>{children}</p>;
}
