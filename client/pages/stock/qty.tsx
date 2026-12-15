import type { ReactElement } from 'react';

import { numberText } from './data.js';

/** A quantity with its unit after it, the unit muted ("198,5 kg"): every quantity of the stock screens reads this way. */
export function Qty({
  value,
  unit,
  language,
}: {
  readonly value: number;
  readonly unit: string | null | undefined;
  readonly language: string;
}): ReactElement {
  return (
    <>
      {numberText(value, language, 3)}
      {unit ? (
        <span className='ml-1 font-normal text-muted-foreground'>{unit}</span>
      ) : null}
    </>
  );
}
