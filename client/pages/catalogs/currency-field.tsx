import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useCurrencies } from '../../hooks/use-currencies.js';
import { ChoiceField } from './inputs.js';

/**
 * A currency code as a choice among the currencies that are switched on (ERPNext's Link to Currency): the "from" and "to"
 * currencies of an exchange rate. The list is the code and its name ("USD, Đô la Mỹ"); a code that is no longer on stays a choice,
 * so a saved record still reads.
 */
export function CurrencyField({
  id,
  label,
  value,
  onChange,
  invalid,
  describedBy,
  disabled,
  clearable,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly clearable?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { list } = useCurrencies();
  const options = list
    .filter((item) => item.enabled || item.code === value)
    .map((item) => ({
      value: item.code,
      label: t('accounting.currencyField.option', {
        code: item.code,
        title: item.title,
      }),
    }));
  if (value && !options.some((option) => option.value === value))
    options.push({ value, label: value });
  return (
    <ChoiceField
      search
      id={id}
      label={label}
      value={value}
      options={options}
      invalid={invalid}
      describedBy={describedBy}
      disabled={disabled}
      clearable={clearable}
      onChange={onChange}
    />
  );
}
