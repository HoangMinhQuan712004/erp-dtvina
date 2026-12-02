import { useTranslation } from '@nocobase/i18n/client';
import { useState, type KeyboardEvent, type ReactElement } from 'react';
import { cn } from 'cn';

import { useBufferedCommit } from '#hooks/use-buffered-commit';

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';

import { useMoneyUnit } from '../../hooks/use-money-unit.js';

import { formatAmount, parseAmount } from './form-model.js';

export interface ControlProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly autoFocus?: boolean;
}

/** An amount in VND: typed freely, grouped by the language's own separator once the person leaves it. */
export function MoneyInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  autoFocus,
  label,
  placeholder,
  onKeyDown,
  suffixClassName,
  readOnly,
}: ControlProps & {
  /** Names the box where no label is wired to it: a cell of a line table. */
  readonly label?: string;
  readonly placeholder?: string;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** Hides "VND" where the column already says it. */
  readonly suffixClassName?: string;
  /** The value is shown, not typed (a field another field's value locks). */
  readonly readOnly?: boolean;
}): ReactElement {
  const { i18n } = useTranslation();
  const unit = useMoneyUnit();
  // The text as typed while the field has focus.
  const [typed, setTyped] = useState<string>();
  // The form hears the number once typing pauses (see `useBufferedCommit`), so a long voucher does not redraw on every key.
  const commit = useBufferedCommit(onChange);
  return (
    <InputGroup className='pointer-coarse:h-11'>
      <InputGroupInput
        id={id}
        aria-label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        inputMode='decimal'
        autoComplete='off'
        readOnly={readOnly}
        className={cn('text-right tabular-nums', readOnly && 'bg-muted/60')}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={typed ?? formatAmount(value, i18n.language)}
        onFocus={() => setTyped(formatAmount(value, i18n.language))}
        onBlur={() => {
          commit.flush();
          setTyped(undefined);
        }}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's')
            commit.flushNow();
          onKeyDown?.(event);
        }}
        onChange={(event) => {
          setTyped(event.target.value);
          commit.schedule(parseAmount(event.target.value, i18n.language));
        }}
      />
      <InputGroupAddon
        align='inline-end'
        className={cn('font-normal', suffixClassName)}
      >
        {unit}
      </InputGroupAddon>
    </InputGroup>
  );
}
