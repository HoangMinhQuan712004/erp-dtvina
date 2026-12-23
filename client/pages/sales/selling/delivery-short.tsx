/**
 * The short delivery note (`fullEntry` off; chủ dự án 2026-12-22, storage/ui-workflow/qt-bo-o/mau-phieu-giao.png): the pieces
 * the draft of a short project adds to the selling frame. The full note, a confirmed note and a return keep theirs.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';
import { foldSearchText } from '#lib/search-text';
import { cn } from '#lib/utils';

import type { LineDraft } from '../../catalogs/form-model.js';
import { serialsNeeded, serialsOf } from './delivery-serials.js';

// ---- Lô ----------------------------------------------------------------------------------------------------------------

interface Lot {
  readonly batchNo: string;
  readonly expiryDate: string | null;
  readonly qty: number;
}

/**
 * "Lô" of a line: left empty, the lot that expires first goes at confirmation (`suggestBatches`); else one of the lots the
 * line's warehouse holds. A lot the line no longer may take (another warehouse, another item) is dropped.
 */
export function LotCell({
  id,
  itemCode,
  warehouse,
  factor,
  unit,
  value,
  expiry,
  invalid,
  onChange,
}: {
  readonly id: string;
  readonly itemCode: string;
  readonly warehouse: string;
  readonly factor: number;
  readonly unit: string;
  readonly value: string;
  /** The expiry of the chosen lot, as the note's figures say it, until the list is read. */
  readonly expiry?: string | null;
  readonly invalid?: boolean;
  readonly onChange: (next: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const place = `${itemCode}|${warehouse}`;
  const [read, setRead] = useState<{
    readonly place: string;
    readonly lots: readonly Lot[];
  }>();
  useEffect(() => {
    if (!itemCode || !warehouse) return;
    let live = true;
    void api
      .request<{ data: readonly Lot[] }>({
        path: 'sales/deliveryLots',
        query: { item: itemCode, warehouse },
      })
      .then(
        ({ data }) =>
          live && setRead({ place: `${itemCode}|${warehouse}`, lots: data }),
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, itemCode, warehouse]);
  const lots = read?.place === place ? read.lots : undefined;
  // Only a change of item or warehouse drops a lot: a saved draft keeps what it names.
  const sinceRef = useRef(place);
  useEffect(() => {
    if (sinceRef.current === place || !lots) return;
    sinceRef.current = place;
    if (value && !lots.some((lot) => lot.batchNo === value)) onChange('');
  }, [place, lots, value, onChange]);
  const quantity = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 6,
  });
  const words = (date: string | null | undefined): string =>
    date ? t('sales.deliveryShort.expires', { date: dayText(date) }) : '';
  const auto: Lot = { batchNo: '', expiryDate: null, qty: 0 };
  const options = [auto, ...(lots ?? [])];
  const current =
    options.find((lot) => lot.batchNo === value) ??
    (value ? { batchNo: value, expiryDate: expiry ?? null, qty: 0 } : auto);
  const label = t('sales.deliveryShort.lot');
  return (
    <Combobox
      items={options}
      value={current}
      isItemEqualToValue={(a: Lot, b: Lot) => a.batchNo === b.batchNo}
      itemToStringLabel={(lot: Lot) => lot.batchNo}
      filter={(lot: Lot, query: string) =>
        foldSearchText(lot.batchNo || t('sales.deliveryShort.auto')).includes(
          foldSearchText(query.trim()),
        )
      }
      onValueChange={(next: Lot | null) => {
        if (next) onChange(next.batchNo);
      }}
    >
      <ComboboxTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        render={
          <Button
            type='button'
            variant='outline'
            className='h-auto min-h-8 w-full min-w-0 justify-between py-1 font-normal whitespace-normal pointer-coarse:min-h-11'
          />
        }
      >
        <span className='flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-left'>
          <span
            className={cn(
              'min-w-0 break-words',
              !current.batchNo && 'text-muted-foreground',
            )}
          >
            {current.batchNo || t('sales.deliveryShort.auto')}
          </span>
          {current.batchNo && current.expiryDate ? (
            <span className='text-12 text-muted-foreground tabular-nums'>
              {words(current.expiryDate)}
            </span>
          ) : null}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='w-[min(24rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-[max(var(--anchor-width),min(22rem,calc(100vw-2rem)))]'>
        <ComboboxInput
          aria-label={t('sales.deliveryShort.findLot')}
          placeholder={t('sales.deliveryShort.findLot')}
          showTrigger={false}
          className='pointer-coarse:h-11'
        />
        <ComboboxEmpty>{t('sales.deliveryShort.noLot')}</ComboboxEmpty>
        <ComboboxList className='max-h-72'>
          {(lot: Lot) => (
            <ComboboxItem
              key={lot.batchNo || 'auto'}
              value={lot}
              className='pointer-coarse:min-h-11'
            >
              {lot.batchNo ? (
                <span className='flex w-full min-w-0 items-baseline justify-between gap-3'>
                  <span className='min-w-0 break-words'>{lot.batchNo}</span>
                  <span className='text-muted-foreground tabular-nums'>
                    {words(lot.expiryDate)}
                  </span>
                  <span className='whitespace-nowrap tabular-nums'>
                    {`${quantity.format(Math.floor((lot.qty / factor) * 1e6) / 1e6)} ${unit}`}
                  </span>
                </span>
              ) : (
                <span>{t('sales.deliveryShort.auto')}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** The serial numbers of a line as a cell: how many of how many, and the scan box behind it (only with "Số sê-ri" on). */
export function SerialCell({
  id,
  row,
  onScan,
}: {
  readonly id: string;
  readonly row: LineDraft;
  readonly onScan: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      id={id}
      type='button'
      variant='outline'
      className='w-full justify-start font-normal tabular-nums pointer-coarse:min-h-11'
      onClick={onScan}
    >
      {t('sales.screens.delivery.draft.serialOf', {
        have: serialsOf(row.values.serialNo).length,
        need: serialsNeeded(row),
      })}
    </Button>
  );
}
