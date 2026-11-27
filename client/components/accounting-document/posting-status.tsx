import { useTranslation } from '@nocobase/i18n/client';
import { LoaderCircle } from 'lucide-react';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { LedgerEntriesView } from './ledger.js';

/**
 * The posting state of an accounting document beside its status (docs/design/accounting-ui.md, section 4). An approved
 * document is "Đã ghi sổ"; a large one waits for its background job ("Đang ghi sổ", drawn with a turning mark) and a
 * cancelled one shows "Đã đảo sổ". A draft has no posting state, so nothing is drawn.
 */
export function PostingStatusBadge({
  status,
}: {
  readonly status: LedgerEntriesView['postingStatus'] | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!status) return null;
  return (
    <StatusBadge
      size='sm'
      tone={
        status === 'posted'
          ? 'success'
          : status === 'pending'
            ? 'warning'
            : 'neutral'
      }
      data-slot='posting-status'
      data-posting={status}
    >
      {status === 'pending' ? (
        <LoaderCircle aria-hidden className='animate-spin' />
      ) : null}
      {t(`accountingDocument.posting.${status}`)}
    </StatusBadge>
  );
}
