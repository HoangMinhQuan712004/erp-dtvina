import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { WorkOrderFields } from './fields.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from './model.js';

/**
 * "Tạo lệnh": a drawer over the list; the draft is written on the first save. "Tạo lệnh" on an approved BOM opens it with
 * `?bomId=…&itemId=…`, so the item and the BOM are already chosen.
 */
export function WorkOrderCreatePage(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${WORK_ORDER_KEY}`,
  );
  const description = useVisibleDescription(
    WORK_ORDER_KEY,
    described.data?.data,
  );
  const bomId = params.get('bomId') ?? '';
  const itemId = params.get('itemId') ?? '';
  const qty = params.get('qty') ?? '';
  return (
    <PurchaseCreateDrawer
      typeKey={WORK_ORDER_KEY}
      listPath={WORK_ORDER_PATH}
      icon={Factory}
      tone='amber'
      eyebrow={t('manufacturingScreens.workOrder.kind')}
      title={t('manufacturingScreens.workOrder.newTitle')}
      description={description}
      initial={{
        ...(bomId ? { bomId } : {}),
        ...(itemId ? { itemId } : {}),
        ...(qty ? { qty } : {}),
      }}
      confirm={{
        label: t('manufacturingScreens.workOrder.confirm'),
        inBarOnPhone: true,
      }}
    >
      {(form) => (
        <WorkOrderFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='work-order-new'
          part='all'
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
