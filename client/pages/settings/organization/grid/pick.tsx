/** One choice out of a list typed to narrow: units and people on the Tổ chức screen. Accents do not matter. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';

import { fold } from './data.js';

export interface PickOption {
  readonly value: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
}

export function Pick({
  label,
  value,
  options,
  onPick,
  placeholder,
  disabled,
  className,
}: {
  readonly label: string;
  /** Null: nothing picked, the placeholder shows. */
  readonly value: string | null;
  readonly options: readonly PickOption[];
  readonly onPick: (value: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const current = options.find((option) => option.value === value) ?? null;
  return (
    <Combobox
      items={options}
      value={current}
      disabled={disabled}
      itemToStringLabel={(item: PickOption) => item.label}
      isItemEqualToValue={(a: PickOption, b: PickOption) => a.value === b.value}
      filter={(item: PickOption, query: string) =>
        fold(item.label).includes(fold(query.trim()))
      }
      onValueChange={(next: PickOption | null) => {
        if (next) onPick(next.value);
      }}
    >
      <ComboboxTrigger
        aria-label={label}
        render={
          <Button
            type='button'
            variant='outline'
            className={cn(
              'h-11 w-full min-w-0 justify-start gap-2 rounded-lg !border-border !bg-card px-3 font-medium !text-foreground',
              className,
            )}
          />
        }
      >
        {current?.icon}
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-left',
            !current && 'text-muted-foreground',
          )}
        >
          {current?.label ?? placeholder ?? ''}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='min-w-[max(var(--anchor-width),16rem)]'>
        <ComboboxInput
          aria-label={t('orgGrid.typeToFind')}
          placeholder={t('orgGrid.typeToFind')}
          showTrigger={false}
          className='pointer-coarse:h-11'
        />
        <ComboboxEmpty>{t('orgGrid.noMatch')}</ComboboxEmpty>
        <ComboboxList className='max-h-72'>
          {(item: PickOption) => (
            <ComboboxItem
              key={item.value}
              value={item}
              disabled={item.disabled}
              className='min-h-9 pointer-coarse:min-h-11'
            >
              {item.icon}
              <span className='min-w-0 break-words'>{item.label}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
