import { XIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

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

/** One choice: its stored value and the words the person reads. */
export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

/** A heading with the choices below it. */
export interface ChoiceGroup {
  readonly value: string;
  readonly label: string;
  readonly items: readonly ChoiceOption[];
}

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .toLocaleLowerCase();

/**
 * A fixed choice with many values, drawn as a search box that opens its list below the field (components.md, "Pickers
 * fit their content"): the choices grouped under headings, found by typing in any accent. The select that fits three to
 * a dozen values would cover the field and scroll thirty. Only the account form uses it so far (`searchChoices`).
 */
export function ChoiceCombobox({
  id,
  label,
  value,
  groups,
  placeholder,
  empty,
  searchLabel,
  clearLabel,
  invalid,
  describedBy,
  clearable,
  disabled,
  flat,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly groups: readonly ChoiceGroup[];
  readonly placeholder: string;
  readonly empty: (query: string) => string;
  readonly searchLabel: string;
  readonly clearLabel: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly clearable?: boolean;
  readonly disabled?: boolean;
  /** One group with no heading. */
  readonly flat?: boolean;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const [query, setQuery] = useState('');
  const selected = useMemo(
    () =>
      groups.flatMap((group) => group.items).find((o) => o.value === value) ??
      null,
    [groups, value],
  );
  return (
    <div className='flex min-w-0 items-center gap-1'>
      <Combobox
        items={groups as ChoiceGroup[]}
        value={selected}
        onValueChange={(next: ChoiceOption | null) =>
          onChange(next?.value ?? '')
        }
        itemToStringLabel={(item: ChoiceOption) => item.label}
        isItemEqualToValue={(a: ChoiceOption, b: ChoiceOption) =>
          a.value === b.value
        }
        filter={(item: ChoiceOption, text: string) =>
          plain(item.label).includes(plain(text))
        }
        onInputValueChange={(next: string, details: { reason: string }) => {
          if (
            details.reason === 'input-change' ||
            details.reason === 'input-clear'
          )
            setQuery(next);
        }}
        onOpenChange={(open: boolean) => {
          if (!open) setQuery('');
        }}
      >
        <ComboboxTrigger
          id={id}
          disabled={disabled}
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          data-slot='choice-combobox'
          render={
            <Button
              type='button'
              variant='outline'
              role='combobox'
              className='w-full min-w-0 flex-1 justify-between font-normal pointer-coarse:min-h-11'
            />
          }
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-left',
              !selected && 'text-muted-foreground',
            )}
            title={selected?.label}
          >
            {selected?.label ?? placeholder}
          </span>
        </ComboboxTrigger>
        <ComboboxContent className='w-[min(22rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-[max(var(--anchor-width),min(20rem,calc(100vw-2rem)))]'>
          <ComboboxInput
            aria-label={searchLabel}
            placeholder={searchLabel}
            showTrigger={false}
            className='pointer-coarse:h-11'
          />
          <ComboboxEmpty className='block p-0 group-data-empty/combobox-content:block'>
            <p className='px-3 py-4 text-center text-sm text-muted-foreground'>
              {empty(query.trim())}
            </p>
          </ComboboxEmpty>
          <ComboboxList className='max-h-64'>
            {(group: ChoiceGroup) => (
              <ComboboxGroup
                key={group.value}
                items={group.items as ChoiceOption[]}
              >
                {flat ? null : <ComboboxLabel>{group.label}</ComboboxLabel>}
                <ComboboxCollection>
                  {(option: ChoiceOption) => (
                    <ComboboxItem
                      key={option.value}
                      value={option}
                      title={option.label}
                      className='pointer-coarse:min-h-11'
                    >
                      <span className='min-w-0 truncate'>{option.label}</span>
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {clearable && value && !disabled ? (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='shrink-0 pointer-coarse:size-11'
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => onChange('')}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
