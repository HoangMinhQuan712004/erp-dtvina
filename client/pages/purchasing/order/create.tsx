import { useTranslation } from '@nocobase/i18n/client';
import { ShoppingBasket } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useMediaQuery } from '#components/list-detail/layout';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { today } from '../../accounting/invoices/draft.js';
import { ORDER_KEY, ORDER_PATH } from '../config.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { REQUEST_KEY, requestSources } from '../request/model.js';
import { TakeRequests } from '../request/take.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { OrderFields } from './fields.js';

/** "Lập đơn mua": a drawer over the list; the draft is written on the first save. */
export function OrderCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ORDER_KEY}`,
  );
  const description = useVisibleDescription(ORDER_KEY, described.data?.data);
  const defaults = usePurchaseDefaults();
  const [day] = useState(today);
  // "Lập đơn mua" on a supplier's page names the supplier.
  const [params] = useSearchParams();
  const supplier = params.get('supplier');
  // The work "Đặt mua" opens with `?source=materialRequest:<id>`: its lines are taken at once.
  const source = params.get('source') ?? '';
  const request = source.startsWith(`${REQUEST_KEY}:`)
    ? source.slice(REQUEST_KEY.length + 1)
    : '';
  return (
    <PurchaseCreateDrawer
      typeKey={ORDER_KEY}
      listPath={ORDER_PATH}
      icon={ShoppingBasket}
      eyebrow={t('purchasingScreens.order.kind')}
      title={t('purchasingScreens.order.newTitle')}
      description={description}
      body={(made, draft) => {
        const sources = requestSources(draft);
        return sources.length ? { ...made, sources } : made;
      }}
      initial={{
        transactionDate: day,
        currency: defaults.companyCurrency,
        conversionRate: '1',
        ...(supplier ? { supplier } : {}),
      }}
    >
      {(form) => (
        <>
          <FirstBox />
          <OrderFields
            description={description!}
            draft={form.draft}
            onChange={form.onChange}
            problems={form.problems}
            idPrefix='purchase-order-new'
            status='draft'
            bar={form.bar}
            addExtra={(pickSupplier) => (
              <TakeRequests
                draft={form.draft}
                onChange={form.onChange}
                auto={request}
                onSupplier={pickSupplier}
              />
            )}
          />
        </>
      )}
    </PurchaseCreateDrawer>
  );
}

/** The short order opens with the cursor on the supplier; a touch screen stays still, or the keyboard would cover the form. */
function FirstBox(): null {
  const short = useFeatureOff('fullEntry');
  const touch = useMediaQuery('(pointer: coarse)');
  useEffect(() => {
    if (!short || touch) return;
    const timer = setTimeout(
      () => document.getElementById('purchase-order-new-supplier')?.focus(),
      60,
    );
    return () => clearTimeout(timer);
  }, [short, touch]);
  return null;
}
