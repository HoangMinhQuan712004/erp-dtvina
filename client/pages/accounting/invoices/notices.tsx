import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  isDueBeyond,
  useCreditText,
  type CreditWarning,
} from './notice-text.js';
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

/**
 * A strip, not a box, over the form: the due date is later than the payment terms template allows. Saving only warned; the
 * credit controller may keep it, anyone else is refused when saving (`validate_due_date`). It states how many days over and the
 * latest day the terms allow, so the person can fix the cell it names.
 */
export function DueDateStrip({
  warnings,
}: {
  readonly warnings: readonly CreditWarning[];
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const found = warnings.find((warning) => isDueBeyond(warning.reason));
  if (!found) return null;
  const raw = found.metadata?.allowedDate;
  const allowed = typeof raw === 'string' ? raw : '';
  const date = /^\d{4}-\d{2}-\d{2}/u.test(allowed)
    ? new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${allowed.slice(0, 10)}T00:00:00Z`))
    : allowed;
  return (
    <Alert data-slot='due-date-strip' className='border-warning/40'>
      <CircleAlert />
      <AlertTitle>
        {t('accountingInvoice.doc.dueBeyond', {
          days: Number(found.metadata?.daysOver ?? 0),
          date,
        })}
      </AlertTitle>
    </Alert>
  );
}
