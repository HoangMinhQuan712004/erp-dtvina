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
import { Switch } from '#components/ui/switch';
import { useRoles, useTitle } from '../permissions/data.js';
import { BookOpenText, CalendarClock, Landmark } from 'lucide-react';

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
    <div className='flex min-w-0 flex-col gap-1.5'>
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
      <div className='grid gap-4 sm:grid-cols-2'>{children}</div>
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
  return (
    <div className='flex min-w-0 items-start justify-between gap-4 rounded-lg border p-3'>
      <div className='flex min-w-0 flex-col gap-1'>
        <Label htmlFor={id}>{label}</Label>
        {hint ? <p className='text-sm text-muted-foreground'>{hint}</p> : null}
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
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

/** A record of the chart of accounts or the cost centres, by `GET /api/accounting/options/:kind`. */
export function AccountPicker({
  id,
  kind,
  label,
  value,
  onChange,
  disabled,
}: {
  readonly id: string;
  readonly kind: 'account' | 'costCenter' | 'paymentTermsTemplate';
  readonly label: string;
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <CatalogPicker
      id={id}
      label={label}
      noun={t(`accounting.pickers.${kind}`)}
      source={`accounting/options/${kind}`}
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

const NONE = '__none__';

/** A role by its title when the roles can be listed; its key as text when they cannot. */
export function RoleField({
  id,
  value,
  onChange,
  disabled,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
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
  return (
    <Select
      value={value || NONE}
      disabled={disabled === true}
      onValueChange={(next) => onChange(!next || next === NONE ? '' : next)}
    >
      <SelectTrigger id={id} className='w-full'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t('accounting.common.none')}</SelectItem>
        {list.map((role) => (
          <SelectItem key={role.key} value={role.key}>
            {title(role.title, role.key)}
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
}: {
  readonly id: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <Select
      value={value}
      disabled={disabled === true}
      onValueChange={(next) => onChange(next ?? '')}
    >
      <SelectTrigger id={id} className='w-full'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
