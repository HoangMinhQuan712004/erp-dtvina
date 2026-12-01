import { useTranslation } from '@nocobase/i18n/client';
import {
  CalendarIcon,
  HashIcon,
  ListIcon,
  SparklesIcon,
  ToggleLeftIcon,
  TypeIcon,
  UserIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import { matchesText } from '#components/data-table/condition-hooks';
import {
  categoryOf,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table/filter-model';

import type { ConditionSuggestion } from './model.js';

const TOUCH_ROW = 'pointer-coarse:min-h-12';

const ICONS = {
  text: TypeIcon,
  number: HashIcon,
  date: CalendarIcon,
  choice: ListIcon,
  boolean: ToggleLeftIcon,
} as const;

function FieldRow({
  field,
  onPick,
}: {
  readonly field: DataTableFilterField;
  readonly onPick: (name: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const category = categoryOf(field);
  // A person to pick shows the person icon, not the list's.
  const Icon = field.source && field.me ? UserIcon : ICONS[category];
  return (
    <CommandItem
      value={field.name}
      className={TOUCH_ROW}
      data-field={field.name}
      onSelect={() => onPick(field.name)}
    >
      <Icon aria-hidden className='size-4 text-muted-foreground' />
      <span className='min-w-0 flex-1 truncate'>{field.label}</span>
      <span className='text-xs text-muted-foreground'>
        {t(`listToolbar.add.kind.${category}`)}
      </span>
    </CommandItem>
  );
}

/**
 * The fields to filter by when the list names its usual ones (docs/design/accounting-ui.md, "Bấm Lọc"): the search box,
 * "Gợi ý" (one click adds the whole condition), "Hay dùng" (the fields the list marks `common`, in the order a reader
 * thinks in, each with its kind of data) and "Thêm N trường" for the rest. Typing searches every field, as the plain
 * list does. A list that marks no field `common` and gives no suggestion keeps the plain `FieldList`.
 */
export function AddConditionList({
  fields,
  mainGroup,
  suggestions,
  onPick,
  onSuggest,
}: {
  readonly fields: readonly DataTableFilterField[];
  readonly mainGroup: string;
  readonly suggestions: readonly ConditionSuggestion[];
  readonly onPick: (name: string) => void;
  readonly onSuggest: (conditions: readonly FilterCondition[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const common = useMemo(
    () =>
      fields
        .filter((field) => field.common !== undefined)
        .sort((a, b) => (a.common ?? 0) - (b.common ?? 0)),
    [fields],
  );
  const rest = useMemo(
    () => fields.filter((field) => field.common === undefined),
    [fields],
  );
  const searching = query.trim() !== '';
  const found = useMemo(
    () =>
      searching
        ? fields.filter((field) => matchesText(field.label, query))
        : [],
    [fields, query, searching],
  );
  const grouped = (list: readonly DataTableFilterField[]) => {
    const result = new Map<string, DataTableFilterField[]>();
    for (const field of list) {
      const group = field.group ?? mainGroup;
      result.set(group, [...(result.get(group) ?? []), field]);
    }
    return [...result];
  };
  return (
    <Command
      shouldFilter={false}
      label={t('dataTable.filter.pickField')}
      className='rounded-none bg-transparent p-0'
      data-slot='add-condition'
    >
      <CommandInput
        aria-label={t('listToolbar.add.search')}
        placeholder={t('listToolbar.add.search')}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList label={t('listToolbar.add.suggestions')} className='max-h-[min(22rem,50vh)] pointer-coarse:max-h-[min(30rem,60dvh)]'>
        <CommandEmpty>{t('dataTable.filter.noField')}</CommandEmpty>
        {searching ? (
          grouped(found).map(([group, items]) => (
            <CommandGroup key={group} heading={group}>
              {items.map((field) => (
                <FieldRow key={field.name} field={field} onPick={onPick} />
              ))}
            </CommandGroup>
          ))
        ) : (
          <>
            {suggestions.length ? (
              <CommandGroup heading={t('listToolbar.add.suggestions')}>
                {suggestions.map((suggestion) => (
                  <CommandItem
                    key={suggestion.key}
                    value={`suggest-${suggestion.key}`}
                    className={TOUCH_ROW}
                    data-suggestion={suggestion.key}
                    onSelect={() => onSuggest(suggestion.conditions)}
                  >
                    <SparklesIcon
                      aria-hidden
                      className='size-4 text-muted-foreground'
                    />
                    {suggestion.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {common.length ? (
              <CommandGroup heading={t('listToolbar.add.common')}>
                {common.map((field) => (
                  <FieldRow key={field.name} field={field} onPick={onPick} />
                ))}
              </CommandGroup>
            ) : null}
            {rest.length ? (
              all || !common.length ? (
                grouped(rest).map(([group, items]) => (
                  <CommandGroup
                    key={group}
                    heading={common.length ? group : undefined}
                  >
                    {items.map((field) => (
                      <FieldRow
                        key={field.name}
                        field={field}
                        onPick={onPick}
                      />
                    ))}
                  </CommandGroup>
                ))
              ) : (
                <CommandGroup>
                  <CommandItem
                    value='more-fields'
                    className={TOUCH_ROW}
                    data-slot='more-fields'
                    onSelect={() => setAll(true)}
                  >
                    {t('listToolbar.add.more', { count: rest.length })}
                  </CommandItem>
                </CommandGroup>
              )
            ) : null}
          </>
        )}
      </CommandList>
    </Command>
  );
}
