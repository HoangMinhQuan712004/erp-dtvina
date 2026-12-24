import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeftIcon } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DateRangePanel, DayPanel } from '#components/date-range-panel';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from 'cn';

import { SELECT_UP_TO } from '#lib/choice-limit';
import { pickableOperators, usePeriodPresets } from './condition-summary.js';
import {
  listOf,
  matchesText,
  rememberChoices,
  TYPING_DELAY_MS,
  useChoiceLabel,
  useDelayedText,
  useOperatorLabel,
  valueForOperator,
  type ConditionRowState,
} from './condition-hooks.js';
import { periodRange, type PeriodName } from './date-periods.js';
import {
  categoryOf,
  MAX_CHOICES,
  ME,
  type DataTableFilterField,
  type FilterOp,
  type FilterOption,
} from './filter-model.js';

/*
 * The advanced filter's editors (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22): each condition is a chip on
 * the toolbar, and its editor opens in a popover anchored to the chip — the field's name, its comparison when there is
 * more than one, then the value laid out in the popover itself (a list to tick, a box to type in, the calendar), never
 * in a second popover over the first.
 */

/** Rows under a finger are 44px (owner rule 2026-11-21). */
const TOUCH_ROW = 'min-h-8 pointer-coarse:min-h-11';

function OperatorSelect({
  field,
  value,
  onChange,
}: {
  readonly field: DataTableFilterField;
  readonly value: FilterOp | undefined;
  readonly onChange: (op: FilterOp) => void;
}): ReactElement {
  const { t } = useTranslation();
  const opLabel = useOperatorLabel();
  const items = pickableOperators(field).map((op) => ({
    value: op,
    label: opLabel(field, op),
  }));
  const shown =
    value === 'between' && !items.some((item) => item.value === 'between')
      ? 'period'
      : value;
  return items.length > SELECT_UP_TO ? (
    <ChoiceCombobox
      label={t('dataTable.filter.operatorOf', { label: field.label })}
      value={shown}
      options={items}
      size='sm'
      onChange={(next) => {
        if (next && next !== shown) onChange(next as FilterOp);
      }}
      className='w-auto max-w-full pointer-coarse:h-11'
    />
  ) : (
    <Select
      items={items}
      value={shown ?? null}
      onValueChange={(next) => {
        if (typeof next === 'string' && next !== shown) onChange(next);
      }}
    >
      <SelectTrigger
        size='sm'
        aria-label={t('dataTable.filter.operatorOf', { label: field.label })}
        className='w-auto max-w-full min-w-0 pointer-coarse:h-11'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Ticks one or more values of a status, person or unit field, in the editor itself: fixed options are filtered as
 * typed, searched ones are asked of the source once typing pauses. "Me" leads a person field; a unit field ends with
 * "include sub-units", on by default. A field taking one value replaces the pick.
 */
function ChoiceList({
  field,
  label,
  value,
  onChange,
  descendants,
  onDescendantsChange,
}: {
  readonly field: DataTableFilterField;
  readonly label: string;
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly descendants: boolean;
  readonly onDescendantsChange: (descendants: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const labelOf = useChoiceLabel(field);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{
    query: string;
    options: readonly FilterOption[];
  }>();
  const [failed, setFailed] = useState(false);
  const source = field.source;
  const searched = found !== undefined;
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        source.search(query.trim(), controller.signal).then(
          (options) => {
            if (controller.signal.aborted) return;
            rememberChoices(source, options);
            setFailed(false);
            setFound({ query, options });
          },
          () => {
            if (!controller.signal.aborted) setFailed(true);
          },
        );
      },
      searched ? TYPING_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, source, searched]);
  const choices = source
    ? (found?.options ?? []).map((option) => option.value)
    : (field.options ?? [])
        .filter((option) => matchesText(option.label, query))
        .map((option) => option.value);
  const showMe =
    field.me && (!query.trim() || matchesText(t('dataTable.filter.me'), query));
  // The values ticked when the editor opened lead the list, so what is picked is in view and can be unticked. The order
  // then holds while the editor is open: a tick never moves the row under the pointer. A value ticked meanwhile that
  // the current choices lack (found by an earlier search) follows them.
  const [lead] = useState(() => value);
  const shown = (item: string) =>
    !query.trim() || matchesText(labelOf(item), query);
  const items = [
    ...new Set([
      ...(showMe ? [ME] : []),
      ...lead.filter(shown),
      ...choices,
      ...value.filter(shown),
    ]),
  ];
  const searchable = Boolean(source) || (field.options?.length ?? 0) > 7;
  const loading = Boolean(source) && found?.query !== query && !failed;
  const one = field.maxChoices === 1;
  const toggle = (item: string) => {
    if (value.includes(item)) {
      onChange(value.filter((entry) => entry !== item));
      return;
    }
    const next = [...value, item];
    onChange(
      field.maxChoices && next.length > field.maxChoices
        ? next.slice(-field.maxChoices)
        : next.slice(0, MAX_CHOICES),
    );
  };
  return (
    <Command
      shouldFilter={false}
      label={label}
      className='rounded-none bg-transparent p-0'
    >
      {searchable ? (
        <CommandInput
          aria-label={t('dataTable.filter.searchChoices', { label })}
          placeholder={t('dataTable.filter.searchChoices', { label })}
          value={query}
          onValueChange={setQuery}
        />
      ) : null}
      <CommandList
        label={t('listToolbar.add.suggestions')}
        className='max-h-[min(18rem,40vh)] p-1'
      >
        <CommandEmpty>
          {failed
            ? t('dataTable.filter.failed')
            : loading
              ? t('dataTable.filter.loading')
              : t('dataTable.filter.noChoice')}
        </CommandEmpty>
        {items.map((item) => {
          const checked = value.includes(item);
          return (
            <CommandItem
              key={item}
              value={item}
              aria-selected={checked}
              data-checked={one ? checked : undefined}
              className={TOUCH_ROW}
              onSelect={() => toggle(item)}
            >
              {one ? null : (
                <Checkbox
                  checked={checked}
                  tabIndex={-1}
                  aria-hidden='true'
                  className='pointer-events-none'
                />
              )}
              {item !== ME && field.renderOption ? (
                field.renderOption({ value: item, label: labelOf(item) })
              ) : (
                <span className='min-w-0 break-words'>{labelOf(item)}</span>
              )}
            </CommandItem>
          );
        })}
      </CommandList>
      {field.hierarchy ? (
        <label
          className={cn(
            'flex cursor-pointer items-center gap-2 border-t px-3 text-sm',
            TOUCH_ROW,
          )}
        >
          <Checkbox
            checked={descendants}
            onCheckedChange={(checked) => onDescendantsChange(checked)}
          />
          {t('dataTable.filter.descendants')}
        </label>
      ) : null}
    </Command>
  );
}

/** A text or number box that applies what is typed once typing pauses, and at once on Enter or when it loses focus. */
export function DelayedInput({
  value,
  onCommit,
  delay,
  label,
  placeholder,
  numeric = false,
  className,
  autoFocus,
}: {
  readonly value: string;
  readonly onCommit: (value: string) => void;
  readonly delay: number;
  readonly label: string;
  readonly placeholder?: string;
  readonly numeric?: boolean;
  readonly className?: string;
  readonly autoFocus?: boolean;
}): ReactElement {
  const typing = useDelayedText(value, onCommit, delay);
  return (
    <Input
      className={cn('h-9 pointer-coarse:h-11', className)}
      aria-label={label}
      placeholder={placeholder}
      inputMode={numeric ? 'decimal' : undefined}
      // The editor opens for this one box: typing starts at once.
      autoFocus={autoFocus}
      {...typing.inputProps}
    />
  );
}

/** The value part of a condition's editor, shaped by the field and the comparison. */
function ValueEditor({
  field,
  row,
  onChange,
}: {
  readonly field: DataTableFilterField;
  readonly row: ConditionRowState;
  readonly onChange: (patch: Partial<ConditionRowState>) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const category = categoryOf(field);
  const presets = usePeriodPresets(field);
  const label = t('dataTable.filter.valueOf', { label: field.label });
  const op = row.op;
  if (!op) return null;
  if (op === 'empty' || op === 'notEmpty')
    return (
      <p className='px-3 py-3 text-sm text-muted-foreground'>
        {t('dataTable.filter.noValueNeeded')}
      </p>
    );
  if (op === 'in' || op === 'notIn')
    return (
      <ChoiceList
        field={field}
        label={label}
        value={listOf(row.value)}
        onChange={(value) => onChange({ value })}
        descendants={row.descendants !== false}
        onDescendantsChange={(descendants) => onChange({ descendants })}
      />
    );
  if (category === 'boolean')
    return (
      <div
        role='group'
        aria-label={label}
        className='grid grid-cols-2 gap-2 p-3'
      >
        {[true, false].map((answer) => (
          <Button
            key={String(answer)}
            variant={row.value === answer ? 'default' : 'outline'}
            aria-pressed={row.value === answer}
            className='pointer-coarse:h-11'
            onClick={() => onChange({ value: answer })}
          >
            {answer ? t('dataTable.filter.yes') : t('dataTable.filter.no')}
          </Button>
        ))}
      </div>
    );
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  if (category === 'date') {
    if (op === 'period' || op === 'between') {
      const named =
        op === 'period' &&
        presets.some((group) =>
          group.items.some((item) => item.name === row.value),
        )
          ? periodRange(row.value as PeriodName)
          : undefined;
      const [from = '', to = ''] =
        op === 'between'
          ? listOf(row.value)
          : named
            ? [named.from, named.to]
            : [];
      return (
        <DateRangePanel
          period={op === 'period' ? text(row.value) : undefined}
          from={from}
          to={to}
          presets={presets}
          onPeriod={(name) => onChange({ op: 'period', value: name })}
          onRange={(start, end) =>
            onChange({ op: 'between', value: [start, end] })
          }
        />
      );
    }
    return (
      <DayPanel
        label={label}
        value={text(row.value)}
        onChange={(value) => onChange({ value: value || undefined })}
      />
    );
  }
  if (op === 'between') {
    const [from = '', to = ''] = listOf(row.value);
    const set = (next: readonly [string, string]) =>
      onChange({ value: [...next] });
    return (
      <div className='grid grid-cols-2 gap-2 p-3'>
        <DelayedInput
          numeric
          autoFocus
          delay={TYPING_DELAY_MS}
          label={t('dataTable.filter.fromOf', { label: field.label })}
          placeholder={t('dataTable.filter.from')}
          value={from}
          onCommit={(next) => set([next, to])}
        />
        <DelayedInput
          numeric
          delay={TYPING_DELAY_MS}
          label={t('dataTable.filter.toOf', { label: field.label })}
          placeholder={t('dataTable.filter.to')}
          value={to}
          onCommit={(next) => set([from, next])}
        />
      </div>
    );
  }
  return (
    <div className='p-3'>
      <DelayedInput
        autoFocus
        numeric={category === 'number'}
        delay={TYPING_DELAY_MS}
        label={label}
        placeholder={t('dataTable.filter.value')}
        value={text(row.value)}
        onCommit={(value) => onChange({ value })}
      />
    </div>
  );
}

/**
 * One condition's editor: a header with the field's name (and, while adding, a way back to the fields) and its
 * comparison, then the value, then "Remove condition" and "Done". Every change applies as it is made; "Done" closes.
 */
export function ConditionEditor({
  field,
  row,
  onChange,
  onRemove,
  onDone,
  onBack,
}: {
  readonly field: DataTableFilterField;
  readonly row: ConditionRowState;
  readonly onChange: (patch: Partial<ConditionRowState>) => void;
  readonly onRemove: () => void;
  readonly onDone: () => void;
  /** While adding: back to the list of fields, dropping this condition. */
  readonly onBack?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const ops = pickableOperators(field);
  return (
    <section
      data-slot='data-table-condition-editor'
      aria-label={t('dataTable.filter.editing', { label: field.label })}
      className='flex min-h-0 flex-col'
    >
      <header className='flex flex-wrap items-center gap-2 border-b px-3 py-2'>
        {onBack ? (
          <Button
            variant='ghost'
            size='icon-sm'
            className='-ml-1 pointer-coarse:size-11'
            aria-label={t('dataTable.filter.backToFields')}
            onClick={onBack}
          >
            <ChevronLeftIcon />
          </Button>
        ) : null}
        <h3 className='text-sm font-semibold'>{field.label}</h3>
        {ops.length > 1 ? (
          <OperatorSelect
            field={field}
            value={row.op}
            onChange={(op) =>
              onChange({ op, value: valueForOperator(row, op) })
            }
          />
        ) : null}
      </header>
      <div className='min-h-0 overflow-y-auto'>
        <ValueEditor field={field} row={row} onChange={onChange} />
      </div>
      <footer className='flex items-center justify-between gap-2 border-t px-3 py-2'>
        <Button
          variant='ghost'
          size='sm'
          className='-ml-2 text-muted-foreground pointer-coarse:h-11'
          onClick={onRemove}
        >
          {t('dataTable.filter.removeCondition')}
        </Button>
        <Button size='sm' className='pointer-coarse:h-11' onClick={onDone}>
          {t('dataTable.filter.done')}
        </Button>
      </footer>
    </section>
  );
}

/**
 * The list of fields to filter by, searchable without accents, with the record's fields first and then each line
 * table's under its title. Picking one moves on to its editor.
 */
export function FieldList({
  fields,
  mainGroup,
  onPick,
}: {
  readonly fields: readonly DataTableFilterField[];
  readonly mainGroup: string;
  readonly onPick: (name: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const result = new Map<string, DataTableFilterField[]>();
    for (const field of fields) {
      if (!matchesText(field.label, query)) continue;
      const group = field.group ?? mainGroup;
      result.set(group, [...(result.get(group) ?? []), field]);
    }
    return [...result];
  }, [fields, mainGroup, query]);
  const grouped =
    new Set(fields.map((field) => field.group ?? mainGroup)).size > 1;
  return (
    <Command
      shouldFilter={false}
      label={t('dataTable.filter.pickField')}
      className='rounded-none bg-transparent p-0'
    >
      <CommandInput
        aria-label={t('dataTable.filter.searchFields')}
        placeholder={t('dataTable.filter.searchFields')}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList
        label={t('listToolbar.add.suggestions')}
        className='max-h-[min(22rem,50vh)]'
      >
        <CommandEmpty>{t('dataTable.filter.noField')}</CommandEmpty>
        {groups.map(([group, items]) => (
          <CommandGroup key={group} heading={grouped ? group : undefined}>
            {items.map((field) => (
              <CommandItem
                key={field.name}
                value={field.name}
                className={TOUCH_ROW}
                onSelect={() => onPick(field.name)}
              >
                {field.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}
