import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { useListData } from '#hooks/use-list-data';

/** The goods receipt a card came from, by its number; who may not read receipts gets the words of the link alone. */
export function ReceiptLink({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: { number?: string | null } }>(
    `documents/purchaseReceipt/records/${encodeURIComponent(id)}`,
    { active: id !== '' },
  );
  return (
    <Link
      to={`/purchasing/purchase-receipts/${encodeURIComponent(id)}`}
      className='font-semibold text-primary'
    >
      {read.data?.data.number || t('stockShort.view.openReceipt')}
    </Link>
  );
}
