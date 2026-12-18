/** "Lập yêu cầu báo giá" and "Nhập báo giá": a drawer over the list; the draft is written on the first save. */
import { useTranslation } from '@nocobase/i18n/client';
import { MessageSquareQuote, Tags } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { today } from '../../accounting/invoices/draft.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { TakeRequests } from '../request/take.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { QuotationFields } from './fields.js';
import { QUOTATION_KEY, QUOTATION_PATH, RFQ_KEY, RFQ_PATH } from './model.js';
import { RfqFields } from './rfq-fields.js';

function useDescription(key: string) {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${key}`,
  );
  return useVisibleDescription(key, described.data?.data);
}

export function RfqCreatePage(): ReactElement {
  const { t } = useTranslation();
  const description = useDescription(RFQ_KEY);
  const [day] = useState(today);
  return (
    <PurchaseCreateDrawer
      typeKey={RFQ_KEY}
      listPath={RFQ_PATH}
      icon={MessageSquareQuote}
      eyebrow={t('purchasingQuotes.rfq.title')}
      title={t('purchasingQuotes.rfq.newTitle')}
      description={description}
      initial={{ transactionDate: day }}
    >
      {(form) => (
        <RfqFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='purchase-rfq-new'
          status='draft'
          bar={form.bar}
          addExtra={
            <TakeRequests draft={form.draft} onChange={form.onChange} />
          }
        />
      )}
    </PurchaseCreateDrawer>
  );
}

export function QuotationCreatePage(): ReactElement {
  const { t } = useTranslation();
  const description = useDescription(QUOTATION_KEY);
  const defaults = usePurchaseDefaults();
  const [day] = useState(today);
  const supplier = useSearchParams()[0].get('supplier');
  return (
    <PurchaseCreateDrawer
      typeKey={QUOTATION_KEY}
      listPath={QUOTATION_PATH}
      icon={Tags}
      eyebrow={t('purchasingQuotes.quotation.title')}
      title={t('purchasingQuotes.quotation.newTitle')}
      description={description}
      initial={{
        transactionDate: day,
        currency: defaults.companyCurrency,
        conversionRate: '1',
        ...(supplier ? { supplier } : {}),
      }}
    >
      {(form) => (
        <QuotationFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='purchase-quotation-new'
          status='draft'
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
