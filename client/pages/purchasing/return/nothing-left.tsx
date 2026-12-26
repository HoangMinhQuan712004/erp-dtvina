import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

/** A document that has nothing left to return: said item by item, with the way back to it (#281). */
export function NothingLeft({
  title,
  rows,
  to,
  back,
}: {
  readonly title: string;
  readonly rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly why: string;
  }[];
  readonly to: string;
  readonly back: string;
}): ReactElement {
  return (
    <>
      <Alert>
        <AlertTitle>{title}</AlertTitle>
      </Alert>
      <ul className='grid gap-2 text-14'>
        {rows.map((row) => (
          <li key={row.key} className='rounded-lg border px-4 py-3'>
            <span className='block font-semibold'>{row.name}</span>
            <span className='block text-13 text-muted-foreground'>
              {row.why}
            </span>
          </li>
        ))}
      </ul>
      <Button
        variant='outline'
        className='justify-self-start'
        render={<Link to={to} />}
        nativeButton={false}
      >
        {back}
      </Button>
    </>
  );
}
