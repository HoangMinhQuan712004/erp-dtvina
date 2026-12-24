import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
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
    <ChoiceCombobox
      id={id}
      label={label}
      value={value || AUTO}
      options={[
        { value: AUTO, label: auto },
        ...lots.map((lot) => ({
          value: lot.batchNo,
          label: lot.batchNo,
          note: lot.expiryDate
            ? t('saleInvoiceShort.lotUntil', { date: dayText(lot.expiryDate) })
            : undefined,
          side: `${quantity.format(lot.qty)} ${unit}`,
        })),
        ...(value && !chosen ? [{ value, label: value }] : []),
      ]}
      onChange={(next) => onChange(next === AUTO ? '' : next)}
      invalid={invalid}
      triggerProps={{ 'data-slot': 'lot-select' }}
      display={
        chosen?.expiryDate ? (
          <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
            <span>{chosen.batchNo}</span>
            <span className='text-12 text-muted-foreground'>
              {t('saleInvoiceShort.lotUntil', {
                date: dayText(chosen.expiryDate),
              })}
            </span>
          </span>
        ) : undefined
      }
      className='pointer-coarse:h-11'
    />
  );
}
