import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useRef,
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
  focusDocField,
  useOpenRowControl,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
import { RecordRefLink } from '#components/record-ref-link';
import { ItemUnitSelect } from '#components/item-unit-select';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { BatchCell } from '../../stock/batch-cell.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import { useNoMoney } from '../price-group.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import { EntryShortForm } from './entry-short.js';
import { PaperShortForm } from './short.js';
import {
  ENTRY_KEY,
  followHeadWarehouse,
  TRANSFER_KEY,
  type PaperType,
} from './model.js';
import { paperProblems } from './problems.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

export interface PaperFieldsProps {
  readonly type: PaperType;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the paper is read only (it is confirmed, or the viewer may not edit). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** The number of the order the paper is for, for its link; the id is in the draft's `workOrderId`. */
  readonly orderNumber?: string;
  /** The new paper's own choice of order; given only while one is being made, which is when the short form is drawn. */
  readonly orderPicker?: ReactNode;
  /** What the order still needs of each item (the hint under a material), by item id; only on an issue being written. */
  readonly needs?: ReadonlyMap<
    string,
    { readonly need: number; readonly done: number }
  >;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    readonly send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    };
  };
}

/** What a choice or a typed value does to the draft: written before the next render, so two answers in a row build on each other. */
function usePaperDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
  table: 'items' | 'costs',
) {
  const record = useRecordReader();
  const nowRef = useRef(draft);
  useEffect(() => {
    nowRef.current = draft;
  });
  const commit = (change: (held: CatalogDraft) => CatalogDraft): void => {
    const next = change(nowRef.current);
    nowRef.current = next;
    onChange?.(next);
  };
  const rows = (): readonly LineDraft[] => nowRef.current.lines[table] ?? [];
  const setRows = (next: readonly LineDraft[]): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, [table]: next } }));
  const patchRow = (key: string, patch: Record<string, string>): void =>
    setRows(
      rows().map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...patch } } : row,
      ),
    );
  return {
    setValues: (patch: Record<string, string>): void =>
      commit((held) => ({ ...held, values: { ...held.values, ...patch } })),
    patchRow,
    setHeadWarehouse: (head: string, rowField: string, next: string): void =>
      commit((held) => followHeadWarehouse(held, table, head, rowField, next)),
    pickItem: (key: string, id: string): void => {
      patchRow(key, {
        itemId: id,
        batchNo: '',
        ...(id ? {} : { uomId: '' }),
      });
      if (!id) return;
      void record('item', id).then((found) => {
        if (!found) return;
        patchRow(key, {
          itemName: textOf(found.name),
          uomId: textOf(found.uom),
          conversionFactor: '1',
        });
      });
    },
    addRow: (): void =>
      setRows([...rows(), { key: newLineKey(rows().length), values: {} }]),
    removeRow: (key: string): void =>
      setRows(rows().filter((row) => row.key !== key)),
  };
}

/**
 * A paper of a work order being written or read (mockups/san-xuat/xuat.html, nhap-tp.html, tra.html): the head in one band, the
 * rows below, the warehouses and the cost in the frame's right column. The server gives the head and the rows a draft starts with;
 * the person lowers or adds to them. Money (a rate, an amount) shows only with Kế toán on and the information group "Giá và chi
 * phí" (`useNoMoney`), so a worker on the floor sees no price.
 */
/** The head's warehouse and the column of the rows that follows it. */
const HEAD_WAREHOUSE_ROW: Readonly<Record<string, string>> = {
  fromWarehouseId: 'sourceWarehouseId',
  toWarehouseId: 'targetWarehouseId',
};

/** With the full entry off, a new issue, return or consumption paper is the short form (`short.tsx`). */
export function PaperFields(props: PaperFieldsProps): ReactElement {
  const short = useFeatureOff('fullEntry');
  // A new paper and a draft opened again are the same short form; only the full edition and a paper nobody may write keep the other.
  if (!short || !props.onChange) return <PaperFullFields {...props} />;
  return props.type === ENTRY_KEY ? (
    <EntryShortForm {...props} />
  ) : (
    <PaperShortForm {...props} />
  );
}

function PaperFullFields({
  type,
  description,
  draft,
  onChange,
  problems: reported,
  refs,
  idPrefix,
  orderNumber,
  needs,
  bar,
}: PaperFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  void api;
  const noMoney = useNoMoney(description, 'totalAmount');
  const noStock = useFeatureOff('stock');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const live = Boolean(onChange);
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.paper.${key}`, options);
  const { setValues, setHeadWarehouse, patchRow, pickItem, addRow, removeRow } =
    usePaperDraft(draft, onChange, 'items');
  const costRows = usePaperDraft(draft, onChange, 'costs');
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const costs = useMemo(() => draft.lines.costs ?? [], [draft.lines]);
  const isEntry = type === ENTRY_KEY;
  const problems = useMemo(
    () => paperProblems(reported, type, items.length),
    [reported, type, items.length],
  );
  // The lots: a row of an item kept by batch picks one of the lots that exist; the finished good of an entry names the lot it makes.
  const batchItems = useBatchTracked(
    items.map((row) => row.values.itemId ?? ''),
  );
  const showBatch =
    batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo));
  const fgTracked = useBatchTracked([isEntry ? (values.itemId ?? '') : '']);
  const fgLot = isEntry && fgTracked.has(values.itemId ?? '');
  const expiryOff = useFeatureOff('batchExpiry');
  const figure = (value: number | string): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1e6) / 1e6),
      i18n.language,
    );
  const money = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value))), i18n.language);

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
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const errorOf = (
    index: number,
    name: string,
    table = 'items',
  ): string | undefined => problems[`lines.${table}.${index}.${name}`];
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemId ?? '']?.name ?? row.values.itemName ?? '',
    );

  // Head ----------------------------------------------------------------------------------------------------------------
  const control = (name: string, clearable = false): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    return (
      <DocControl
        docType={type}
        field={field}
        id={id}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={(next) => {
          const rowField = HEAD_WAREHOUSE_ROW[name];
          if (rowField && lineField(rowField))
            setHeadWarehouse(name, rowField, next);
          else setValues({ [name]: next });
        }}
        head={values}
        refs={refs}
        invalid={Boolean(problems[name])}
        clearable={clearable}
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
  const number = (name: string, title: string): ReactElement => (
    <DocField
      key={name}
      name={name}
      label={title}
      error={problems[name]}
      htmlFor={fieldId(idPrefix, name)}
    >
      <NumberCell
        id={fieldId(idPrefix, name)}
        value={values[name] ?? ''}
        onChange={(next) => setValues({ [name]: next })}
        unit='number'
        label={title}
        invalid={Boolean(problems[name])}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    </DocField>
  );
  const named = (catalog: string, id: string | undefined): string =>
    String(refs?.[catalog]?.[id ?? '']?.name ?? '');
  const orderId = values.workOrderId ?? '';
  const orderLink = orderId ? (
    <RecordRefLink
      to={`${WORK_ORDER_PATH}/${encodeURIComponent(orderId)}`}
      number={orderNumber || text('order')}
      fallback={text('order')}
    />
  ) : null;

  const headFacts: DocMetaItem[] = [
    { key: 'order', label: text('order'), value: orderLink },
    {
      key: 'date',
      label: text('head.date'),
      value: dayText(values.postingDate ?? ''),
    },
    ...(isEntry && values.itemId
      ? [
          {
            key: 'item',
            label: text('head.item'),
            value: named('item', values.itemId) || values.itemName || '',
          },
        ]
      : []),
  ];

  const top = live ? (
    <div data-slot='paper-fields' className={BAND_FRAME}>
      <div
        className={cn(
          BAND_ROW,
          '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2',
        )}
      >
        <DocField name='workOrderId' label={text('order')}>
          <span className='flex min-h-9 items-center text-sm pointer-coarse:min-h-11'>
            {orderLink}
          </span>
        </DocField>
        <DocField
          name='postingDate'
          label={text('head.date')}
          error={problems.postingDate}
          htmlFor={fieldId(idPrefix, 'postingDate')}
        >
          <DatePicker
            id={fieldId(idPrefix, 'postingDate')}
            label={text('head.date')}
            value={values.postingDate ?? ''}
            onChange={(next) => setValues({ postingDate: next })}
            clearable={false}
            className='w-full min-w-0'
          />
        </DocField>
        {isEntry
          ? [
              number('fgCompletedQty', text('head.made')),
              number('processLossQty', text('head.loss')),
              <DocField key='fgQty' name='fgQty' label={text('head.received')}>
                <span className='flex min-h-9 items-center text-sm font-medium tabular-nums pointer-coarse:min-h-11'>
                  {figure(
                    Math.max(
                      numberOf(values.fgCompletedQty) -
                        numberOf(values.processLossQty),
                      0,
                    ),
                  )}
                </span>
              </DocField>,
            ]
          : null}
      </div>
    </div>
  ) : (
    <div data-slot='paper-fields' className='min-w-0'>
      <DocView facts meta={headFacts} />
    </div>
  );

  // Right column ------------------------------------------------------------------------------------------------------
  const warehouses = noStock ? null : (
    <PropertyGroup title={text('groups.warehouse')}>
      {live ? (
        <>
          {cell('fromWarehouseId')}
          {type === TRANSFER_KEY || isEntry ? cell('toWarehouseId') : null}
        </>
      ) : (
        <>
          <ReadRow label={label('fromWarehouseId')}>
            {named('warehouse', values.fromWarehouseId)}
          </ReadRow>
          {type === TRANSFER_KEY || isEntry ? (
            <ReadRow label={label('toWarehouseId')}>
              {named('warehouse', values.toWarehouseId)}
            </ReadRow>
          ) : null}
        </>
      )}
    </PropertyGroup>
  );
  const lot = fgLot ? (
    <PropertyGroup title={text('groups.lot')}>
      {live ? (
        <>
          <DocField
            name='batchNo'
            label={text('head.lot')}
            error={problems.batchNo}
            htmlFor={fieldId(idPrefix, 'batchNo')}
          >
            <BatchCell
              id={fieldId(idPrefix, 'batchNo')}
              itemCode={values.itemId ?? ''}
              warehouse={values.toWarehouseId ?? ''}
              value={values.batchNo ?? ''}
              onChange={(next) => setValues({ batchNo: next })}
              canCreate
              invalid={Boolean(problems.batchNo)}
              label={text('head.lot')}
            />
          </DocField>
          {expiryOff ? null : (
            <>
              <DocField
                name='manufacturingDate'
                label={text('head.manufacturingDate')}
                htmlFor={fieldId(idPrefix, 'manufacturingDate')}
              >
                <DatePicker
                  id={fieldId(idPrefix, 'manufacturingDate')}
                  label={text('head.manufacturingDate')}
                  value={values.manufacturingDate ?? ''}
                  onChange={(next) => setValues({ manufacturingDate: next })}
                  className='w-full min-w-0'
                />
              </DocField>
              <DocField
                name='expiryDate'
                label={text('head.expiryDate')}
                error={problems.expiryDate}
                htmlFor={fieldId(idPrefix, 'expiryDate')}
              >
                <DatePicker
                  id={fieldId(idPrefix, 'expiryDate')}
                  label={text('head.expiryDate')}
                  value={values.expiryDate ?? ''}
                  onChange={(next) => setValues({ expiryDate: next })}
                  className='w-full min-w-0'
                />
              </DocField>
            </>
          )}
        </>
      ) : (
        <>
          <ReadRow label={text('head.lot')}>{values.batchNo ?? ''}</ReadRow>
          {!expiryOff && values.manufacturingDate ? (
            <ReadRow label={text('head.manufacturingDate')}>
              {dayText(values.manufacturingDate)}
            </ReadRow>
          ) : null}
          {!expiryOff && values.expiryDate ? (
            <ReadRow label={text('head.expiryDate')}>
              {dayText(values.expiryDate)}
            </ReadRow>
          ) : null}
        </>
      )}
    </PropertyGroup>
  ) : null;
  const other =
    live || values.remarks ? (
      <PropertyGroup title={text('groups.other')}>
        {live ? (
          <DocField
            name='remarks'
            label={label('remarks')}
            error={problems.remarks}
            htmlFor={fieldId(idPrefix, 'remarks')}
          >
            {control('remarks', true)}
          </DocField>
        ) : (
          <ReadRow label={label('remarks')} long>
            {values.remarks}
          </ReadRow>
        )}
      </PropertyGroup>
    ) : null;
  const cost =
    noMoney || live || !byName.has('totalAmount') ? null : (
      <PropertyGroup title={text('groups.cost')}>
        {isEntry ? (
          <>
            <ReadRow label={label('totalOutgoingValue')}>
              {money(values.totalOutgoingValue ?? 0)}
            </ReadRow>
            <ReadRow label={label('operatingCost')}>
              {money(values.operatingCost ?? 0)}
            </ReadRow>
            {/* `totalAdditionalCosts` already holds the operating cost above: only the costs typed on the entry show here, or the
                same figure would read as two charges. */}
            {numberOf(values.totalAdditionalCosts ?? 0) -
              numberOf(values.operatingCost ?? 0) >
            0.005 ? (
              <ReadRow label={text('cost.otherCosts')}>
                {money(
                  numberOf(values.totalAdditionalCosts ?? 0) -
                    numberOf(values.operatingCost ?? 0),
                )}
              </ReadRow>
            ) : null}
          </>
        ) : null}
        <ReadRow label={label('totalAmount')}>
          <strong>{money(values.totalAmount ?? 0)}</strong>
        </ReadRow>
      </PropertyGroup>
    );
  const totals = (
    <>
      {warehouses}
      {lot}
      {other}
      {cost}
    </>
  );

  // Rows ----------------------------------------------------------------------------------------------------------------
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('columns.item'),
      role: 'name',
      width: 'minmax(11rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: text('columns.qty'),
      role: 'quantity',
      width: live ? '7rem' : '6rem',
      required: true,
      card: 'pair',
    },
    ...(showBatch
      ? [
          {
            key: 'batch',
            header: text('columns.batch'),
            role: 'text' as const,
            width: live ? 'minmax(9rem,12rem)' : 'minmax(6rem,10rem)',
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'uom',
      header: text('columns.uom'),
      role: 'text',
      width: 'minmax(4rem,7rem)',
      card: 'pair',
    },
    ...(noMoney || live
      ? []
      : [
          {
            key: 'rate',
            header: text('columns.rate'),
            role: 'rate' as const,
            width: 'minmax(5.5rem,9rem)',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'amount',
            header: text('columns.amount'),
            role: 'amount' as const,
            width: 'minmax(6.5rem,10rem)',
            card: 'pair' as const,
          },
        ]),
  ];
  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemId');
    const hint = needs?.get(row.values.itemId ?? '');
    const name =
      live && field ? (
        <DocControl
          docType={type}
          field={field}
          line='items'
          id={id}
          label={t(field.title)}
          value={row.values.itemId ?? ''}
          onChange={(next) => pickItem(row.key, next)}
          head={row.values}
          refs={refs}
          invalid={Boolean(errorOf(index, 'itemId'))}
          clearable={false}
          bare
          placeholder={text('pickItem')}
        />
      ) : (
        <span className='break-words'>{itemName(row)}</span>
      );
    return (
      <span className='flex min-w-0 flex-col'>
        {name}
        {hint ? (
          <span className='pl-2.5 text-12 text-muted-foreground'>
            {text('hint', { need: figure(hint.need), done: figure(hint.done) })}
          </span>
        ) : null}
      </span>
    );
  };
  const qtyCell = (row: LineDraft, index: number, id: string): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={row.values.qty ?? ''}
        onChange={(next) => patchRow(row.key, { qty: next })}
        unit='number'
        label={text('columns.qty')}
        invalid={Boolean(errorOf(index, 'qty'))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>{figure(row.values.qty ?? 0)}</span>
    );
  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'qty':
        return qtyCell(row, index, id);
      case 'uom': {
        // A row is written in any unit the item has (1 Thùng = 20 kg); the ledger takes the quantity in the stock unit
        // (stock_entry `set_transfer_qty`). Only a draft being written picks a unit; a read paper names it.
        if (!live || !row.values.itemId)
          return (
            <span>
              {String(refs?.uom?.[row.values.uomId ?? '']?.name ?? '') ||
                uoms.name(row.values.uomId ?? '')}
            </span>
          );
        const factor = numberOf(row.values.conversionFactor) || 1;
        return (
          <span className='flex min-w-0 flex-col items-end gap-0.5'>
            <ItemUnitSelect
              id={id}
              itemId={row.values.itemId}
              value={row.values.uomId ?? ''}
              label={text('columns.uom')}
              onChange={(next, picked) =>
                patchRow(row.key, {
                  uomId: next,
                  conversionFactor: String(picked ?? 1),
                })
              }
              className='w-[5.5rem] shrink-0 gap-1 px-2 text-left pointer-coarse:h-11'
            />
            {factor !== 1 && numberOf(row.values.qty) ? (
              <span
                data-slot='stock-qty'
                className='text-12 text-muted-foreground tabular-nums'
              >
                {`= ${String(Math.round(numberOf(row.values.qty) * factor * 10000) / 10000)}`}
              </span>
            ) : null}
          </span>
        );
      }
      case 'batch': {
        const code = row.values.itemId ?? '';
        if (!code || !batchItems.has(code))
          return (
            <span className='text-muted-foreground'>
              {row.values.batchNo || '-'}
            </span>
          );
        if (!live) return <span>{row.values.batchNo ?? ''}</span>;
        return (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={
              row.values.sourceWarehouseId || values.fromWarehouseId || ''
            }
            value={row.values.batchNo ?? ''}
            onChange={(next) => patchRow(row.key, { batchNo: next })}
            canCreate={false}
            invalid={Boolean(errorOf(index, 'batchNo'))}
            label={text('columns.batch')}
            unit={uoms.name(row.values.uomId ?? '')}
          />
        );
      }
      case 'rate':
        return (
          <span className='tabular-nums'>{money(row.values.rate ?? 0)}</span>
        );
      case 'amount':
        return (
          <span className='tabular-nums'>{money(row.values.amount ?? 0)}</span>
        );
      default:
        return null;
    }
  };
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.(items|costs)\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = (line[1] === 'costs' ? costs : items)[Number(line[2])];
      const field = lineField(line[3]);
      return {
        field: row?.key ?? path,
        label: t('purchasingScreens.rowError', {
          row: Number(line[2]) + 1,
          field: field ? t(field.title) : line[3],
          message,
        }),
        reveal: () => {
          if (row && line[1] === 'items') openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const lines = (
    <div data-slot='paper-lines' className='grid min-w-0 gap-6'>
      <DocLines<LineDraft & { readonly id: string }>
        mode={live ? 'edit' : 'view'}
        tableId={`documents.${type}.items`}
        rows={items.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        renderCell={(row, column, index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <div
              className={cn(CARD_NAME, row.values.itemId && '[&_svg]:hidden')}
            >
              {renderCell(row, column, index)}
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'item'
                  ? 'min-w-0'
                  : 'flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11',
                !live && column.key === 'item' && 'pt-1.5 pointer-coarse:pt-3',
              )}
            >
              {renderCell(row, column, index)}
            </div>
          )
        }
        cellDeps={[
          t,
          i18n.language,
          refs,
          live,
          problems,
          uoms.rows,
          needs,
          noMoney,
          batchItems,
          values.fromWarehouseId,
        ]}
        addLabel={live ? text('addRow') : undefined}
        onAdd={live ? addRow : undefined}
        onRemove={live ? (row) => removeRow(row.id) : undefined}
        openControl={openRow}
        rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
        rowTitle={(row) => itemName(row)}
      />
      {isEntry && (live || costs.length > 0) ? (
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          tableId={`documents.${type}.costs`}
          rows={costs.map((row) => ({ ...row, id: row.key }))}
          columns={[
            {
              key: 'description',
              header: text('columns.costDescription'),
              role: 'name',
              width: 'minmax(11rem,1fr)',
              keepFloor: true,
            },
            ...(noMoney
              ? []
              : [
                  {
                    key: 'amount',
                    header: text('columns.costAmount'),
                    role: 'amount' as const,
                    width: 'minmax(7rem,11rem)',
                  },
                ]),
          ]}
          renderCell={(row, column, index) => {
            const id = fieldId(idPrefix, `costs-${index}-${column.key}`);
            if (column.key === 'description')
              return live ? (
                <Input
                  id={id}
                  value={row.values.description ?? ''}
                  aria-label={text('columns.costDescription')}
                  aria-invalid={Boolean(errorOf(index, 'description', 'costs'))}
                  onChange={(event) =>
                    costRows.patchRow(row.key, {
                      description: event.target.value,
                    })
                  }
                />
              ) : (
                <span className='break-words'>{row.values.description}</span>
              );
            return live ? (
              <NumberCell
                id={id}
                value={row.values.amount ?? ''}
                onChange={(next) =>
                  costRows.patchRow(row.key, { amount: next })
                }
                unit='number'
                label={text('columns.costAmount')}
                invalid={Boolean(errorOf(index, 'amount', 'costs'))}
                className='w-full min-w-0 pointer-coarse:h-11'
              />
            ) : (
              <span className='tabular-nums'>
                {money(row.values.amount ?? 0)}
              </span>
            );
          }}
          cellDeps={[t, i18n.language, live, problems, noMoney]}
          addLabel={live ? text('addCost') : undefined}
          onAdd={live ? costRows.addRow : undefined}
          onRemove={live ? (row) => costRows.removeRow(row.id) : undefined}
          rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
          rowTitle={(row) => row.values.description ?? ''}
        />
      ) : null}
    </div>
  );

  return (
    <DocumentFrame
      summary={[dayText(values.postingDate ?? ''), orderNumber ?? ''].filter(
        Boolean,
      )}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={totals}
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
                ? text('rows', { count: items.length })
                : text('draftNote')
            }
            primary={{
              label: text('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
