import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, Factory } from 'lucide-react';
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

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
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

export type OrderDialogKind = 'workOrder' | 'rawMaterial';

/**
 * The two dialogs of a confirmed sales order's "Tạo ▾" that belong to Sản xuất: "Lệnh sản xuất" and "Yêu cầu nguyên liệu". Each lists the
 * lines that have a default BOM and something left, the person ticks the lines (ERPNext `get_work_order_items`, sales_order.py:962), and
 * the work orders (one draft a line, `make_work_orders`, mapper.py:925) or the raw material request (`make_raw_material_request`,
 * mapper.py:992) are made on the server. The dialog opens from the sales order's menu; it lives here so the sales screens carry none of it.
 */
export function OrderMakeDialog({
  kind,
  orderId,
  onClose,
}: {
  readonly kind: OrderDialogKind;
  readonly orderId: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const uoms = useCatalogRows('uom');
  const words = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.fromOrder.${kind}.${key}`, options);
  const read = useListData<{ data: readonly WorkItem[] }>(
    `manufacturing/salesOrders/${encodeURIComponent(orderId)}/workItems?for=${kind}`,
  );
  const found = read.data?.data ?? [];
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const picked = found.filter((row) => row.lineId in chosen);
  const asked = (row: WorkItem): number =>
    numberOf(chosen[row.lineId] ?? row.pendingQty);
  const toggle = (row: WorkItem, on: boolean): void => {
    const next = { ...chosen };
    if (on) next[row.lineId] = String(row.pendingQty);
    else delete next[row.lineId];
    setChosen(next);
  };

  const make = async (): Promise<void> => {
    if (!picked.length || busy) return;
    setBusy(true);
    const path = `manufacturing/salesOrders/${encodeURIComponent(orderId)}/${
      kind === 'workOrder' ? 'workOrders' : 'rawMaterialRequest'
    }`;
    const body =
      kind === 'workOrder'
        ? {
            lines: picked.map((row) => ({
              lineId: row.lineId,
              qty: asked(row),
            })),
          }
        : { lines: picked.map((row) => row.lineId) };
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
      if (kind === 'workOrder') {
        const made = done as readonly { id: string; number: string | null }[];
        // The order stays in view: its lines read the quantity ordered to make, so its own list is told too.
        announceDataChange({
          scopes: ['documents/workOrder', 'documents/salesOrder'],
        });
        toaster.show({
          type: 'success',
          title: words('done', { count: made.length }),
        });
        onClose();
      } else {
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
      }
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

  const Icon = kind === 'workOrder' ? Factory : ClipboardList;
  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={Icon} tone='amber' />}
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
            {found.map((row) => {
              const on = row.lineId in chosen;
              return (
                <li key={row.lineId} className='py-2'>
                  <label className='flex min-h-11 items-center gap-3 text-sm'>
                    <input
                      type='checkbox'
                      className='size-4 accent-primary'
                      checked={on}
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
                  {on && kind === 'workOrder' ? (
                    <div className='flex items-center gap-2 pt-1 pl-7'>
                      <span className='text-13 text-muted-foreground'>
                        {words('qty')}
                      </span>
                      <NumberCell
                        id={`order-make-${row.lineId}`}
                        value={chosen[row.lineId] ?? ''}
                        onChange={(next) =>
                          setChosen({ ...chosen, [row.lineId]: next })
                        }
                        unit='number'
                        label={words('qty')}
                        className='w-32 pointer-coarse:h-11'
                      />
                      <span className='text-13 text-muted-foreground'>
                        {uoms.name(row.uomId ?? '')}
                      </span>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </FormSection>
    </FormDialog>
  );
}
