import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { Input } from '#components/ui/input';

import { formatAmount, parseAmount } from '../../catalogs/form-model.js';
import type { CellUnit } from './row-rules.js';

/** A number typed freely, kept as text while the cell has the cursor and written the language's way once it leaves. */
export function NumberCell({
  value,
  onChange,
  unit,
  label,
  invalid,
  readOnly,
  last = false,
  className,
  id,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly unit: CellUnit;
  readonly label: string;
  readonly invalid?: boolean;
  readonly readOnly?: boolean;
  /** The last cell of the last row: the keyboard's key says "done". */
  readonly last?: boolean;
  readonly className?: string;
  readonly id?: string;
}): ReactElement {
  const { i18n } = useTranslation();
  const [typed, setTyped] = useState<string>();
  const shown = formatAmount(value, i18n.language);
  return (
    <Input
      id={id}
      aria-label={label}
      data-doc-next
      inputMode={unit === 'money' ? 'numeric' : 'decimal'}
      enterKeyHint={last ? 'done' : 'next'}
      autoComplete='off'
      readOnly={readOnly}
      aria-invalid={invalid || undefined}
      className={cn(
        'text-right tabular-nums',
        readOnly && 'bg-muted/60',
        className,
      )}
      value={typed ?? shown}
      onFocus={() => setTyped(shown)}
      onBlur={() => setTyped(undefined)}
      onChange={(event) => {
        setTyped(event.target.value);
        onChange(parseAmount(event.target.value, i18n.language));
      }}
    />
  );
}
