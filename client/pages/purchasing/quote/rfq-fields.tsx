import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocErrorStrip,
  DocLines,
  DocumentFrame,
  DocView,
  useOpenRowControl,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
  textOf,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { newLineKey, numberOf } from '../model.js';
import { useOrderDraft } from '../order/use-order-draft.js';
import { usePurchaseDefaults, useRecordReader } from '../shared-hooks.js';
import { RFQ_KEY } from './model.js';
import { QuoteBarRow, type QuoteBar } from './shared-fields.js';
import { formErrors, useHeadCells } from './head-cells.js';

const PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=deliveryWarehouse]]:col-span-2';

const OPTIONAL = ['subject', 'messageToSupplier', 'tcName', 'remarks'] as const;

export interface RfqFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the request is read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  readonly facts?: readonly DocMetaItem[];
  /** The suppliers of a confirmed request, with what each has done: over the lines. */
  readonly board?: ReactNode;
  /** Beside "Thêm dòng hàng": the lines can also come from material requests. */
  readonly addExtra?: ReactNode;
  readonly bar?: QuoteBar;
}

/** Yêu cầu báo giá, laid out as the purchase order: head, goods, the suppliers asked, and "Khác" beside. */
export function RfqFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  status,
  facts,
  board,
  addExtra,
  bar,
}: RfqFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noStock = useFeatureOff('stock');
  const defaults = usePurchaseDefaults();
  const uoms = useCatalogRows('uom');
  const record = useRecordReader();
  const openRow = useOpenRowControl();
  const live = Boolean(onChange) && status === 'draft';
  const { setValues, patchRow, pickItem, addRow, removeRow } = useOrderDraft(
    draft,
    onChange,
    defaults.companyCurrency,
  );
  const { label, dateCell, cell, optional } = useHeadCells({
    docType: RFQ_KEY,
    description,
    draft,
    refs,
    idPrefix,
    problems,
    setValues,
  });
  const values = draft.values;
  const items = draft.lines.items ?? [];
  const suppliers = draft.lines.suppliers ?? [];
  const lineFields = (key: string) =>
    description.lines.find((line) => line.key === key)?.fields ?? [];
  const figure = (value: unknown): string =>
    formatAmount(String(numberOf(value)), i18n.language);

  const setSuppliers = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, suppliers: next } });
  const patchSupplier = (key: string, patch: Record<string, string>): void =>
    setSuppliers(
      suppliers.map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...patch } } : row,
      ),
    );
  const pickSupplier = (key: string, id: string): void => {
    const next = suppliers.map((row) =>
      row.key === key ? { ...row, values: { supplier: id } } : row,
    );
    setSuppliers(next);
    if (!id) return;
    void record('supplier', id).then((found) => {
      if (!found) return;
      // The address of the supplier's page, shown so that it can be changed for this request.
      onChange?.({
        ...draft,
        lines: {
          ...draft.lines,
          suppliers: next.map((row) =>
            row.key === key
              ? {
                  ...row,
                  values: {
                    supplier: id,
                    supplierName: textOf(found.name),
                    contactPerson: textOf(found.contactPerson),
                    email: textOf(found.email),
                  },
                }
              : row,
          ),
        },
      });
    });
  };

  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );
  const supplierName = (row: LineDraft): string =>
    String(
      refs?.supplier?.[row.values.supplier ?? '']?.name ??
        row.values.supplierName ??
        '',
    );
  const errorOf = (table: string, index: number, name: string) =>
    problems[`lines.${table}.${index}.${name}`];

  const itemColumns: DocLineColumn[] = [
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
    ...(live
      ? []
      : [
          {
            key: 'needed',
            header: t('purchasingScreens.order.needed'),
            role: 'text' as const,
            width: '7rem',
            card: 'pair' as const,
          },
        ]),
  ];
  const itemCell = (row: LineDraft, key: string, index: number): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${key}`);
    if (key === 'item') {
      const field = lineFields('items').find((one) => one.name === 'itemCode');
      return (
        <div className={cn('min-w-0', !live && 'pt-1.5')}>
          {live && field ? (
            <DocControl
              docType={RFQ_KEY}
              field={field}
              line='items'
              id={id}
              label={t(field.title)}
              value={row.values.itemCode ?? ''}
              onChange={(next) => pickItem(row.key, next)}
              head={row.values}
              refs={refs}
              invalid={Boolean(errorOf('items', index, 'itemCode'))}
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
    if (key === 'needed')
      return (
        <span className='flex min-h-8 items-center justify-end tabular-nums'>
          {dayText(row.values.scheduleDate || values.scheduleDate || '')}
        </span>
      );
    // The quantity holds only its number; the unit is the next column (owner 2026-12-19, record-layout rule 22b).
    if (key === 'uom')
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
            }))
          }
          className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
        />
      ) : (
        <span className='flex min-h-8 items-center'>
          {uoms.name(row.values.uom)}
        </span>
      );
    if (!live)
      return (
        <span className='flex min-h-8 items-center justify-end tabular-nums'>
          {figure(row.values.qty)}
        </span>
      );
    return (
      <NumberCell
        id={id}
        value={row.values.qty ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, qty: next }))
        }
        unit='number'
        label={t('purchasingScreens.order.qty')}
        invalid={Boolean(errorOf('items', index, 'qty'))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    );
  };

  const supplierColumns: DocLineColumn[] = [
    {
      key: 'supplier',
      header: t('purchasingScreens.supplier'),
      role: 'name',
      width: 'minmax(10rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'email',
      header: t('purchasingQuotes.rfq.email'),
      role: 'text',
      width: 'minmax(10rem,1fr)',
      card: 'full',
    },
    {
      key: 'sendEmail',
      header: t('purchasingQuotes.rfq.sendEmail'),
      role: 'text',
      width: '5rem',
      card: 'full',
    },
  ];
  const supplierCell = (
    row: LineDraft,
    key: string,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `suppliers-${index}-${key}`);
    if (key === 'supplier') {
      const field = lineFields('suppliers').find(
        (one) => one.name === 'supplier',
      );
      return field ? (
        <DocControl
          docType={RFQ_KEY}
          field={field}
          line='suppliers'
          id={id}
          label={t(field.title)}
          value={row.values.supplier ?? ''}
          onChange={(next) => pickSupplier(row.key, next)}
          head={row.values}
          refs={refs}
          invalid={Boolean(errorOf('suppliers', index, 'supplier'))}
          clearable={false}
          bare
          clamp={1}
          placeholder={t('purchasingQuotes.rfq.pickSupplier')}
        />
      ) : null;
    }
    if (key === 'email')
      return (
        <Input
          id={id}
          type='email'
          aria-label={t('purchasingQuotes.rfq.email')}
          autoComplete='off'
          className='pointer-coarse:h-11'
          value={row.values.email ?? ''}
          placeholder={t('purchasingQuotes.rfq.noEmail')}
          onChange={(event) =>
            patchSupplier(row.key, { email: event.target.value })
          }
        />
      );
    return (
      <label className='flex min-h-8 w-full items-center justify-center gap-2 pointer-coarse:min-h-11'>
        <input
          type='checkbox'
          className='size-4 accent-primary'
          aria-label={t('purchasingQuotes.rfq.sendEmail')}
          checked={row.values.sendEmail !== 'false'}
          onChange={(event) =>
            patchSupplier(row.key, {
              sendEmail: event.target.checked ? 'true' : 'false',
            })
          }
        />
      </label>
    );
  };

  const errors = formErrors(
    t,
    problems,
    label,
    { items, suppliers },
    openRow.set,
  );

  const top = live ? (
    <div data-slot='purchase-rfq-fields' className={BAND_FRAME}>
      <div className={cn(BAND_ROW, PAIRS)}>
        {dateCell('transactionDate', { required: true })}
        {dateCell('scheduleDate')}
        {noStock ? null : cell('deliveryWarehouse')}
      </div>
    </div>
  ) : (
    <div data-slot='purchase-rfq-fields' className='min-w-0'>
      <DocView facts meta={facts ?? []} />
    </div>
  );

  const filled = OPTIONAL.filter((name) => values[name]);
  const other = (
    <PropertyGroup
      title={t('purchasingScreens.order.groups.other')}
      empty={!live && !filled.length}
    >
      {live
        ? OPTIONAL.map((name) =>
            optional(name, t(`purchasingQuotes.hints.${name}`)),
          )
        : filled.map((name) => (
            <ReadRow
              key={name}
              label={label(name)}
              long={name === 'remarks' || name === 'messageToSupplier'}
            >
              {name === 'tcName'
                ? String(refs?.termsAndConditions?.[values[name]]?.name ?? '')
                : values[name]}
            </ReadRow>
          ))}
    </PropertyGroup>
  );

  const rows = (table: readonly LineDraft[]) =>
    table.map((row) => ({ ...row, id: row.key }));

  const lines = (
    <div className='grid min-w-0 gap-5'>
      {board}
      <div data-slot='purchase-rfq-lines' className='min-w-0'>
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          rows={rows(items)}
          columns={itemColumns}
          renderCell={(row, column, index) => itemCell(row, column.key, index)}
          cellDeps={[t, i18n.language, refs, live, problems, uoms.rows]}
          addLabel={live ? t('purchasingScreens.addLine') : undefined}
          addExtra={live ? addExtra : undefined}
          onAdd={live ? addRow : undefined}
          onRemove={live ? (row) => removeRow(row.id) : undefined}
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('purchasingScreens.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) => itemName(row)}
        />
      </div>
      {live ? (
        <section
          data-slot='purchase-rfq-suppliers'
          className='grid min-w-0 gap-2'
        >
          <h3 className='text-sm font-semibold'>
            {t('purchasingQuotes.rfq.suppliers')}
          </h3>
          <DocLines<LineDraft & { readonly id: string }>
            mode='edit'
            rows={rows(suppliers)}
            columns={supplierColumns}
            renderCell={(row, column, index) =>
              supplierCell(row, column.key, index)
            }
            cellDeps={[t, refs, problems]}
            addLabel={t('purchasingQuotes.rfq.addSupplier')}
            onAdd={() =>
              setSuppliers([
                ...suppliers,
                { key: newLineKey(suppliers.length), values: {} },
              ])
            }
            onRemove={(row) =>
              setSuppliers(suppliers.filter((one) => one.key !== row.id))
            }
            rowLabel={(_row, index) =>
              t('purchasingScreens.rowLabel', { number: index + 1 })
            }
            rowTitle={(row) => supplierName(row)}
          />
        </section>
      ) : null}
    </div>
  );

  return (
    <DocumentFrame
      summary={[
        values.transactionDate ? dayText(values.transactionDate) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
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
