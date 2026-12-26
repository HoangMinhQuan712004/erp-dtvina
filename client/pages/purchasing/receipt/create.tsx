import { useApiClient } from '@nocobase/app-client';
import { DraftPapersNote } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import type { DocMetaItem } from '#components/document-form';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { refusalData } from '#lib/refusal-metadata';
import { today } from '../../accounting/invoices/draft.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  FROM_ORDER_PARAM,
  ORDER_KEY,
  RECEIPT_KEY,
  RECEIPT_PATH,
} from '../config.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { withSources } from '../model.js';
import {
  hasReceiptCharges,
  ReceiptCharges,
} from '../landed/receipt-charges.js';
import { OrderLink, ReceiptFields } from './fields.js';

interface Draft {
  readonly values: Record<string, unknown>;
  readonly lines: Record<
    string,
    readonly { readonly values: Record<string, unknown> }[]
  >;
}

/** "Nhận hàng": a drawer over the list, from an order with what is left to receive, or written directly. */
export function ReceiptCreatePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [params] = useSearchParams();
  // Work on an order names it the way every work item does, `?source=purchaseOrder:<id>`.
  const source = params.get('source') ?? '';
  const orderId =
    params.get(FROM_ORDER_PARAM) ??
    (source.startsWith(`${ORDER_KEY}:`)
      ? source.slice(ORDER_KEY.length + 1)
      : '');
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${RECEIPT_KEY}`,
  );
  const description = useVisibleDescription(RECEIPT_KEY, described.data?.data);
  const drafts = useDraftPapers(
    'purchaseOrder',
    orderId,
    'purchaseReceipt',
    Boolean(orderId),
  );
  const defaults = usePurchaseDefaults();
  const warehouses = useCatalogRows('warehouse');
  const [day] = useState(today);
  const [draft, setDraft] = useState<{
    readonly id: string;
    readonly data?: Draft;
    readonly refused?: string;
  }>();
  const order = useListData<{
    data: { number: string; supplierName?: string; setWarehouse?: string };
  }>(`documents/${ORDER_KEY}/records/${encodeURIComponent(orderId)}`, {
    active: Boolean(orderId),
  });

  useEffect(() => {
    if (!orderId) return;
    let live = true;
    void api
      .request<{ data: Draft }>({
        path: `documents/${RECEIPT_KEY}/draft`,
        method: 'POST',
        json: { sources: [{ type: ORDER_KEY, id: orderId }] },
      })
      .then(({ data }) => {
        if (live) setDraft({ id: orderId, data });
      })
      .catch((error: unknown) => {
        const reason = (error as { reason?: string } | null)?.reason ?? '';
        if (live)
          setDraft({
            id: orderId,
            refused: t(`docs.errors.${reason}`, {
              ...refusalData(error),
              defaultValue: t('purchasingScreens.receipt.fromOrderFailed'),
            }),
          });
      });
    return () => {
      live = false;
    };
  }, [api, orderId, t]);

  const found = draft?.id === orderId ? draft : undefined;
  const nothing = Boolean(found?.data && !found.data.lines.items?.length);
  const initial = orderId
    ? found?.data
      ? {
          ...found.data.values,
          postingDate: day,
          lines: {
            items: (found.data.lines.items ?? []).map((line) => line.values),
          },
        }
      : found?.refused
        ? { postingDate: day }
        : undefined
    : {
        postingDate: day,
        currency: defaults.companyCurrency,
        conversionRate: '1',
      };

  const facts = (current: CatalogDraft): DocMetaItem[] => {
    const record = order.data?.data;
    if (!orderId || !record) return [];
    return [
      {
        key: 'supplier',
        label: t('purchasingScreens.supplier'),
        value: record.supplierName ?? '',
        strong: true,
      },
      {
        key: 'order',
        label: t('purchasingScreens.receipt.order'),
        value: <OrderLink id={orderId} number={record.number} />,
      },
      ...(current.values.setWarehouse
        ? [
            {
              key: 'warehouse',
              label: t('purchasingScreens.warehouse'),
              value: warehouses.name(current.values.setWarehouse),
            },
          ]
        : []),
    ];
  };

  return (
    <PurchaseCreateDrawer
      typeKey={RECEIPT_KEY}
      listPath={RECEIPT_PATH}
      icon={PackageCheck}
      eyebrow={t('purchasingScreens.receipt.kind')}
      title={t('purchasingScreens.receipt.newTitle')}
      description={description}
      initial={initial}
      notice={found?.refused}
      note={
        drafts?.papers.length || nothing ? (
          <DraftPapersNote
            target='purchaseReceipt'
            found={drafts}
            nothing={nothing}
          />
        ) : undefined
      }
      body={withSources}
    >
      {(form) => (
        <ReceiptFields
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='purchase-receipt-new'
          status='draft'
          facts={facts(form.draft)}
          bar={form.bar}
          charges={
            hasReceiptCharges(description) ? (
              <ReceiptCharges
                draft={form.draft}
                onChange={form.onChange}
                problems={form.problems}
                idPrefix='purchase-receipt-new'
              />
            ) : undefined
          }
        />
      )}
    </PurchaseCreateDrawer>
  );
}
