import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import type { ReactElement } from 'react';

import { formatAmount } from '../../catalogs/form-model.js';
import type { Reminder } from './model.js';

/** What the server says a voucher still leaves to do (import duty sits on the import invoice; a payee without an invoice needs a buying list). */
export function Reminders({
  list,
}: {
  readonly list: readonly Reminder[];
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!list.length) return null;
  return (
    <ul className='grid gap-1.5' data-slot='landed-reminders'>
      {list.map((one, index) => (
        <li
          key={`${one.kind}-${one.of}-${index}`}
          className='flex gap-2 rounded-lg border px-3 py-2 text-13'
        >
          <Info aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
          <span>
            {t(`purchasingLanded.reminders.${one.kind}`, {
              of: one.of,
              invoices: (one.invoices ?? []).join(', '),
              amount: formatAmount(String(one.amount ?? 0), i18n.language),
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}
