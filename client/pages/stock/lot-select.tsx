import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

/** A lot that can leave a warehouse, as `GET /api/stock/trace/batches` says it. */
export interface Lot {
  readonly batchNo: string;
  readonly warehouse: string;
  readonly qty: number;
  readonly expiryDate: string | null;
  readonly daysLeft: number | null;
  readonly active: boolean;
}

const AUTO = '__first-expiring__';

/**
 * The lot of a line that takes goods out: left empty, the server takes the lot that expires first (`suggestBatches`); else
 * one of the lots the line's warehouse holds, with its last day and what is left. Never a cost.
 */
export function LotSelect({
  id,
  itemCode,
  warehouse,
  value,
  onChange,
  label,
  invalid,
}: {
  readonly id: string;
  readonly itemCode: string;
  readonly warehouse: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly label: string;
  readonly invalid?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const read = useListData<{
    data: { rows: readonly Lot[]; uomName: string | null };
  }>(`stock/trace/batches?itemCode=${encodeURIComponent(itemCode)}`, {
    active: Boolean(itemCode),
  });
  const lots = (read.data?.data.rows ?? []).filter(
    (lot) =>
      lot.warehouse === warehouse &&
      lot.qty > 0 &&
      lot.active &&
      (lot.daysLeft === null || lot.daysLeft >= 0),
  );
  const unit = read.data?.data.uomName ?? '';
  const quantity = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 3,
  });
  const auto = t('saleInvoiceShort.lotAuto');
  const chosen = lots.find((lot) => lot.batchNo === value);
  return (
    <Select
      value={value || AUTO}
      onValueChange={(next) =>
        onChange(next === AUTO ? '' : String(next ?? ''))
      }
      items={[
        { value: AUTO, label: auto },
        ...lots.map((lot) => ({ value: lot.batchNo, label: lot.batchNo })),
        ...(value && !chosen ? [{ value, label: value }] : []),
      ]}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        data-slot='lot-select'
        className='w-full min-w-0 pointer-coarse:h-11'
      >
        <span className='flex min-w-0 flex-1 items-baseline gap-2'>
          <span className='truncate'>
            <SelectValue />
          </span>
          {chosen?.expiryDate ? (
            <span className='truncate text-12 text-muted-foreground'>
              {t('saleInvoiceShort.lotUntil', {
                date: dayText(chosen.expiryDate),
              })}
            </span>
          ) : null}
        </span>
      </SelectTrigger>
      <SelectContent className='min-w-80'>
        <SelectItem value={AUTO}>{auto}</SelectItem>
        {lots.map((lot) => (
          <SelectItem key={lot.batchNo} value={lot.batchNo}>
            <span className='flex w-full min-w-0 items-baseline justify-between gap-4 tabular-nums'>
              <span className='font-medium'>{lot.batchNo}</span>
              <span className='text-muted-foreground'>
                {lot.expiryDate
                  ? t('saleInvoiceShort.lotUntil', {
                      date: dayText(lot.expiryDate),
                    })
                  : ''}
              </span>
              <span>{`${quantity.format(lot.qty)} ${unit}`}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
