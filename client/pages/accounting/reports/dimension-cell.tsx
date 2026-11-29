import type { ReactElement } from 'react';

import { useOptionNames } from '#components/accounting-report/filters';

/** A project or dimension value of a ledger line as the record's name (one request for the page's values, then cached). */
export function DimensionColumnText({
  source,
  id,
}: {
  readonly source: string;
  readonly id: string | null | undefined;
}): ReactElement | null {
  const names = useOptionNames(source, id ? [id] : []);
  if (!id) return null;
  const option = names.get(id);
  return (
    <span className='break-words'>
      {option ? [option.number, option.name].filter(Boolean).join(' ') : '…'}
    </span>
  );
}
