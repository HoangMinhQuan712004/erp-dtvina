import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import type { ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import { Button } from '#components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';

import { formatAmount, type CatalogDraft } from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../model.js';
import { ChargesTable, usePaySources } from './charges.js';
import { blankCharge } from './model.js';

const SPLITS = ['amount', 'qty'] as const;

/** Whether the receipt type carries typed charges: its table is gone while "Chi phí mua hàng" or Kho is off. */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export const hasReceiptCharges = (
  description: DocumentTypeDescription | undefined,
): boolean =>
  Boolean(description?.lines.some((line) => line.key === 'charges'));

/**
 * "Chi phí giao hàng" on a goods receipt (mock `phieu-nhan-tren-phieu`): freight and handling typed where the goods are
 * counted, shared into the accepted goods when the receipt is confirmed. With none typed it is one button, no empty table.
 */
export function ReceiptCharges({
  draft,
  onChange,
  problems,
  idPrefix,
  recordId,
  supplierName,
}: {
  readonly draft: CatalogDraft;
  /** Absent: the receipt is confirmed or read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly idPrefix: string;
  readonly recordId?: string;
  readonly supplierName?: (id: string) => string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const sources = usePaySources(onChange !== undefined);
  const rows = draft.lines.charges ?? [];
  const by = draft.values.chargeDistributeBy === 'qty' ? 'qty' : 'amount';
  const setRows = (next: CatalogDraft['lines'][string]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, charges: next } });
  if (!rows.length) {
    if (!onChange) return null;
    return (
      <div data-slot='receipt-charges-add'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='text-primary pointer-coarse:min-h-11'
          onClick={() =>
            setRows([
              {
                ...blankCharge(newLineKey(0)),
                values: { ...blankCharge('').values, chargeType: '' },
              },
            ])
          }
        >
          <Plus data-icon='inline-start' />
          {t('purchasingLanded.receipt.add')}
        </Button>
      </div>
    );
  }
  const total = rows.reduce((all, row) => all + numberOf(row.values.amount), 0);
  return (
    <section
      className='grid min-w-0 gap-3'
      data-slot='receipt-charges'
      aria-label={t('purchasingLanded.receipt.title')}
    >
      <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2'>
        <h3 className='text-14 font-semibold'>
          {t('purchasingLanded.receipt.title')}
        </h3>
        <div className='flex flex-wrap items-center gap-2 text-13'>
          <span className='text-muted-foreground'>
            {t('purchasingLanded.receipt.split')}
          </span>
          <ToggleGroup
            value={[by]}
            variant='outline'
            size='sm'
            spacing={0}
            disabled={!onChange}
            aria-label={t('purchasingLanded.receipt.split')}
            onValueChange={(next) => {
              const chosen = next[0];
              if (chosen && onChange)
                onChange({
                  ...draft,
                  values: { ...draft.values, chargeDistributeBy: chosen },
                });
            }}
          >
            {SPLITS.map((value) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className='min-h-9 px-3 data-pressed:z-10 data-pressed:border-primary data-pressed:bg-primary/10 data-pressed:text-primary pointer-coarse:min-h-11'
              >
                {t(`purchasingLanded.distribute.${value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      <ChargesTable
        rows={rows}
        onChange={onChange ? setRows : undefined}
        problems={problems}
        sources={sources}
        idPrefix={idPrefix}
        tableId='purchasing.receiptCharges'
        firstType=''
        supplierName={supplierName}
        slipHref={
          recordId
            ? (rowId) =>
                `purchasing/landedCosts/receipts/${encodeURIComponent(recordId)}/charges/${encodeURIComponent(rowId)}/slip`
            : undefined
        }
      />
      <p className='text-right text-13 font-semibold tabular-nums'>
        {t('purchasingLanded.receipt.total', {
          amount: formatAmount(String(total), i18n.language),
        })}
      </p>
    </section>
  );
}
