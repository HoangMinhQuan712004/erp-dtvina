import { useTranslation } from '@nocobase/i18n/client';
import { ListTree } from 'lucide-react';
import type { ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useApiClient } from '@nocobase/app-client';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { useFeatureOff } from '#lib/features';

import { CopyBomButton } from './copy.js';
import { BomFields } from './fields.js';
import { BOM_KEY, BOM_PATH } from './model.js';

/** "Tạo định mức": a drawer over the list; the draft is written on the first save. */
export function BomCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${BOM_KEY}`,
  );
  const description = useVisibleDescription(BOM_KEY, described.data?.data);
  const short = useFeatureOff('fullEntry');
  // "Tạo định mức" of a new work order: the item is chosen already, and confirming goes back to the order.
  const [params] = useSearchParams();
  const itemId = params.get('itemId') ?? '';
  const asked = params.get('back') ?? '';
  const back = asked.startsWith('/manufacturing/work-orders/') ? asked : '';
  const navigate = useNavigate();
  const api = useApiClient();
  return (
    <PurchaseCreateDrawer
      typeKey={BOM_KEY}
      listPath={BOM_PATH}
      icon={ListTree}
      tone='amber'
      eyebrow={t('manufacturingScreens.bom.kind')}
      title={t('manufacturingScreens.bom.newTitle')}
      description={description}
      initial={{ quantity: 1, isActive: true, ...(itemId ? { itemId } : {}) }}
      afterSave={
        back
          ? async (id) => {
              const { data } = await api.request<{
                data: { status?: string };
              }>({
                path: `documents/${BOM_KEY}/records/${encodeURIComponent(id)}`,
              });
              // A BOM kept as a draft cannot be used: the person stays on it.
              if (data.status === 'approved')
                await navigate(back, { replace: true });
            }
          : undefined
      }
      headAction={
        short
          ? (form) => (
              <CopyBomButton draft={form.draft} onChange={form.onChange} />
            )
          : undefined
      }
    >
      {(form) => (
        <BomFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='bom-new'
          part='all'
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
