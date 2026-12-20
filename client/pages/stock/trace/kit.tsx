import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { voucherPath } from '../reports/model.js';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

const ALL = '__all__';

export function FilterSelect({
  label,
  all,
  value,
  onChange,
  options,
  wide,
}: {
  readonly label: string;
  readonly all: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly { readonly id: string; readonly name: string }[];
  readonly wide?: boolean;
}): ReactElement {
  return (
    <label className='flex w-full min-w-0 flex-col gap-1.5 text-13 text-muted-foreground sm:w-auto'>
      {label}
      <Select
        value={value || ALL}
        onValueChange={(next) => onChange(!next || next === ALL ? '' : next)}
        items={[
          { value: ALL, label: all },
          ...options.map((option) => ({ value: option.id, label: option.name })),
        ]}
      >
        <SelectTrigger
          aria-label={label}
          className={`w-full pointer-coarse:h-11 ${wide ? 'sm:w-72' : 'sm:w-52'}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{all}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

/**
 * The days a lot has left, as coloured text, never a chip (owner 2026-12-19, mock lo-han-dung-mh): red "Hết hạn 18 ngày" for a lot past
 * its end, amber "Còn 18 ngày" inside the alert window, muted otherwise. Nothing for a lot with no expiry date.
 */
export function ExpiryText({
  daysLeft,
  alertDays = 30,
}: {
  readonly daysLeft: number | null;
  readonly alertDays?: number;
}): ReactElement | null {
  const { t } = useTranslation();
  if (daysLeft === null) return null;
  const tone =
    daysLeft < 0
      ? 'font-medium text-destructive'
      : daysLeft <= alertDays
        ? 'text-tone-amber-foreground'
        : 'text-muted-foreground';
  return (
    <span className={`text-13 ${tone}`} data-slot='expiry-text'>
      {daysLeft < 0
        ? t('k57b.expiry.expiredDays', { count: -daysLeft })
        : t('k57b.expiry.leftDays', { count: daysLeft })}
    </span>
  );
}

/** A voucher as the link that opens it (owner 2026-12-19: "Phiếu" and "Chứng từ" are links, never plain text); plain text for a kind with no screen yet. */
export function VoucherLink({
  type,
  id,
  number,
}: {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
}): ReactElement {
  const path = voucherPath(type, id);
  const text = number ?? id;
  return path ? (
    <Link to={path} className='text-primary hover:underline'>
      {text}
    </Link>
  ) : (
    <span>{text}</span>
  );
}
