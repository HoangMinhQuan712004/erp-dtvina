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
import { TakeChoices, type TakeColumn } from './take-choices.js';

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
  readonly customer?: string;
  readonly poNo?: string;
  readonly progressDelivered?: number | string;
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
  short,
}: {
  /** The short delivery note: an outline button and the orders in a table (cards on a phone). */
  readonly short?: boolean;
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
  // One note goes to one customer.
  const mixed =
    !customer &&
    new Set(
      found
        .filter((one) => chosen.includes(one.id))
        .map((one) => one.customer ?? one.customerName),
    ).size > 1;
  const column = (
    key: string,
    value: (one: Waiting) => string,
    end?: boolean,
  ): TakeColumn<Waiting> => ({
    key,
    title: t(`sales.deliveryShort.take.choice.${key}`),
    value,
    end,
  });
  const day = (value: string | undefined): string =>
    value ? dayText(value) : '';
  const orderColumns = [
    column('number', (one) => one.number ?? ''),
    ...(customer
      ? []
      : [column('customer', (one: Waiting) => one.customerName ?? '')]),
    column('poNo', (one) => one.poNo ?? ''),
    column('date', (one) => day(one.transactionDate)),
    column('delivery', (one) => day(one.deliveryDate)),
    column(
      'delivered',
      (one) => `${Math.round(Number(one.progressDelivered ?? 0))}%`,
      true,
    ),
  ];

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
      const values = draft.values.customer
        ? draft.values
        : { ...draft.values, customer: textOf(from.customer) };
      // The short note carries the order's warehouse, receiver and address into boxes still empty.
      const carried = short
        ? Object.fromEntries(
            ['setWarehouse', 'contactPerson', 'shippingAddress']
              .filter((name) => !values[name] && textOf(from[name]))
              .map((name) => [name, textOf(from[name])]),
          )
        : {};
      onChange({
        ...draft,
        values: { ...values, ...carried },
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
        variant={short ? 'outline' : 'ghost'}
        size='sm'
        className={
          short
            ? 'pointer-coarse:min-h-11'
            : 'text-primary pointer-coarse:min-h-11'
        }
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <ShoppingCart aria-hidden />
        {short ? t('sales.deliveryShort.take.title') : words('button')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size={short ? 'lg' : 'sm'}
          header={
            <OverlayHeader
              lead={<TileLead icon={ShoppingCart} tone='blue' />}
              eyebrow={t('sales.screens.delivery.kind')}
              title={
                short ? t('sales.deliveryShort.take.title') : words('button')
              }
            />
          }
          footer={
            <OverlayFooter
              note={
                mixed
                  ? t('sales.deliveryShort.take.mixed')
                  : short
                    ? t('sales.deliveryShort.take.onlyRemaining')
                    : undefined
              }
              primary={{
                label: short
                  ? t('sales.deliveryShort.take.count', {
                      count: chosen.length,
                    })
                  : words('add'),
                disabled: !chosen.length || mixed,
                onClick: () => void take(),
              }}
            />
          }
        >
          <FormSection
            description={
              short && customer
                ? t('sales.deliveryShort.take.ofCustomer')
                : words(customer ? 'hintCustomer' : 'hint')
            }
          >
            {found.length === 0 ? (
              <p className='py-4 text-13 text-muted-foreground'>
                {words('empty')}
              </p>
            ) : short ? (
              <TakeChoices
                rows={found}
                columns={orderColumns}
                chosen={chosen}
                onChosen={setChosen}
              />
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
                        <span className='block font-medium tabular-nums'>
                          {one.number}
                        </span>
                        {!customer && one.customerName ? (
                          <span className='block text-13 break-words text-muted-foreground'>
                            {one.customerName}
                          </span>
                        ) : null}
                      </span>
                      <span className='text-13 whitespace-nowrap text-muted-foreground tabular-nums'>
                        {one.deliveryDate
                          ? words('dueOn', { date: dayText(one.deliveryDate) })
                          : ''}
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
