import { useTranslation } from '@nocobase/i18n/client';
import { Plus, X } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import type { LineDraft } from '../../catalogs/form-model.js';
import { useSettled } from '../shared-hooks.js';
import { receiptRow, type SourceChoice } from './model.js';

/**
 * "Phiếu nhận" of a voucher: the receipts and the stock invoices it shares into, as chips; the list offers the confirmed
 * ones that brought goods in, newest first.
 */
export function ReceiptsPicker({
  rows,
  onChange,
  id,
  invalid,
}: {
  readonly rows: readonly LineDraft[];
  /** Absent: the receipts are read. */
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly id: string;
  readonly invalid?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const read = useListData<{ data: { rows: readonly SourceChoice[] } }>(
    `purchasing/landedCosts/sources?${new URLSearchParams(q ? { q } : {}).toString()}`,
    { active: open && onChange !== undefined, keepPreviousData: true },
  );
  const taken = new Set(rows.map((row) => row.key));
  const offered = (read.data?.data.rows ?? []).filter(
    (one) => !taken.has(`${one.receiptType}:${one.receiptId}`),
  );
  return (
    <div
      id={id}
      data-slot='landed-receipts'
      aria-invalid={invalid || undefined}
      className='flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border bg-background px-2 py-1 aria-invalid:border-destructive pointer-coarse:min-h-11'
    >
      {rows.map((row) => (
        <span
          key={row.key}
          className='inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-13 font-medium tabular-nums'
        >
          {row.values.receiptNumber}
          {onChange ? (
            <button
              type='button'
              aria-label={t('purchasingLanded.receipts.remove', {
                number: row.values.receiptNumber ?? '',
              })}
              className='-mr-1 inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground pointer-coarse:size-11'
              onClick={() =>
                onChange(rows.filter((one) => one.key !== row.key))
              }
            >
              <X aria-hidden className='size-3.5' />
            </button>
          ) : null}
        </span>
      ))}
      {onChange ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='text-primary pointer-coarse:min-h-11'
              />
            }
          >
            <Plus data-icon='inline-start' />
            {rows.length
              ? t('purchasingLanded.receipts.addMore')
              : t('purchasingLanded.receipts.pick')}
          </PopoverTrigger>
          <PopoverContent align='start' className='w-[min(26rem,90vw)] p-2'>
            <Input
              autoFocus
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={t('purchasingLanded.receipts.search')}
              aria-label={t('purchasingLanded.receipts.search')}
              className='mb-2 pointer-coarse:h-11'
            />
            {!read.data && !read.error ? (
              <Skeleton className='h-16 w-full' />
            ) : offered.length ? (
              <ul
                className='max-h-72 divide-y overflow-y-auto'
                data-slot='landed-receipt-list'
              >
                {offered.map((one) => (
                  <li key={`${one.receiptType}:${one.receiptId}`}>
                    <button
                      type='button'
                      className='flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 px-2 py-1.5 text-left text-13 hover:bg-muted'
                      onClick={() => {
                        onChange([...rows, receiptRow(one)]);
                        setOpen(false);
                        setTyped('');
                      }}
                    >
                      <span className='font-semibold tabular-nums'>
                        {one.number}
                      </span>
                      <span className='min-w-0 flex-1 truncate text-muted-foreground'>
                        {one.supplierName}
                      </span>
                      <span className='text-muted-foreground tabular-nums'>
                        {dayText(one.date)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='px-2 py-3 text-center text-13 text-muted-foreground'>
                {t('purchasingLanded.receipts.empty')}
              </p>
            )}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
