import type { ReactElement } from 'react';

import { useOptionNames } from '#components/accounting-report/filters';

/** The name of a cost centre, read from the options endpoint (the rows carry its id). */
export function CostCenterName({
  id,
}: {
  readonly id: string | null;
}): ReactElement {
  const names = useOptionNames('accounting/options/costCenter', id ? [id] : []);
  const option = id ? names.get(id) : undefined;
  return (
    <span className='truncate'>
      {option ? [option.code, option.name].filter(Boolean).join(' ') : ''}
    </span>
  );
}
