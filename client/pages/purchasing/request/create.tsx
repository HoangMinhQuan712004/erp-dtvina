import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useState, type ReactElement } from 'react';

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
  return (
    <PurchaseCreateDrawer
      typeKey={REQUEST_KEY}
      listPath={REQUEST_PATH}
      icon={ClipboardList}
      eyebrow={t('purchasingScreens.request.kind')}
      title={t('purchasingScreens.request.newTitle')}
      description={description}
      initial={{ purpose: 'purchase', transactionDate: day }}
    >
      {(form) => (
        <RequestFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='purchase-request-new'
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
