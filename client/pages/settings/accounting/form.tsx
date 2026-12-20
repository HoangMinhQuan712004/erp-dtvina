import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { cn } from 'cn';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useRoleNames, useTitle } from '../permissions/data.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { filterQuery } from './use-has-choices.js';
import { BookOpenText, CalendarClock, Landmark } from 'lucide-react';

const NONE = '__none__';

export function TextInput({
  id,
  value,
  onChange,
  disabled,
  inputMode,
  invalid,
  describedBy,
  className,
  placeholder,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly inputMode?: 'numeric' | 'decimal';
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly className?: string;
  readonly placeholder?: string;
}): ReactElement {
  return (
    <Input
      id={id}
      value={value}
      disabled={disabled}
      {...(placeholder ? { placeholder } : {})}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={cn('pointer-coarse:h-11', className)}
      {...(inputMode ? { inputMode } : {})}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** An amount in the company currency (the credit limit), typed with the thousands grouped. */
export function MoneyField({
  id,
  value,
  onChange,
  disabled,
  label,
  invalid = false,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly label: string;
  readonly invalid?: boolean;
}): ReactElement {
  return (
    <MoneyInput
      id={id}
      label={label}
      value={value}
      invalid={invalid}
      readOnly={disabled === true}
      onChange={onChange}
    />
  );
}

export function DateField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <DatePicker
      id={id}
      label={label}
      value={value}
      disabled={disabled === true}
      onChange={onChange}
    />
  );
}

/** The filters of an account picker (company.js `setup_queries`); the values are stored keys such as `receivable`, `expense`. */
export interface AccountFilter {
  readonly accountType?: readonly string[];
  readonly rootType?: readonly string[];
}

/** A record of the chart of accounts or the cost centres, by `GET /api/accounting/options/:kind`. */
export function AccountPicker({
  id,
  kind,
  label,
  value,
  onChange,
  disabled,
  filter,
  invalid,
  describedBy,
  filterNote,
  footerNote,
}: {
  readonly id: string;
  readonly kind: 'account' | 'costCenter' | 'paymentTermsTemplate';
  readonly label: string;
  readonly value: string | null;
  readonly onChange: (value: string | null, option?: CatalogOption) => void;
  readonly disabled?: boolean;
  /** company.js `setup_queries`: the use and root an account must have, as the stored keys. */
  readonly filter?: AccountFilter;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  /** The first line of the list: what it is filtered by ("Doanh thu, chỉ tài khoản chi tiết"). */
  readonly filterNote?: string;
  /** The foot of the list, after the count ("Tài khoản nhóm không chọn được."). */
  readonly footerNote?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <CatalogPicker
      id={id}
      label={label}
      noun={t(`accounting.pickers.${kind}`)}
      source={`accounting/options/${kind}`}
      {...(filter ? { query: filterQuery(filter) } : {})}
      invalid={invalid === true}
      {...(describedBy ? { describedBy } : {})}
      {...(filterNote ? { filterNote } : {})}
      {...(footerNote ? { footerNote } : {})}
      value={value}
      icon={
        kind === 'account'
          ? BookOpenText
          : kind === 'costCenter'
            ? Landmark
            : CalendarClock
      }
      tone='green'
      clearable
      disabled={disabled === true}
      onChange={(next, option) => onChange(next, option)}
    />
  );
}

/** The list opens below its box, as wide as its longest label up to a limit (components.md, U2 rule 1). */
const LIST_CLASS =
  'w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]';

/**
 * A role by its title when the roles can be listed; its key as text when they cannot. Empty reads "Chọn…"; the first
 * item clears it.
 */
export function RoleField({
  id,
  value,
  onChange,
  disabled,
  label,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly label?: string;
}): ReactElement {
  const { t } = useTranslation();
  const roles = useRoleNames();
  const title = useTitle();
  const list = roles.data?.data;
  if (!list)
    return (
      <TextInput
        id={id}
        value={value}
        {...(disabled ? { disabled } : {})}
        onChange={onChange}
      />
    );
  const items = [
    { value: NONE, label: t('accounting.common.none') },
    ...list.map((role) => ({
      value: role.key,
      label: title(role.title, role.key),
    })),
  ];
  return (
    <Select
      value={value || null}
      items={items}
      disabled={disabled === true}
      onValueChange={(next) =>
        onChange(!next || next === NONE ? '' : String(next))
      }
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className='h-auto data-[size=default]:h-auto min-h-8 w-full py-1.5 whitespace-normal *:data-[slot=select-value]:line-clamp-none pointer-coarse:min-h-11'
      >
        <SelectValue placeholder={t('accounting.common.choose')} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className={LIST_CLASS}>
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            className='pointer-coarse:min-h-11'
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ChoiceField({
  id,
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  readonly id: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly label?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Select
      value={value || null}
      items={options}
      disabled={disabled === true}
      onValueChange={(next) => onChange(String(next ?? ''))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className='h-auto data-[size=default]:h-auto min-h-8 w-full py-1.5 whitespace-normal *:data-[slot=select-value]:line-clamp-none pointer-coarse:min-h-11'
      >
        <SelectValue placeholder={t('accounting.common.choose')} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className={LIST_CLASS}>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className='pointer-coarse:min-h-11'
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
