import { useTranslation } from '@nocobase/i18n/client';
import {
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactElement,
} from 'react';
import type { DateRange } from 'react-day-picker';

import { Button } from '#components/ui/button';
import { Calendar, CalendarDayButton } from '#components/ui/calendar';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { dayKey, dayOf, useDayFormat, useRangeText } from '#lib/day-format';
import { cn } from 'cn';

/**
 * The date pickers of the advanced filter (docs/design/table.md, "Lọc nâng cao", "Lịch chọn ngày và khoảng ngày",
 * 2026-11-22), shown inside the condition's own popover rather than in a popover of their own, so the calendar never
 * covers the condition it edits. Built on the shadcn `Calendar` with larger days: 36px with a mouse, 44px under a
 * finger. Days read and type in the viewer's language order (dd/mm/yyyy in Vietnamese); weeks start on Monday.
 */

// Two months need about 46rem with the ready-made ranges: a mouse from 1024px, a finger (44px days) from 1280px.
const TWO_MONTHS =
  '(min-width: 1024px) and (pointer: fine), (min-width: 1280px)';

function subscribeWide(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const media = window.matchMedia(TWO_MONTHS);
  media.addEventListener?.('change', onChange);
  return () => media.removeEventListener?.('change', onChange);
}

/** Two months side by side when they fit, one otherwise. */
function useTwoMonths(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(TWO_MONTHS).matches
        : false,
    () => false,
  );
}

const CALENDAR_CLASS =
  'p-0 [--cell-size:--spacing(9)] pointer-coarse:[--cell-size:--spacing(11)]';

/**
 * Today has a ring of its own, apart from a picked day (filled with the action colour); the days between the two ends
 * of a range are a light band of the same colour.
 */
const CALENDAR_PARTS = {
  today:
    'rounded-(--cell-radius) [&>button]:ring-1 [&>button]:ring-primary [&>button]:ring-inset',
  range_start:
    'relative isolate z-0 rounded-l-(--cell-radius) bg-primary/10 after:absolute after:inset-y-0 after:right-0 after:w-4 after:bg-primary/10',
  range_middle:
    'rounded-none bg-primary/10 [&>button]:bg-transparent! [&>button]:text-foreground!',
  range_end:
    'relative isolate z-0 rounded-r-(--cell-radius) bg-primary/10 after:absolute after:inset-y-0 after:left-0 after:w-4 after:bg-primary/10',
};

/**
 * A day that takes the focus when the arrow keys move to it. The shadcn day button keeps a ref for that but never
 * attaches it, so without this the arrows move the calendar's idea of the focused day and not the focus itself.
 */
function FocusingDayButton(
  props: ComponentProps<typeof CalendarDayButton>,
): ReactElement {
  const ref = useRef<HTMLButtonElement>(null);
  const focused = props.modifiers.focused;
  useEffect(() => {
    if (focused) ref.current?.focus();
  }, [focused]);
  // React 19 passes `ref` as a prop; the day button spreads its props onto the button, so the ref reaches it.
  const withRef = { ...props, ref } as ComponentProps<typeof CalendarDayButton>;
  return <CalendarDayButton {...withRef} />;
}

/**
 * The calendar's parts as components defined once. The shadcn `Calendar` declares them inline, so each time the panel
 * re-renders (a hover over the days, the first end picked) every day would mount anew: the focus of the arrow keys
 * lost, and a click whose button is replaced between press and release never lands. Same look, stable identity.
 */
const CALENDAR_COMPONENTS: ComponentProps<typeof Calendar>['components'] = {
  Root: ({ className, rootRef, ...props }) => (
    <div data-slot='calendar' ref={rootRef} className={className} {...props} />
  ),
  Chevron: ({ className, orientation, ...props }) => {
    const Icon =
      orientation === 'left'
        ? ChevronLeftIcon
        : orientation === 'right'
          ? ChevronRightIcon
          : ChevronDownIcon;
    return <Icon className={cn('size-4', className)} {...props} />;
  },
  DayButton: FocusingDayButton,
};

/**
 * A typed day: shows the day in the viewer's order and takes one typed in it, on Enter or when it loses focus. When the
 * owner refuses a typed day (`onCommit` answers `false`, with the reason in `error`), the box keeps what was typed and
 * the reason, and nothing applies; the box shows the value again once the owner drops the reason.
 */
function DayInput({
  label,
  value,
  onCommit,
  error,
}: {
  readonly label: string;
  readonly value: Date | undefined;
  /** Answers `false` to refuse the day; the reason comes back as `error`. */
  readonly onCommit: (date: Date | undefined) => boolean | void;
  /** Why the typed day was refused, shown under the box. */
  readonly error?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { format, parse, pattern } = useDayFormat();
  const shown = value ? format(value) : '';
  const [text, setText] = useState<{
    base: string;
    typed: string;
    refused?: boolean;
  }>();
  // What was typed stays while it is being edited, or while its refusal stands.
  const typed =
    text && text.base === shown && (!text.refused || error)
      ? text.typed
      : shown;
  const invalid = typed.trim() !== '' && !parse(typed);
  const message = invalid ? t('dateRange.invalid', { pattern }) : error;
  const id = useId();
  const commit = () => {
    // While a refusal stands, even the applied day typed again goes back to the owner, which then drops the reason.
    if (typed === shown && !error) return;
    const date = typed.trim() === '' ? undefined : parse(typed);
    if (typed.trim() !== '' && !date) return;
    if (onCommit(date) === false)
      setText({ base: shown, typed, refused: true });
    else setText(undefined);
  };
  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <label htmlFor={id} className='text-xs font-medium text-muted-foreground'>
        {label}
      </label>
      <Input
        id={id}
        value={typed}
        inputMode='numeric'
        placeholder={pattern}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? `${id}-error` : undefined}
        className='h-9 tabular-nums pointer-coarse:h-11'
        onChange={(event) =>
          setText({ base: shown, typed: event.target.value })
        }
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />
      {message ? (
        <p id={`${id}-error`} role='alert' className='text-xs text-destructive'>
          {message}
        </p>
      ) : null}
    </div>
  );
}

export interface DateRangePreset {
  readonly name: string;
  readonly label: string;
  /** The days the preset covers today, both inclusive, as `yyyy-mm-dd`. */
  readonly from: string;
  readonly to: string;
}

export interface DateRangePresetGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly DateRangePreset[];
}

/**
 * A range of days: ready-made ranges on the left (above, on a phone), then "From" and "To" to type, then the calendar,
 * two months from 1024px. A ready-made range applies at once and keeps its name; on the calendar the first tap is the
 * start, the second the end, and the days between light up as the pointer moves; the range applies once both ends are
 * there. The arrow keys move between days, Enter picks.
 */
export function DateRangePanel({
  period,
  from,
  to,
  presets,
  onPeriod,
  onRange,
}: {
  /** The ready-made range picked, by name, when the value is one. */
  readonly period?: string;
  readonly from: string;
  readonly to: string;
  readonly presets: readonly DateRangePresetGroup[];
  readonly onPeriod: (name: string) => void;
  /** Both ends as `yyyy-mm-dd`, start first. */
  readonly onRange: (from: string, to: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { locale, weekday } = useDayFormat();
  const rangeText = useRangeText();
  const twoMonths = useTwoMonths();
  const applied = useMemo(
    () => ({ from: dayOf(from), to: dayOf(to) }),
    [from, to],
  );
  // The first end, while the second is not picked yet.
  const [start, setStart] = useState<Date>();
  const [hover, setHover] = useState<Date>();
  const selected: DateRange | undefined = start
    ? { from: start, to: undefined }
    : applied.from
      ? { from: applied.from, to: applied.to }
      : undefined;
  // The first month shown. With two months the right one is the range's last month, or the current month when nothing
  // is picked; with one, the range's first month or the current one.
  const [month, setMonth] = useState<Date>(() => {
    const now = new Date();
    if (!twoMonths) return applied.from ?? now;
    const last = applied.to ?? now;
    const start = new Date(last.getFullYear(), last.getMonth() - 1, 1);
    return applied.from && applied.from < start ? applied.from : start;
  });
  // A typed end refused because the range would run backwards: which box, and why.
  const [rangeError, setRangeError] = useState<{
    end: 'from' | 'to';
    message: string;
  }>();
  const pick = (day: Date) => {
    setRangeError(undefined);
    if (!start) {
      setStart(day);
      return;
    }
    const [first, last] = day < start ? [day, start] : [start, day];
    setStart(undefined);
    setHover(undefined);
    onRange(dayKey(first), dayKey(last));
  };
  /** A typed end; refused (`false`) when the range would end before it starts: nothing applies, the calendar stays. */
  const typedEnd = (end: 'from' | 'to', date: Date | undefined): boolean => {
    const next = {
      from: end === 'from' ? date : (start ?? applied.from),
      to: end === 'to' ? date : start ? undefined : applied.to,
    };
    if (next.from && next.to && next.to < next.from) {
      setRangeError({ end, message: t('dateRange.endBeforeStart') });
      return false;
    }
    setRangeError(undefined);
    // The calendar follows a typed day: its month on the left, or on the right for the end with two months.
    if (date)
      setMonth(
        end === 'to' && twoMonths
          ? new Date(date.getFullYear(), date.getMonth() - 1, 1)
          : date,
      );
    setStart(undefined);
    if (next.from && next.to) onRange(dayKey(next.from), dayKey(next.to));
    else if (next.from) setStart(next.from);
    return true;
  };
  const preview = (day: Date) =>
    Boolean(
      start &&
      hover &&
      ((day > start && day <= hover) || (day < start && day >= hover)),
    );
  const status = start
    ? t('dateRange.pickEnd')
    : from && to
      ? rangeText(from, to)
      : t('dateRange.pickStart');
  return (
    <div
      data-slot='date-range-panel'
      className='flex flex-col sm:flex-row sm:items-stretch'
    >
      {presets.length ? (
        <div
          role='group'
          aria-label={t('dateRange.presets')}
          // Below 640px one row that scrolls sideways, without the group titles, so the typed days and the calendar
          // are in view as the popover opens; from 640px a column on the left.
          className='flex gap-1 overflow-x-auto overscroll-x-contain border-b p-2 sm:w-40 sm:shrink-0 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0'
        >
          {presets.map((group) => (
            <div key={group.key} className='contents'>
              <p className='hidden px-2 pt-1 text-xs font-medium text-muted-foreground sm:block'>
                {group.label}
              </p>
              {group.items.map((item) => {
                const active = period === item.name;
                return (
                  <Button
                    key={item.name}
                    variant='ghost'
                    size='sm'
                    aria-pressed={active}
                    className={cn(
                      'h-8 shrink-0 justify-start px-2 font-normal max-sm:border max-sm:border-input pointer-coarse:h-11',
                      active &&
                        'bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary',
                    )}
                    onClick={() => {
                      setStart(undefined);
                      setRangeError(undefined);
                      const last = dayOf(item.to) ?? new Date();
                      const first = dayOf(item.from) ?? last;
                      const left = new Date(
                        last.getFullYear(),
                        last.getMonth() - 1,
                        1,
                      );
                      setMonth(
                        twoMonths ? (first < left ? first : left) : first,
                      );
                      onPeriod(item.name);
                    }}
                  >
                    {item.label}
                  </Button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
      <div className='flex min-w-0 flex-col gap-3 p-3'>
        <div className='grid grid-cols-2 gap-2'>
          <DayInput
            label={t('dateRange.from')}
            value={start ?? applied.from}
            onCommit={(date) => typedEnd('from', date)}
            error={rangeError?.end === 'from' ? rangeError.message : undefined}
          />
          <DayInput
            label={t('dateRange.to')}
            value={start ? undefined : applied.to}
            onCommit={(date) => typedEnd('to', date)}
            error={rangeError?.end === 'to' ? rangeError.message : undefined}
          />
        </div>
        <Calendar
          mode='range'
          locale={locale}
          weekStartsOn={1}
          numberOfMonths={twoMonths ? 2 : 1}
          month={month}
          onMonthChange={setMonth}
          className={CALENDAR_CLASS}
          classNames={CALENDAR_PARTS}
          components={CALENDAR_COMPONENTS}
          formatters={{ formatWeekdayName: (day) => weekday.format(day) }}
          selected={selected}
          onSelect={(_range, day) => pick(day)}
          onDayMouseEnter={(day) => setHover(day)}
          onDayMouseLeave={() => setHover(undefined)}
          modifiers={{ preview }}
          modifiersClassNames={{
            preview: 'bg-primary/10 [&_button]:text-foreground',
          }}
        />
        <p
          aria-live='polite'
          data-slot='date-range-status'
          className='text-sm font-medium tabular-nums'
        >
          {status}
        </p>
      </div>
    </div>
  );
}

/** One day: typed in the viewer's order, or picked on the calendar; a pick applies at once. */
export function DayPanel({
  value,
  label,
  onChange,
}: {
  /** `yyyy-mm-dd`, or `''`. */
  readonly value: string;
  readonly label: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { locale, weekday } = useDayFormat();
  const selected = dayOf(value);
  const [month, setMonth] = useState<Date>(() => selected ?? new Date());
  return (
    <div data-slot='day-panel' className='flex flex-col gap-3 p-3'>
      <DayInput
        label={label}
        value={selected}
        onCommit={(date) => {
          if (date) setMonth(date);
          onChange(date ? dayKey(date) : '');
        }}
      />
      <Calendar
        mode='single'
        locale={locale}
        weekStartsOn={1}
        month={month}
        onMonthChange={setMonth}
        className={CALENDAR_CLASS}
        classNames={CALENDAR_PARTS}
        components={CALENDAR_COMPONENTS}
        formatters={{ formatWeekdayName: (day) => weekday.format(day) }}
        selected={selected}
        onSelect={(day) => onChange(day ? dayKey(day) : '')}
      />
    </div>
  );
}

/**
 * A range of days as a field of its own, for a page that filters by days outside the advanced filter (the permission
 * log): the same panel as the filter's, in a popover under a field that reads the range, with × to clear it. A
 * ready-made range is kept as its two days.
 */
export function DateRangeField({
  label,
  from,
  to,
  presets,
  onChange,
  className,
}: {
  /** The field's accessible name, also shown while no range is picked. */
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly presets: readonly DateRangePresetGroup[];
  /** Both ends as `yyyy-mm-dd`, or both `''` when cleared. */
  readonly onChange: (from: string, to: string) => void;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const rangeText = useRangeText();
  const [open, setOpen] = useState(false);
  const picked = Boolean(from || to);
  const text = picked ? rangeText(from || to, to || from) : '';
  const period = presets
    .flatMap((group) => group.items)
    .find((item) => item.from === from && item.to === to)?.name;
  return (
    <div data-slot='date-range-field' className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant='outline'
              aria-label={picked ? `${label}: ${text}` : label}
              // A field, not a pill: the shape of an input, so it sits in a row of filters.
              className={cn(
                'w-full justify-start gap-2 rounded-lg border-input bg-transparent px-2.5 font-normal pointer-coarse:h-11',
                picked && 'pr-9',
              )}
            />
          }
        >
          <CalendarIcon className='text-muted-foreground' />
          <span
            className={cn(
              'truncate tabular-nums',
              picked ? undefined : 'text-muted-foreground',
            )}
          >
            {picked ? text : label}
          </span>
        </PopoverTrigger>
        <PopoverContent
          align='start'
          aria-label={label}
          className='max-h-[min(40rem,var(--available-height))] w-[min(46rem,calc(100vw-1rem))] gap-0 overflow-y-auto p-0'
        >
          <DateRangePanel
            period={period}
            from={from}
            to={to}
            presets={presets}
            onPeriod={(name) => {
              const item = presets
                .flatMap((group) => group.items)
                .find((entry) => entry.name === name);
              if (item) onChange(item.from, item.to);
              setOpen(false);
            }}
            onRange={(start, end) => {
              onChange(start, end);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {picked ? (
        <Button
          variant='ghost'
          size='icon-xs'
          className='absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground pointer-coarse:size-9'
          aria-label={t('datePicker.clearLabel', { label })}
          onClick={() => onChange('', '')}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
