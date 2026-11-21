import { useTranslation } from '@nocobase/i18n/client';
import { CalendarRangeIcon, XIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import type { DateRange } from 'react-day-picker';
import { enUS, vi, zhCN } from 'react-day-picker/locale';

import { Button } from '#components/ui/button';
import { Calendar } from '#components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from 'cn';

import { useRangeSummary } from './condition-hooks.js';
import {
  formatDay,
  parseDay,
  PERIOD_GROUPS,
  type PeriodGroup,
} from './date-periods.js';
import type { FilterCondition } from './filter-model.js';

const LOCALES = { vi, zh: zhCN, en: enUS } as const;

/**
 * A date quick filter (table.md, "Lọc nâng cao", item 4): the ready-made ranges on the left, past, current and
 * coming, and a calendar for any other range on the right. A ready-made range applies on click and keeps its name, so
 * the link stays relative to today; a picked range applies with "Apply".
 */
export function DateRangeFilter({
  label,
  condition,
  onChange,
  className,
  groups = Object.keys(PERIOD_GROUPS) as PeriodGroup[],
}: {
  readonly label: string;
  /** The groups of ready-made ranges offered, all by default (`DataTableFilterField.periodGroups`). */
  readonly groups?: readonly PeriodGroup[];
  /** The field's current condition when it is a range, `period` or `between`. */
  readonly condition: Pick<FilterCondition, 'op' | 'value'> | undefined;
  readonly onChange: (
    condition: Pick<FilterCondition, 'op' | 'value'> | undefined,
  ) => void;
  readonly className?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const summary = useRangeSummary()(condition);
  const picked =
    condition?.op === 'between' && Array.isArray(condition.value)
      ? {
          from: parseDay(condition.value[0]),
          to: parseDay(condition.value[1]),
        }
      : undefined;
  const [draft, setDraft] = useState<DateRange | undefined>(picked);
  const locale = LOCALES[i18n.language.split('-')[0] as keyof typeof LOCALES];
  const weekday = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }),
    [i18n.language],
  );
  return (
    <div data-slot='date-range-filter' className={cn('relative', className)}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setDraft(picked);
          setOpen(next);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant='outline'
              aria-label={summary ? `${label}: ${summary}` : label}
              className={cn(
                'h-8 w-full justify-start gap-2 rounded-lg border-input bg-transparent px-2.5 font-normal',
                summary && 'pr-8',
              )}
            />
          }
        >
          <CalendarRangeIcon className='text-muted-foreground' />
          <span
            className={cn(
              'truncate',
              summary ? undefined : 'text-muted-foreground',
            )}
          >
            {summary ?? label}
          </span>
        </PopoverTrigger>
        <PopoverContent
          align='start'
          aria-label={label}
          className='w-auto flex-row gap-0 p-0'
        >
          <nav
            aria-label={t('dataTable.filter.presets')}
            className='flex max-h-96 w-40 flex-col gap-2 overflow-y-auto border-r p-2'
          >
            {groups.map((group) => (
              <div key={group} className='flex flex-col'>
                <span className='px-2 py-1 text-xs text-muted-foreground'>
                  {t(`dataTable.periodGroups.${group}`)}
                </span>
                {PERIOD_GROUPS[group].map((period) => {
                  const active =
                    condition?.op === 'period' && condition.value === period;
                  return (
                    <Button
                      key={period}
                      variant='ghost'
                      size='sm'
                      aria-pressed={active}
                      className={cn(
                        'justify-start font-normal',
                        active && 'bg-muted font-medium',
                      )}
                      onClick={() => {
                        onChange({ op: 'period', value: period });
                        setOpen(false);
                      }}
                    >
                      {t(`dataTable.periods.${period}`)}
                    </Button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className='flex flex-col'>
            <Calendar
              mode='range'
              locale={locale}
              formatters={{ formatWeekdayName: (day) => weekday.format(day) }}
              selected={draft}
              defaultMonth={draft?.from}
              onSelect={setDraft}
            />
            <div className='flex justify-end gap-2 border-t p-2'>
              <Button
                size='sm'
                disabled={!draft?.from}
                onClick={() => {
                  if (!draft?.from) return;
                  const from = formatDay(draft.from);
                  const to = formatDay(draft.to ?? draft.from);
                  onChange({ op: 'between', value: [from, to] });
                  setOpen(false);
                }}
              >
                {t('dataTable.filter.apply')}
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {summary ? (
        <Button
          variant='ghost'
          size='icon-xs'
          className='absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground'
          aria-label={t('datePicker.clearLabel', { label })}
          onClick={() => onChange(undefined)}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
