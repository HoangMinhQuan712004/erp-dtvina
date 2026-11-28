import type { ReactElement } from 'react';
import { cn } from 'cn';

import type { CatalogOption } from '#components/catalog-picker';

/** The number's colour by root type, as the picker draws it (literal class names, so Tailwind finds them). */
const ROOT_COLOUR: Readonly<Record<string, string>> = {
  asset: 'text-(--root-asset-fg)',
  liability: 'text-(--root-liability-fg)',
  equity: 'text-(--root-equity-fg)',
  income: 'text-(--root-income-fg)',
  expense: 'text-(--root-expense-fg)',
};

/** A record the way the picker shows it, as text for a reader who may not change it: number (coloured) and name. */
export function LinkValue({
  option,
}: {
  readonly option: Pick<CatalogOption, 'number' | 'name' | 'rootType'>;
}): ReactElement {
  return (
    <span className='grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2'>
      {option.number ? (
        <b
          className={cn(
            'min-w-[4.2ch] font-semibold tabular-nums',
            (option.rootType && ROOT_COLOUR[option.rootType]) ||
              'text-foreground',
          )}
        >
          {option.number}
        </b>
      ) : null}
      <span className={cn('break-words', !option.number && 'col-span-2')}>
        {option.name}
      </span>
    </span>
  );
}

/** "131 Phải thu của khách hàng" as plain text, for the struck-through value before an edit. */
// eslint-disable-next-line react-refresh/only-export-components -- a small text helper that lives with the component it serves
export const optionText = (
  option: Pick<CatalogOption, 'number' | 'name'> | undefined,
): string | undefined =>
  option
    ? `${option.number ? `${option.number} ` : ''}${option.name}`
    : undefined;
