import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { DocDialog } from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { useRefusedPrice } from '../../sales/selling/use-refused-price.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { textOf } from '../../catalogs/form-model.js';
import { ORDER_KEY } from '../config.js';
import { newLineKey, numberOf } from '../model.js';

interface EditLine {
  readonly key: string;
  readonly id?: string;
  readonly values: Readonly<Record<string, string>>;
}

/**
 * "Sửa số lượng, giá" of an approved order (ERPNext's "Update Items", `POST /api/purchasing/orders/:id/updateItems`):
 * the whole list of lines is sent; a kept line keeps its item and unit, one with goods received cannot be removed.
 */
export function UpdateItemsDialog({
  recordId,
  number,
  record,
  description,
  refs,
  prices,
  onClose,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly description: DocumentTypeDescription;
  readonly refs?: CatalogRefs;
  readonly prices: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const price = useRefusedPrice((key) => `update-rate-${key}`);
  const stored = (
    (record.lines as Record<string, Record<string, unknown>[]> | undefined)
      ?.items ?? []
  ).map((line) => ({
    key: textOf(line.id),
    id: textOf(line.id),
    values: Object.fromEntries(
      [
        'itemCode',
        'itemName',
        'qty',
        'uom',
        'rate',
        'scheduleDate',
        'receivedQty',
        'invoicedQty',
      ].map((name) => [name, textOf(line[name])]),
    ),
  }));
  const [rows, setRows] = useState<readonly EditLine[]>(stored);
  const itemField = description.lines
    .find((line) => line.key === 'items')
    ?.fields.find((field) => field.name === 'itemCode');
  const patch = (key: string, next: Record<string, string>): void =>
    setRows((held) =>
      held.map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...next } } : row,
      ),
    );
  const dirty = JSON.stringify(rows) !== JSON.stringify(stored);

  async function save(): Promise<void> {
    const path = `purchasing/orders/${encodeURIComponent(recordId)}/updateItems`;
    const kept = rows.filter((row) => row.values.itemCode);
    const before = new Map(stored.map((row) => [row.id, row.values]));
    const json = {
      lines: kept.map((row) => {
        const was = row.id ? before.get(row.id) : undefined;
        return {
          ...(row.id ? { id: row.id } : { itemCode: row.values.itemCode }),
          qty: numberOf(row.values.qty),
          ...(row.values.uom && !row.id ? { uom: row.values.uom } : {}),
          ...(row.values.scheduleDate
            ? { scheduleDate: row.values.scheduleDate }
            : {}),
          // An untouched price is left to the order; a typed one is sent.
          // An emptied price goes as 0 and is refused (#287); an untouched one stays with the order.
          ...(prices &&
          (row.values.rate ?? '') !== (was?.rate ?? '') &&
          (was || row.values.rate)
            ? { rate: numberOf(row.values.rate) }
            : {}),
        };
      }),
    };
    setBusy(true);
    setFailure(undefined);
    price.clear();
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      price.point(
        error,
        kept.map((row) => row.key),
      );
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      };
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found.reason ?? ''}`, {
              ...found.metadata,
              defaultValue: t('purchasingScreens.order.update.failed'),
            }),
      );
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
    toaster.show({
      type: 'success',
      title: t('purchasingScreens.order.update.done', { number }),
    });
    onClose();
  }

  const name = (row: EditLine): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );

  return (
    <DocDialog
      open
      onClose={onClose}
      size='lg'
      title={t('purchasingScreens.order.update.title', { number })}
      busy={busy}
      dirty={dirty}
      primary={{
        label: t('purchasingScreens.order.update.save'),
        onSelect: () => void save(),
        disabled: !dirty,
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <ul className='grid gap-3'>
          {rows.map((row, index) => {
            const received = numberOf(row.values.receivedQty);
            return (
              <li
                key={row.key}
                className='grid gap-2 border-b pb-3'
                data-slot='update-line'
              >
                <div className='flex items-start gap-2'>
                  <div className='min-w-0 flex-1'>
                    {!row.id && itemField ? (
                      <DocControl
                        docType={ORDER_KEY}
                        field={itemField}
                        line='items'
                        id={`update-item-${index}`}
                        label={t(itemField.title)}
                        value={row.values.itemCode ?? ''}
                        onChange={(next) =>
                          patch(row.key, { itemCode: next, uom: '' })
                        }
                        head={row.values}
                        refs={refs}
                        clearable={false}
                        placeholder={t('purchasingScreens.pickItem')}
                      />
                    ) : (
                      <span className='text-sm font-medium break-words'>
                        {name(row)}
                      </span>
                    )}
                  </div>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    className='shrink-0 pointer-coarse:size-11'
                    disabled={
                      received > 0 || numberOf(row.values.invoicedQty) > 0
                    }
                    aria-label={t('purchasingScreens.removeLine', {
                      number: index + 1,
                    })}
                    onClick={() =>
                      setRows((held) =>
                        held.filter((item) => item.key !== row.key),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className='flex flex-wrap items-end gap-3'>
                  <label className='grid gap-1 text-12 text-muted-foreground'>
                    {t('purchasingScreens.order.qty')}
                    <span className='flex items-center gap-1.5'>
                      <NumberCell
                        value={row.values.qty ?? ''}
                        onChange={(next) => patch(row.key, { qty: next })}
                        unit='number'
                        label={`${t('purchasingScreens.order.qty')} ${index + 1}`}
                        className='w-24 pointer-coarse:h-11'
                      />
                      <ItemUnitSelect
                        itemId={row.values.itemCode || undefined}
                        value={row.values.uom ?? ''}
                        label={t('catalogs.fields.uom')}
                        disabled={Boolean(row.id)}
                        onChange={(uom) => patch(row.key, { uom })}
                        className='w-[5.5rem] gap-1 px-2 pointer-coarse:h-11'
                      />
                    </span>
                  </label>
                  {prices ? (
                    <label className='grid gap-1 text-12 text-muted-foreground'>
                      {t('purchasingScreens.order.rate')}
                      <NumberCell
                        value={row.values.rate ?? ''}
                        id={`update-rate-${row.key}`}
                        invalid={price.refusedKey === row.key}
                        onChange={(next) => {
                          price.clear();
                          patch(row.key, { rate: next });
                        }}
                        unit='money'
                        label={`${t('purchasingScreens.order.rate')} ${index + 1}`}
                        className='w-32 pointer-coarse:h-11'
                      />
                    </label>
                  ) : null}
                  <label className='grid gap-1 text-12 text-muted-foreground'>
                    {t('purchasingScreens.order.needed')}
                    <DatePicker
                      label={`${t('purchasingScreens.order.needed')} ${index + 1}`}
                      value={(row.values.scheduleDate ?? '').slice(0, 10)}
                      onChange={(next) =>
                        patch(row.key, { scheduleDate: next })
                      }
                      clearable={false}
                      className='w-40'
                    />
                  </label>
                  {received > 0 ? (
                    <span className='pb-2 text-12 text-muted-foreground'>
                      {t('purchasingScreens.order.update.received', {
                        qty: received,
                      })}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='justify-self-start pointer-coarse:h-11'
          onClick={() =>
            setRows((held) => [
              ...held,
              { key: newLineKey(held.length), values: {} },
            ])
          }
        >
          <Plus data-icon='inline-start' />
          {t('purchasingScreens.addLine')}
        </Button>
      </div>
    </DocDialog>
  );
}
