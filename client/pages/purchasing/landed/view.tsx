import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocView,
  DocumentFrame,
  type DocMetaItem,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import { PAYMENT_PATH } from '../config.js';
import { ChargesTable, usePaySources } from './charges.js';
import {
  draftOfLanded,
  sourcePath,
  type Checks,
  type PreviewItem,
  type Reminder,
  type ReceivingType,
} from './model.js';
import { ResultTable, isPartial } from './result-table.js';
import { Reminders } from './reminders.js';

/** The stored lines of a confirmed voucher as the result table reads them; the price fields are absent when hidden. */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export function storedItems(
  record: Readonly<Record<string, unknown>>,
): PreviewItem[] {
  const rows =
    (record.lines as Record<string, Record<string, unknown>[]> | undefined)
      ?.items ?? [];
  const known = (value: unknown): number | undefined =>
    value === undefined || value === null ? undefined : numberOf(value);
  return rows.map((row) => ({
    receiptType: textOf(row.receiptType) as ReceivingType,
    receiptId: textOf(row.receiptId),
    receiptNumber: textOf(row.receiptNumber),
    receiptItemId: textOf(row.receiptItemId),
    itemCode: textOf(row.itemCode),
    itemName: textOf(row.itemName),
    warehouse: textOf(row.warehouse) || null,
    uom: textOf(row.uom) || null,
    lineQty: numberOf(row.lineQty),
    receivedQty: numberOf(row.receivedQty),
    remainingQty:
      row.remainingQty === null || row.remainingQty === undefined
        ? null
        : numberOf(row.remainingQty),
    amountBefore: known(row.amountBefore),
    total: known(row.total),
    toStock: known(row.toStock) ?? null,
    toIssued: known(row.toIssued) ?? null,
    rateBefore: known(row.rateBefore),
    rateAfter: known(row.rateAfter),
  }));
}

/**
 * A confirmed or cancelled voucher: the charges as they were, what each line took and the price before and after, as the
 * confirmation kept them (mock `phan-bo-chi-phi-duyet`). Nothing is worked out here.
 */
export function LandedDetails({
  record,
  checks,
  supplierName,
}: {
  readonly record: Readonly<Record<string, unknown>>;
  readonly checks: Checks | undefined;
  readonly supplierName: (id: string) => string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { companyCurrency } = usePurchaseDefaults();
  const money = useMoney(companyCurrency, companyCurrency);
  const sources = usePaySources(false);
  const draft = draftOfLanded(record);
  const receipts = draft.lines.receipts ?? [];
  const charges = draft.lines.charges ?? [];
  const items = storedItems(record);
  const partial = isPartial(items);
  const priced = items.some((item) => item.total !== undefined);
  const figure = (value: number | string): string =>
    formatAmount(String(value), i18n.language);
  const names = [
    ...new Set(receipts.flatMap((row) => row.values.supplierName ?? [])),
  ];
  const firstDay = receipts
    .map((row) => row.values.receiptDate ?? '')
    .filter(Boolean)
    .sort()[0];
  const facts: DocMetaItem[] = [
    {
      key: 'receipts',
      label: t('purchasingLanded.fields.receipts'),
      value: (
        <span className='inline-flex flex-wrap gap-x-2'>
          {receipts.map((row) => (
            <Link
              key={row.key}
              to={sourcePath(
                row.values.receiptType as ReceivingType,
                row.values.receiptId ?? '',
              )}
              className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
            >
              {row.values.receiptNumber}
            </Link>
          ))}
        </span>
      ),
    },
    {
      key: 'supplier',
      label: t('purchasingScreens.supplier'),
      value: names.join(', '),
      strong: true,
    },
    ...(firstDay
      ? [
          {
            key: 'day',
            label: t('purchasingLanded.facts.received'),
            value: dayText(firstDay),
            strong: true,
          },
        ]
      : []),
    {
      key: 'posted',
      label: t('purchasingLanded.facts.posted'),
      value: dayText(draft.values.postingDate ?? ''),
      strong: true,
    },
  ];
  const reminders: readonly Reminder[] = checks?.reminders ?? [];
  const cancelBlocked = checks?.buttons.cancel.reason;
  const slipNumbers = new Map(
    (checks?.slips ?? []).map((one) => [one.chargeId, one.number]),
  );
  const id = textOf(record.id);

  return (
    <DocumentFrame
      summary={names}
      top={<DocView facts meta={facts} />}
      lines={
        <div className='grid min-w-0 gap-5'>
          <section className='grid min-w-0 gap-3' data-slot='landed-charges'>
            <h3 className='text-14 font-semibold'>
              {t('purchasingLanded.charges.title')}
            </h3>
            <ChargesTable
              rows={charges.map((row) => ({
                ...row,
                values: {
                  ...row.values,
                  paymentNumber:
                    slipNumbers.get(row.key) ?? row.values.paymentNumber ?? '',
                },
              }))}
              problems={{}}
              sources={sources}
              idPrefix='purchase-landed'
              tableId='purchasing.landedCharges'
              supplierName={supplierName}
              payHref={
                record.status === 'approved'
                  ? (supplier) =>
                      `${PAYMENT_PATH}/new?supplier=${encodeURIComponent(supplier)}`
                  : undefined
              }
              slipHref={(rowId) =>
                `purchasing/landedCosts/${encodeURIComponent(id)}/charges/${encodeURIComponent(rowId)}/slip`
              }
            />
          </section>
          {cancelBlocked ? (
            <div
              role='alert'
              data-slot='landed-cancel-locked'
              className='flex items-start gap-2 rounded-lg border border-tone-amber-border bg-tone-amber-surface px-3 py-2 text-13'
            >
              <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
              <p>
                {t(`docs.errors.${cancelBlocked}`, {
                  ...checks?.buttons.cancel.metadata,
                  defaultValue: t('purchasingLanded.cancelLocked'),
                })}
              </p>
            </div>
          ) : null}
          <Reminders list={reminders} />
          {items.length ? (
            <section className='grid min-w-0 gap-3' data-slot='landed-result'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <h3 className='text-14 font-semibold'>
                  {t('purchasingLanded.result.title')}
                </h3>
                <span className='text-13 text-muted-foreground'>
                  {t(
                    `purchasingLanded.distribute.by.${textOf(record.distributeBy) || 'amount'}`,
                  )}
                </span>
              </div>
              <ResultTable
                items={items}
                tableId='purchasing.landedResultView'
              />
            </section>
          ) : null}
        </div>
      }
      totals={
        priced ? (
          <PropertyGroup
            title={t(
              partial
                ? 'purchasingLanded.side.splitTitle'
                : 'purchasingLanded.side.lotTitle',
            )}
          >
            {partial ? (
              <>
                <FigureRow
                  label={t('purchasingLanded.side.inStock')}
                  value={figure(numberOf(record.totalToStock))}
                />
                <FigureRow
                  label={t('purchasingLanded.side.issued')}
                  value={figure(numberOf(record.totalToIssued))}
                />
                <FigureRow
                  big
                  label={t('purchasingLanded.side.totalCharges')}
                  value={money(numberOf(record.totalCharges))}
                />
              </>
            ) : (
              <>
                <FigureRow
                  label={t('purchasingLanded.side.goods')}
                  value={figure(
                    items.reduce(
                      (all, item) => all + (item.amountBefore ?? 0),
                      0,
                    ),
                  )}
                />
                <FigureRow
                  label={t('purchasingLanded.side.extra')}
                  value={figure(numberOf(record.totalCharges))}
                />
                <FigureRow
                  big
                  label={t('purchasingLanded.side.after')}
                  value={money(
                    items.reduce(
                      (all, item) => all + (item.amountBefore ?? 0),
                      0,
                    ) + numberOf(record.totalCharges),
                  )}
                />
              </>
            )}
          </PropertyGroup>
        ) : undefined
      }
      totalsWide
      placement='page'
    />
  );
}
