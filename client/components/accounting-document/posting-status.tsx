import { useTranslation } from '@nocobase/i18n/client';
import { LoaderCircle } from 'lucide-react';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { LedgerEntriesView } from './ledger.js';

/**
 * The posting state of an accounting document beside its status (docs/design/accounting-ui.md, section 4), drawn only when
 * it is something to act on or wait for: a large document waits for its background job ("Đang ghi sổ", with a turning mark)
 * or its posting failed ("Ghi sổ lỗi"). A posting that went through ("posted") and a reversed one are the normal states, so
 * nothing is drawn for them, nor for a draft.
 */
export function PostingStatusBadge({
  status,
}: {
  readonly status: LedgerEntriesView['postingStatus'] | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (status !== 'pending' && status !== 'failed') return null;
  return (
    <StatusBadge
      size='sm'
      tone={
        status === 'failed' ? 'danger' : 'warning'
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
