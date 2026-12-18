import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { useBufferedCommit } from '#hooks/use-buffered-commit';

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
  placeholder,
  column,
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
  /** What an empty cell says ("Chưa đếm" in a stock count). */
  readonly placeholder?: string;
  /** Names the column, so Enter goes to the same column of the next line (the prices of a quotation). */
  readonly column?: string;
}): ReactElement {
  const { i18n } = useTranslation();
  const [typed, setTyped] = useState<string>();
  // The form hears the number once typing pauses (see `useBufferedCommit`), so a long voucher does not redraw on every key.
  const commit = useBufferedCommit(onChange);
  const shown = formatAmount(value, i18n.language);
  return (
    <Input
      id={id}
      aria-label={label}
      data-doc-next={column ?? true}
      inputMode={unit === 'money' ? 'numeric' : 'decimal'}
      enterKeyHint={last ? 'done' : 'next'}
      autoComplete='off'
      placeholder={placeholder}
      readOnly={readOnly}
      aria-invalid={invalid || undefined}
      className={cn(
        'text-right tabular-nums',
        readOnly && 'bg-muted/60',
        className,
      )}
      value={typed ?? shown}
      onFocus={() => setTyped(shown)}
      onBlur={() => {
        commit.flush();
        setTyped(undefined);
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's')
          commit.flushNow();
      }}
      onChange={(event) => {
        setTyped(event.target.value);
        commit.schedule(parseAmount(event.target.value, i18n.language));
      }}
    />
  );
}
