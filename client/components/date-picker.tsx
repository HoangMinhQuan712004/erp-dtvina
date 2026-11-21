import { useTranslation } from '@nocobase/i18n/client';
import { CalendarIcon, XIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { enUS, vi, zhCN } from 'react-day-picker/locale';

import { Button } from '#components/ui/button';
import { Calendar } from '#components/ui/calendar';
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
  readonly id?: string;
  readonly className?: string;
  readonly disabled?: boolean;
}

const LOCALES = { vi, zh: zhCN, en: enUS } as const;

function parse(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function serialize(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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
  id,
  className,
  disabled,
}: DatePickerProps): ReactElement {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const selected = parse(value);
  const language = i18n.language;
  const locale = LOCALES[language.split('-')[0] as keyof typeof LOCALES];
  // The calendar's weekday heads in their narrow form ("T2", "M", "一"), which fit its 28px columns.
  const weekday = useMemo(
    () => new Intl.DateTimeFormat(language, { weekday: 'narrow' }),
    [language],
  );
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
                'h-8 w-full justify-start gap-2 rounded-lg border-input bg-transparent px-2.5 font-normal',
                selected && !disabled && 'pr-8',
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
            {selected ? format.format(selected) : label}
          </span>
        </PopoverTrigger>
        <PopoverContent className='w-auto p-0' align='start'>
          <Calendar
            mode='single'
            locale={locale}
            formatters={{ formatWeekdayName: (day) => weekday.format(day) }}
            selected={selected}
            defaultMonth={selected}
            onSelect={(day) => {
              onChange(day ? serialize(day) : '');
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {selected && !disabled ? (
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
