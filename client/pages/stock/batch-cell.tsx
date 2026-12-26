import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';

interface BatchOption {
  readonly batchNo: string;
  /** Null for a person who may not read the stock ledger. */
  readonly unitCost: number | null;
  readonly qty: number;
  readonly receiptVoucherNo: string | null;
  readonly receiptDate?: string | null;
  readonly expiryDate?: string | null;
}

interface BatchCellProps {
  readonly id: string;
  readonly itemCode: string;
  /** The warehouse the lot is in or goes to: its lots with stock come first in the list. */
  readonly warehouse: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  /** A receipt may name a lot that does not exist yet; every other voucher must pick one of the existing lots. */
  readonly canCreate: boolean;
  readonly invalid?: boolean;
  readonly label: string;
  /** The unit the lot's quantity is counted in, written after it. */
  readonly unit?: string;
  /** What the lines above already take from each lot (quantity, and the number of the last such line), so the list says what is left after them. */
  readonly taken?: ReadonlyMap<
    string,
    { readonly qty: number; readonly line: number }
  >;
  /** Tells the screen the lot now chosen (its stock and its one price), or null when none is: the row's stock and rate come from it. */
  readonly onResolve?: (
    lot: { readonly qty: number; readonly unitCost: number } | null,
  ) => void;
  /** What the empty box of a picking voucher says (the short form: the lots take themselves). */
  readonly placeholder?: string;
}

const isPast = (day: string): boolean =>
  day < new Date().toLocaleDateString('en-CA');

/** The Lô cell of a voucher line: a text box that suggests the item's lots (with stock and price) and, on a receipt, accepts a new number. */
export function BatchCell({
  id,
  itemCode,
  warehouse,
  value,
  onChange,
  canCreate,
  invalid,
  label,
  unit = '',
  taken,
  onResolve,
  placeholder,
}: BatchCellProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  // Quantities and costs in the person's own number format ("0,56 kg"), never the raw dot of a JS number.
  const quantity = new Intl.NumberFormat(language, {
    maximumFractionDigits: 3,
  });
  const money = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const api = useApiClient();
  const listId = useId();
  const [options, setOptions] = useState<readonly BatchOption[]>([]);
  useEffect(() => {
    if (!itemCode) return;
    let live = true;
    const query = new URLSearchParams({
      itemCode,
      withStock: canCreate ? '0' : '1',
    });
    if (warehouse) query.set('warehouse', warehouse);
    void api
      .request<{ data: readonly BatchOption[] }>({
        path: `stock/batches?${query.toString()}`,
      })
      .then(({ data }) => {
        if (live) setOptions(data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, itemCode, warehouse, canCreate]);
  const shown = itemCode ? options : [];
  const chosenLot = shown.find((option) => option.batchNo === value);
  const resolveRef = useRef(onResolve);
  useEffect(() => {
    resolveRef.current = onResolve;
  });
  const lotQty = chosenLot?.qty;
  const lotCost = chosenLot?.unitCost;
  useEffect(() => {
    resolveRef.current?.(
      lotQty === undefined || lotCost === undefined || lotCost === null
        ? null
        : { qty: lotQty, unitCost: lotCost },
    );
  }, [lotQty, lotCost]);
  // A lot past its date is said on the line as soon as it is picked or scanned, before the confirm refuses it.
  const expiry = chosenLot?.expiryDate;
  const expired =
    expiry && isPast(expiry) ? (
      <span
        className='pr-3 pl-3.5 text-xs font-semibold text-destructive'
        data-slot='batch-expired'
      >
        {t('stockScreens.entry.batch.expired', { date: dayText(expiry) })}
      </span>
    ) : null;
  if (!canCreate) {
    // An issue, a transfer or a count picks one of the lots that exist; the list says what each holds and costs.
    return (
      <span
        className='flex w-full flex-col items-stretch gap-0.5'
        data-slot='batch-cell'
      >
        <ChoiceCombobox
          id={id}
          label={label}
          value={value}
          options={shown.map((option) => {
            const date = option.receiptDate ? dayText(option.receiptDate) : '';
            const before = taken?.get(option.batchNo);
            return {
              value: option.batchNo,
              label: option.batchNo,
              note: before
                ? t('stockScreens.entry.batch.optionAfter', {
                    date,
                    qty: quantity.format(
                      Math.round((option.qty - before.qty) * 1000) / 1000,
                    ),
                    unit,
                    line: before.line,
                  })
                : t('stockScreens.entry.batch.option', {
                    date,
                    qty: quantity.format(option.qty),
                    unit,
                  }),
              side:
                // A lot of an item not priced lot by lot carries no price of its own: nothing is written, never "0".
                !option.unitCost
                  ? undefined
                  : t('stockScreens.entry.batch.unitCost', {
                      cost: money.format(option.unitCost),
                    }),
            };
          })}
          placeholder={
            placeholder ?? t('stockScreens.entry.batch.pickPlaceholder')
          }
          onChange={onChange}
          invalid={invalid}
          className='pointer-coarse:h-11'
          footer={
            <p className='px-2 py-1.5 text-xs text-muted-foreground'>
              {t('stockScreens.entry.batch.help')}
            </p>
          }
        />
        {expired}
      </span>
    );
  }
  return (
    <span className='flex w-full flex-col items-stretch gap-0.5'>
      <Input
        id={id}
        list={listId}
        value={value}
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={
          canCreate
            ? t('stockScreens.entry.batch.newPlaceholder')
            : t('stockScreens.entry.batch.pickPlaceholder')
        }
        onChange={(event) => onChange(event.target.value)}
        className='pointer-coarse:h-11'
      />
      <datalist id={listId}>
        {shown.map((option) => (
          <option key={option.batchNo} value={option.batchNo}>
            {!option.unitCost
              ? `${quantity.format(option.qty)} ${unit}`.trim()
              : t('stockScreens.entry.batch.optionPlain', {
                  qty: quantity.format(option.qty),
                  unit,
                  cost: money.format(option.unitCost),
                })}
          </option>
        ))}
      </datalist>
      {expired}
    </span>
  );
}
