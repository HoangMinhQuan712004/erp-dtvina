import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';

/** A line of the sales order Sản xuất can work on (`GET /api/manufacturing/salesOrders/:id/workItems`). */
interface WorkItem {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly bomNumber: string | null;
  readonly uomId: string | null;
  readonly orderedQty: number;
  readonly workOrderQty: number;
  readonly pendingQty: number;
}

/**
 * "Yêu cầu nguyên liệu" of a confirmed sales order's "Tạo ▾": the lines with a default BOM (ERPNext `get_work_order_items`,
 * sales_order.py:962); the ticked ones become the raw material request (`make_raw_material_request`, mapper.py:992). Work orders
 * have their own box (`make-box.tsx`).
 */
export function OrderMakeDialog({
  orderId,
  onClose,
}: {
  readonly orderId: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const uoms = useCatalogRows('uom');
  const words = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.fromOrder.rawMaterial.${key}`, options);
  const read = useListData<{ data: readonly WorkItem[] }>(
    `manufacturing/salesOrders/${encodeURIComponent(orderId)}/workItems?for=rawMaterial`,
  );
  const found = read.data?.data ?? [];
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const picked = found.filter((row) => chosen.has(row.lineId));
  const toggle = (row: WorkItem, on: boolean): void => {
    const next = new Set(chosen);
    if (on) next.add(row.lineId);
    else next.delete(row.lineId);
    setChosen(next);
  };

  const make = async (): Promise<void> => {
    if (!picked.length || busy) return;
    setBusy(true);
    const path = `manufacturing/salesOrders/${encodeURIComponent(orderId)}/rawMaterialRequest`;
    const body = { lines: picked.map((row) => row.lineId) };
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: unknown }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((reply) => reply.data),
      );
      if (done === undefined) return;
      const result = done as {
        made: { id: string; number: string | null } | null;
      };
      if (!result.made) {
        toaster.show({ type: 'info', title: words('enough') });
        onClose();
        return;
      }
      announceDataChange({
        scopes: ['documents/materialRequest', 'documents/salesOrder'],
      });
      toaster.show({
        type: 'success',
        title: words('done', { number: result.made.number ?? '' }),
      });
      onClose();
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({
        type: 'error',
        title: t(
          [
            `accounting.errors.${(error as { reason?: string } | null)?.reason ?? ''}`,
            `docs.errors.${(error as { reason?: string } | null)?.reason ?? ''}`,
          ],
          { defaultValue: words('failed') },
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={ClipboardList} tone='amber' />}
          eyebrow={t('manufacturingScreens.fromOrder.kind')}
          title={words('title')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: words('make'),
            disabled: !picked.length || busy,
            onClick: () => void make(),
          }}
        />
      }
    >
      <FormSection description={words('hint')}>
        {read.data && found.length === 0 ? (
          <p className='py-4 text-13 text-muted-foreground'>{words('empty')}</p>
        ) : (
          <ul className='divide-y'>
            {found.map((row) => (
              <li key={row.lineId} className='py-2'>
                <label className='flex min-h-11 items-center gap-3 text-sm'>
                  <input
                    type='checkbox'
                    className='size-4 accent-primary'
                    checked={chosen.has(row.lineId)}
                    onChange={(event) => toggle(row, event.target.checked)}
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium break-words'>
                      {textOf(row.itemName)}
                    </span>
                    <span className='block text-13 text-muted-foreground'>
                      {words('line', {
                        bom: row.bomNumber ?? '',
                        ordered: formatAmount(
                          String(row.orderedQty),
                          i18n.language,
                        ),
                        made: formatAmount(
                          String(row.workOrderQty),
                          i18n.language,
                        ),
                        uom: uoms.name(row.uomId ?? ''),
                      })}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </FormSection>
    </FormDialog>
  );
}
