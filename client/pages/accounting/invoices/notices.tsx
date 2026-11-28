import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Snowflake } from 'lucide-react';
import type { ReactElement } from 'react';

import { useCreditText, isFrozen, type CreditWarning } from './notice-text.js';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';

/** The notices the invoice draws above its fields: the frozen books and the credit limit. */

const sameDay = (value: string): Date | undefined => {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : undefined;
};

/** "Sổ đã khoá đến ngày …": said at the posting date before the person finds out when approving. */
export function FrozenNotice({
  posting,
  frozenTill,
}: {
  readonly posting: string;
  readonly frozenTill: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!isFrozen(posting, frozenTill)) return null;
  const day = sameDay(frozenTill);
  return (
    <Alert data-slot='frozen-notice' className='border-warning/40'>
      <Snowflake />
      <AlertTitle>
        {t('accountingInvoice.frozen.title', {
          date: day
            ? new Intl.DateTimeFormat(i18n.language, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              }).format(day)
            : frozenTill,
        })}
      </AlertTitle>
      <AlertDescription>{t('accountingInvoice.frozen.text')}</AlertDescription>
    </Alert>
  );
}

/** The strip over a sales invoice: the warnings of the credit limit while it is a draft, or the refusal that stopped approving it. */
export function CreditStrip({
  warnings,
  refused,
}: {
  readonly warnings: readonly CreditWarning[];
  readonly refused: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = useCreditText();
  if (!warnings.length) return null;
  return (
    <Alert
      variant={refused ? 'destructive' : 'default'}
      data-slot='credit-warnings'
      className={refused ? undefined : 'border-warning/40'}
    >
      <CircleAlert />
      <AlertTitle>
        {t(
          refused
            ? 'accountingInvoice.credit.refusedTitle'
            : 'accountingInvoice.credit.title',
        )}
      </AlertTitle>
      <AlertDescription>
        <ul className='flex flex-col gap-1'>
          {warnings.map((warning) => (
            <li key={text(warning)} className='break-words'>
              {text(warning)}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
