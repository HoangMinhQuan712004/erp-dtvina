import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { TouchSwitch } from '#components/touch-switch';
import { useRoles, useTitle } from '../permissions/data.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { BookOpenText, CalendarClock, Landmark } from 'lucide-react';

const NONE = '__none__';

/**
 * The setting id of a field from the id of its control (`company-defaultIncomeAccount`, `settings-previewMode`): what
 * `#<id>` in the address and the settings search reach. The rows of the rebuilt tabs (`SettingRow`) name it themselves.
 */
const SETTING_IDS: Readonly<Record<string, string>> = {
  bookAdvance: 'bookAdvancePaymentsInSeparatePartyAccount',
  reconcileOnAdvance: 'reconcileOnAdvancePaymentDate',
  reconciliation: 'reconciliationTakesEffectOn',
  ageing: 'defaultAgeingRange',
};
const settingId = (id: string): string => {
  const name = id.replace(/^(company|settings)-/u, '');
  return SETTING_IDS[name] ?? name;
};

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string | undefined;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-setting-id={settingId(id)}
      data-setting-control
      className='flex min-w-0 flex-col gap-1.5'
    >
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className='text-sm text-destructive'>{error}</p>
      ) : hint ? (
        <p className='text-sm text-muted-foreground'>{hint}</p>
      ) : null}
    </div>
  );
}

export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-4'>
      <h2 className='text-base font-semibold'>{title}</h2>
      <div className='grid gap-4 lg:grid-cols-2'>{children}</div>
    </section>
  );
}

export function TextInput({
  id,
  value,
  onChange,
  disabled,
  inputMode,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly inputMode?: 'numeric' | 'decimal';
}): ReactElement {
  return (
    <Input
      id={id}
      value={value}
      disabled={disabled}
      {...(inputMode ? { inputMode } : {})}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * A yes/no setting: the name and its one-line explanation on the left, the switch on the right with the answer written
 * beside it (components.md, U2 rule 3). The whole row is the target, 44px under touch.
 */
export function SwitchRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: (value: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const hintId = `${id}-hint`;
  return (
    <div
      data-setting-id={settingId(id)}
      data-setting-control
      className='flex min-w-0 items-start justify-between gap-4 rounded-lg border p-3'
    >
      <div className='flex min-w-0 flex-col gap-1'>
        <Label htmlFor={id}>{label}</Label>
        {hint ? (
          <p id={hintId} className='text-sm text-muted-foreground'>
            {hint}
          </p>
        ) : null}
      </div>
      <TouchSwitch
        id={id}
        checked={checked}
        ariaLabel={label}
        describedBy={hint ? hintId : undefined}
        disabled={disabled === true}
        onCheckedChange={onChange}
        className='shrink-0'
        label={
          <span className='min-w-11 text-sm text-muted-foreground'>
            {checked ? t('accounting.common.yes') : t('accounting.common.no')}
          </span>
        }
      />
    </div>
  );
}

/** An amount in the company currency (the credit limit), typed with the thousands grouped. */
export function MoneyField({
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
  readonly label: string;
}): ReactElement {
  return (
    <MoneyInput
      id={id}
      label={label}
      value={value}
      invalid={false}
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
}: {
  readonly id: string;
  readonly kind: 'account' | 'costCenter' | 'paymentTermsTemplate';
  readonly label: string;
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly disabled?: boolean;
  /** company.js `setup_queries`: the use and root an account must have, as the stored keys. */
  readonly filter?: AccountFilter;
  readonly invalid?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <CatalogPicker
      id={id}
      label={label}
      noun={t(`accounting.pickers.${kind}`)}
      source={`accounting/options/${kind}`}
      {...(filter
        ? {
            query: {
              ...(filter.accountType
                ? { accountType: filter.accountType.join(',') }
                : {}),
              ...(filter.rootType
                ? { rootType: filter.rootType.join(',') }
                : {}),
            },
          }
        : {})}
      invalid={invalid === true}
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
      onChange={(next) => onChange(next)}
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
  const roles = useRoles();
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
        className='w-full pointer-coarse:min-h-11'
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
        className='w-full pointer-coarse:min-h-11'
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
