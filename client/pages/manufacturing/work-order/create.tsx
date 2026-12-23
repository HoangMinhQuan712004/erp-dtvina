import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useRef, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { useBuyForOrder } from './buy.js';
import { WorkOrderFields } from './fields.js';
import { FromSalesOrderButton } from './from-sales-order.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from './model.js';

/**
 * "Tạo lệnh": a drawer over the list; the draft is written on the first save. "Tạo lệnh" on an approved BOM opens it with
 * `?bomId=…&itemId=…`, so the item and the BOM are already chosen. A new order starts with the warehouses of Thiết lập sản xuất (ERPNext
 * `set_default_warehouse`, work_order.js); they are part of the blank form, not something the person changed.
 */
export function WorkOrderCreatePage(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const settings = useErpSettings('manufacturing');
  const short = useFeatureOff('fullEntry');
  const noSales = useFeatureOff('sales');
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
  const buy = useBuyForOrder();
  // "Mua" before the order has a number: the draft is saved first, then what it is short of is asked for.
  const toBuy = useRef<{ items?: readonly string[] }>(undefined);
  const wip = String(settings?.defaultWipWarehouseId ?? '');
  const fg = String(settings?.defaultFgWarehouseId ?? '');
  return (
    <PurchaseCreateDrawer
      typeKey={WORK_ORDER_KEY}
      listPath={WORK_ORDER_PATH}
      icon={Factory}
      tone='amber'
      eyebrow={t('manufacturingScreens.workOrder.kind')}
      title={t('manufacturingScreens.workOrder.newTitle')}
      description={settings ? description : undefined}
      initial={{
        ...(bomId ? { bomId } : {}),
        ...(itemId ? { itemId } : {}),
        ...(qty ? { qty } : {}),
        ...(wip ? { wipWarehouseId: wip } : {}),
        ...(fg ? { fgWarehouseId: fg } : {}),
      }}
      headAction={
        short && !noSales
          ? (form) => <FromSalesOrderButton {...form} />
          : undefined
      }
      afterSave={async (id) => {
        const asked = toBuy.current;
        toBuy.current = undefined;
        if (asked) await buy(id, asked.items);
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
          onBuy={(items) => {
            toBuy.current = { items };
            form.bar.onSave();
          }}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
