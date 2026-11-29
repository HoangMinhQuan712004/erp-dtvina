import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { Input } from '#components/ui/input';

/**
 * An amount of money as a filter: digits only, grouped as they are typed (1.000.000), the unit ₫ at the end of the box. The
 * filter applies on Enter and when the box is left, so a half-typed figure never reads the lists. `value` and what is
 * committed are plain digits.
 */
export function AmountFilter({
  label,
  value,
  onCommit,
  placeholder,
  className,
}: {
  readonly label: string;
  readonly value: string;
  readonly onCommit: (value: string) => void;
  readonly placeholder?: string;
  readonly className?: string;
}): ReactElement {
  const { i18n } = useTranslation();
  const group = (digits: string): string =>
    digits === ''
      ? ''
      : new Intl.NumberFormat(i18n.language, {
          maximumFractionDigits: 0,
        }).format(Number(digits));
  const [draft, setDraft] = useState(value);
  // The URL changed from elsewhere ("Về mặc định", back): the box follows.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <span
      data-slot='amount-filter'
      className={cn('relative block w-full sm:w-44', className)}
    >
      <Input
        aria-label={label}
        inputMode='numeric'
        autoComplete='off'
        value={group(draft)}
        placeholder={placeholder ?? label}
        className='pr-8 text-right tabular-nums'
        onChange={(event) =>
          setDraft(event.target.value.replace(/\D/gu, '').slice(0, 15))
        }
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      <span
        aria-hidden
        className='pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground'
      >
        ₫
      </span>
    </span>
  );
}
