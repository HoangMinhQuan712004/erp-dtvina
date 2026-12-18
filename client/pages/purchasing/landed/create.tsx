import { useTranslation } from '@nocobase/i18n/client';
import { Split } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { textOf } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../create-drawer.js';
import { LandedForm } from './form.js';
import {
  draftOfLanded,
  landedBody,
  LANDED_KEY,
  LANDED_PATH,
  onScreen,
  type ReceivingType,
  type SourceChoice,
} from './model.js';

/** The receipt or invoice the address names, as a choice of the receipts picker. */
function useNamedSource(
  type: ReceivingType | null,
  id: string,
): { readonly source: SourceChoice | undefined; readonly failed: boolean } {
  const read = useListData<{ data: Record<string, unknown> }>(
    `documents/${type ?? 'purchaseReceipt'}/records/${encodeURIComponent(id)}`,
    { active: Boolean(type && id) },
  );
  const record = read.data?.data;
  return {
    failed: Boolean(read.error),
    source:
      record && type
        ? {
            receiptType: type,
            receiptId: id,
            number: textOf(record.number),
            date: textOf(record.postingDate).slice(0, 10),
            supplierName: textOf(record.supplierName),
            isImport: record.isImport === true,
          }
        : undefined,
  };
}

/** A new voucher: empty, or made from the receipt or invoice the "⋯" menu of that document names. */
export function LandedCreatePage(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const rawType = params.get('landedType');
  const type: ReceivingType | null =
    rawType === 'purchaseReceipt' || rawType === 'purchaseInvoice'
      ? rawType
      : null;
  const id = params.get('landedOf') ?? '';
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${LANDED_KEY}`,
  );
  const description = useVisibleDescription(LANDED_KEY, described.data?.data);
  const named = useNamedSource(type, id);
  const [refused, setRefused] = useState(false);
  const waiting = type !== null && id !== '' && !named.source && !named.failed;
  return (
    <PurchaseCreateDrawer
      typeKey={LANDED_KEY}
      listPath={LANDED_PATH}
      icon={Split}
      tone='amber'
      eyebrow={t('purchasingLanded.kind')}
      title={t('purchasingLanded.newTitle')}
      description={description}
      initial={undefined}
      initialDraft={
        waiting
          ? undefined
          : draftOfLanded(undefined, named.source ? [named.source] : [])
      }
      body={(_made, draft) => landedBody(draft)}
      onScreen={onScreen}
      confirm={{
        label: t('approval.submit.confirm'),
        disabled: refused,
        inBarOnPhone: true,
      }}
    >
      {(form) => (
        <LandedForm
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          bar={form.bar}
          idPrefix='purchase-landed-new'
          onRefused={setRefused}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
