/**
 * "Lấy từ đơn bán": pick a confirmed sales order; its lines are then picked in the box "Tạo lệnh sản xuất" every path from a
 * sales order opens.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { DocDialog } from '#components/document-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { WORK_ORDER_PATH } from './model.js';

export function FromSalesOrderButton(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const text = (key: string): string => t(`manufacturingShort.wo.${key}`);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const q = useSettled(typed);
  const [order, setOrder] = useState<string>();
  const close = (): void => {
    setOpen(false);
    setOrder(undefined);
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
            disabled: !order,
            onSelect: () => {
              close();
              void navigate(
                `${WORK_ORDER_PATH}/new?source=salesOrder:${encodeURIComponent(order!)}`,
              );
            },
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
            }}
          />
          <div className='mt-3 grid max-h-80 gap-1 overflow-y-auto'>
            {(orders.data?.data.items ?? []).map((row) => (
              <button
                key={String(row.id)}
                type='button'
                aria-pressed={order === row.id}
                className='flex min-h-11 items-center gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted aria-pressed:border-primary'
                onClick={() => setOrder(String(row.id))}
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
          </div>
        </DocDialog>
      ) : null}
    </>
  );
}
