import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '#components/ui/button';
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
import { foldSearchText } from '#lib/search-text';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from '#lib/utils';

export interface Choice {
  readonly value: string;
  readonly label: string;
  /** Options with the same group sit under one heading, in the order they come (a list of one hundred fields). */
  readonly group?: string;
  /** A small icon before the label in the list and in the trigger (docs/design/lam-lai-5-module.md, principle 8). */
  readonly icon?: ReactNode;
}

const labelOf = (option: Choice): ReactNode =>
  option.icon ? (
    <span className='flex min-w-0 items-center gap-2'>
      {option.icon}
      <span className='min-w-0 truncate'>{option.label}</span>
    </span>
  ) : (
    option.label
  );

/**
 * A select over a short list of labelled choices: the trigger reads the chosen label (the list is passed as `items`),
 * 44px tall on touch screens. Used by the approval screens for modes, targets, fields and the like.
 */
export function ChoiceSelect({
  value,
  onChange,
  options,
  id,
  ariaLabel,
  placeholder,
  invalid,
  disabled,
  className,
  path,
  searchable,
  searchLabel,
  onOpenChange,
}: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly Choice[];
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly placeholder?: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  /** The flow editor's field path, so a server refusal can focus this control. */
  readonly path?: string;
  /** A search box above the list (a hundred fields); groups stay in their order, "Hay dùng" first. */
  readonly searchable?: boolean;
  /** What the search box says when the list is not of fields. */
  readonly searchLabel?: string;
  /** Told when the list opens or closes, so a caller can hold its error back while the person is choosing. */
  readonly onOpenChange?: (open: boolean) => void;
}): ReactElement {
  // An error never shows while the list is open: it comes after the person leaves the field or presses Save.
  const [open, setOpen] = useState(false);
  if (searchable)
    return (
      <SearchableChoice
        value={value}
        onChange={onChange}
        options={options}
        id={id}
        ariaLabel={ariaLabel}
        placeholder={placeholder}
        invalid={invalid}
        disabled={disabled}
        className={className}
        path={path}
        searchLabel={searchLabel}
      />
    );
  return (
    <Select
      items={options.map((option) => ({
        value: option.value,
        label: labelOf(option),
      }))}
      value={value}
      disabled={disabled}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
      onValueChange={(next) => {
        if (next !== null && next !== undefined) onChange(String(next));
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={(invalid && !open) || undefined}
        data-flow-path={path}
        className={cn('w-full min-w-0 pointer-coarse:min-h-11', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.some((option) => option.group)
          ? [...new Set(options.map((option) => option.group ?? ''))].map(
              (group) => (
                <SelectGroup key={group}>
                  {group ? <SelectLabel>{group}</SelectLabel> : null}
                  {options
                    .filter((option) => (option.group ?? '') === group)
                    .map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {labelOf(option)}
                      </SelectItem>
                    ))}
                </SelectGroup>
              ),
            )
          : options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {labelOf(option)}
              </SelectItem>
            ))}
      </SelectContent>
    </Select>
  );
}

function SearchableChoice({
  value,
  onChange,
  options,
  id,
  ariaLabel,
  placeholder,
  invalid,
  disabled,
  className,
  path,
  searchLabel,
}: Omit<Parameters<typeof ChoiceSelect>[0], 'searchable'>): ReactElement {
  const { t } = useTranslation();
  const groups = [...new Set(options.map((option) => option.group ?? ''))].map(
    (group) => ({
      value: group,
      items: options.filter((option) => (option.group ?? '') === group),
    }),
  );
  const current = options.find((option) => option.value === value) ?? null;
  return (
    <Combobox
      items={groups}
      value={current}
      disabled={disabled}
      isItemEqualToValue={(a: Choice, b: Choice) => a.value === b.value}
      itemToStringLabel={(item: Choice) => item.label}
      // The default filter ignores accents but not the "đ"; this one folds both sides the same way as the other lists.
      filter={(item: Choice, query: string) =>
        foldSearchText(item.label).includes(foldSearchText(query.trim()))
      }
      onValueChange={(next: Choice | null) => {
        if (next) onChange(next.value);
      }}
    >
      <ComboboxTrigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-flow-path={path}
        render={
          <Button
            type='button'
            variant='outline'
            className={cn(
              'h-auto data-[size=default]:h-auto min-h-8 w-full min-w-0 justify-between py-1 font-normal whitespace-normal pointer-coarse:min-h-11',
              className,
            )}
          />
        }
      >
        <span className='min-w-0 flex-1 text-left break-words'>
          {current?.label ?? placeholder ?? ''}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='w-[min(22rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-[max(var(--anchor-width),min(18rem,calc(100vw-2rem)))]'>
        <ComboboxInput
          aria-label={searchLabel ?? t('chungTu.process.step.searchField')}
          placeholder={searchLabel ?? t('chungTu.process.step.searchField')}
          showTrigger={false}
          className='pointer-coarse:h-11'
        />
        <ComboboxEmpty>{t('chungTu.process.step.noField')}</ComboboxEmpty>
        <ComboboxList className='max-h-72'>
          {(group: { value: string; items: Choice[] }) => (
            <ComboboxGroup key={group.value} items={group.items}>
              {group.value ? (
                <ComboboxLabel>{group.value}</ComboboxLabel>
              ) : null}
              <ComboboxCollection>
                {(item: Choice) => (
                  <ComboboxItem
                    key={item.value}
                    value={item}
                    className='pointer-coarse:min-h-11'
                  >
                    <span className='min-w-0 break-words'>{item.label}</span>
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
