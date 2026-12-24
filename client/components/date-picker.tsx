import { useTranslation } from '@nocobase/i18n/client';
import { CalendarIcon, LockIcon, LockOpenIcon, XIcon } from 'lucide-react';
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { DateEmptyText } from '#components/date-empty-text';
import { DayPanel } from '#components/date-range-panel';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { dayKey, useDayFormat } from '#lib/day-format';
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
  /** A few words before the picked day inside the field ("Tồn đến 15/12/2026"), in the muted colour. */
  readonly prefix?: string;
  readonly id?: string;
  readonly className?: string;
  readonly disabled?: boolean;
  /** A picked day can be cleared from the field; false for a required day. */
  readonly clearable?: boolean;
  /**
   * A day the system fills in and a person rarely changes (an accounting document's posting date). While `locked`
   * (the default for a lockable field) it shows the day as plain text in a dashed frame with a lock button at the end;
   * the button's click calls `onLockedChange(false)` and the field becomes an ordinary picker with its focus on it.
   * Off by default: a field without `lockable` is exactly as before.
   */
  readonly lockable?: boolean;
  readonly locked?: boolean;
  readonly onLockedChange?: (locked: boolean) => void;
  /** The names of the two buttons, already translated: the lock ("Sửa ngày giờ hạch toán"), and the unlock back. */
  readonly unlockLabel?: string;
  readonly relockLabel?: string;
  /**
   * The day is typed straight in the field ("28/12" or "2812" is this year) and the calendar opens only from its button:
   * a form entered from the keyboard (chủ dự án 2026-12-22).
   */
  readonly typable?: boolean;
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
  prefix,
  id,
  className,
  disabled,
  clearable = true,
  lockable = false,
  locked = true,
  onLockedChange,
  unlockLabel,
  relockLabel,
  typable = false,
}: DatePickerProps): ReactElement {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const wasLockedRef = useRef(locked);
  const selected = parse(value);
  // Unlocking puts the focus on the day, where the person is about to type or pick.
  useEffect(() => {
    if (lockable && wasLockedRef.current && !locked)
      triggerRef.current?.focus();
    wasLockedRef.current = locked;
  }, [lockable, locked]);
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
  // An empty box says how a day is written ("dd/mm/yyyy"), never the label again (that is above the box).
  const pattern = useMemo(
    () =>
      format
        .formatToParts(new Date(2000, 10, 22))
        .map((part) =>
          part.type === 'day'
            ? 'dd'
            : part.type === 'month'
              ? 'mm'
              : part.type === 'year'
                ? 'yyyy'
                : part.value,
        )
        .join(''),
    [format],
  );
  const day = useDayFormat();
  const emptyText = useContext(DateEmptyText);
  const [typed, setTyped] = useState<string>();
  if (typable) {
    const refused =
      typed !== undefined && typed.trim() !== '' && !day.parse(typed);
    return (
      <div
        data-slot='date-picker'
        data-date-picker
        className={cn('relative min-w-32', className)}
      >
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type='button'
                variant='ghost'
                size='icon-xs'
                tabIndex={-1}
                disabled={disabled}
                aria-label={label}
                className='absolute top-1/2 left-1 -translate-y-1/2 text-muted-foreground pointer-coarse:size-11'
              />
            }
          >
            <CalendarIcon />
          </PopoverTrigger>
          <PopoverContent className='w-auto p-0' align='start'>
            <DayPanel
              label={label}
              value={value}
              onChange={(next) => {
                setTyped(undefined);
                onChange(next);
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <Input
          id={id}
          aria-label={label}
          aria-invalid={refused || undefined}
          autoComplete='off'
          inputMode='numeric'
          disabled={disabled}
          placeholder={placeholder ?? emptyText ?? pattern}
          value={typed ?? (selected ? format.format(selected) : '')}
          className='pl-8 tabular-nums pointer-coarse:h-11 pointer-coarse:pl-12'
          onChange={(event) => {
            const text = event.target.value;
            setTyped(text);
            // The form holds the day as soon as the text is one, so a save from the keyboard never misses it.
            const date = day.parse(text);
            onChange(date ? dayKey(date) : '');
          }}
          onBlur={() => {
            if (!refused) setTyped(undefined);
          }}
        />
      </div>
    );
  }
  if (lockable && locked) {
    return (
      <div
        data-slot='date-picker'
        data-date-picker
        data-locked
        className={cn(
          'relative flex h-8 w-full items-center gap-2 rounded-lg border border-dashed border-input bg-background pr-9 pl-2.5 text-sm pointer-coarse:h-11',
          className,
        )}
      >
        {/* No calendar icon: the day is text here, and the room goes to the whole date in a one-part cell. */}
        <span id={id} className='truncate tabular-nums' aria-label={label}>
          {selected
            ? format.format(selected)
            : (placeholder ?? emptyText ?? pattern)}
        </span>
        <Button
          type='button'
          variant='ghost'
          size='icon-xs'
          className='absolute top-1/2 right-1 size-6 -translate-y-1/2 text-muted-foreground pointer-coarse:size-11'
          aria-label={unlockLabel ?? label}
          disabled={disabled}
          onClick={() => onLockedChange?.(false)}
        >
          <LockIcon />
        </Button>
      </div>
    );
  }
  return (
    <div
      data-slot='date-picker'
      data-date-picker
      className={cn('relative min-w-36', className)}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              ref={triggerRef}
              variant='outline'
              size='sm'
              disabled={disabled}
              aria-label={
                selected ? `${label}: ${format.format(selected)}` : label
              }
              // A field, not a pill: the shape and padding of an input, so it sits in a row of filters.
              className={cn(
                'h-8 w-full justify-start gap-1.5 rounded-lg border-input bg-transparent px-2.5 font-normal pointer-coarse:h-11',
                selected && !disabled && clearable && 'pr-7',
                lockable && 'pr-9',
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
            {selected && prefix ? (
              <span className='text-muted-foreground'>{prefix} </span>
            ) : null}
            {selected
              ? format.format(selected)
              : (placeholder ?? emptyText ?? pattern)}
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
      {lockable ? (
        <Button
          type='button'
          variant='ghost'
          size='icon-xs'
          className='absolute top-1/2 right-1 size-6 -translate-y-1/2 text-muted-foreground pointer-coarse:size-11'
          aria-label={relockLabel ?? label}
          disabled={disabled}
          onClick={() => onLockedChange?.(true)}
        >
          <LockOpenIcon />
        </Button>
      ) : selected && !disabled && clearable ? (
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
