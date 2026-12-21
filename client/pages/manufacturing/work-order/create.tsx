import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useEffect, useRef, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { WorkOrderFields } from './fields.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from './model.js';

/**
 * A new order starts with the warehouses of Thiết lập sản xuất (ERPNext `set_default_warehouse`, work_order.js: the work-in-progress and the
 * finished goods warehouse of Manufacturing Settings). Filled once when the settings arrive and only into an empty box; the server fills
 * the same at the save, so the form only shows what the order will take.
 */
function DefaultWarehouses({
  draft,
  onChange,
}: {
  readonly draft: CatalogDraft;
  readonly onChange: (next: CatalogDraft) => void;
}): null {
  const settings = useErpSettings('manufacturing');
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current || !settings) return;
    doneRef.current = true;
    const wip = String(settings.defaultWipWarehouseId ?? '');
    const fg = String(settings.defaultFgWarehouseId ?? '');
    const patch: Record<string, string> = {};
    if (wip && !draft.values.wipWarehouseId) patch.wipWarehouseId = wip;
    if (fg && !draft.values.fgWarehouseId) patch.fgWarehouseId = fg;
    if (Object.keys(patch).length)
      onChange({ ...draft, values: { ...draft.values, ...patch } });
  }, [settings, draft, onChange]);
  return null;
}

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
        <>
        <DefaultWarehouses draft={form.draft} onChange={form.onChange} />
        <WorkOrderFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='work-order-new'
          part='all'
          bar={form.bar}
        />
        </>
      )}
    </PurchaseCreateDrawer>
  );
}
