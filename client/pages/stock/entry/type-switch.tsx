import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import type { EntryPurpose } from '../voucher-config.js';
import { iconOf } from './purpose.js';

const PURPOSES: readonly EntryPurpose[] = [
  'materialReceipt',
  'materialIssue',
  'materialTransfer',
];
const INK: Record<EntryPurpose, string> = {
  materialReceipt: 'text-tone-green-foreground',
  materialIssue: 'text-tone-orange-foreground',
  materialTransfer: 'text-tone-teal-foreground',
};

/** "Nhập kho, Xuất kho, Chuyển kho" in the head of a new voucher; a phone draws it under the title. */
export function EntryTypeSwitch({
  purpose,
  onChange,
}: {
  readonly purpose: string;
  readonly onChange: (purpose: EntryPurpose) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='radiogroup'
      aria-label={t('stockVouchers.stockEntry.fields.purpose')}
      className='flex gap-1 rounded-xl bg-muted p-1 max-sm:order-last max-sm:w-full'
    >
      {PURPOSES.map((one) => {
        const Icon = iconOf(one);
        const on = one === purpose;
        return (
          <button
            key={one}
            type='button'
            role='radio'
            aria-checked={on}
            onClick={() => onChange(one)}
            className={cn(
              'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-14 font-semibold whitespace-nowrap pointer-coarse:min-h-11 max-sm:px-1.5',
              on ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground',
            )}
          >
            <Icon className={cn('size-4', on && INK[one])} aria-hidden />
            {t(`stockShort.titles.${one}`)}
          </button>
        );
      })}
    </div>
  );
}
