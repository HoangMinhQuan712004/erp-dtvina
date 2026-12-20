import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocErrorStrip,
  DocField,
  DocLines,
  DocumentFrame,
  DocView,
  useOpenRowControl,
  type DocDetail,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { useBuyingReads } from '#hooks/use-buying-reads';
import { useRateDateNote } from '#hooks/use-exchange-rate';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { compute, NO_CONTEXT } from '../../accounting/invoices/calc.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { numberOf } from '../model.js';
import { useItemTaxRows, useOrderDraft } from '../order/use-order-draft.js';
import {
  useManyCurrencies,
  useMoney,
  usePurchaseDefaults,
} from '../shared-hooks.js';
import { QUOTATION_KEY, type QuotationViewData } from './model.js';
import { QuoteBarRow, type QuoteBar } from './shared-fields.js';
import { formErrors, useHeadCells } from './head-cells.js';

const PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=supplier]]:col-span-2';

const OPTIONAL = [
  'quotationNumber',
  'deliveryDays',
  'paymentTermsTemplate',
  'taxesAndCharges',
  'remarks',
] as const;

export interface QuotationFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the quotation is read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  readonly facts?: readonly DocMetaItem[];
  /** What has been ordered of a confirmed quotation. */
  readonly view?: QuotationViewData;
  readonly note?: ReactNode;
  readonly bar?: QuoteBar;
}

/**
 * Báo giá nhà cung cấp, laid out as the purchase order with fewer fields. Enter in a price moves to the price of the next
 * line, so a paper quotation is typed without the mouse.
 */
export function QuotationFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  status,
  facts,
  view,
  note,
  bar,
}: QuotationFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noStock = useFeatureOff('stock');
  const defaults = usePurchaseDefaults();
  const manyCurrencies = useManyCurrencies(defaults.companyCurrency);
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const reads = useBuyingReads();
  const live = Boolean(onChange) && status === 'draft';
  const {
    rateMissing,
    setValues,
    patchRow,
    pickSupplier,
    pickCurrency,
    pickDate,
    pickItem,
    pickTemplate,
    addRow,
    removeRow,
  } = useOrderDraft(draft, onChange, defaults.companyCurrency);
  const { byName, label, cell, dateCell, optional } = useHeadCells({
    docType: QUOTATION_KEY,
    description,
    draft,
    refs,
    idPrefix,
    problems,
    setValues,
  });
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const currency = values.currency || defaults.companyCurrency;
  const foreign = currency !== defaults.companyCurrency;
  const money = useMoney(currency, defaults.companyCurrency);
  const rateDate = useRateDateNote({
    from:
      live && reads !== 'pending' ? values.currency || undefined : undefined,
    buying: reads !== 'accounting',
    to: defaults.companyCurrency,
    date: values.transactionDate,
    value: values.conversionRate,
    forType: QUOTATION_KEY,
    side: 'forBuying',
  });
  const figure = (value: number | string): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1e6) / 1e6),
      i18n.language,
    );
  const lineFields = description.lines.find(
    (line) => line.key === 'items',
  )?.fields;
  const lineField = (name: string) =>
    lineFields?.find((field) => field.name === name);
  // The "Giá" information group: without it the server leaves the price columns out of the description.
  const prices = Boolean(lineField('rate'));

  const itemTaxes = useItemTaxRows(
    live ? items.map((row) => row.values.itemTaxTemplate ?? '') : [],
  );
  const figures = useMemo(() => {
    if (!live || !prices) return undefined;
    const result = compute(draft, {
      ...NO_CONTEXT,
      kind: 'purchase',
      roundingMethod: defaults.roundingMethod as 'bankers',
      itemTaxTemplates: itemTaxes,
    });
    return result.ok ? result.computed.calculation : undefined;
  }, [live, prices, draft, itemTaxes, defaults.roundingMethod]);

  const amountOf = (row: LineDraft): number =>
    live
      ? (figures?.items.find((item) => item.key === row.key)?.amount ?? 0)
      : numberOf(row.values.amount);
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );
  const errorOf = (index: number, name: string) =>
    problems[`lines.items.${index}.${name}`];
  const ordering = new Map(view?.lines.map((line) => [line.id, line]));
  const showOrdered = !live && !noStock && Boolean(view?.orders.length);

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: 'minmax(10rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: t('purchasingScreens.order.qty'),
      role: 'quantity',
      width: live ? '6rem' : '5.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('purchasingScreens.unitColumn'),
      role: 'text',
      width: live ? '6.5rem' : 'minmax(3.5rem,7rem)',
      card: 'pair',
    },
    ...(prices
      ? [
          {
            key: 'rate',
            header: t('purchasingScreens.order.rate'),
            role: live ? ('rate' as const) : ('amount' as const),
            width: live ? '8rem' : '6rem',
            card: 'pair' as const,
          },
          {
            key: 'amount',
            header: t('purchasingScreens.order.amount'),
            role: 'amount' as const,
            width: '7rem',
            card: 'pair' as const,
          },
        ]
      : []),
    ...(showOrdered
      ? [
          {
            key: 'ordered',
            header: t('purchasingQuotes.quotation.ordered'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
  ];

  const renderCell = (
    row: LineDraft,
    key: string,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${key}`);
    const read = (node: ReactNode) => (
      <span className='flex min-h-8 w-full items-center justify-end gap-1 tabular-nums'>
        {node}
      </span>
    );
    switch (key) {
      case 'item': {
        const field = lineField('itemCode');
        return (
          <div className={cn('min-w-0', !live && 'pt-1.5')}>
            {live && field ? (
              <DocControl
                docType={QUOTATION_KEY}
                field={field}
                line='items'
                id={id}
                label={t(field.title)}
                value={row.values.itemCode ?? ''}
                onChange={(next) => pickItem(row.key, next)}
                head={row.values}
                refs={refs}
                invalid={Boolean(errorOf(index, 'itemCode'))}
                clearable={false}
                bare
                placeholder={t('purchasingScreens.pickItem')}
              />
            ) : (
              <span className='break-words'>{itemName(row)}</span>
            )}
          </div>
        );
      }
      // The quantity holds only its number; the unit is the next column (owner 2026-12-19, record-layout rule 22b).
      case 'qty':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, qty: next }))
            }
            unit='number'
            label={t('purchasingScreens.order.qty')}
            invalid={Boolean(errorOf(index, 'qty'))}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : (
          read(<>{figure(row.values.qty ?? 0)}</>)
        );
      case 'uom':
        return live ? (
          <ItemUnitSelect
            id={`${id}-unit`}
            itemId={row.values.itemCode || undefined}
            value={row.values.uom ?? ''}
            label={t('catalogs.fields.uom')}
            onChange={(next, factor) =>
              patchRow(row.key, (held) => ({
                ...held,
                uom: next,
                conversionFactor: String(factor ?? 1),
                rate: '',
                priceListRate: '',
              }))
            }
            className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
          />
        ) : (
          <span className='flex min-h-8 items-center'>
            {uoms.name(row.values.uom)}
          </span>
        );
      case 'rate':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.rate ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({
                ...held,
                rate: next,
                priceListRate: '',
              }))
            }
            unit='money'
            label={t('purchasingScreens.order.rate')}
            column='rate'
            invalid={Boolean(errorOf(index, 'rate'))}
            className='pointer-coarse:h-11'
          />
        ) : (
          read(figure(row.values.rate ?? 0))
        );
      case 'amount':
        return row.values.itemCode
          ? read(<span className='font-semibold'>{figure(amountOf(row))}</span>)
          : null;
      case 'ordered': {
        const held = ordering.get(row.key);
        return held
          ? read(
              held.orderedQty > 0 ? (
                <span
                  className={cn(
                    held.remainingQty <= 0 &&
                      'font-medium text-tone-green-foreground',
                  )}
                >
                  {figure(held.orderedQty)}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {t('purchasingQuotes.none')}
                </span>
              ),
            )
          : null;
      }
      default:
        return null;
    }
  };

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    const names = prices
      ? ['discountPercentage', 'itemTaxTemplate', 'leadTimeDays', 'description']
      : ['leadTimeDays', 'description'];
    for (const name of names) {
      const field = lineField(name);
      if (!field) continue;
      if (!live) {
        const value = row.values[name];
        // A discount of nothing and a description that is the item's name say nothing.
        if (
          !value ||
          (name === 'discountPercentage' && !numberOf(value)) ||
          (name === 'description' && value === itemName(row))
        )
          continue;
        found.push({
          key: name,
          label: t(field.title),
          kind: 'info',
          value:
            name === 'itemTaxTemplate'
              ? String(refs?.itemTaxTemplate?.[value]?.name ?? '')
              : value,
        });
        continue;
      }
      const id = fieldId(idPrefix, `items-${index}-${name}`);
      const error = errorOf(index, name);
      found.push({
        key: name,
        label: t(field.title),
        kind: 'edit',
        group: t('purchasingScreens.details.goods'),
        node: (
          <DocField label={t(field.title)} error={error} htmlFor={id}>
            <DocControl
              docType={QUOTATION_KEY}
              field={field}
              line='items'
              id={id}
              label={t(field.title)}
              value={row.values[name] ?? ''}
              onChange={(next) =>
                patchRow(row.key, (held) => ({ ...held, [name]: next }))
              }
              head={row.values}
              refs={refs}
              invalid={Boolean(error)}
              clearable
            />
          </DocField>
        ),
      });
    }
    return found;
  };

  const errors = formErrors(t, problems, label, { items }, openRow.set);

  const top = live ? (
    <div data-slot='purchase-quotation-fields' className={BAND_FRAME}>
      <div className={cn(BAND_ROW, PAIRS)}>
        {cell('supplier', { required: true, onPick: pickSupplier })}
        {dateCell('transactionDate', { required: true, onPick: pickDate })}
        {dateCell('validTill')}
        {(manyCurrencies || foreign) && byName.has('currency') ? (
          <DocField
            name='currency'
            label={label('currency')}
            error={problems.currency}
            htmlFor={fieldId(idPrefix, 'currency')}
          >
            <CurrencyField
              id={fieldId(idPrefix, 'currency')}
              label={label('currency')}
              value={values.currency ?? ''}
              invalid={Boolean(problems.currency)}
              clearable={false}
              onChange={pickCurrency}
            />
          </DocField>
        ) : null}
        {foreign ? (
          <DocField
            name='conversionRate'
            label={label('conversionRate')}
            hint={rateDate}
            required
            error={
              problems.conversionRate ??
              (rateMissing
                ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
                : undefined)
            }
            htmlFor={fieldId(idPrefix, 'conversionRate')}
          >
            <NumberCell
              id={fieldId(idPrefix, 'conversionRate')}
              value={values.conversionRate ?? ''}
              onChange={(next) => setValues({ conversionRate: next })}
              unit='number'
              label={label('conversionRate')}
              invalid={rateMissing}
            />
          </DocField>
        ) : null}
      </div>
    </div>
  ) : (
    <div data-slot='purchase-quotation-fields' className='min-w-0'>
      <DocView facts meta={facts ?? []} />
    </div>
  );

  const net = figures ? figures.netTotal : numberOf(values.netTotal);
  const grand = figures ? figures.grandTotal : numberOf(values.grandTotal);
  const taxRows = (draft.lines.taxes ?? []).map((row, index) => ({
    key: row.key,
    name: row.values.description || t('purchasingScreens.tax'),
    rate: row.values.rate,
    amount: figures
      ? (figures.taxes[index]?.taxAmountAfterDiscountAmount ?? 0)
      : numberOf(row.values.taxAmountAfterDiscountAmount),
  }));
  const totals = prices ? (
    <PropertyGroup title={t('purchasingScreens.order.groups.money')}>
      <FigureRow
        name='net'
        label={t('purchasingScreens.order.net')}
        value={money(net)}
      />
      {taxRows.map((tax) => (
        <FigureRow
          key={tax.key}
          name={`tax-${tax.key}`}
          label={
            tax.rate && !tax.name.includes('%')
              ? `${tax.name} ${figure(tax.rate)}%`
              : tax.name
          }
          value={money(tax.amount)}
        />
      ))}
      <FigureRow
        big
        name='total'
        label={t('purchasingScreens.order.total')}
        value={money(grand)}
      />
    </PropertyGroup>
  ) : null;

  const shown = OPTIONAL.filter((name) => values[name]);
  const readValue = (name: string): string =>
    name === 'paymentTermsTemplate'
      ? String(refs?.paymentTermsTemplate?.[values[name]]?.name ?? '')
      : name === 'taxesAndCharges'
        ? String(refs?.taxesAndCharges?.[values[name]]?.name ?? '')
        : values[name];
  const other = (
    <PropertyGroup
      title={t('purchasingScreens.order.groups.other')}
      empty={!live && !shown.length}
    >
      {live
        ? OPTIONAL.filter((name) => prices || name !== 'taxesAndCharges').map(
            (name) =>
              optional(
                name,
                t(`purchasingQuotes.hints.${name}`),
                name === 'taxesAndCharges' ? pickTemplate : undefined,
              ),
          )
        : shown.map((name) => (
            <ReadRow key={name} label={label(name)} long={name === 'remarks'}>
              {readValue(name)}
            </ReadRow>
          ))}
    </PropertyGroup>
  );

  const lines = (
    <>
      {note}
      <div data-slot='purchase-quotation-lines' className='min-w-0'>
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          rows={items.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={(row, column, index) =>
            renderCell(row, column.key, index)
          }
          renderDetails={details}
          cellDeps={[
            t,
            i18n.language,
            refs,
            live,
            figures,
            problems,
            view,
            uoms.rows,
          ]}
          addLabel={live ? t('purchasingScreens.addLine') : undefined}
          onAdd={live ? addRow : undefined}
          onRemove={live ? (row) => removeRow(row.id) : undefined}
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('purchasingScreens.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) => itemName(row)}
        />
      </div>
    </>
  );

  return (
    <DocumentFrame
      summary={[
        String(refs?.supplier?.[values.supplier ?? '']?.name ?? ''),
        values.transactionDate ? dayText(values.transactionDate) : '',
        prices && grand ? money(grand) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={totals}
      totalsWide
      placement='page'
      afterAside
      after={other}
      bar={
        bar ? (
          <QuoteBarRow bar={bar} errors={errors} count={items.length} />
        ) : undefined
      }
    />
  );
}
