import { useState, type ReactElement } from 'react';

import { Input } from '#components/ui/input';
import { cn } from '#lib/utils';

const CLOCK = /^([01]?\d|2[0-3]):?([0-5]\d)$/;

/** "9:5" is not a time; "0905", "9:05" and "09:05" are. Returns "HH:MM" or undefined. */
function parseClock(text: string): string | undefined {
  const match = CLOCK.exec(text.trim());
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : undefined;
}

/**
 * A time of day typed in 24 hours ("17:00"), the same on every machine: the browser's own time control follows the
 * machine's language and shows "05:00 PM" or "--:-- --". The text is kept as typed until the field is left, then set
 * to "HH:MM" (or put back to the last good time).
 */
export function TimeInput({
  value,
  onChange,
  label,
  disabled,
  className,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly disabled?: boolean;
  readonly className?: string;
}): ReactElement {
  const [typed, setTyped] = useState<string | undefined>();
  return (
    <Input
      type='text'
      inputMode='numeric'
      autoComplete='off'
      maxLength={5}
      placeholder='HH:MM'
      aria-label={label}
      disabled={disabled}
      value={typed ?? value}
      onChange={(event) => {
        setTyped(event.target.value);
        const parsed = parseClock(event.target.value);
        if (parsed) onChange(parsed);
      }}
      onBlur={() => setTyped(undefined)}
      className={cn('w-16 shrink-0 px-2 tabular-nums pointer-coarse:h-11', className)}
    />
  );
}
