/** "Lấy từ đơn bán": pick an approved sales order, then one of its lines still to be made; the new order takes its item and quantity. */
import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocDialog } from '#components/document-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import {
  formatAmount,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { useSettled } from '../../purchasing/shared-hooks.js';

interface WorkItem {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly bomNumber: string | null;
  readonly pendingQty: number;
}

export function FromSalesOrderButton({
  draft,
  onChange,
}: {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.wo.${key}`, options);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const q = useSettled(typed);
  const [order, setOrder] = useState<string>();
  const [line, setLine] = useState<string>();
  const close = (): void => {
    setOpen(false);
    setOrder(undefined);
    setLine(undefined);
  };
  const filter = JSON.stringify([
    { field: 'status', op: 'eq', value: 'approved' },
  ]);
  const orders = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(
    `documents/salesOrder/records?limit=30&count=false&filter=${encodeURIComponent(filter)}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
    { active: open },
  );
  const read = useListData<{ data: readonly WorkItem[] }>(
    `manufacturing/salesOrders/${encodeURIComponent(order ?? '')}/workItems?for=workOrder`,
    { active: open && Boolean(order) },
  );
  const lines = order ? (read.data?.data ?? []) : [];
  const picked = lines.find((row) => row.lineId === line);

  const take = (): void => {
    if (!picked || !order) return;
    onChange({
      ...draft,
      values: {
        ...draft.values,
        itemId: picked.itemId,
        itemName: picked.itemName,
        bomId: '',
        uomId: '',
        qty: String(picked.pendingQty),
        salesOrderId: order,
        salesOrderLineId: picked.lineId,
      },
    });
    close();
  };

  const choice =
    'flex min-h-11 items-center gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted aria-checked:border-primary aria-checked:bg-primary/5';
  return (
    <>
      <Button
        type='button'
        variant='outline'
        // px-3: the compact theme paints an outline button with px-2.5 blue.
        className='h-[38px] px-3 pointer-coarse:h-11'
        onClick={() => setOpen(true)}
      >
        <FileText data-icon='inline-start' />
        <span className='max-sm:sr-only'>{text('fromOrder')}</span>
      </Button>
      {open ? (
        <DocDialog
          open
          size='md'
          title={text('fromOrder')}
          onClose={close}
          primary={{
            label: text('orderPick'),
            disabled: !picked,
            onSelect: take,
          }}
        >
          <Input
            autoFocus
            aria-label={text('orderSearch')}
            placeholder={text('orderSearch')}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setOrder(undefined);
              setLine(undefined);
            }}
          />
          <div className='mt-3 grid max-h-80 gap-1 overflow-y-auto'>
            {(orders.data?.data.items ?? [])
              .filter((row) => !order || row.id === order)
              .map((row) => (
                <button
                  key={String(row.id)}
                  type='button'
                  aria-pressed={order === row.id}
                  className='flex min-h-11 items-center gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted aria-pressed:border-primary'
                  onClick={() => {
                    setOrder(order === row.id ? undefined : String(row.id));
                    setLine(undefined);
                  }}
                >
                  <b className='shrink-0 tabular-nums'>{textOf(row.number)}</b>
                  <span className='min-w-0 flex-1 break-words'>
                    {textOf(row.customerName)}
                  </span>
                </button>
              ))}
            {orders.data && !orders.data.data.items.length ? (
              <p className='py-3 text-sm text-muted-foreground'>
                {text('orderNone')}
              </p>
            ) : null}
            {lines.length ? (
              <div
                role='radiogroup'
                aria-label={text('fromOrder')}
                className='grid gap-1 pl-4'
              >
                {lines.map((row) => (
                  <button
                    key={row.lineId}
                    type='button'
                    role='radio'
                    aria-checked={line === row.lineId}
                    disabled={!row.bomNumber || !(row.pendingQty > 0)}
                    className={`${choice} disabled:opacity-60`}
                    onClick={() => setLine(row.lineId)}
                  >
                    <span className='min-w-0 flex-1 break-words font-medium'>
                      {row.itemName}
                    </span>
                    <span className='shrink-0 text-13 text-muted-foreground'>
                      {row.bomNumber
                        ? text('orderLine', {
                            qty: formatAmount(
                              String(row.pendingQty),
                              i18n.language,
                            ),
                          })
                        : text('orderNoBom')}
                    </span>
                  </button>
                ))}
              </div>
            ) : order && read.data ? (
              <p className='py-2 text-sm text-muted-foreground'>
                {text('orderDone')}
              </p>
            ) : null}
          </div>
        </DocDialog>
      ) : null}
    </>
  );
}
