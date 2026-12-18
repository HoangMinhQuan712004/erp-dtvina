import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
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
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { TimeInput } from '#components/time-input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useRoleNames, useTitle } from '../../settings/permissions/data.js';
import { BatchCell } from '../../stock/batch-cell.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ORDER_PATH, RECEIPT_KEY } from '../config.js';
import { newLineKey, numberOf, round } from '../model.js';
import {
  useManyCurrencies,
  useMoney,
  usePurchaseDefaults,
  useRecordReader,
  useDraftCommit,
} from '../shared-hooks.js';

/** On a phone the head's fields stand two to a row, the supplier on a row of its own (mock, 390). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=supplier]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=postingDate]]:col-span-2';

export interface ReceiptFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  readonly facts?: readonly DocMetaItem[];
  /** "Ghi đã trả lại" of a confirmed receipt with goods still held. */
  readonly onReturn?: () => void;
  /** Days goods were handed back, from `GET …/returns`. */
  readonly returned?: ReactNode;
  /** Under the lines of a draft, which has no property column: who receives it and who it is assigned to. */
  readonly below?: ReactNode;
  /** "Chi phí giao hàng" under the lines (`ReceiptCharges`), absent while Chi phí mua hàng or Kho is off. */
  readonly charges?: ReactNode;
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

interface Rules {
  readonly overReceiptAllowance: number;
  readonly overReceiptRole: string | null;
  readonly canOverReceipt: boolean;
}

interface OrderLineFacts {
  readonly qty: number;
  readonly received: number;
  readonly factor: number;
}

/** The order lines the receipt takes from, read once per order: what each still waits for. */
function useOrderLines(
  orderIds: readonly string[],
  active: boolean,
): ReadonlyMap<string, OrderLineFacts> {
  const record = useRecordReader();
  const wanted = [...new Set(orderIds.filter(Boolean))].sort().join(',');
  const [held, setHeld] = useState<ReadonlyMap<string, OrderLineFacts>>(
    () => new Map(),
  );
  useEffect(() => {
    let live = true;
    if (!active) return;
    for (const id of wanted ? wanted.split(',') : [])
      void record('purchaseOrder', id).then((found) => {
        if (!live || !found) return;
        const lines =
          (found.lines as Record<string, Record<string, unknown>[]> | undefined)
            ?.items ?? [];
        setHeld((before) => {
          const next = new Map(before);
          for (const line of lines)
            next.set(textOf(line.id), {
              qty: numberOf(line.qty),
              received: numberOf(line.receivedQty),
              factor: numberOf(line.conversionFactor) || 1,
            });
          return next;
        });
      });
    return () => {
      live = false;
    };
  }, [active, wanted, record]);
  return held;
}

/**
 * Phiếu nhận hàng as one frame (docs/design/mua-hang-ui.md, mục 2; mockups/mua-hang/phieu-nhan.html): the warehouse keeper
 * counts, no money while writing; a surplus over the allowance asks what to do with it; prices show once confirmed.
 */
export function ReceiptFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  status,
  facts,
  onReturn,
  returned,
  below,
  charges,
  bar,
}: ReceiptFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const api = useApiClient();
  const noAccounting = useFeatureOff('accounting');
  const defaults = usePurchaseDefaults();
  const manyCurrencies = useManyCurrencies(defaults.companyCurrency);
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const roles = useRoleNames().data?.data;
  const title = useTitle();
  const roleName = (key: string): string =>
    title(roles?.find((role) => role.key === key)?.title, key);
  const openRow = useOpenRowControl();
  // The time field of a new receipt shows the time it is now (the server takes the time of confirmation unless typed).
  const [nowTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const record = useRecordReader();
  const live = Boolean(onChange) && status === 'draft';
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const { latest, commit } = useDraftCommit(draft, onChange);
  const currency = values.currency || defaults.companyCurrency;
  const foreign = currency !== defaults.companyCurrency;
  const money = useMoney(currency, defaults.companyCurrency);
  const figure = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value) * 1e6) / 1e6), language);

  const rulesRead = useListData<{ data: Rules }>('purchasing/receipts/rules', {
    active: live,
  });
  const rules = rulesRead.data?.data;
  const orderLines = useOrderLines(
    items.map((row) => row.values.purchaseOrder ?? ''),
    live,
  );
  const batchItems = useBatchTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const showBatch =
    batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo));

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
  const prices = Boolean(lineField('rate'));

  // ---- Changes ------------------------------------------------------------------------------------------------------
  const setValue = (name: string, value: string): void =>
    commit({
      ...latest(),
      values: { ...latest().values, [name]: value },
    });
  const setRows = (next: readonly LineDraft[]): void =>
    commit({
      ...latest(),
      lines: { ...latest().lines, items: next },
    });

  /** What the order line still waits for, in the line's unit, after the lines above take their part. */
  const remainingOf = (
    rows: readonly LineDraft[],
    row: LineDraft,
  ): number | undefined => {
    const id = row.values.purchaseOrderItem ?? '';
    const order = orderLines.get(id);
    if (!order) return undefined;
    let left = order.qty - order.received;
    for (const other of rows) {
      if (other.key === row.key) break;
      if (other.values.purchaseOrderItem === id)
        left -=
          (numberOf(other.values.qty) *
            (numberOf(other.values.conversionFactor) || 1)) /
          order.factor;
    }
    return round(
      (Math.max(left, 0) * order.factor) /
        (numberOf(row.values.conversionFactor) || 1),
    );
  };

  /** How much of a line is over what the order waits for, and whether that passes the allowance (the server asks then). */
  const overOf = (
    rows: readonly LineDraft[],
    row: LineDraft,
  ): { readonly over: number; readonly asks: boolean } => {
    const left = remainingOf(rows, row);
    if (left === undefined) return { over: 0, asks: false };
    const order = orderLines.get(row.values.purchaseOrderItem ?? '')!;
    const qty = numberOf(row.values.qty);
    const allowed =
      left +
      (((order.qty * (rules?.overReceiptAllowance ?? 0)) / 100) *
        order.factor) /
        (numberOf(row.values.conversionFactor) || 1);
    return { over: round(qty - left), asks: qty > allowed + 1e-9 };
  };

  const patchRow = (
    key: string,
    change: (held: Readonly<Record<string, string>>) => Record<string, string>,
  ): void => {
    const rows = (latest().lines.items ?? []).map((row) => {
      if (row.key !== key) return row;
      return { ...row, values: change(row.values) };
    });
    setRows(
      rows.map((row) => {
        if (row.key !== key) return row;
        const { asks } = overOf(rows, row);
        const handling = row.values.surplusHandling ?? '';
        if (asks === Boolean(handling)) return row;
        return {
          ...row,
          values: { ...row.values, surplusHandling: asks ? 'hold' : '' },
        };
      }),
    );
  };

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
      const uom = textOf(found.purchaseUom) || stockUom;
      patchRow(key, (held) =>
        held.itemCode !== id
          ? { ...held }
          : {
              ...held,
              itemName: textOf(found.name),
              stockUom,
              uom,
              conversionFactor: String(
                units.find((unit) => unit.uom === uom)?.factor ?? 1,
              ),
            },
      );
    });
  };

  const pickSupplier = (id: string): void => {
    setValue('supplier', id);
    if (!id) return;
    void record('supplier', id).then((found) => {
      if (!found || latest().values.supplier !== id) return;
      const code = textOf(found.defaultCurrency) || defaults.companyCurrency;
      setValue('currency', code);
      setValue('buyingPriceList', textOf(found.defaultPriceList));
      if (code === defaults.companyCurrency) {
        setValue('conversionRate', '1');
        return;
      }
      void api
        .request<{ data: { rate: number } }>({
          path: 'purchasing/exchangeRate',
          query: {
            from: code,
            to: defaults.companyCurrency,
            date: latest().values.postingDate ?? '',
          },
        })
        .then((answer) =>
          setValue('conversionRate', String(answer.data.rate || '')),
        )
        .catch(() => undefined);
    });
  };

  // ---- Cells ------------------------------------------------------------------------------------------------------------
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );
  const unitName = (row: LineDraft): string =>
    uoms.name(row.values.uom || row.values.stockUom);
  const stockUnit = (row: LineDraft): string =>
    uoms.name(row.values.stockUom || row.values.uom);
  const converted = (row: LineDraft): boolean =>
    Boolean(row.values.uom && row.values.stockUom) &&
    row.values.uom !== row.values.stockUom;
  const inStock = (row: LineDraft, qty: number): number =>
    round(qty * (numberOf(row.values.conversionFactor) || 1));
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];

  const quantity = (
    row: LineDraft,
    index: number,
    name: 'documentQty' | 'qty' | 'rejectedQty',
    id: string,
    title: string,
  ): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={row.values[name] ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, [name]: next }))
        }
        unit='number'
        label={title}
        invalid={Boolean(errorOf(index, name))}
        // The column keeps its own width: an input's intrinsic width would widen it and squeeze the item's name.
        className='w-0 min-w-full pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>
        {row.values[name] ? figure(row.values[name]) : ''}
      </span>
    );

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemCode');
    if (!live || row.values.purchaseOrderItem || !field)
      return <span className='break-words'>{itemName(row)}</span>;
    return (
      <DocControl
        docType={RECEIPT_KEY}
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

  const afterCell = (row: LineDraft): ReactNode => {
    const { over } = overOf(items, row);
    if (remainingOf(items, row) === undefined) return null;
    if (over > 0)
      return (
        <span className='font-medium text-tone-amber-foreground tabular-nums'>
          {t('purchasingScreens.receipt.surplus', {
            qty: figure(over),
            unit: unitName(row),
          })}
        </span>
      );
    if (over < 0)
      return (
        <span className='font-medium text-destructive tabular-nums'>
          {t('purchasingScreens.receipt.stillShort', {
            qty: figure(-over),
            unit: unitName(row),
          })}
        </span>
      );
    return (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingScreens.order.full')}
      </span>
    );
  };

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'batch': {
        const code = row.values.itemCode ?? '';
        if (!code || !batchItems.has(code))
          return (
            <span className='text-muted-foreground'>{row.values.batchNo}</span>
          );
        if (!live) return <span>{row.values.batchNo}</span>;
        return (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={row.values.warehouse || values.setWarehouse || ''}
            value={row.values.batchNo ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, batchNo: next }))
            }
            canCreate
            invalid={Boolean(errorOf(index, 'batchNo'))}
            label={t('stockScreens.entry.batch.label')}
            unit={stockUnit(row)}
            taken={new Map()}
            onResolve={() => undefined}
          />
        );
      }
      case 'uom':
        return live ? (
          <ItemUnitSelect
            id={id}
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
            className='w-full gap-1 px-2 pointer-coarse:h-11'
          />
        ) : (
          <span>{unitName(row)}</span>
        );
      case 'remaining': {
        const left = remainingOf(items, row);
        if (left === undefined) return null;
        return (
          <span className='flex flex-col items-end leading-tight tabular-nums'>
            <span>
              {figure(left)}{' '}
              <span className='text-muted-foreground'>{unitName(row)}</span>
            </span>
            {converted(row) ? (
              <span className='text-12 text-muted-foreground'>
                {figure(inStock(row, left))} {stockUnit(row)}
              </span>
            ) : null}
          </span>
        );
      }
      case 'documentQty':
        return quantity(row, index, 'documentQty', id, column.header);
      case 'qty':
        return live ? (
          quantity(row, index, 'qty', id, column.header)
        ) : (
          <span className='flex flex-col items-end leading-tight tabular-nums'>
            <span className='font-semibold'>
              {figure(row.values.qty ?? 0)}{' '}
              <span className='font-normal text-muted-foreground'>
                {unitName(row)}
              </span>
            </span>
            {converted(row) ? (
              <span className='text-12 text-muted-foreground'>
                {figure(inStock(row, numberOf(row.values.qty)))}{' '}
                {stockUnit(row)}
              </span>
            ) : null}
          </span>
        );
      case 'rejectedQty':
        if (live) return quantity(row, index, 'rejectedQty', id, column.header);
        return numberOf(row.values.rejectedQty) > 0 ? (
          <span className='flex flex-col items-end leading-tight'>
            <span className='font-medium text-destructive tabular-nums'>
              {figure(row.values.rejectedQty ?? 0)} {unitName(row)}
            </span>
            <span className='text-12 text-muted-foreground'>
              {row.values.rejectedReason}
            </span>
          </span>
        ) : (
          <span className='text-muted-foreground'>
            {t('purchasingScreens.receipt.noReject')}
          </span>
        );
      case 'reason':
        return live && numberOf(row.values.rejectedQty) > 0 ? (
          <Input
            id={id}
            aria-label={column.header}
            aria-invalid={
              Boolean(errorOf(index, 'rejectedReason')) || undefined
            }
            value={row.values.rejectedReason ?? ''}
            maxLength={255}
            onChange={(event) =>
              patchRow(row.key, (held) => ({
                ...held,
                rejectedReason: event.target.value,
              }))
            }
            className='min-w-0 pointer-coarse:h-11'
          />
        ) : (
          <span className='text-muted-foreground'>
            {row.values.rejectedReason}
          </span>
        );
      case 'after':
        return afterCell(row);
      case 'rate':
        if (live && !row.values.purchaseOrderItem)
          return (
            <NumberCell
              id={id}
              value={row.values.rate ?? ''}
              onChange={(next) =>
                patchRow(row.key, (held) => ({ ...held, rate: next }))
              }
              unit='money'
              label={column.header}
              invalid={Boolean(errorOf(index, 'rate'))}
              className='pointer-coarse:h-11'
            />
          );
        return (
          <span className='flex flex-col items-end leading-tight tabular-nums'>
            <span>{figure(row.values.rate ?? 0)}</span>
            {!live ? (
              <span className='text-12 text-muted-foreground'>
                {t('purchasingScreens.receipt.perUnit', {
                  unit: unitName(row),
                })}
              </span>
            ) : null}
          </span>
        );
      case 'amount':
        return (
          <span className='font-semibold tabular-nums'>
            {figure(row.values.amount ?? 0)}
          </span>
        );
      default:
        return null;
    }
  };

  const direct = live && items.some((row) => !row.values.purchaseOrderItem);
  const fromOrder = items.some((row) => Boolean(row.values.purchaseOrderItem));

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: 'minmax(8rem,1fr)',
      keepFloor: true,
    },
    ...(showBatch
      ? [
          {
            key: 'batch',
            header: t('stockScreens.entry.batch.label'),
            role: 'text' as const,
            width: '7rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(live
      ? [
          {
            key: 'uom',
            header: t('purchasingScreens.receipt.unit'),
            role: 'text' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
    ...(live && fromOrder
      ? [
          {
            key: 'remaining',
            header: t('purchasingScreens.receipt.remaining'),
            role: 'quantity' as const,
            width: '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'documentQty',
      header: t('purchasingScreens.receipt.documentQty'),
      role: 'quantity',
      width: '5.5rem',
      wrapHeader: true,
      card: 'pair',
    },
    {
      key: 'qty',
      header: t('purchasingScreens.receipt.accepted'),
      role: 'quantity',
      width: live ? '5.5rem' : '6rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'rejectedQty',
      header: t('purchasingScreens.receipt.rejected'),
      role: 'quantity',
      width: live ? '5.5rem' : '6rem',
      wrapHeader: true,
      card: 'pair',
    },
    ...(live
      ? [
          {
            key: 'reason',
            header: t('purchasingScreens.receipt.reason'),
            role: 'text' as const,
            width: '7rem',
            card: 'full' as const,
          },
          ...(fromOrder
            ? [
                {
                  key: 'after',
                  header: t('purchasingScreens.receipt.after'),
                  role: 'text' as const,
                  width: '5.5rem',
                  wrapHeader: true,
                  card: 'full' as const,
                },
              ]
            : []),
        ]
      : []),
    ...(prices && (direct || !live)
      ? [
          {
            key: 'rate',
            header: t('purchasingScreens.order.rate'),
            role: live ? ('rate' as const) : ('amount' as const),
            width: live ? '7rem' : '5.5rem',
            card: 'pair' as const,
          },
          ...(!live
            ? [
                {
                  key: 'amount',
                  header: t('purchasingScreens.order.amount'),
                  role: 'amount' as const,
                  width: '6rem',
                  card: 'pair' as const,
                },
              ]
            : []),
        ]
      : []),
  ];

  /** A read line on a phone: accepted, price, and what was turned away with its reason (mock, 390). */
  const cardLines = (row: LineDraft): ReactNode => {
    const unit = unitName(row);
    const rejected = numberOf(row.values.rejectedQty);
    return (
      <span className='mt-1 flex flex-col gap-0.5 text-muted-foreground tabular-nums'>
        <span className='flex flex-wrap items-baseline justify-between gap-x-3'>
          <span className='text-foreground'>
            {t('purchasingScreens.receipt.card.accepted', {
              qty: `${figure(row.values.qty ?? 0)} ${unit}`,
            })}
            {converted(row)
              ? ` (${figure(inStock(row, numberOf(row.values.qty)))} ${stockUnit(row)})`
              : ''}
          </span>
          {prices ? (
            <span className='ml-auto font-semibold text-foreground'>
              {figure(row.values.amount ?? 0)}
            </span>
          ) : null}
        </span>
        <span className='flex flex-wrap items-baseline justify-between gap-x-3'>
          <span className='text-destructive'>
            {rejected > 0
              ? [
                  t('purchasingScreens.receipt.card.rejected', {
                    qty: `${figure(rejected)} ${unit}`,
                  }),
                  row.values.rejectedReason,
                ]
                  .filter(Boolean)
                  .join(', ')
              : null}
          </span>
          {prices ? (
            <span className='ml-auto'>
              {figure(row.values.rate ?? 0)}{' '}
              {t('purchasingScreens.receipt.perUnit', { unit })}
            </span>
          ) : null}
        </span>
      </span>
    );
  };

  const cellBox = (row: LineDraft, key: string, node: ReactNode): ReactNode =>
    key === 'item' ? (
      <div
        className={cn(
          'min-w-0',
          (!live || row.values.purchaseOrderItem) &&
            'pt-1.5 pointer-coarse:pt-3',
        )}
      >
        {node}
      </div>
    ) : (
      <div className='flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11'>
        {node}
      </div>
    );

  /** A draft line on a phone (mock "Phiếu nhận nháp", 390): what is still awaited, accepted beside rejected. */
  const editCard = (row: LineDraft, index: number): ReactNode => {
    const shown = (key: string): ReactNode => {
      const column = columns.find((found) => found.key === key);
      return column ? renderCell(row, column, index) : null;
    };
    const left = remainingOf(items, row);
    const box = (key: string, title: string): ReactNode => (
      <div className='min-w-0'>
        <div className='mb-1 text-12 text-muted-foreground'>{title}</div>
        {shown(key)}
      </div>
    );
    const code = row.values.itemCode ?? '';
    return (
      <div className='grid gap-2 text-13'>
        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1'>
          {left === undefined ? null : (
            <span className='text-muted-foreground tabular-nums'>
              {t('purchasingScreens.receipt.card.remaining', {
                qty: `${figure(left)} ${unitName(row)}`,
              })}
              {converted(row)
                ? ` (${figure(inStock(row, left))} ${stockUnit(row)})`
                : ''}
            </span>
          )}
          <div className='ml-auto w-24'>{shown('uom')}</div>
        </div>
        <div className='grid grid-cols-2 gap-2'>
          {box('qty', t('purchasingScreens.receipt.accepted'))}
          {box('rejectedQty', t('purchasingScreens.receipt.rejected'))}
        </div>
        {numberOf(row.values.rejectedQty) > 0
          ? box('reason', t('purchasingScreens.receipt.reason'))
          : null}
        {batchItems.has(code) || row.values.batchNo
          ? box('batch', t('stockScreens.entry.batch.label'))
          : null}
        <div className='flex items-center justify-between gap-3'>
          <span className='text-muted-foreground'>
            {t('purchasingScreens.receipt.documentQty')}
          </span>
          <div className='w-28'>{shown('documentQty')}</div>
        </div>
        {prices && direct
          ? box('rate', t('purchasingScreens.order.rate'))
          : null}
      </div>
    );
  };

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    if (live) {
      const control = (name: string): void => {
        const field = lineField(name);
        if (!field) return;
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
                docType={RECEIPT_KEY}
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
      };
      control('warehouse');
      if (!noAccounting) control('expenseAccount');
    } else if (
      row.values.warehouse &&
      row.values.warehouse !== values.setWarehouse
    )
      found.push({
        key: 'warehouse',
        label: label('setWarehouse'),
        kind: 'info',
        value: warehouses.name(row.values.warehouse),
      });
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

  // ---- Notices over the lines ----------------------------------------------------------------------------------------------
  const shortages = live
    ? items.filter(
        (row) =>
          numberOf(row.values.documentQty) >
          numberOf(row.values.qty) + numberOf(row.values.rejectedQty),
      )
    : [];
  const surpluses = live ? items.filter((row) => overOf(items, row).asks) : [];

  const choices = (['hold', 'buy', 'unknown'] as const).filter(
    (choice) => choice !== 'unknown' || !noAccounting,
  );

  const notices = (
    <>
      {shortages.map((row) => {
        const expected = numberOf(row.values.documentQty);
        const counted =
          numberOf(row.values.qty) + numberOf(row.values.rejectedQty);
        return (
          <p
            key={`short-${row.key}`}
            data-slot='receipt-shortage'
            className='rounded-lg border border-tone-amber-border bg-tone-amber-surface px-3 py-2 text-13 text-tone-amber-foreground'
          >
            {t('purchasingScreens.receipt.shortage', {
              short: figure(round(expected - counted)),
              unit: unitName(row),
              item: itemName(row),
              expected: figure(expected),
              counted: figure(counted),
            })}
          </p>
        );
      })}
      {surpluses.map((row) => {
        const { over } = overOf(items, row);
        const role = rules?.overReceiptRole;
        return (
          <fieldset
            key={`over-${row.key}`}
            data-slot='receipt-surplus'
            className='grid gap-2 rounded-lg border border-tone-amber-border bg-tone-amber-surface p-3'
          >
            <legend className='sr-only'>{itemName(row)}</legend>
            <p className='text-13 font-medium text-tone-amber-foreground'>
              {t('purchasingScreens.receipt.over.title', {
                item: itemName(row),
                qty: figure(over),
                unit: unitName(row),
              })}
            </p>
            <div className='grid gap-2 @min-[40rem]/doc:grid-cols-3'>
              {choices.map((choice) => {
                const locked = choice !== 'hold' && !rules?.canOverReceipt;
                const chosen =
                  (row.values.surplusHandling || 'hold') === choice;
                return (
                  <label
                    key={choice}
                    data-choice={choice}
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded-md border bg-card p-2.5 pointer-coarse:min-h-11',
                      chosen && 'border-primary ring-1 ring-primary',
                      locked && 'cursor-not-allowed border-dashed opacity-70',
                    )}
                  >
                    <input
                      type='radio'
                      name={`surplus-${row.key}`}
                      className='mt-1'
                      checked={chosen}
                      disabled={locked}
                      onChange={() =>
                        setRows(
                          (latest().lines.items ?? []).map((held) =>
                            held.key === row.key
                              ? {
                                  ...held,
                                  values: {
                                    ...held.values,
                                    surplusHandling: choice,
                                  },
                                }
                              : held,
                          ),
                        )
                      }
                    />
                    <span className='grid gap-0.5'>
                      <span className='text-13 font-semibold'>
                        {t(`purchasingScreens.receipt.over.${choice}`)}
                      </span>
                      <span className='text-12 text-muted-foreground'>
                        {locked
                          ? role
                            ? t('purchasingScreens.receipt.over.needRole', {
                                role: roleName(role),
                              })
                            : t('purchasingScreens.receipt.over.noRole')
                          : t(`purchasingScreens.receipt.over.${choice}Hint`, {
                              qty: figure(over),
                              total: figure(row.values.qty ?? 0),
                              unit: unitName(row),
                            })}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </>
  );

  const cell = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
      readonly title?: string;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    return (
      <DocField
        key={name}
        name={name}
        label={options.title ?? label(name)}
        required={options.required}
        error={error}
        htmlFor={id}
      >
        <div className='min-w-0 [&>*]:max-w-full'>
          {name === 'currency' ? (
            <CurrencyField
              id={id}
              label={label(name)}
              value={values.currency ?? ''}
              invalid={Boolean(error)}
              describedBy={error ? `${id}-error` : undefined}
              clearable={false}
              onChange={options.onPick ?? ((next) => setValue(name, next))}
            />
          ) : (
            <DocControl
              docType={RECEIPT_KEY}
              field={field}
              id={id}
              label={label(name)}
              value={values[name] ?? ''}
              onChange={options.onPick ?? ((next) => setValue(name, next))}
              head={values}
              refs={refs}
              invalid={Boolean(error)}
              describedBy={error ? `${id}-error` : undefined}
              clearable={!options.required}
              oneLine={name === 'remarks'}
              clamp={1}
              className='w-full min-w-0'
            />
          )}
        </div>
      </DocField>
    );
  };

  const needsSupplier = live && !fromOrder;
  const top = live ? (
    <div className='grid min-w-0 gap-1'>
      {facts?.length ? <DocView facts meta={facts} /> : null}
      <div data-slot='purchase-receipt-fields' className={BAND_FRAME}>
        <div className={cn(BAND_ROW, PHONE_PAIRS)}>
          {needsSupplier
            ? cell('supplier', { required: true, onPick: pickSupplier })
            : null}
          {needsSupplier ? cell('setWarehouse', { required: true }) : null}
          {cell('supplierDeliveryNote', {
            title: t('purchasingScreens.receipt.deliveryNote'),
          })}
          {cell('deliveredBy')}
          <DocField
            name='postingDate'
            label={label('postingDate')}
            required
            error={problems.postingDate}
            htmlFor={fieldId(idPrefix, 'postingDate')}
          >
            {/* The day and the hour of arrival share one cell; the hour is typed in 24 hours. */}
            <div className='flex min-w-0 items-start gap-2'>
              <DatePicker
                id={fieldId(idPrefix, 'postingDate')}
                label={label('postingDate')}
                value={values.postingDate ?? ''}
                onChange={(next) => {
                  setValue('postingDate', next);
                  setValue('setPostingTime', 'true');
                }}
                clearable={false}
                className={cn(
                  'min-w-0 flex-1',
                  problems.postingDate && DOC_INVALID_CLASS,
                )}
              />
              <TimeInput
                id={fieldId(idPrefix, 'postingTime')}
                label={t('purchasingScreens.receipt.time')}
                value={(values.postingTime ?? '').slice(0, 5) || nowTime}
                onChange={(next) => {
                  setValue('postingTime', next);
                  setValue('setPostingTime', 'true');
                }}
              />
            </div>
          </DocField>
          {needsSupplier && (manyCurrencies || foreign)
            ? cell('currency')
            : null}
          {needsSupplier && foreign ? cell('conversionRate') : null}
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='purchase-receipt-fields' className='min-w-0'>
      <DocView facts meta={facts ?? []} />
    </div>
  );

  const held = live
    ? []
    : items
        .map((row) => ({
          key: row.key,
          name: itemName(row),
          unit: unitName(row),
          qty: round(
            numberOf(row.values.rejectedQty) +
              (row.values.surplusHandling === 'hold'
                ? numberOf(row.values.surplusQty)
                : 0) -
              numberOf(row.values.returnedToSupplierQty),
          ),
        }))
        .filter((row) => row.qty > 0);

  const totals = !live ? (
    <>
      {prices ? (
        <PropertyGroup title={t('purchasingScreens.order.groups.money')}>
          <FigureRow
            big
            name='provisional'
            label={t('purchasingScreens.receipt.provisional')}
            value={money(numberOf(values.netTotal))}
          />
          <p className='text-12 leading-5 text-muted-foreground'>
            {t(
              fromOrder
                ? 'purchasingScreens.receipt.provisionalFromOrder'
                : 'purchasingScreens.receipt.provisionalNote',
            )}
          </p>
        </PropertyGroup>
      ) : null}
      {held.length || returned ? (
        <PropertyGroup title={t('purchasingScreens.receipt.held')}>
          {held.map((row) => (
            <ReadRow key={row.key} label={row.name}>
              <span className='font-medium text-destructive tabular-nums'>
                {figure(row.qty)} {row.unit}
              </span>
            </ReadRow>
          ))}
          {held.length && onReturn ? (
            <Button
              type='button'
              variant='link'
              size='sm'
              className='justify-self-start px-0 pointer-coarse:h-11'
              onClick={onReturn}
            >
              {t('purchasingScreens.receipt.return.button')}
            </Button>
          ) : null}
          {returned}
        </PropertyGroup>
      ) : null}
    </>
  ) : undefined;

  const delivery =
    !live && (values.supplierDeliveryNote || values.deliveredBy) ? (
      <PropertyGroup title={t('purchasingScreens.receipt.delivery')}>
        {values.supplierDeliveryNote ? (
          <ReadRow label={t('purchasingScreens.receipt.deliveryNote')}>
            {values.supplierDeliveryNote}
          </ReadRow>
        ) : null}
        {values.deliveredBy ? (
          <ReadRow label={label('deliveredBy')}>{values.deliveredBy}</ReadRow>
        ) : null}
      </PropertyGroup>
    ) : null;

  const lines = (
    <>
      <div data-slot='purchase-receipt-lines' className='grid min-w-0 gap-3'>
        {notices}
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          rows={items.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={(row, column, index, layout) =>
            layout === 'card' && column.key === 'item' ? (
              <div
                className={cn(
                  'flex min-w-0 items-center justify-between gap-2',
                  live && 'min-h-8 pointer-coarse:min-h-11',
                )}
              >
                <div
                  className={cn(
                    'min-w-0 flex-1 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold',
                    row.values.itemCode && '[&_svg]:hidden',
                  )}
                >
                  {renderCell(row, column, index)}
                </div>
                {live ? (
                  <span className='shrink-0 text-13'>{afterCell(row)}</span>
                ) : null}
              </div>
            ) : (
              cellBox(row, column.key, renderCell(row, column, index))
            )
          }
          cardBody={(row, index) =>
            live ? editCard(row, index) : cardLines(row)
          }
          renderDetails={(row, index) => details(row, index)}
          cellDeps={[
            t,
            language,
            refs,
            live,
            status,
            orderLines,
            rules,
            problems,
            batchItems,
            warehouses.rows,
            uoms.rows,
            values.setWarehouse,
          ]}
          addLabel={
            live && !fromOrder ? t('purchasingScreens.addLine') : undefined
          }
          onAdd={
            live && !fromOrder
              ? () =>
                  setRows([
                    ...items,
                    { key: newLineKey(items.length), values: {} },
                  ])
              : undefined
          }
          onRemove={
            live
              ? (row) => setRows(items.filter((item) => item.key !== row.id))
              : undefined
          }
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('purchasingScreens.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) => itemName(row)}
        />
        {charges}
        {live && !totals && below ? (
          <div
            data-slot='receipt-people'
            className='hidden flex-wrap items-start gap-x-10 text-13 @min-[64rem]/record:flex'
          >
            {below}
          </div>
        ) : null}
      </div>
    </>
  );

  const barNode = bar ? (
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
  ) : undefined;

  return (
    <DocumentFrame
      summary={[
        String(refs?.supplier?.[values.supplier ?? '']?.name ?? ''),
        values.postingDate ? dayText(values.postingDate) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={totals}
      totalsWide
      // A record page's property column ("Người": who made it, who it is assigned to) stays beside a draft (rule 25).
      noSide={live && !totals && !bar?.pageSaves}
      placement='page'
      after={delivery}
      bar={barNode}
    />
  );
}

export function OrderLink({
  id,
  number,
}: {
  readonly id: string;
  readonly number: string;
}): ReactElement {
  return (
    <Link
      to={`${ORDER_PATH}/${encodeURIComponent(id)}`}
      // Under a finger the link is 44px tall; the negative margin keeps the line where it was.
      className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
    >
      {number}
    </Link>
  );
}
