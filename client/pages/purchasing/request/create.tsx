import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { today } from '../../accounting/invoices/draft.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { RequestFields } from './fields.js';
import { REQUEST_KEY, REQUEST_PATH } from './model.js';

/** "Lập yêu cầu": a drawer over the list; the draft is written on the first save. */
export function RequestCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${REQUEST_KEY}`,
  );
  const description = useVisibleDescription(REQUEST_KEY, described.data?.data);
  const [day] = useState(today);
  // From the variants tab of a template ("Lập yêu cầu mua hàng"): the variant that runs short, and the quantity it sold in 30 days.
  const [params] = useSearchParams();
  const item = params.get('item');
  const qty = Number(params.get('qty'));
  // From the overview of Kho: the store that runs short.
  const warehouse = params.get('warehouse');
  return (
    <PurchaseCreateDrawer
      typeKey={REQUEST_KEY}
      listPath={REQUEST_PATH}
      icon={ClipboardList}
      eyebrow={t('purchasingScreens.request.kind')}
      title={t('purchasingScreens.request.newTitle')}
      description={description}
      initial={{
        purpose: 'purchase',
        transactionDate: day,
        ...(item
          ? {
              lines: {
                items: [
                  {
                    itemCode: item,
                    ...(qty > 0 ? { qty } : {}),
                    ...(warehouse ? { warehouse } : {}),
                  },
                ],
              },
            }
          : {}),
      }}
    >
      {(form) => (
        <RequestFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='purchase-request-new'
          focusDate
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
