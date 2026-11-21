import { useTranslation } from '@nocobase/i18n/client';
import { CircleDashedIcon, XIcon } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { DatePicker } from '#components/date-picker';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from 'cn';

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
import { PERIOD_GROUPS, type PeriodGroup } from './date-periods.js';
import {
  categoryOf,
  isComplete,
  MAX_CHOICES,
  ME,
  operatorsOf,
  type DataTableFilterField,
  type FilterOp,
  type FilterOption,
} from './filter-model.js';

/**
 * Picks one or more values of a status, person or unit field: fixed options are filtered as typed, searched ones are
 * asked of the source 300ms after typing pauses. "Me" leads a person field; a unit field ends with "include sub-units",
 * on by default.
 */
export function ChoicePicker({
  field,
  label,
  value,
  onChange,
  descendants = true,
  onDescendantsChange,
  placeholder,
  className,
}: {
  readonly field: DataTableFilterField;
  /** The picker's accessible name. */
  readonly label: string;
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly descendants?: boolean;
  readonly onDescendantsChange?: (descendants: boolean) => void;
  /** Shown while nothing is picked; "Pick" when omitted. */
  readonly placeholder?: string;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const labelOf = useChoiceLabel(field);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{
    query: string;
    options: readonly FilterOption[];
  }>();
  const [failed, setFailed] = useState(false);
  const source = field.source;

  useEffect(() => {
    if (!open || !source) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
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
    }, TYPING_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, source]);

  const choices = source
    ? (found?.options ?? []).map((option) => option.value)
    : (field.options ?? [])
        .filter((option) => matchesText(option.label, query))
        .map((option) => option.value);
  const showMe =
    field.me && (!query.trim() || matchesText(t('dataTable.filter.me'), query));
  const items = [
    ...new Set([...(showMe ? [ME] : []), ...choices, ...value]),
  ].filter(
    // Picked values stay listed so they can be unticked, but only when they match what is typed.
    (item) =>
      !value.includes(item) ||
      item === ME ||
      choices.includes(item) ||
      matchesText(labelOf(item), query),
  );
  const searchable = Boolean(source) || (field.options?.length ?? 0) > 7;
  const loading = Boolean(source) && open && found?.query !== query && !failed;
  const summary = value.map(labelOf).join(', ');
  const option = (item: string): FilterOption => ({
    value: item,
    label: labelOf(item),
  });

  return (
    <Combobox
      items={items}
      filter={null}
      multiple
      itemToStringLabel={labelOf}
      value={[...value]}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
      onInputValueChange={(next) => setQuery(next)}
      onValueChange={(next: string[]) =>
        onChange(
          // A field taking fewer values keeps the latest pick, so with one a new pick replaces the old.
          field.maxChoices && next.length > field.maxChoices
            ? next.slice(-field.maxChoices)
            : next.slice(0, MAX_CHOICES),
        )
      }
    >
      <ComboboxTrigger
        aria-label={summary ? `${label}: ${summary}` : label}
        render={
          <Button
            variant='outline'
            className={cn(
              'h-8 w-full min-w-0 justify-between gap-1.5 rounded-lg border-input bg-transparent px-2.5 font-normal',
              className,
            )}
          />
        }
      >
        <span
          className={cn(
            'min-w-0 truncate',
            summary ? undefined : 'text-muted-foreground',
          )}
          title={summary || undefined}
        >
          {summary || placeholder || t('dataTable.filter.pick')}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='min-w-56'>
        {searchable ? (
          <ComboboxInput
            aria-label={t('dataTable.filter.searchChoices', { label })}
            placeholder={t('dataTable.filter.searchChoices', { label })}
            showTrigger={false}
          />
        ) : null}
        <ComboboxEmpty>
          {failed
            ? t('dataTable.filter.failed')
            : loading
              ? t('dataTable.filter.loading')
              : t('dataTable.filter.noChoice')}
        </ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item !== ME && field.renderOption ? (
                field.renderOption(option(item))
              ) : (
                <span className='truncate'>{labelOf(item)}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
        {field.hierarchy && onDescendantsChange ? (
          // Part of the picker, so the choice reads with the units it applies to (table.md, item 4).
          <label className='flex cursor-pointer items-center gap-2 border-t px-3 py-2 text-sm'>
            <Checkbox
              checked={descendants}
              onCheckedChange={(checked) => onDescendantsChange(checked)}
            />
            {t('dataTable.filter.descendants')}
          </label>
        ) : null}
      </ComboboxContent>
    </Combobox>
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
}: {
  readonly value: string;
  readonly onCommit: (value: string) => void;
  /** 0 applies every keystroke, as in the phone sheet, where nothing is sent before "Apply". */
  readonly delay: number;
  readonly label: string;
  readonly placeholder?: string;
  readonly numeric?: boolean;
  readonly className?: string;
}): ReactElement {
  const typing = useDelayedText(value, onCommit, delay);
  return (
    <Input
      className={cn('h-8', className)}
      aria-label={label}
      placeholder={placeholder}
      inputMode={numeric ? 'decimal' : undefined}
      {...typing.inputProps}
    />
  );
}

/** The ready-made ranges, grouped as past, current and coming (table.md, item 4). */
export function PeriodSelect({
  value,
  onChange,
  label,
  className,
  groups = Object.keys(PERIOD_GROUPS) as PeriodGroup[],
}: {
  readonly value: string | undefined;
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly className?: string;
  /** The groups offered, all by default (`DataTableFilterField.periodGroups`). */
  readonly groups?: readonly PeriodGroup[];
}): ReactElement {
  const { t } = useTranslation();
  const items = groups.flatMap((group) =>
    PERIOD_GROUPS[group].map((period) => ({
      value: period,
      label: t(`dataTable.periods.${period}`),
    })),
  );
  return (
    <Select
      items={items}
      value={value ?? null}
      onValueChange={(next) => {
        if (typeof next === 'string') onChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className={cn('w-full', className)}>
        <SelectValue placeholder={t('dataTable.filter.pickPeriod')} />
      </SelectTrigger>
      <SelectContent>
        {groups.map((group) => (
          <SelectGroup key={group}>
            <SelectLabel>{t(`dataTable.periodGroups.${group}`)}</SelectLabel>
            {PERIOD_GROUPS[group].map((period) => (
              <SelectItem key={period} value={period}>
                {t(`dataTable.periods.${period}`)}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Yes or no, for a boolean field. */
function BooleanSelect({
  value,
  onChange,
  label,
}: {
  readonly value: boolean | undefined;
  readonly onChange: (value: boolean) => void;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const items = [
    { value: 'true', label: t('dataTable.filter.yes') },
    { value: 'false', label: t('dataTable.filter.no') },
  ];
  return (
    <Select
      items={items}
      value={value === undefined ? null : String(value)}
      onValueChange={(next) => onChange(next === 'true')}
    >
      <SelectTrigger aria-label={label} className='w-full'>
        <SelectValue placeholder={t('dataTable.filter.pick')} />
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

/** The value part of a row, shaped by the field and the operator. */
export function ConditionValue({
  field,
  row,
  onChange,
  delay,
}: {
  readonly field: DataTableFilterField;
  readonly row: ConditionRowState;
  readonly onChange: (patch: Partial<ConditionRowState>) => void;
  readonly delay: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const category = categoryOf(field);
  const label = t('dataTable.filter.valueOf', { label: field.label });
  const op = row.op;
  if (!op || op === 'empty' || op === 'notEmpty') return null;
  if (op === 'in' || op === 'notIn')
    return (
      <ChoicePicker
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
      <BooleanSelect
        label={label}
        value={typeof row.value === 'boolean' ? row.value : undefined}
        onChange={(value) => onChange({ value })}
      />
    );
  if (op === 'period')
    return (
      <PeriodSelect
        label={label}
        groups={field.periodGroups}
        value={typeof row.value === 'string' ? row.value : undefined}
        onChange={(value) => onChange({ value })}
      />
    );
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  if (op === 'between') {
    const [from = '', to = ''] = listOf(row.value);
    const fromLabel = t('dataTable.filter.fromOf', { label: field.label });
    const toLabel = t('dataTable.filter.toOf', { label: field.label });
    const set = (next: readonly [string, string]) =>
      onChange({ value: [...next] });
    return (
      <div className='grid min-w-0 grid-cols-2 gap-2'>
        {category === 'date' ? (
          <>
            <DatePicker
              label={fromLabel}
              value={from}
              onChange={(next) => set([next, to])}
            />
            <DatePicker
              label={toLabel}
              value={to}
              onChange={(next) => set([from, next])}
            />
          </>
        ) : (
          <>
            <DelayedInput
              numeric
              delay={delay}
              label={fromLabel}
              placeholder={t('dataTable.filter.from')}
              value={from}
              onCommit={(next) => set([next, to])}
            />
            <DelayedInput
              numeric
              delay={delay}
              label={toLabel}
              placeholder={t('dataTable.filter.to')}
              value={to}
              onCommit={(next) => set([from, next])}
            />
          </>
        )}
      </div>
    );
  }
  if (category === 'date')
    return (
      <DatePicker
        label={label}
        value={text(row.value)}
        onChange={(value) => onChange({ value })}
      />
    );
  return (
    <DelayedInput
      numeric={category === 'number'}
      delay={delay}
      label={label}
      placeholder={t('dataTable.filter.value')}
      value={text(row.value)}
      onCommit={(value) => onChange({ value })}
    />
  );
}

/** The field picker: searchable by name, without accents, with the record's fields first and then each line table's. */
export function FieldPicker({
  fields,
  mainGroup,
  value,
  onChange,
  label,
}: {
  readonly fields: readonly DataTableFilterField[];
  readonly mainGroup: string;
  readonly value: string | undefined;
  readonly onChange: (name: string) => void;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const labelOf = (name: string) =>
    fields.find((field) => field.name === name)?.label ?? name;
  const groups = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const field of fields) {
      const group = field.group ?? mainGroup;
      result.set(group, [...(result.get(group) ?? []), field.name]);
    }
    return [...result].map(([group, items]) => ({ value: group, items }));
  }, [fields, mainGroup]);
  const current = value ? labelOf(value) : undefined;
  return (
    <Combobox
      items={groups}
      value={value ?? null}
      itemToStringLabel={labelOf}
      filter={(name: string, query: string) =>
        matchesText(labelOf(name), query)
      }
      onValueChange={(next) => {
        if (typeof next === 'string') onChange(next);
      }}
    >
      <ComboboxTrigger
        aria-label={current ? `${label}: ${current}` : label}
        render={
          <Button
            variant='outline'
            className='h-8 w-full min-w-0 justify-between gap-1.5 rounded-lg border-input bg-transparent px-2.5 font-normal'
          />
        }
      >
        <span
          className={cn(
            'min-w-0 truncate',
            current ? undefined : 'text-muted-foreground',
          )}
        >
          {current ?? t('dataTable.filter.pickField')}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='min-w-60'>
        <ComboboxInput
          aria-label={t('dataTable.filter.searchFields')}
          placeholder={t('dataTable.filter.searchFields')}
          showTrigger={false}
        />
        <ComboboxEmpty>{t('dataTable.filter.noField')}</ComboboxEmpty>
        <ComboboxList>
          {(group: { value: string; items: string[] }) => (
            <ComboboxGroup key={group.value} items={group.items}>
              {groups.length > 1 ? (
                <ComboboxLabel>{group.value}</ComboboxLabel>
              ) : null}
              <ComboboxCollection>
                {(name: string) => (
                  <ComboboxItem key={name} value={name}>
                    <span className='truncate'>{labelOf(name)}</span>
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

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
  const items = operatorsOf(field).map((op) => ({
    value: op,
    label: opLabel(field, op),
  }));
  return (
    <Select
      items={items}
      value={value ?? null}
      onValueChange={(next) => {
        if (typeof next === 'string') onChange(next);
      }}
    >
      <SelectTrigger
        aria-label={t('dataTable.filter.operatorOf', { label: field.label })}
        className='w-full'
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
 * One condition: field, operator, value and a remove button. A row missing its value says it is unfinished and is not
 * applied (table.md, "Lọc nâng cao", item 2). In the popover the four parts sit on one line; in the phone sheet they
 * stack.
 */
export function ConditionRow({
  row,
  index,
  fields,
  mainGroup,
  onChange,
  onRemove,
  delay,
  layout,
}: {
  readonly row: ConditionRowState;
  readonly index: number;
  readonly fields: readonly DataTableFilterField[];
  readonly mainGroup: string;
  readonly onChange: (patch: Partial<ConditionRowState>) => void;
  readonly onRemove: () => void;
  readonly delay: number;
  readonly layout: 'line' | 'stack';
}): ReactElement {
  const { t } = useTranslation();
  const field = fields.find((entry) => entry.name === row.field);
  const complete = isComplete(row, field);
  const value: ReactNode = field ? (
    <ConditionValue field={field} row={row} onChange={onChange} delay={delay} />
  ) : null;
  return (
    <li
      aria-label={t('dataTable.filter.condition', { index: index + 1 })}
      data-slot='data-table-condition'
      data-unfinished={complete ? undefined : ''}
      className={cn(
        'grid items-start gap-2',
        layout === 'line'
          ? 'grid-cols-[11rem_9.5rem_minmax(0,1fr)_auto]'
          : 'grid-cols-[minmax(0,1fr)_auto] border-b pb-3 last:border-b-0',
      )}
    >
      <FieldPicker
        fields={fields}
        mainGroup={mainGroup}
        value={row.field}
        label={t('dataTable.filter.field')}
        onChange={(name) => {
          if (name === row.field) return;
          const next = fields.find((entry) => entry.name === name);
          onChange({
            field: name,
            op: next ? operatorsOf(next)[0] : undefined,
            value: undefined,
            descendants: next?.hierarchy ? true : undefined,
          });
        }}
      />
      {layout === 'stack' ? (
        <RemoveButton index={index} onRemove={onRemove} />
      ) : null}
      <div className={layout === 'stack' ? 'col-span-2' : undefined}>
        {field ? (
          <OperatorSelect
            field={field}
            value={row.op}
            onChange={(op) =>
              onChange({ op, value: valueForOperator(row, op) })
            }
          />
        ) : null}
      </div>
      <div
        className={cn(
          'min-w-0',
          layout === 'stack' && 'col-span-2 empty:hidden',
        )}
      >
        {value}
      </div>
      {layout === 'line' ? (
        <RemoveButton index={index} onRemove={onRemove} />
      ) : null}
      {complete ? null : (
        <p
          className={cn(
            'flex items-center gap-1.5 text-xs text-muted-foreground',
            layout === 'line' ? 'col-span-4' : 'col-span-2',
          )}
        >
          <CircleDashedIcon aria-hidden='true' className='size-3.5' />
          {t('dataTable.filter.unfinished')}
        </p>
      )}
    </li>
  );
}

function RemoveButton({
  index,
  onRemove,
}: {
  readonly index: number;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      variant='ghost'
      size='icon-sm'
      className='text-muted-foreground'
      aria-label={t('dataTable.filter.remove', { index: index + 1 })}
      onClick={onRemove}
    >
      <XIcon />
    </Button>
  );
}
