import { useApiClient } from '@nocobase/app-client';
import { useMediaQuery } from '#components/list-detail/layout';
import { BarcodeTag } from '#components/barcode-tag';
import { ScanInput } from '#components/scan-input';
import {
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortMore,
  ShortParty,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
  partyLine,
  usePartyRecord,
} from '#components/short-form';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { useBuyingPrices } from '../use-buying-prices.js';
import { ReceiptAssetCards } from './asset-cards.js';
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
import { Badge } from '#components/ui/badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { needsHeadWarehouse, useServiceItems } from '#hooks/use-services-only';
import { TimeInput } from '#components/time-input';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  isBlankLine,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useRoleNames, useTitle } from '../../settings/permissions/data.js';
import { BatchCell } from '../../stock/batch-cell.js';
import { SerialCell } from '../../stock/trace/serial-cell.js';
import { useSerialTracked } from '../../stock/use-serial-tracked.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  QualityBanner,
  QualityCell,
} from '../../stock/quality/voucher-quality.js';
import type { VoucherQuality } from '../../stock/quality/voucher-hook.js';
import { ORDER_PATH, RECEIPT_KEY } from '../config.js';
import { newLineKey, numberOf, round } from '../model.js';
import {
  useManyCurrencies,
  useMoney,
  usePurchaseDefaults,
  useRecordReader,
  useDraftCommit,
} from '../shared-hooks.js';
import {
  byFinger,
  fillAccepted,
  isShortCell,
  markScanned,
  shortColumns,
  useFirstCount,
} from './receipt-short-model.js';
import { ShortCell } from './receipt-short.js';
import { useOrderLines } from './use-order-lines.js';

/** On a phone the head's fields stand two to a row, the supplier on a row of its own (mock, 390). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=supplier]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=postingDate]]:col-span-2';

export interface ReceiptFieldsProps {
  /** K57c: what the quality inspection says of each row; absent with the switch off or when nothing here is inspected. */
  readonly quality?: VoucherQuality;
  readonly canMakeInspection?: boolean;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  /** The saved receipt's id: the draft cards it made are read by it (K57d). */
  readonly recordId?: string;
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
      readonly label: ReactNode;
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
  recordId,
  facts,
  onReturn,
  returned,
  quality,
  canMakeInspection = false,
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
  const phone = useMediaQuery('(max-width: 639px)');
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
  // A project of short forms writes the receipt as one wide table (receipt-short.tsx); a confirmed one reads as before.
  // Its words are the project's after the receipt is confirmed too ("Kho nhận chung", "ĐVT").
  const shortWords = useFeatureOff('fullEntry');
  const short = shortWords && live;
  // A storekeeper keeps no suppliers: the name on the receipt is all the card says then.
  const maySupplier = useDocumentCan('supplier', 'view');
  const party = usePartyRecord(
    'supplier',
    short && maySupplier.can ? (draft.values.supplier ?? '') : '',
  );
  const linesRef = useRef<HTMLDivElement>(null);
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
  const serialItems = useSerialTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const showSerial =
    serialItems.size > 0 || items.some((row) => Boolean(row.values.serialNo));
  const expiryOff = useFeatureOff('batchExpiry');
  const showDates = showBatch && !expiryOff;
  const assetStockOff = useFeatureOff('assetStock');
  const isAssetRow = (row: LineDraft): boolean =>
    row.values.isFixedAsset === 'true';
  const showAsset = !assetStockOff && items.some(isAssetRow);
  const written = items.filter((row) => row.values.itemCode);
  const onlyMachines =
    showAsset && written.length > 0 && written.every(isAssetRow);
  // The head warehouse is asked only while a line of goods names none of its own (#288).
  const isService = useServiceItems(items.map((row) => row.values.itemCode));
  const headRequired = !onlyMachines && needsHeadWarehouse(items, isService);
  const columnTitle = (name: string): string =>
    t(lineField(name)?.title ?? name);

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

  // The price of a line's item on a receipt made with no order, as the save would put it.
  useBuyingPrices({
    active: short && live && prices,
    type: 'receipt',
    supplier: values.supplier ?? '',
    priceList: values.buyingPriceList ?? '',
    currency: values.currency ?? '',
    conversionRate: values.conversionRate ?? '',
    rows: items,
    patchRow: (key, change) =>
      setRows(
        (latest().lines.items ?? []).map((row) =>
          row.key === key ? { ...row, values: change(row.values) } : row,
        ),
      ),
  });

  /** The common warehouse changed: the lines that followed it keep following it. */
  const pickHeadWarehouse = (id: string): void => {
    const before = latest().values.setWarehouse;
    if (!short || !before) return setValue('setWarehouse', id);
    commit({
      values: { ...latest().values, setWarehouse: id },
      lines: {
        ...latest().lines,
        items: (latest().lines.items ?? []).map((row) =>
          row.values.warehouse === before
            ? { ...row, values: { ...row.values, warehouse: '' } }
            : row,
        ),
      },
    });
  };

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
      const next = change(row.values);
      return {
        ...row,
        values: short ? fillAccepted(row.values, next, !recordId) : next,
      };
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
              // K57d: a fixed-asset item takes the asset cells; the category defaults to the item's own.
              isFixedAsset: found.isFixedAsset === true ? 'true' : '',
              assetCategory:
                found.isFixedAsset === true ? textOf(found.assetCategory) : '',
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
  // The catalogue list holds one page of units: a unit it does not hold is named by the record's own references.
  const unitOf = (id: string): string =>
    uoms.name(id) || String(refs?.uom?.[id]?.name ?? '');
  const unitName = (row: LineDraft): string =>
    unitOf(row.values.uom || row.values.stockUom || '');
  const stockUnit = (row: LineDraft): string =>
    unitOf(row.values.stockUom || row.values.uom || '');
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
          patchRow(row.key, (held) => ({
            ...held,
            [name]: next,
            ...(short && name === 'qty'
              ? { qtyTyped: 'true', qtyAuto: '' }
              : {}),
          }))
        }
        unit='number'
        // From an order Enter steps down the box's own column.
        column={short && fromOrder ? name : undefined}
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

  /** K57d (mock 4): a fixed-asset line says so under its name, with the reason its warehouse stays empty. */
  const assetChip = (row: LineDraft): ReactNode =>
    isAssetRow(row) && !assetStockOff ? (
      <span
        className={cn(
          'flex flex-wrap items-center gap-x-2 gap-y-1 text-12 text-muted-foreground',
          // In a short form the chip keeps the line inside the row's height.
          short ? 'my-0.5' : 'mt-1',
        )}
      >
        <Badge
          variant='secondary'
          className={cn(
            'max-w-full whitespace-normal',
            short ? 'h-4.5 py-0' : 'h-auto',
          )}
        >
          {t(
            short
              ? 'receiptShort.equipment'
              : 'accounting.assetStockLines.assetChip',
          )}
        </Badge>
        {short ? null : (
          <span>{t('accounting.assetStockLines.notStocked')}</span>
        )}
      </span>
    ) : null;

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemCode');
    if (!live || row.values.purchaseOrderItem || !field)
      return (
        <span className='flex min-w-0 flex-col'>
          <span className='break-words'>{itemName(row)}</span>
          {assetChip(row)}
          <BarcodeTag code={row.values.barcode} />
        </span>
      );
    return (
      <span className='flex min-w-0 flex-col'>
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
          bare={!short}
          {...(short ? { clamp: 3 as const, className: 'w-full min-w-0' } : {})}
          placeholder={t('purchasingScreens.pickItem')}
        />
        {assetChip(row)}
        <BarcodeTag code={row.values.barcode} />
      </span>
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
    // The blank line waiting for its item shows no defaults (mau-phieu-nhan).
    if (short && column.key === 'warehouse' && !row.values.itemCode)
      return null;
    if (short && isShortCell(column.key, row, batchItems, serialItems))
      return (
        <ShortCell
          row={row}
          column={column}
          index={index}
          context={{
            values,
            refs,
            idPrefix,
            batchItems,
            serialItems,
            isAsset: isAssetRow(row) && !assetStockOff,
            lineField,
            errorOf: (name) => errorOf(index, name),
            set: (name, value) =>
              patchRow(row.key, (held) => ({ ...held, [name]: value })),
          }}
        />
      );
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'quality':
        return quality ? (
          <QualityCell
            quality={quality}
            index={index}
            canCreate={canMakeInspection}
          />
        ) : null;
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
      case 'serial': {
        const code = row.values.itemCode ?? '';
        if (!code || !serialItems.has(code))
          return <span className='text-muted-foreground'>-</span>;
        return (
          <SerialCell
            itemCode={code}
            warehouse={row.values.warehouse || values.setWarehouse || ''}
            qty={Number(row.values.qty ?? 0)}
            value={row.values.serialNo ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, serialNo: next }))
            }
            receives
            invalid={Boolean(errorOf(index, 'serialNo'))}
            editable={live}
          />
        );
      }
      case 'dates': {
        const code = row.values.itemCode ?? '';
        if (!code || !batchItems.has(code))
          return <span className='text-muted-foreground'>-</span>;
        if (!live)
          return (
            <span>
              {[row.values.manufacturingDate, row.values.expiryDate]
                .filter(Boolean)
                .join(' - ')}
            </span>
          );
        return (
          <span className='flex flex-col gap-1'>
            <DatePicker
              id={`${id}-mfg`}
              label={t('k57b.lots.manufacturing')}
              placeholder={t('k57b.lots.manufacturing')}
              value={row.values.manufacturingDate ?? ''}
              onChange={(next) =>
                patchRow(row.key, (held) => ({
                  ...held,
                  manufacturingDate: next,
                }))
              }
            />
            <DatePicker
              id={`${id}-exp`}
              label={t('k57b.lots.expiry')}
              placeholder={t('k57b.lots.expiry')}
              value={row.values.expiryDate ?? ''}
              onChange={(next) =>
                patchRow(row.key, (held) => ({ ...held, expiryDate: next }))
              }
            />
          </span>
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
          <span className='flex min-w-0 flex-col leading-tight'>
            <span className='min-w-0 text-muted-foreground [overflow-wrap:anywhere]'>
              {unitName(row)}
            </span>
            {converted(row) ? (
              <span className='text-12 text-muted-foreground tabular-nums'>
                {figure(inStock(row, numberOf(row.values.qty)))}{' '}
                {stockUnit(row)}
              </span>
            ) : null}
          </span>
        );
      case 'remaining': {
        const left = remainingOf(items, row);
        if (left === undefined) return null;
        return (
          <span className='flex flex-col items-end leading-tight tabular-nums'>
            <span>{figure(left)}</span>
            {short && converted(row) ? (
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
          <span className='font-semibold tabular-nums'>
            {figure(row.values.qty ?? 0)}
          </span>
        );
      case 'rejectedQty':
        if (live) return quantity(row, index, 'rejectedQty', id, column.header);
        return numberOf(row.values.rejectedQty) > 0 ? (
          <span className='font-medium tabular-nums'>
            {figure(row.values.rejectedQty ?? 0)}
          </span>
        ) : (
          <span className='text-muted-foreground'>—</span>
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
          <span className='tabular-nums'>{figure(row.values.rate ?? 0)}</span>
        );
      case 'amount':
        return (
          <span className='font-semibold tabular-nums'>
            {figure(
              numberOf(row.values.amount) ||
                numberOf(row.values.qty) * numberOf(row.values.rate),
            )}
          </span>
        );
      default:
        return null;
    }
  };

  const direct = live && items.some((row) => !row.values.purchaseOrderItem);
  const fromOrder = items.some((row) => Boolean(row.values.purchaseOrderItem));

  const fullColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: live ? 'minmax(10rem,2fr)' : 'minmax(9rem,2fr)',
      keepFloor: true,
    },
    ...(showBatch && live
      ? [
          {
            key: 'batch',
            header: t('stockScreens.entry.batch.label'),
            role: 'text' as const,
            width: '7rem',
            card: 'full' as const,
            defaultHidden: true,
          },
        ]
      : []),
    ...(showDates && live
      ? [
          {
            key: 'dates',
            header: t('k57b.lots.dates'),
            role: 'text' as const,
            width: '9rem',
            card: 'full' as const,
            defaultHidden: true,
          },
        ]
      : []),
    ...(showSerial && live
      ? [
          {
            key: 'serial',
            header: t('k57b.serialCell.header'),
            role: 'text' as const,
            width: '8rem',
            card: 'full' as const,
            defaultHidden: true,
          },
        ]
      : []),
    // The read table drops the column when no line asks for an inspection (it would only say "not needed" on every row).
    ...(quality &&
    (live ||
      quality.state.rows.some((held) => held.required || held.inspection))
      ? [
          {
            key: 'quality',
            header: t('stockQuality.voucher.column'),
            role: 'text' as const,
            width: live ? '6rem' : '5rem',
            wrapHeader: true,
            card: 'full' as const,
          },
        ]
      : []),
    // Owner 2026-12-19 (record-layout.md 22b): the unit is its own column in the read view too.
    {
      key: 'uom',
      header: t(
        shortWords ? 'receiptShort.unit' : 'purchasingScreens.receipt.unit',
      ),
      role: 'text' as const,
      // Read view: at least 8rem, and as wide as the longest unit name (rule 22, no cut text): the same minmax(least, max-content) track as the accounting line tables.
      width: 'minmax(4.5rem,6rem)',
      card: 'pair' as const,
    },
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
    // What the supplier wrote on the note stands in the line's panel (edit) or its sub-line (read), not in the table.
    ...(live
      ? [
          {
            key: 'documentQty',
            header: t('purchasingScreens.receipt.documentQty'),
            role: 'quantity' as const,
            width: '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
            defaultHidden: true,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('purchasingScreens.receipt.accepted'),
      role: 'quantity',
      width: '5rem',
      required: true,
      card: 'pair',
    },
    // The read table shows the rejected figure only when some line has one (the width of 1165 leaves no room for a column of dashes).
    ...(live || items.some((row) => numberOf(row.values.rejectedQty) > 0)
      ? [
          {
            key: 'rejectedQty',
            header: t('purchasingScreens.receipt.rejected'),
            role: 'quantity' as const,
            width: '5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    ...(live
      ? [
          {
            key: 'reason',
            header: t('purchasingScreens.receipt.reason'),
            role: 'text' as const,
            width: '7rem',
            card: 'full' as const,
            defaultHidden: true,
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
            width: live ? '6rem' : '5.5rem',
            card: 'pair' as const,
          },
          {
            key: 'amount',
            header: t('purchasingScreens.order.amount'),
            role: 'amount' as const,
            width: live ? '6.5rem' : '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
  ];
  const columns: DocLineColumn[] = short
    ? shortColumns(
        t,
        {
          fromOrder,
          prices: prices && direct,
          batch: showBatch,
          dates: showDates,
          serial: showSerial,
          quality: Boolean(quality),
          asset: showAsset,
          category: !noAccounting && Boolean(lineField('assetCategory')),
          expense: !noAccounting && Boolean(lineField('expenseAccount')),
        },
        columnTitle,
      )
    : fullColumns;

  /** One fact of a read line: label at the start, value at the end of the same line (components.md, "Thẻ dòng"). */
  const fact = (key: string, label: string, value: ReactNode): ReactNode => (
    <div
      key={key}
      data-doc-cell
      data-card-role='text'
      className='flex min-w-0 items-baseline justify-between gap-3'
    >
      <span className='shrink-0 text-xs text-muted-foreground'>{label}</span>
      <span className='min-w-0 text-right text-sm tabular-nums break-words'>
        {value}
      </span>
    </div>
  );

  /** What a read line says it took in, with its unit (and the stock unit when they differ). */
  const acceptedText = (row: LineDraft): string =>
    `${figure(row.values.qty ?? 0)}${unitName(row) ? ` ${unitName(row)}` : ''}${
      converted(row)
        ? ` (${figure(inStock(row, numberOf(row.values.qty)))} ${stockUnit(row)})`
        : ''
    }`;

  /**
   * A read line on a phone, as every read card is: the name in bold and the main figure at its end (the Thành tiền with prices,
   * else what was accepted), then one line per fact, label at the start and value at the end. What was turned away is a
   * line of its own with its reason; no figure is coloured.
   */
  const cardMain = (row: LineDraft): ReactNode =>
    prices ? figure(row.values.amount ?? 0) : acceptedText(row);
  const cardLines = (row: LineDraft): ReactNode => {
    const unit = unitName(row);
    const rejected = numberOf(row.values.rejectedQty);
    const facts = [
      prices
        ? fact(
            'accepted',
            t('purchasingScreens.receipt.accepted'),
            acceptedText(row),
          )
        : null,
      prices
        ? fact(
            'rate',
            t('purchasingScreens.order.rate'),
            // "1.200.000 / Cái", or the figure alone when the line has no unit.
            `${figure(row.values.rate ?? 0)}${unit ? ` / ${unit}` : ''}`,
          )
        : null,
      rejected > 0
        ? fact(
            'rejected',
            t('purchasingScreens.receipt.rejected'),
            `${figure(rejected)}${unit ? ` ${unit}` : ''}`,
          )
        : null,
      rejected > 0 && row.values.rejectedReason
        ? fact(
            'reason',
            t('purchasingScreens.receipt.reason'),
            row.values.rejectedReason,
          )
        : null,
    ].filter((node) => node !== null);
    // An empty fragment, not null: null would give the line the ordinary card (every column as a fact) in place of this one.
    return facts.length ? (
      <div data-slot='doc-card-facts' className='grid gap-1.5'>
        {facts}
      </div>
    ) : (
      <></>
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
      <div
        className={cn(
          'flex min-h-8 w-full items-center justify-end in-data-[card-role]:justify-start pointer-coarse:min-h-11',
          short && key === 'after' && 'justify-start',
        )}
      >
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
      // K57d: the group and the place of a fixed asset are entered here, not in table columns (line-details.md); both stay required.
      if (isAssetRow(row) && !assetStockOff)
        for (const name of ['assetCategory', 'assetLocation']) {
          const field = lineField(name);
          if (!field) continue;
          const id = fieldId(idPrefix, `items-${index}-${name}`);
          const error = errorOf(index, name);
          found.push({
            key: name,
            label: t(field.title),
            kind: 'edit',
            group: t('accounting.assetStockLines.assetGroup'),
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
                />
              </DocField>
            ),
          });
        }
    } else if (
      row.values.warehouse &&
      row.values.warehouse !== values.setWarehouse
    )
      found.push({
        key: 'warehouse',
        label: shortWords
          ? t('receiptShort.lineWarehouse')
          : label('setWarehouse'),
        kind: 'info',
        value: warehouses.name(row.values.warehouse),
      });
    if (!live) {
      // The cells the read table leaves out stand here as `label: value`, each on one line.
      const plain = (key: string, name: string, node: ReactNode): void => {
        found.push({
          key,
          label: name,
          kind: 'info',
          value: (
            <span className='inline-flex min-w-0 flex-wrap items-center [&_button]:h-6! [&_button]:w-auto [&_button]:gap-1 [&_button]:px-2 [&_svg]:hidden'>
              {node}
            </span>
          ),
        });
      };
      const asColumn = (key: string): DocLineColumn => ({
        key,
        header: '',
        role: 'text',
      });
      const code = row.values.itemCode ?? '';
      if (showBatch && row.values.batchNo)
        plain('batch', t('stockScreens.entry.batch.label'), row.values.batchNo);
      if (
        showDates &&
        batchItems.has(code) &&
        (row.values.manufacturingDate || row.values.expiryDate)
      )
        plain(
          'dates',
          t('k57b.lots.dates'),
          renderCell(row, asColumn('dates'), index),
        );
      if (showSerial && serialItems.has(code))
        plain(
          'serial',
          t('k57b.serialCell.header'),
          renderCell(row, asColumn('serial'), index),
        );
      if (numberOf(row.values.documentQty) > 0)
        plain(
          'documentQty',
          t('purchasingScreens.receipt.documentQty'),
          figure(row.values.documentQty ?? 0),
        );
      if (numberOf(row.values.rejectedQty) > 0 && row.values.rejectedReason)
        plain(
          'reason',
          t('purchasingScreens.receipt.reason'),
          row.values.rejectedReason,
        );
    }
    if (!live && isAssetRow(row) && !assetStockOff)
      for (const [name, bucket] of [
        ['assetCategory', 'assetCategory'],
        ['assetLocation', 'location'],
      ] as const) {
        const shown = String(
          refs?.[bucket]?.[row.values[name] ?? '']?.name ?? '',
        );
        if (shown)
          found.push({
            key: name,
            label: columnTitle(name),
            kind: 'info',
            value: shown,
          });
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
                          ? shortWords
                            ? t('receiptShort.needConfirm')
                            : role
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
  const dayBox = (
    <DocField
      name='postingDate'
      label={label('postingDate')}
      required
      error={problems.postingDate}
      htmlFor={fieldId(idPrefix, 'postingDate')}
    >
      {/* The day and the hour of arrival share one cell; the hour is typed in 24 hours. */}
      <div className='flex min-w-0 items-start gap-1.5'>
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
          placeholder={recordId ? t('receiptShort.timeNow') : undefined}
          // 3.5rem, not the usual 4rem: in a head of three columns at 768 the day beside it is no longer cut. The short
          // form has the room for every digit (the owner saw "16:5").
          className={
            short
              ? 'w-[4.625rem] placeholder:text-12'
              : 'w-14 placeholder:text-12'
          }
          value={
            (values.postingTime ?? '').slice(0, 5) || (recordId ? '' : nowTime)
          }
          onChange={(next) => {
            setValue('postingTime', next);
            setValue('setPostingTime', 'true');
          }}
        />
      </div>
    </DocField>
  );
  const deliveryNoteBox = cell('supplierDeliveryNote', {
    title: t('purchasingScreens.receipt.deliveryNote'),
  });
  const moneyBoxes = (
    <>
      {needsSupplier && (manyCurrencies || foreign) ? cell('currency') : null}
      {needsSupplier && foreign ? cell('conversionRate') : null}
    </>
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

  // Mock ma-vach.html, "Nhận hàng": how many order lines this receipt already covers in full (a draft taken against an order).
  const linkedLines = items.filter((row) => row.values.purchaseOrderItem);
  const coveredLines = linkedLines.filter((row) => {
    const left = remainingOf(items, row);
    return left !== undefined && numberOf(row.values.qty) >= left - 1e-9;
  });
  const coveredFact: DocMetaItem[] =
    short && linkedLines.length
      ? [
          {
            key: 'covered',
            label: t('receiptShort.covered'),
            value: (
              <span data-slot='receipt-covered' className='tabular-nums'>
                {t('receiptShort.coveredValue', {
                  done: coveredLines.length,
                  all: linkedLines.length,
                })}
              </span>
            ),
          },
        ]
      : [];
  const covered =
    !short && live && linkedLines.length ? (
      <PropertyGroup title={t('k57.receipt.covered.title')}>
        <ReadRow label={t('k57.receipt.covered.label')}>
          <span className='tabular-nums'>
            {t('k57.receipt.covered.value', {
              done: coveredLines.length,
              all: linkedLines.length,
            })}
          </span>
        </ReadRow>
      </PropertyGroup>
    ) : null;

  // What confirming will make (B3): a card for each machine received, and where the other goods go.
  const made =
    short && live && showAsset
      ? written
          .filter((row) => isAssetRow(row) && numberOf(row.values.qty) > 0)
          .map((row) => {
            const place = String(
              refs?.location?.[row.values.assetLocation ?? '']?.name ?? '',
            );
            return t(
              place ? 'receiptShort.machineAt' : 'receiptShort.machineCards',
              {
                count: numberOf(row.values.qty),
                name: itemName(row),
                place,
              },
            );
          })
      : [];
  const stored = made.length
    ? written.filter((row) => !isAssetRow(row)).map(itemName)
    : [];
  const store = values.setWarehouse ? warehouses.name(values.setWarehouse) : '';
  const machineNote = made.length ? (
    <p
      data-slot='receipt-machines'
      className='rounded-xl border bg-muted/40 px-4 py-3 text-13'
    >
      <b className='font-semibold'>{t('receiptShort.machineLead')}</b>{' '}
      {made.join(', ')}.
      {stored.length && store
        ? ` ${t('receiptShort.machineRest', { names: stored.join(', '), store })}`
        : ''}
    </p>
  ) : null;

  const top = live ? (
    <div className='grid min-w-0 gap-1'>
      {facts?.length ? <DocView facts meta={facts} /> : null}
      <div data-slot='purchase-receipt-fields' className={BAND_FRAME}>
        <div className={cn(BAND_ROW, PHONE_PAIRS)}>
          {needsSupplier
            ? cell('supplier', { required: true, onPick: pickSupplier })
            : null}
          {needsSupplier
            ? cell('setWarehouse', { required: headRequired })
            : null}
          {deliveryNoteBox}
          {cell('deliveredBy')}
          {dayBox}
          {moneyBoxes}
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='purchase-receipt-fields' className='min-w-0'>
      <DocView facts meta={facts ?? []} />
    </div>
  );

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
              <span className='flex items-baseline gap-2'>
                <span className='font-medium tabular-nums'>
                  {figure(row.qty)} {row.unit}
                </span>
                <span
                  data-slot='held-state'
                  className='text-12 font-medium text-destructive'
                >
                  {t('purchasingScreens.receipt.heldState')}
                </span>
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
  ) : (
    (covered ?? undefined)
  );

  useFirstCount(linesRef, short && fromOrder, items.length > 0);
  const lineCount = short
    ? items.filter((row) => !isBlankLine(row)).length
    : items.length;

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

  const scanBox = live ? (
    <div className={cn('empty:hidden', short && '[&_input]:h-11')}>
      <ScanInput
        rows={items}
        onRows={(rows) => setRows(short ? markScanned(items, rows) : rows)}
        anyWarehouse={(row) => Boolean(row.values.purchaseOrderItem)}
        after={(rows, line) => {
          const row = rows[line - 1];
          const left = row ? remainingOf(rows, row) : undefined;
          if (left === undefined) return undefined;
          const short = round(left - numberOf(row.values.qty));
          return short > 0
            ? t('k57.receipt.scanShort', {
                count: figure(short),
              })
            : t('k57.receipt.scanEnough');
        }}
        fields={{
          item: 'itemCode',
          qty: 'qty',
          uom: 'uom',
          stockUom: 'stockUom',
          conversionFactor: 'conversionFactor',
          warehouse: 'warehouse',
          batch: 'batchNo',
          barcode: 'barcode',
          scanned: 'hasItemScanned',
        }}
        warehouse={
          values.setWarehouse
            ? {
                id: values.setWarehouse,
                name: warehouses.name(values.setWarehouse),
              }
            : undefined
        }
        hideWarehouse={short}
        onWarehouse={pickHeadWarehouse}
      />
    </div>
  ) : null;
  const qualityBanner = quality ? (
    <QualityBanner
      quality={quality}
      names={(index) => items[index]?.values.itemName ?? ''}
      onDrop={
        live
          ? (index) =>
              setRows(items.filter((_, position) => position !== index))
          : undefined
      }
    />
  ) : null;
  const lineDeps = [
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
    quality,
    values.currency,
    short,
  ];
  const addLine = (): void => {
    // Read now: a figure typed just before Enter reaches the draft when its box loses the cursor.
    const held = latest().lines.items ?? [];
    setRows([...held, { key: newLineKey(held.length), values: {} }]);
  };
  useTrailingBlank(
    short && !fromOrder,
    items.length ? (items[items.length - 1].values.itemCode ?? '') : undefined,
    items.length,
    addLine,
  );
  /** A copy of the line, under it. */
  const duplicateLine = (key: string): void => {
    const held = latest().lines.items ?? [];
    const at = held.findIndex((row) => row.key === key);
    if (at < 0) return;
    setRows([
      ...held.slice(0, at + 1),
      { key: newLineKey(held.length), values: { ...held[at].values } },
      ...held.slice(at + 1),
    ]);
  };

  const lines = (
    <>
      <div
        ref={linesRef}
        data-slot='purchase-receipt-lines'
        className='grid min-w-0 gap-3'
      >
        {notices}
        {showAsset && !live && recordId && !short ? (
          <ReceiptAssetCards receiptId={recordId} active />
        ) : null}
        {scanBox}
        {qualityBanner}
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
          cardMain={(row) => (live ? null : cardMain(row))}
          renderDetails={(row, index) => details(row, index)}
          cellDeps={lineDeps}
          addLabel={
            live && !fromOrder ? t('purchasingScreens.addLine') : undefined
          }
          onAdd={live && !fromOrder ? addLine : undefined}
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
      send={
        bar.send
          ? { ...bar.send, disabled: bar.send.disabled || !written.length }
          : undefined
      }
      busy={bar.busy}
      summary={
        lineCount > 0
          ? t('purchasingScreens.lineCount', { count: lineCount })
          : undefined
      }
      primary={{
        disabled: !written.length,
        label: t('purchasingScreens.saveDraft'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  // The short version: the shared frame of the short forms (mb-moi-phieu-nhan).
  if (short) {
    const lots = ['batch', 'mfgDate', 'expDate', 'serial'];
    const writing = ['reason', 'rate', 'amount', 'warehouse'];
    // From an order the lot is the next thing typed (mb-moi-mua-khac); written directly, the reason and the price are.
    const order = [
      'item',
      'remaining',
      'documentQty',
      'qty',
      'rejectedQty',
      'uom',
      'after',
      ...(fromOrder ? [...lots, ...writing] : [...writing, ...lots]),
      'quality',
      'assetCategory',
      'assetLocation',
      'expenseAccount',
    ];
    const widths: Readonly<Record<string, string>> = {
      remaining: SHORT_WIDTH.noteQty,
      documentQty: SHORT_WIDTH.noteQty,
      qty: SHORT_WIDTH.qty,
      rejectedQty: SHORT_WIDTH.qty,
      uom: SHORT_WIDTH.uom,
      after: SHORT_WIDTH.after,
      batch: SHORT_WIDTH.lot,
      mfgDate: SHORT_WIDTH.own,
      expDate: SHORT_WIDTH.own,
      serial: SHORT_WIDTH.own,
      reason: SHORT_WIDTH.reason,
      rate: SHORT_WIDTH.rate,
      amount: SHORT_WIDTH.amount,
      warehouse: SHORT_WIDTH.own,
      quality: SHORT_WIDTH.own,
      assetCategory: SHORT_WIDTH.own,
      assetLocation: SHORT_WIDTH.own,
      expenseAccount: SHORT_WIDTH.own,
    };
    const framedColumns = order.flatMap((key): DocLineColumn[] => {
      const column = columns.find((one) => one.key === key);
      if (!column) return [];
      // While every line goes to the receipt's warehouse, its column waits in "Column settings"; a phone keeps it.
      const followsHead =
        !phone &&
        key === 'warehouse' &&
        // With a machine the column also says where the machine goes: it stays.
        !showAsset &&
        !items.some(
          (row) =>
            row.values.warehouse &&
            row.values.warehouse !== values.setWarehouse,
        );
      // The reason of a refused quantity has nothing to say until something is refused.
      const noneRefused =
        !phone &&
        key === 'reason' &&
        !items.some(
          (row) => row.values.reason || Number(row.values.rejectedQty) > 0,
        );
      return [
        {
          ...column,
          width: widths[key] ?? column.width,
          defaultHidden: followsHead || noneRefused || column.defaultHidden,
          quietWhenHidden: followsHead || noneRefused,
        },
      ];
    });
    const supplierFact = facts?.find((item) => item.key === 'supplier');
    const warehouseFact = facts?.find((item) => item.key === 'warehouse');
    const links = [
      ...(facts ?? []).filter(
        (item) => item.key !== 'supplier' && item.key !== 'warehouse',
      ),
      ...coveredFact,
    ].filter((item) => item.value !== '' && item.value != null);
    const filled = items.filter((row) => !isBlankLine(row));
    const rejected = filled.filter(
      (row) => numberOf(row.values.rejectedQty) > 0,
    ).length;
    const missing = linkedLines.length - coveredLines.length;
    const machineLines = showAsset ? filled.filter(isAssetRow).length : 0;
    const count = [
      t('shortForms.frame.items', { count: filled.length }),
      machineLines
        ? t('receiptShort.machineItems', { count: machineLines })
        : '',
      fromOrder && missing > 0
        ? t('shortForms.receipt.stillShort', { count: missing })
        : !fromOrder && rejected > 0
          ? t('shortForms.receipt.rejected', { count: rejected })
          : '',
    ]
      .filter(Boolean)
      .join(', ');
    const fact = (
      name: string,
      title: string,
      node: ReactNode,
      options: {
        readonly required?: boolean;
        readonly secondary?: boolean;
      } = {},
    ): ReactElement | null =>
      byName.has(name) ? (
        <ShortFact
          name={name}
          label={title}
          required={options.required}
          secondary={options.secondary}
          error={problems[name]}
          htmlFor={fieldId(idPrefix, name)}
        >
          {node}
        </ShortFact>
      ) : null;
    const headControl = (
      name: string,
      more: {
        readonly required?: boolean;
        readonly onPick?: (next: string) => void;
        readonly placeholder?: string;
      } = {},
    ): ReactElement | null => {
      const field = byName.get(name);
      if (!field) return null;
      const id = fieldId(idPrefix, name);
      return name === 'currency' ? (
        <CurrencyField
          id={id}
          label={label(name)}
          value={values.currency ?? ''}
          invalid={Boolean(problems[name])}
          clearable={false}
          onChange={more.onPick ?? ((next) => setValue(name, next))}
        />
      ) : (
        <DocControl
          docType={RECEIPT_KEY}
          field={field}
          id={id}
          label={label(name)}
          value={values[name] ?? ''}
          onChange={more.onPick ?? ((next) => setValue(name, next))}
          head={values}
          refs={refs}
          invalid={Boolean(problems[name])}
          clearable={!more.required}
          placeholder={more.placeholder}
          oneLine={name === 'remarks'}
          clamp={1}
          className='w-full min-w-0'
        />
      );
    };
    const supplierName = String(
      party?.name ?? (supplierFact?.value as string | undefined) ?? '',
    );
    return (
      <ShortForm
        className='short-buy-receipt'
        strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
        left={
          <>
            <ShortParty
              field={needsSupplier ? 'supplier' : undefined}
              label={t('purchasingScreens.supplier')}
              required={needsSupplier}
              id={values.supplier}
              name={supplierName}
              control={
                needsSupplier
                  ? headControl('supplier', {
                      required: true,
                      onPick: pickSupplier,
                    })
                  : undefined
              }
              sub={partyLine(party, (taxId) =>
                t('shortForms.frame.taxLine', { taxId }),
              )}
              error={needsSupplier ? problems.supplier : undefined}
            >
              {links.length
                ? links.map((item) => (
                    <ShortLink key={item.key} label={item.label}>
                      {item.value}
                    </ShortLink>
                  ))
                : undefined}
            </ShortParty>
            <ShortFacts>
              <ShortFact
                name='postingDate'
                label={label('postingDate')}
                required
                htmlFor={fieldId(idPrefix, 'postingDate')}
                error={problems.postingDate}
              >
                <div data-with-time className='flex min-w-0 items-center gap-1'>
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
                      'w-full min-w-0',
                      problems.postingDate && DOC_INVALID_CLASS,
                    )}
                  />
                  <span data-short-time>
                    <TimeInput
                      id={fieldId(idPrefix, 'postingTime')}
                      label={t('purchasingScreens.receipt.time')}
                      placeholder={
                        recordId ? t('receiptShort.timeNow') : undefined
                      }
                      value={
                        (values.postingTime ?? '').slice(0, 5) ||
                        (recordId ? '' : nowTime)
                      }
                      onChange={(next) => {
                        setValue('postingTime', next);
                        setValue('setPostingTime', 'true');
                      }}
                    />
                  </span>
                </div>
              </ShortFact>
              {needsSupplier ? (
                fact(
                  'setWarehouse',
                  t('receiptShort.headWarehouse'),
                  headControl('setWarehouse', {
                    required: headRequired,
                    onPick: pickHeadWarehouse,
                  }),
                  { required: headRequired },
                )
              ) : warehouseFact ? (
                <ShortFact label={t('receiptShort.headWarehouse')}>
                  <span>{warehouseFact.value}</span>
                </ShortFact>
              ) : null}
              {fact(
                'supplierDeliveryNote',
                t('shortForms.receipt.deliveryNote'),
                headControl('supplierDeliveryNote', {
                  placeholder: t('shortForms.receipt.deliveryNoteHint'),
                }),
              )}
              {fact(
                'deliveredBy',
                label('deliveredBy'),
                headControl('deliveredBy'),
                { secondary: true },
              )}
              {needsSupplier && (manyCurrencies || foreign)
                ? fact('currency', label('currency'), headControl('currency'), {
                    secondary: true,
                  })
                : null}
              {needsSupplier && foreign
                ? fact(
                    'conversionRate',
                    label('conversionRate'),
                    headControl('conversionRate'),
                    { secondary: true },
                  )
                : null}
              <ShortMore />
            </ShortFacts>
          </>
        }
        bar={
          bar ? (
            <DocBar
              shortcuts={!bar.pageSaves}
              errors={errors.length}
              onDiscard={bar.onDiscard}
              discardOnPhone
              send={bar.send}
              sendInline
              busy={bar.busy}
              primary={{
                label: t('purchasingScreens.saveDraft'),
                shortcut: 'Ctrl S',
                onSelect: bar.onSave,
              }}
            />
          ) : null
        }
      >
        <ShortToolbar title={t('shortForms.frame.receiptItems')} count={count}>
          {scanBox}
        </ShortToolbar>
        {notices}
        {qualityBanner}
        <div
          ref={linesRef}
          data-slot='purchase-receipt-lines'
          className='contents'
        >
          <ShortTable>
            <DocLines<LineDraft & { readonly id: string }>
              mode='edit'
              short
              shortCardColumns={['documentQty', 'qty', 'rejectedQty']}
              shortCardLabels
              tableId='purchasing.receiptLines'
              rows={items.map((row) => ({ ...row, id: row.key }))}
              columns={framedColumns}
              renderCell={(row, column, index) =>
                column.key === 'item' ? (
                  <ShortItem
                    itemCode={row.values.itemCode ?? ''}
                    title={itemName(row)}
                  >
                    {itemCell(
                      row,
                      index,
                      fieldId(idPrefix, `items-${index}-item`),
                    )}
                  </ShortItem>
                ) : (
                  renderCell(row, column, index)
                )
              }
              // After the item the cursor goes to "Số đạt", then the price, then the next line.
              enterFlow={
                !fromOrder && !byFinger()
                  ? {
                      item: 'item',
                      stops: ['qty', 'rate'],
                      picked: (row) => row.values.itemCode ?? '',
                    }
                  : undefined
              }
              addHint={t('receiptShort.addHint')}
              renderDetails={(row, index) => details(row, index)}
              cellDeps={lineDeps}
              addLabel={!fromOrder ? t('purchasingScreens.addLine') : undefined}
              onAdd={!fromOrder ? addLine : undefined}
              onDuplicate={(row) => duplicateLine(row.id)}
              onRemove={(row) =>
                setRows(items.filter((item) => item.key !== row.id))
              }
              openControl={openRow}
              rowLabel={(_row, index) =>
                t('purchasingScreens.rowLabel', { number: index + 1 })
              }
              rowTitle={(row) => itemName(row)}
            />
          </ShortTable>
        </div>
        {machineNote}
        {charges}
        {below ? (
          <div
            data-slot='receipt-people'
            className='hidden flex-wrap items-start gap-x-10 text-13 @min-[64rem]/record:flex'
          >
            {below}
          </div>
        ) : null}
      </ShortForm>
    );
  }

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
