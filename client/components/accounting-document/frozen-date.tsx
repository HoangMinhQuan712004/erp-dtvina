import { useTranslation } from '@nocobase/i18n/client';
import { Snowflake } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { isFrozenDay, type AccountingControls } from './frozen-controls.js';

const sameDay = (value: string): Date | undefined => {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(Date.UTC(y, m - 1, d)) : undefined;
};

/** The one line under a posting date that falls in a closed period; nothing when it does not. */
export function FrozenDateNote({
  posting,
  controls,
}: {
  readonly posting: string | undefined;
  readonly controls: AccountingControls;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!isFrozenDay(posting, controls.frozenTillDate)) return null;
  const frozen = controls.frozenTillDate ?? '';
  const day = sameDay(frozen);
  const date = day
    ? new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(day)
    : frozen;
  return (
    <span
      data-slot='frozen-date-note'
      data-allowed={controls.mayWriteFrozen || undefined}
      role='status'
      className={cn(
        'inline-flex items-start gap-1.5',
        controls.mayWriteFrozen
          ? 'text-muted-foreground'
          : 'font-medium text-(--status-warning)',
      )}
    >
      <Snowflake aria-hidden className='mt-px size-3.5 shrink-0' />
      <span className='min-w-0'>
        {t(
          controls.mayWriteFrozen
            ? 'accountingGuards.frozen.allowed'
            : 'accountingGuards.frozen.blocked',
          { date },
        )}
      </span>
    </span>
  );
}
