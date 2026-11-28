import { useTranslation } from '@nocobase/i18n/client';
import { CalendarIcon, XIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { DayPanel } from '#components/date-range-panel';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from 'cn';

export interface DatePickerProps {
  /** The picked day as `yyyy-mm-dd`, or `''` when none. */
  readonly value: string;
  /** Receives the picked day as `yyyy-mm-dd`, or `''` when cleared. */
  readonly onChange: (value: string) => void;
  /** The field's accessible name, also shown while no day is picked. */
  readonly label: string;
  /** What the empty field says where the label is too long for it (a cell of a table); the label otherwise. */
  readonly placeholder?: string;
  readonly id?: string;
  readonly className?: string;
  readonly disabled?: boolean;
  /** A picked day can be cleared from the field; false for a required day. */
  readonly clearable?: boolean;
}

function parse(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * A day field: the shadcn Date Picker (a `Calendar` in a `Popover`), in place of the browser's date input, whose
 * `mm/dd/yyyy` follows the browser rather than the application's language (ui-guidelines I10). The day reads as
 * day/month/year in the viewer's language; a picked day can be cleared from the field.
 */
export function DatePicker({
  value,
  onChange,
  label,
  placeholder,
  id,
  className,
  disabled,
  clearable = true,
}: DatePickerProps): ReactElement {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const selected = parse(value);
  const language = i18n.language;
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [language],
  );
  return (
    <div data-slot='date-picker' className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              variant='outline'
              size='sm'
              disabled={disabled}
              aria-label={
                selected ? `${label}: ${format.format(selected)}` : label
              }
              // A field, not a pill: the shape and padding of an input, so it sits in a row of filters.
              className={cn(
                'h-8 w-full justify-start gap-2 rounded-lg border-input bg-transparent px-2.5 font-normal pointer-coarse:h-11',
                selected && !disabled && clearable && 'pr-8',
              )}
            />
          }
        >
          <CalendarIcon className='text-muted-foreground' />
          <span
            className={cn(
              'truncate tabular-nums',
              selected ? undefined : 'text-muted-foreground',
            )}
          >
            {selected ? format.format(selected) : (placeholder ?? label)}
          </span>
        </PopoverTrigger>
        <PopoverContent className='w-auto p-0' align='start'>
          {/* The calendar of the advanced filter's day panel (date-range-panel.tsx): the same days, today ring and
              typed dd/mm/yyyy on every page with a calendar (2026-11-22). */}
          <DayPanel
            label={label}
            value={value}
            onChange={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {selected && !disabled && clearable ? (
        <Button
          variant='ghost'
          size='icon-xs'
          className='absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground'
          aria-label={t('datePicker.clearLabel', { label })}
          onClick={() => onChange('')}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
