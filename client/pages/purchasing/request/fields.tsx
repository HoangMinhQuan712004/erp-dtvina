import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useMemo,
  useRef,
  useEffect,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocumentFrame,
  DocView,
  DOC_INVALID_CLASS,
  focusDocField,
  useOpenRowControl,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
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
import { OptionalRow } from '../optional-row.js';
import { useItemFacts, useRecordReader } from '../shared-hooks.js';
import { REQUEST_KEY } from './model.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
export const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/** On a phone the head's fields stand two to a row (as the purchase order). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=purpose]]:col-span-2';

export interface RequestFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the request is read only (cancelled, or a viewer without the right to edit). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    /** On a phone a draft's send step stands in the bar beside "Lưu nháp". */
    readonly send?: {
      readonly label: string;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    };
  };
}

/** What a person's choice brings with it on a line: the unit it is bought or kept in. */
function useRequestDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
) {
  const api = useApiClient();
  const record = useRecordReader();
  // Written by each choice before the next render, so two answers in a row build on each other.
  const nowRef = useRef(draft);
  useEffect(() => {
    nowRef.current = draft;
  });
  const commit = (change: (held: CatalogDraft) => CatalogDraft): void => {
    const next = change(nowRef.current);
    nowRef.current = next;
    onChange?.(next);
  };
  const setValues = (patch: Record<string, string>): void =>
    commit((held) => ({ ...held, values: { ...held.values, ...patch } }));
  const items = (): readonly LineDraft[] => nowRef.current.lines.items ?? [];
  const setItems = (next: readonly LineDraft[]): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, items: next } }));
  const patchRow = (
    key: string,
    change: (held: LineDraft['values']) => LineDraft['values'],
  ): void =>
    setItems(
      items().map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  const pickItem = (key: string, id: string): void => {
    patchRow(key, () => ({ itemCode: id }));
    if (!id) return;
    void Promise.all([
      record('item', id),
      api
        .request<{
          data: Record<string, { units: { uom: string; factor: number }[] }>;
        }>({ path: `documents/item/units?ids=${encodeURIComponent(id)}` })
        .then((answer) => answer.data[id]?.units ?? [])
        .catch(() => []),
    ]).then(([found, units]) => {
      if (!found) return;
      const stockUom = textOf(found.uom);
      const bought =
        (nowRef.current.values.purpose || 'purchase') === 'purchase';
      const uom = (bought ? textOf(found.purchaseUom) : '') || stockUom;
      patchRow(key, (held) =>
        held.itemCode !== id
          ? held
          : {
              ...held,
              itemName: textOf(found.name),
              itemGroup: textOf(found.itemGroup),
              stockUom,
              uom,
              conversionFactor: String(
                units.find((unit) => unit.uom === uom)?.factor ?? 1,
              ),
            },
      );
    });
  };
  return {
    setValues,
    patchRow,
    pickItem,
    addRow: (): void =>
      setItems([...items(), { key: newLineKey(items().length), values: {} }]),
    removeRow: (key: string): void =>
      setItems(items().filter((row) => row.key !== key)),
  };
}

/**
 * Yêu cầu vật tư being written: the add form and the draft, in the frame of the purchase order. An approved request is
 * drawn by `RequestProgress`, from the server's figures.
 */
export function RequestFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  bar,
}: RequestFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noStock = useFeatureOff('stock');
  const noAccounting = useFeatureOff('accounting');
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const live = Boolean(onChange);
  const { setValues, patchRow, pickItem, addRow, removeRow } = useRequestDraft(
    draft,
    onChange,
  );
  const values = draft.values;
  const purpose = values.purpose || 'purchase';
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const facts = useItemFacts(
    items.map((row) => row.values.itemCode ?? ''),
    values.setWarehouse ?? '',
    live && !noStock,
  );
  const figure = (value: number | string): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1e6) / 1e6),
      i18n.language,
    );

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const label = (name: string): string => {
    if (name === 'setWarehouse' && purpose === 'issue')
      return t('purchasingScreens.request.issueWarehouse');
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemCode');
    if (!live || !field)
      return <span className='break-words'>{itemName(row)}</span>;
    return (
      <DocControl
        docType={REQUEST_KEY}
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
    );
  };

  const stockCell = (row: LineDraft): ReactNode => {
    const fact = facts.get(row.values.itemCode ?? '');
    if (!fact) return null;
    return (
      <span className='tabular-nums'>
        {figure(fact.stockQty)}{' '}
        <span className='text-muted-foreground'>
          {uoms.name(row.values.stockUom || fact.stockUom)}
        </span>
      </span>
    );
  };

  // The quantity holds only its number; the unit is the next column (owner 2026-12-19, record-layout rule 22b).
  const qtyCell = (row: LineDraft, index: number, id: string): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={row.values.qty ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, qty: next }))
        }
        unit='number'
        label={t('purchasingScreens.request.need')}
        invalid={Boolean(errorOf(index, 'qty'))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>{figure(row.values.qty ?? 0)}</span>
    );

  const uomCell = (row: LineDraft, id: string): ReactNode =>
    live ? (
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
      <span>{uoms.name(row.values.uom || row.values.stockUom)}</span>
    );

  const supplierCell = (
    row: LineDraft,
    index: number,
    id: string,
  ): ReactNode => {
    const field = lineField('supplier');
    if (!field) return null;
    return live ? (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        line='items'
        id={id}
        label={t('purchasingScreens.request.supplier')}
        value={row.values.supplier ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, supplier: next }))
        }
        head={row.values}
        refs={refs}
        invalid={Boolean(errorOf(index, 'supplier'))}
        clearable
        bare={Boolean(row.values.supplier)}
        placeholder={t('purchasingScreens.request.supplierHint')}
        className='w-full min-w-0'
      />
    ) : (
      <span className='break-words'>
        {String(refs?.supplier?.[row.values.supplier ?? '']?.name ?? '')}
      </span>
    );
  };

  const hasStock =
    live &&
    !noStock &&
    items.some((row) => facts.has(row.values.itemCode ?? ''));
  const buying = purpose === 'purchase';

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: 'minmax(10.5rem,1fr)',
      keepFloor: true,
    },
    ...(hasStock
      ? [
          {
            key: 'stock',
            header: t('purchasingScreens.request.stock'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('purchasingScreens.request.need'),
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
    ...(buying
      ? [
          {
            key: 'supplier',
            header: t('purchasingScreens.request.supplier'),
            role: 'text' as const,
            width: '14rem',
            card: 'full' as const,
          },
        ]
      : []),
  ];

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'stock':
        return stockCell(row);
      case 'qty':
        return qtyCell(row, index, id);
      case 'uom':
        return uomCell(row, id);
      case 'supplier':
        return supplierCell(row, index, id);
      default:
        return null;
    }
  };

  const idOf = (index: number, key: string): string =>
    fieldId(idPrefix, `items-${index}-${key}`);

  const editCard = (row: LineDraft, index: number): ReactNode => (
    <div className='grid gap-2 text-13'>
      {hasStock && facts.has(row.values.itemCode ?? '') ? (
        <div className='flex flex-wrap justify-between gap-x-3'>
          <span className='text-muted-foreground'>
            {t('purchasingScreens.request.stock')}
          </span>
          {stockCell(row)}
        </div>
      ) : null}
      <div className='min-w-0'>
        <div className='mb-1 text-12 text-muted-foreground'>
          {t('purchasingScreens.request.need')}
        </div>
        {qtyCell(row, index, idOf(index, 'qty'))}
      </div>
      {buying ? (
        <div className='min-w-0'>
          <div className='mb-1 text-12 text-muted-foreground'>
            {t('purchasingScreens.request.supplier')}
          </div>
          {supplierCell(row, index, idOf(index, 'supplier'))}
        </div>
      ) : null}
    </div>
  );

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    const general = t('purchasingScreens.details.goods');
    if (!live) {
      const info = (key: string, name: string, value: string): void => {
        if (value) found.push({ key, label: name, kind: 'info', value });
      };
      info(
        'description',
        t('purchasingScreens.details.description'),
        row.values.description !== itemName(row)
          ? (row.values.description ?? '')
          : '',
      );
      info(
        'scheduleDate',
        label('scheduleDate'),
        dayText(row.values.scheduleDate || values.scheduleDate || ''),
      );
      return found;
    }
    const control = (name: string, group: string, title?: string): void => {
      const field = lineField(name);
      if (!field) return;
      const id = idOf(index, name);
      const error = errorOf(index, name);
      const text = title ?? t(field.title);
      found.push({
        key: name,
        label: text,
        kind: 'edit',
        group,
        node: (
          <DocField label={text} error={error} htmlFor={id}>
            <DocControl
              docType={REQUEST_KEY}
              field={field}
              line='items'
              id={id}
              label={text}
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
    };
    control('scheduleDate', general);
    if (!noStock) control('warehouse', general);
    if (purpose === 'transfer') control('fromWarehouse', general);
    control('description', general);
    const other = t('purchasingScreens.details.other');
    control('project', other);
    if (!noAccounting) {
      control('costCenter', other);
      control('expenseAccount', other);
    }
    return found;
  };

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = items[Number(line[1])];
      const field = lineField(line[2]);
      return {
        field: row?.key ?? path,
        label: t('purchasingScreens.rowError', {
          row: Number(line[1]) + 1,
          field: field ? t(field.title) : line[2],
          message,
        }),
        reveal: () => {
          if (row) openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const control = (name: string): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        id={id}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={(next) => setValues({ [name]: next })}
        head={values}
        refs={refs}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        clearable={name === 'remarks'}
        oneLine={name === 'remarks'}
        clamp={1}
        className='w-full min-w-0'
      />
    );
  };
  const cell = (name: string, required = false): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <div className='min-w-0 [&>*]:max-w-full'>{control(name)}</div>
      </DocField>
    ) : null;
  const dateCell = (
    name: 'transactionDate' | 'scheduleDate',
    required: boolean,
  ): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DatePicker
          id={fieldId(idPrefix, name)}
          label={label(name)}
          value={values[name] ?? ''}
          onChange={(next) => setValues({ [name]: next })}
          clearable={false}
          className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
        />
      </DocField>
    ) : null;

  const headFacts: DocMetaItem[] = [
    {
      key: 'purpose',
      label: label('purpose'),
      value: t(`purchasingDocs.options.purpose.${purpose}`),
    },
    {
      key: 'needed',
      label: label('scheduleDate'),
      value: dayText(values.scheduleDate ?? ''),
    },
    ...(!noStock && values.setWarehouse
      ? [
          {
            key: 'warehouse',
            label: label('setWarehouse'),
            value: warehouses.name(values.setWarehouse),
          },
        ]
      : []),
  ];

  const top = live ? (
    <div data-slot='purchase-request-fields' className={BAND_FRAME}>
      <div className={cn(BAND_ROW, PHONE_PAIRS)}>
        {/* Kho off: only a request to buy, so there is nothing to choose. */}
        {noStock ? null : cell('purpose', true)}
        {dateCell('scheduleDate', true)}
        {!noStock && purpose === 'transfer'
          ? cell('setFromWarehouse', true)
          : null}
        {noStock ? null : cell('setWarehouse', purpose !== 'purchase')}
      </div>
    </div>
  ) : (
    <div data-slot='purchase-request-fields' className='min-w-0'>
      <DocView facts meta={headFacts} />
    </div>
  );

  const other = live ? (
    <PropertyGroup title={t('purchasingScreens.request.other')}>
      {byName.has('transactionDate') ? (
        <OptionalRow
          name='transactionDate'
          label={label('transactionDate')}
          hint={t('purchasingScreens.request.dateHint')}
          value={values.transactionDate ? dayText(values.transactionDate) : ''}
          error={problems.transactionDate}
          control={
            <DatePicker
              id={fieldId(idPrefix, 'transactionDate')}
              label={label('transactionDate')}
              value={values.transactionDate ?? ''}
              onChange={(next) => setValues({ transactionDate: next })}
              clearable={false}
              className='w-full min-w-0'
            />
          }
        />
      ) : null}
      <OptionalRow
        name='remarks'
        label={label('remarks')}
        hint={t('purchasingScreens.request.remarksHint')}
        value={values.remarks ?? ''}
        error={problems.remarks}
        control={control('remarks')}
      />
    </PropertyGroup>
  ) : values.remarks ? (
    <PropertyGroup title={t('purchasingScreens.request.other')}>
      <ReadRow label={label('remarks')} long>
        {values.remarks}
      </ReadRow>
    </PropertyGroup>
  ) : null;

  const lines = (
    <div data-slot='purchase-request-lines' className='min-w-0'>
      <DocLines<LineDraft & { readonly id: string }>
        mode={live ? 'edit' : 'view'}
        rows={items.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        renderCell={(row, column, index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <div
              className={cn(CARD_NAME, row.values.itemCode && '[&_svg]:hidden')}
            >
              {itemCell(row, index, idOf(index, 'item'))}
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'item' || column.key === 'supplier'
                  ? 'min-w-0'
                  : 'flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11',
                !live && column.key === 'item' && 'pt-1.5 pointer-coarse:pt-3',
              )}
            >
              {renderCell(row, column, index)}
            </div>
          )
        }
        cardBody={(row, index) => (live ? editCard(row, index) : undefined)}
        renderDetails={(row, index) => details(row, index)}
        cellDeps={[
          t,
          i18n.language,
          refs,
          live,
          facts,
          problems,
          purpose,
          warehouses.rows,
          uoms.rows,
          values.scheduleDate,
          values.setWarehouse,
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
  );

  return (
    <DocumentFrame
      summary={[
        t(`purchasingDocs.options.purpose.${purpose}`),
        values.scheduleDate ? dayText(values.scheduleDate) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={other}
      totalsWide
      placement='page'
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            send={bar.send}
            busy={bar.busy}
            summary={
              items.length > 0
                ? t('purchasingScreens.lineCount', { count: items.length })
                : undefined
            }
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
