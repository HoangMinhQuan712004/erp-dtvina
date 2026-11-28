import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import type { ReactElement } from 'react';

import { useCreditText, type CreditWarning } from './notice-text.js';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';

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
