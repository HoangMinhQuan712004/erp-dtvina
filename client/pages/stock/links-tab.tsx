import { useTranslation } from '@nocobase/i18n/client';
import { Link } from 'react-router';
import type { ReactElement } from 'react';

import { Skeleton } from '#components/ui/skeleton';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../catalogs/form-model.js';
import { ENTRY_PATH } from './voucher-config.js';
import { useEntryLinks, type LinkRow as Row } from './entry/links.js';

function RowLink({
  row,
  label,
}: {
  readonly row: Row;
  readonly label: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const status = textOf(row.status);
  return (
    <li className='flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2 last:border-b-0'>
      <span className='w-28 shrink-0 text-13 text-muted-foreground'>
        {label}
      </span>
      <Link
        to={`${ENTRY_PATH}/${encodeURIComponent(row.id)}`}
        className='inline-flex items-center font-medium text-primary tabular-nums underline-offset-4 hover:underline pointer-coarse:min-h-11'
      >
        {textOf(row.number)}
      </Link>
      <span className='text-13 text-muted-foreground'>
        {t(`docs.statuses.${status}`, { defaultValue: status })}
      </span>
      <span className='text-muted-foreground tabular-nums'>
        {dayText(textOf(row.postingDate))}
      </span>
      <span className='ml-auto tabular-nums'>
        {formatAmount(textOf(row.totalAmount), i18n.language)}
      </span>
    </li>
  );
}

/** The "Liên kết" tab: the transfer a receipt belongs to, and the receipts of a transfer. */
export function EntryLinksTab({
  recordId,
  outgoing,
  version,
}: {
  readonly recordId: string;
  readonly outgoing: string;
  readonly version: number;
}): ReactElement {
  const { t } = useTranslation();
  const links = useEntryLinks({ recordId, outgoing, version });
  if (!links.ready) return <Skeleton className='h-24 w-full' />;
  if (!links.source && !links.receipts.length)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('stockScreens.entry.links.empty')}
      </p>
    );
  return (
    <ul data-slot='stock-entry-links' className='flex min-w-0 flex-col'>
      {links.source ? (
        <RowLink
          row={links.source}
          label={t('stockScreens.entry.links.source')}
        />
      ) : null}
      {links.receipts.map((row) => (
        <RowLink
          key={row.id}
          row={row}
          label={t('stockScreens.entry.links.receipt')}
        />
      ))}
    </ul>
  );
}
