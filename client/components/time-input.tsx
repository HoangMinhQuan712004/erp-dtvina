import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type ReactElement } from 'react';

import { Input } from '#components/ui/input';
import { cn } from '#lib/utils';

const CLOCK = /^([01]?\d|2[0-3]):?([0-5]\d)$/;

/** "9:5" is not a time; "0905", "830", "8:30" and "09:05" are. Returns "HH:MM" or undefined. */
function parseClock(text: string): string | undefined {
  const match = CLOCK.exec(text.trim());
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : undefined;
}

/**
 * A time of day typed in 24 hours ("17:00"), the same on every machine: the browser's own time control follows the
 * machine's language and shows "05:00 PM" or "--:-- --". The text is kept as typed until the field is left, then set
 * to "HH:MM"; a text that is no time stays, marked, with what to type under it (the value stays the last good one).
 */
export function TimeInput({
  id,
  value,
  onChange,
  label,
  disabled,
  className,
  placeholder = 'HH:MM',
}: {
  readonly id?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly placeholder?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState<string | undefined>();
  const [wrong, setWrong] = useState(false);
  const messageId = useId();
  return (
    <span className='flex shrink-0 flex-col gap-1 has-[input.w-full]:w-full has-[input.w-full]:shrink'>
      <Input
        id={id}
        type='text'
        inputMode='numeric'
        autoComplete='off'
        maxLength={5}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? messageId : undefined}
        disabled={disabled}
        value={typed ?? value}
        onChange={(event) => {
          setTyped(event.target.value);
          setWrong(false);
          const parsed = parseClock(event.target.value);
          if (parsed) onChange(parsed);
        }}
        onBlur={() => {
          if (typed?.trim() && !parseClock(typed)) setWrong(true);
          else setTyped(undefined);
        }}
        className={cn(
          'w-16 shrink-0 px-2 tabular-nums pointer-coarse:h-11',
          className,
        )}
      />
      {wrong ? (
        <span
          id={messageId}
          role='alert'
          className='max-w-32 text-12 text-destructive'
        >
          {t('timeInput.invalid')}
        </span>
      ) : null}
    </span>
  );
}
