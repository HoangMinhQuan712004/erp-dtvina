import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShoppingCart } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  draftOf,
  isBlankLine,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { DELIVERY_KEY, ORDER_KEY } from './config.js';

interface DraftAnswer {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: Readonly<
    Record<
      string,
      readonly {
        readonly values: Readonly<Record<string, unknown>>;
        readonly source?: { readonly id: string; readonly lineId: string };
      }[]
    >
  >;
}

interface Waiting {
  readonly id: string;
  readonly number?: string;
  readonly customerName?: string;
  readonly transactionDate?: string;
  readonly deliveryDate?: string;
  readonly grandTotal?: number | string;
}

/**
 * "Lấy dòng từ đơn bán" beside "Thêm dòng hàng" of a delivery note that is written: the confirmed orders of the customer (or of every
 * customer while none is chosen) that still owe goods, several at once. What is left of each order line is added, every row naming the
 * line it comes from, so the order's "Đã giao" follows the note. A line already taken is not taken twice.
 */
export function TakeOrderLines({
  draft,
  description,
  onChange,
}: {
  readonly draft: CatalogDraft;
  readonly description: DocumentTypeDescription;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const can = useDocumentCan(ORDER_KEY, 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const customer = draft.values.customer ?? '';
  const filter = JSON.stringify([
    { field: 'status', op: 'in', value: ['approved', 'active'] },
    { field: 'progressDelivered', op: 'lt', value: 100 },
    ...(customer ? [{ field: 'customer', op: 'eq', value: customer }] : []),
  ]);
  const read = useListData<{ data: { items: readonly Waiting[] } }>(
    `documents/${ORDER_KEY}/records?filter=${encodeURIComponent(filter)}&limit=30&sort=-transactionDate`,
    { active: can && open, scopes: [`documents/${ORDER_KEY}`] },
  );
  if (!can) return null;
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`sales.screens.takeOrder.${key}`, values ?? {});
  const found = read.data?.data.items ?? [];

  const take = async (): Promise<void> => {
    setOpen(false);
    try {
      const taken = new Set(
        (draft.lines.items ?? []).map((row) => row.values.soDetail),
      );
      let added: LineDraft[] = [];
      let from: Readonly<Record<string, unknown>> = {};
      for (const id of chosen) {
        const { data } = await api.request<{ data: DraftAnswer }>({
          path: `documents/${DELIVERY_KEY}/draft`,
          method: 'POST',
          json: { sources: [{ type: ORDER_KEY, id }] },
        });
        if (!Object.keys(from).length) from = data.values;
        const made = draftOf(description, {
          ...data.values,
          lines: {
            items: (data.lines.items ?? [])
              .map((row) => ({
                ...row.values,
                againstSalesOrder: row.source?.id ?? id,
                soDetail: row.source?.lineId ?? '',
              }))
              .filter((row) => !taken.has(textOf(row.soDetail))),
          },
        });
        added = [...added, ...(made.lines.items ?? [])];
      }
      if (!added.length) {
        toaster.show({ type: 'error', title: words('nothing') });
        return;
      }
      onChange({
        ...draft,
        values: draft.values.customer
          ? draft.values
          : { ...draft.values, customer: textOf(from.customer) },
        lines: {
          ...draft.lines,
          items: [
            ...(draft.lines.items ?? []).filter((row) => !isBlankLine(row)),
            ...added,
          ],
        },
      });
    } catch {
      toaster.show({ type: 'error', title: words('failed') });
    }
  };

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='sm'
        className='text-primary pointer-coarse:min-h-11'
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <ShoppingCart aria-hidden />
        {words('button')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size='sm'
          header={
            <OverlayHeader
              lead={<TileLead icon={ShoppingCart} tone='blue' />}
              eyebrow={t('sales.screens.delivery.kind')}
              title={words('button')}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: words('add'),
                disabled: !chosen.length,
                onClick: () => void take(),
              }}
            />
          }
        >
          <FormSection description={words(customer ? 'hintCustomer' : 'hint')}>
            {found.length === 0 ? (
              <p className='py-4 text-13 text-muted-foreground'>{words('empty')}</p>
            ) : (
              <ul className='divide-y'>
                {found.map((one) => (
                  <li key={one.id}>
                    <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                      <input
                        type='checkbox'
                        className='size-4 accent-primary'
                        checked={chosen.includes(one.id)}
                        onChange={(event) =>
                          setChosen(
                            event.target.checked
                              ? [...chosen, one.id]
                              : chosen.filter((id) => id !== one.id),
                          )
                        }
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='block font-medium tabular-nums'>{one.number}</span>
                        {!customer && one.customerName ? (
                          <span className='block text-13 break-words text-muted-foreground'>
                            {one.customerName}
                          </span>
                        ) : null}
                      </span>
                      <span className='text-13 whitespace-nowrap text-muted-foreground tabular-nums'>
                        {one.deliveryDate ? words('dueOn', { date: dayText(one.deliveryDate) }) : ''}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </FormSection>
        </FormDialog>
      ) : null}
    </>
  );
}
