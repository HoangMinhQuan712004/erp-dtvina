import { needsHeadWarehouse, useServiceItems } from '#hooks/use-services-only';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  type ComponentProps,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { documentDiscount } from '#components/short-form/document-discount';
import { useMediaQuery } from '#components/list-detail/layout';
import { useSendEstimate } from '#components/approval/send-preview';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { TimeInput } from '#components/time-input';
import { RecordLink } from '#components/record-link';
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
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { compute, NO_CONTEXT } from '../../accounting/invoices/calc.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ScanInput } from '#components/scan-input';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { SerialBanner, SerialDialog, ShortagePanel } from './delivery-draft.js';
import { useRecipient } from './use-recipient.js';
import {
  missingSerials,
  serialsNeeded,
  serialsOf,
  type ShortRow,
} from './delivery-serials.js';
import { TakeOrderLines } from './take-order.js';
import { useDeliveryContext } from './use-delivery-context.js';
import { PostedEntries } from './posted-entries.js';
import { OrderOwnCell } from './order-short.js';
import { LotCell, SerialCell } from './delivery-short.js';
import { deliveryRowStock, deliveryScan } from './delivery-short-model.js';
import { useLineStock } from './use-line-stock.js';
import { useListPrices } from './use-list-prices.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { numberOf, shownPercent } from '../../purchasing/model.js';
import { OptionalRow } from '../../purchasing/optional-row.js';
import { useMoney, useRecordReader } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  DELIVERY_KEY,
  ORDER_KEY,
  ORDER_PATH,
  QUOTATION_KEY,
} from './config.js';
import { useSendRefused } from '#components/approval/send-refused';
import { FRAME_FILL_FLUSH } from '#components/document-form/frame-fill';
import { useOnRecordPage } from '#components/record-frame/slots-context';
import { useAvailability } from './availability.js';
import { CreditOverBox, CreditUsage } from './credit-box.js';
import { unbilledOf, type CreditStatus } from './credit-status.js';
import { TakeQuotationLines } from './take-quotation.js';
// Project edition: dtvina, a quotation is offered only while something of it is left.
import { QuotationLines } from '../../../project/dtvina/order/quotation-lines.js';
import { useSalesDefaults } from './defaults.js';
import { useDefaultWarehouse } from './use-default-warehouse.js';
import { useOwnWarehouses } from './use-own-warehouses.js';
import { useSellingDraft } from './use-draft.js';
import { boxPrice, withDiscount, withPrice } from './quotation-price.js';
import { useQuotationTaxes } from './quotation-short.js';
import {
  SHORT_WIDTH,
  ShortCredit,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortMore,
  ShortParty,
  ShortStock,
  stockWords,
  ShortSwitch,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  partyLine,
  usePartyRecord,
  shortTaxName,
} from '#components/short-form';
import { appliedTaxName, lineRateText } from '#components/short-form/tax-names';
import { QuickTax } from '#components/short-form/quick-tax';

export interface SellingFieldsProps {
  readonly kind: 'quotation' | 'order' | 'delivery';
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the document is read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  /** A new document's drawer: values the machine fills in, which are not the person's edits. */
  readonly onFill?: (values: Readonly<Record<string, string>>) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  /** The stored record, for the progress and the figures of a document that is not a draft. */
  readonly record?: Readonly<Record<string, unknown>>;
  readonly facts?: readonly DocMetaItem[];
  /** The notice over the lines. */
  readonly note?: ReactNode;
  readonly companyCurrency: string;
  readonly roundingMethod: string;
  /** What the customer owes against the limit, for an order that is written or waits for confirmation. */
  readonly credit?: CreditStatus;
  readonly addExtra?: ReactNode;
  /** A confirmed delivery note: the entries it posted are listed in the property column. */
  readonly posted?: {
    readonly type: string;
    readonly id: string;
    readonly version: number;
  };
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

/** What can still change after the document is approved (server `afterApproval`). */
const AFTER_APPROVAL = [
  'remarks',
  'contactPerson',
  'shippingAddress',
  // A delivery note: the carrier and the print choice can still be written after it is confirmed (server `afterApproval`).
  'transporterName',
  'driverName',
  'vehicleNo',
  'lrNo',
  'printWithoutAmount',
];

const RUNNING = new Set([
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
]);

/** The progress of a document: a thin bar in the primary colour (the colours of a status are for words, not for a bar). */
function ProgressBar({
  value,
  label,
}: {
  readonly value: number;
  readonly label: string;
}): ReactElement {
  const shown = Math.min(100, Math.max(0, value));
  return (
    <div
      className='h-1.5 w-full overflow-hidden rounded-full bg-muted'
      role='progressbar'
      aria-label={label}
      aria-valuenow={Math.round(shown)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className='h-full rounded-full bg-primary'
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}

/** A day as dd/mm for the line of a phone card. */
const shortDay = (day: string): string => {
  const match = /^\d{4}-(\d{2})-(\d{2})/u.exec(day);
  return match ? `${match[2]}/${match[1]}` : day;
};

/** Whole days from `day` to today (positive when `day` is past). */
const daysPast = (day: string): number => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(day);
  if (!match) return 0;
  const now = new Date();
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const due = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return Math.floor((start - due) / 86_400_000);
};

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/**
 * Báo giá and Đơn bán hàng as one frame, for the add form, the draft and the read view alike (docs/design/mockups/ban-hang/bao-gia.html,
 * don-ban.html). The totals on screen come from the same package the server saves with.
 */
export function SellingFields({
  kind,
  description,
  draft,
  onChange,
  onFill,
  problems,
  refs,
  idPrefix,
  status,
  record,
  facts,
  note,
  companyCurrency,
  roundingMethod,
  credit,
  addExtra,
  posted,
  bar,
}: SellingFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const docKey =
    kind === 'order'
      ? ORDER_KEY
      : kind === 'delivery'
        ? DELIVERY_KEY
        : QUOTATION_KEY;
  const noStock = useFeatureOff('stock');
  const refused = useSendRefused();
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const { defaultWarehouse: companyWarehouse } = useSalesDefaults();
  const openRow = useOpenRowControl();
  // A sent-back document is corrected on the same lines as a draft (the server takes both).
  const open = status === 'draft' || status === 'returned';
  const live = Boolean(onChange) && open;
  const after = Boolean(onChange) && !open;
  const {
    setValues,
    patchRow,
    pickCustomer,
    pickItem,
    addRow,
    removeRow,
    duplicateRow,
    dropTaxes,
  } = useSellingDraft(draft, onChange, companyCurrency);
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  // No head warehouse is asked when every line is a service or names its own (#288).
  const isService = useServiceItems(items.map((row) => row.values.itemCode));
  const needsWarehouse = needsHeadWarehouse(items, isService);
  const accountingOff = useFeatureOff('accounting');
  // A delivery note draft reads what each row's warehouse holds, what the order line still owes and the serial and lot facts.
  const delivering = kind === 'delivery' && live && !noStock;
  const context = useDeliveryContext({
    rows: items,
    warehouse: values.setWarehouse ?? '',
    // A note that is read also asks, only for the expiry of a lot it names (the chip "Lô …, hạn …").
    active:
      delivering ||
      (kind === 'delivery' &&
        !noStock &&
        items.some((row) => row.values.batchNo)),
  });
  const [scanning, setScanning] = useState<string | null>(null);
  const readRecord = useRecordReader();
  const orderId =
    values.salesOrder ||
    (kind === 'delivery'
      ? (items.find((row) => row.values.againstSalesOrder)?.values
          .againstSalesOrder ?? '')
      : '');
  const [order, setOrder] = useState<{
    readonly id: string;
    readonly number: string;
    readonly poNo: string;
    readonly customerName: string;
  }>();
  useEffect(() => {
    if (kind !== 'delivery' || !orderId) return;
    let current = true;
    void readRecord(ORDER_KEY, orderId).then((found) => {
      if (current && found)
        setOrder({
          id: orderId,
          number: textOf(found.number),
          poNo: textOf(found.poNo),
          customerName: textOf(found.customerName),
        });
    });
    return () => {
      current = false;
    };
  }, [kind, orderId, readRecord]);
  const currency = values.currency || companyCurrency;
  const foreign = currency !== companyCurrency;
  const money = useMoney(currency, companyCurrency);
  const baseMoney = useMoney(companyCurrency, companyCurrency);
  const figure = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value) * 1e6) / 1e6), language);
  // The short quotation's and order's strip says "đ" on the total only.
  const plainMoney = (value: number): string =>
    (kind === 'quotation' || kind === 'order') && currency === companyCurrency
      ? figure(value)
      : money(value);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const manufacturingOff =
    useFeatureOff('manufacturing') ||
    !lineFields.some((field) => field.name === 'workOrderQty');
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  // The "Giá" information group: without it the server leaves the price columns out of the description.
  const prices = Boolean(lineField('rate'));
  const running = RUNNING.has(status);
  const quotesOff = useFeatureOff('salesQuotes');
  const shortEntry = useFeatureOff('fullEntry');
  // The document's tax in the totals strip: "10% cả đơn" (mock don-ban).
  const serialsOff = useFeatureOff('serialNumbers');
  // The short delivery note (delivery-short.tsx): while it is written; a return note keeps the full one.
  const shortNote =
    kind === 'delivery' && shortEntry && live && record?.isReturn !== true;
  // "Tồn có thể bán" is for an order not yet confirmed; with Kho off there is no stock to read.
  const showAvailable = kind === 'order' && !noStock && !running;
  const available = useAvailability(
    items.map((row) => row.values.itemCode ?? ''),
    values.setWarehouse ?? '',
    textOf(record?.id) || undefined,
    // The short order reads each line's own warehouse (`useLineStock`).
    showAvailable && !(shortEntry && live),
  );

  // The short quotation and the short order (chủ dự án 2026-12-22): every field of a line is a column, the note and the money
  // stand under the lines.
  const asColumns = kind !== 'delivery' && shortEntry && live;
  const shortOrder = kind === 'order' && asColumns;
  // The mock's table has no column for a line's own day or warehouse: while every line follows the head they wait in
  // "Column settings", so the table fits at 1440. A phone's line sheet keeps them.
  const phone = useMediaQuery('(max-width: 639px)');
  const followsHead = (name: 'deliveryDate' | 'warehouse'): boolean => {
    const head =
      values[name === 'warehouse' ? 'setWarehouse' : 'deliveryDate'] ?? '';
    return (
      !phone &&
      !items.some((row) => row.values[name] && row.values[name] !== head)
    );
  };
  // The quotation, the order and the note being written are drawn in the shared frame of the short forms
  // (`#components/short-form`, mb-moi-*).
  const framed = asColumns || shortNote;
  const own = usePartyRecord('customer', framed ? (values.customer ?? '') : '');
  // A storekeeper delivers without reading the customer catalog: the name and address come from the document.
  const recipient = useRecipient(
    orderId ? 'orders' : 'deliveryNotes',
    kind === 'delivery' && framed ? orderId || textOf(record?.id) : '',
  );
  const party = own ?? recipient;
  const goodsItems = useMemo(
    () => items.filter((row) => !isService(row.values.itemCode)),
    [items, isService],
  );
  const lineStock = useLineStock(
    goodsItems,
    values.setWarehouse ?? '',
    textOf(record?.id) || undefined,
    shortOrder && showAvailable,
  );
  useListPrices({
    active: asColumns && prices,
    type: kind === 'order' ? 'order' : 'quotation',
    customer: values.customer ?? '',
    priceList: values.sellingPriceList ?? '',
    currency: values.currency ?? '',
    rows: items,
    patchRow,
  });
  const [dayMissing, setDayMissing] = useState(false);
  const taxing = useQuotationTaxes({
    active: asColumns && prices,
    customer: values.customer ?? '',
    date: values.transactionDate ?? '',
    template: values.taxesAndCharges ?? '',
    itemTemplates: asColumns
      ? items.map((row) => row.values.itemTaxTemplate ?? '')
      : [],
    own: draft.lines.taxes,
    saved: record,
    setValues,
  });
  const pickTaxTemplate = taxing.pick;
  const retaxed =
    asColumns &&
    record !== undefined &&
    (values.taxesAndCharges ?? '') !== textOf(record.taxesAndCharges);
  useEffect(() => {
    if (retaxed) dropTaxes();
  });
  const itemTaxes = taxing.itemTaxTemplates;
  const previewTaxes = asColumns ? taxing.taxes : undefined;
  const rowStock = useMemo(
    () => deliveryRowStock(items, context),
    [items, context],
  );
  const figures = useMemo(() => {
    if (!live || !prices) return undefined;
    // The server takes the price list's price when no price was typed: the estimate on screen does the same.
    const priced = {
      ...draft,
      lines: {
        ...draft.lines,
        ...(previewTaxes ? { taxes: previewTaxes } : {}),
        items: items.map((row) =>
          row.values.rate ||
          !row.values.priceListRate ||
          // The package takes the discount off the list price itself.
          numberOf(row.values.discountPercentage) > 0
            ? row
            : {
                ...row,
                values: { ...row.values, rate: row.values.priceListRate },
              },
        ),
      },
    };
    const result = compute(priced, {
      ...NO_CONTEXT,
      kind: 'sales',
      roundingMethod: roundingMethod as 'bankers',
      itemTaxTemplates: itemTaxes,
    });
    return result.ok ? result.computed.calculation : undefined;
  }, [live, prices, draft, items, roundingMethod, itemTaxes, previewTaxes]);
  useSendEstimate(figures);
  const wholeTax = (name: string): string => {
    const rate = shortTaxName(name);
    return (
      appliedTaxName(name, figures?.itemWiseTaxDetails ?? [], {
        rate: (value) => t('shortForms.frame.taxWhole', { rate: value }),
        byLine: t('shortForms.frame.taxByLine'),
      }) ?? (rate === name ? name : t('shortForms.frame.taxWhole', { rate }))
    );
  };

  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];
  const unitName = (row: LineDraft): string =>
    uoms.name(row.values.uom || row.values.stockUom);
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );
  const idOf = (index: number, key: string): string =>
    fieldId(idPrefix, `items-${index}-${key}`);

  /** The lot and the serials under the name of a delivery line (mock phieu-giao-nhap): "Lô K2611-03, hạn 30/11/2027", "Sê-ri 4 trên 6". */
  const chips = (row: LineDraft): ReactNode => {
    // The short note says the lot, the serials and what is short in columns of their own.
    if (kind !== 'delivery' || shortNote) return null;
    const view = context.get(row.key);
    const batch = row.values.batchNo;
    const held = serialsOf(row.values.serialNo);
    const need = serialsNeeded(row);
    const keepsSerials =
      !serialsOff && (view?.hasSerialNo === true || (!view && held.length > 0));
    const factor = numberOf(row.values.conversionFactor) || 1;
    const shortBy =
      live && view && view.warehouse && view.shortBy > 0
        ? Math.ceil((view.shortBy / factor) * 1e6) / 1e6
        : 0;
    if (!batch && !keepsSerials && shortBy <= 0) return null;
    return (
      <span className='mt-1 flex flex-wrap gap-1.5'>
        {shortBy > 0 ? (
          <span className='rounded bg-destructive/10 px-1.5 py-0.5 text-12 font-medium text-destructive tabular-nums'>
            {t('sales.screens.delivery.draft.short.cell', {
              qty: figure(shortBy),
            })}
          </span>
        ) : null}
        {batch ? (
          <span className='rounded bg-muted px-1.5 py-0.5 text-12 text-muted-foreground tabular-nums'>
            {view?.batchExpiry
              ? t('sales.screens.delivery.draft.lotExpiry', {
                  batch,
                  date: dayText(view.batchExpiry),
                })
              : t('sales.screens.delivery.draft.lot', { batch })}
          </span>
        ) : null}
        {keepsSerials ? (
          <span
            className={cn(
              'rounded px-1.5 py-0.5 text-12 tabular-nums',
              held.length >= need
                ? 'bg-muted text-muted-foreground'
                : 'bg-tone-amber-surface text-tone-amber-foreground',
            )}
          >
            {t('sales.screens.delivery.draft.serialOf', {
              have: held.length,
              need,
            })}
          </span>
        ) : null}
      </span>
    );
  };

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemCode');
    // A line the order gave keeps its item.
    if (!live || !field || (shortNote && row.values.soDetail))
      return (
        <>
          <span className='break-words'>{itemName(row)}</span>
          {chips(row)}
        </>
      );
    return (
      <>
        {itemControl(row, index, id, field)}
        {chips(row)}
      </>
    );
  };
  const itemControl = (
    row: LineDraft,
    index: number,
    id: string,
    field: DescribedField,
  ): ReactNode => {
    return (
      <DocControl
        docType={docKey}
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
        // In the short quotation every cell is a box, a picked item too (approved mock).
        bare={!asColumns && !shortNote}
        placeholder={t('sales.screens.pickItem')}
      />
    );
  };

  // The quantity holds only its number; the unit is the next column (record-layout rule 22b).
  const qtyCell = (row: LineDraft, index: number, id: string): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={row.values.qty ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, qty: next }))
        }
        unit='number'
        label={t('sales.screens.qty')}
        invalid={Boolean(errorOf(index, 'qty'))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>{figure(row.values.qty ?? 0)}</span>
    );

  /** What may still be sold of the item, in the unit of the line; blank until the answer is here or for a row with no item. */
  const availableOf = (row: LineDraft): number | undefined => {
    const code = row.values.itemCode ?? '';
    const stock = code ? available?.[code] : undefined;
    if (stock === undefined) return undefined;
    const factor = numberOf(row.values.conversionFactor) || 1;
    return Math.floor((stock / factor) * 1e6) / 1e6;
  };
  const availableCell = (row: LineDraft): ReactNode => {
    // A service has no stock: the cell is left blank.
    if (isService(row.values.itemCode)) return null;
    if (shortOrder) {
      const stock = lineStock.get(row.key);
      return stock ? (
        <ShortStock
          onHand={stock.available}
          qty={numberOf(row.values.qty)}
          short={stock.short}
        />
      ) : null;
    }
    const value = availableOf(row);
    return value === undefined ? null : (
      <span className='tabular-nums text-muted-foreground'>
        {figure(value)}
      </span>
    );
  };

  /** What the order line still owes, in the order line's unit (blank for a row that does not come from an order). */
  const remainingCell = (row: LineDraft): ReactNode => {
    const left = context.get(row.key)?.remaining;
    return left === null || left === undefined ? null : (
      <span className='tabular-nums'>{figure(left)}</span>
    );
  };
  /** What the row's warehouse holds in the unit of the line, a plain number (the shortage is a word chip under the name, rule 22b). */
  const onHandCell = (row: LineDraft): ReactNode => {
    if (isService(row.values.itemCode)) return null;
    if (shortNote) {
      const stock = rowStock.get(row.key);
      return stock ? (
        <ShortStock
          onHand={stock.onHand}
          qty={numberOf(row.values.qty)}
          short={stock.short}
        />
      ) : null;
    }
    const view = context.get(row.key);
    if (!view || !view.warehouse) return null;
    const factor = numberOf(row.values.conversionFactor) || 1;
    const held = Math.floor((view.onHand / factor) * 1e6) / 1e6;
    return <span className='tabular-nums'>{figure(held)}</span>;
  };
  /** "= 100 m" under the unit of a line that is not in the stock unit. */
  const conversion = (row: LineDraft): ReactNode => {
    const factor = numberOf(row.values.conversionFactor) || 1;
    const stockUnit = uoms.name(row.values.stockUom);
    return kind === 'delivery' && factor !== 1 && stockUnit ? (
      <span className='block text-12 text-muted-foreground tabular-nums'>
        {t('sales.screens.delivery.draft.convert', {
          factor: figure(factor),
          unit: stockUnit,
        })}
      </span>
    ) : null;
  };

  const uomCell = (row: LineDraft, id: string): ReactNode => (
    <div className='w-full min-w-0 text-left'>
      {uomControl(row, id)}
      {conversion(row)}
    </div>
  );
  const uomControl = (row: LineDraft, id: string): ReactNode =>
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
            // A price per tonne means nothing per bag: the server and the estimate work it out again.
            rate: '',
            priceListRate: '',
          }))
        }
        className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
      />
    ) : (
      <span>{unitName(row)}</span>
    );

  // The short forms: "Đơn giá" is the price before "CK (%)", on the screen being typed and the one read.
  const shortQuote = kind !== 'delivery' && shortEntry;
  const shownRate = (row: LineDraft): string =>
    asColumns || shortNote
      ? boxPrice(row.values)
      : row.values.rate || row.values.priceListRate || '';
  const typeRate = (row: LineDraft, next: string): void =>
    patchRow(row.key, (held) =>
      asColumns || shortNote ? withPrice(held, next) : { ...held, rate: next },
    );
  const rateCell = (row: LineDraft, index: number, id: string): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={shownRate(row)}
        onChange={(next) => typeRate(row, next)}
        unit='money'
        label={t('sales.screens.rate')}
        invalid={Boolean(errorOf(index, 'rate'))}
        className='pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>
        {figure((shortQuote ? boxPrice(row.values) : row.values.rate) || 0)}
      </span>
    );

  /** A line field as a cell of the short quotation: "CK (%)", "Thuế", "Mô tả". */
  const lineCell = (
    name: string,
    row: LineDraft,
    index: number,
    id: string,
  ): ReactNode => {
    const field = lineField(name);
    if (!field) return null;
    const invalid = Boolean(errorOf(index, name));
    if (name === 'discountPercentage')
      return (
        <NumberCell
          id={id}
          // A saved line with no discount carries 0: the box is left empty.
          value={
            numberOf(row.values[name]) === 0 ? '' : (row.values[name] ?? '')
          }
          onChange={(next) =>
            patchRow(row.key, (held) => withDiscount(held, next))
          }
          unit='percent'
          label={t(field.title)}
          invalid={invalid}
          className='w-full min-w-0 pointer-coarse:h-11'
        />
      );
    return (
      <DocControl
        docType={docKey}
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
        invalid={invalid}
        clearable
        oneLine={name === 'description'}
        {...(shortEntry && name === 'itemTaxTemplate'
          ? { nameAs: shortTaxName }
          : {})}
        placeholder={
          name === 'itemTaxTemplate'
            ? shortEntry
              ? lineRateText(
                  items,
                  figures?.itemWiseTaxDetails ?? [],
                  row.key,
                ) || t('shortForms.frame.taxPick')
              : t('shortForms.quotation.followDocument')
            : undefined
        }
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    );
  };

  const amountOfRow = (row: LineDraft): number => {
    if (!live) return numberOf(row.values.amount);
    return figures?.items.find((item) => item.key === row.key)?.amount ?? 0;
  };

  const progressCell = (value: unknown): ReactNode => {
    const done = numberOf(value);
    // A figure column holds figures only: nothing yet is 0, never a word.
    return (
      <span
        className={
          done > 0 ? 'tabular-nums' : 'tabular-nums text-muted-foreground'
        }
      >
        {figure(done)}
      </span>
    );
  };

  // A read order that is running carries the progress columns: the item keeps the 14rem floor of dot 1 and the table scrolls sideways when it
  // is wider than the pane (components.md, rule 22 and 22b; coordinator 2026-12-20: more columns scroll, they never squeeze the old ones).
  const tight = !live && kind === 'order' && running;
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('sales.screens.item'),
      role: 'name',
      // The floors of dot 1 stay (item 14rem for an order with progress, unit 6rem): a wider table scrolls sideways, it never squeezes a column.
      width: live || tight ? 'minmax(14rem,1fr)' : 'minmax(8.5rem,1fr)',
      keepFloor: true,
    },
    // A delivery note draft (mock phieu-giao-nhap): what the order still owes first, the stock of the warehouse after the unit.
    ...(delivering
      ? [
          {
            key: 'remaining',
            header: t('sales.screens.delivery.draft.remaining'),
            role: 'quantity' as const,
            width: '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    ...(showAvailable
      ? [
          {
            key: 'available',
            header: t('sales.screens.order.availableColumn'),
            role: 'quantity' as const,
            width: '4rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('sales.screens.qty'),
      role: 'quantity',
      width: live ? (kind === 'delivery' ? '5.5rem' : '5rem') : '4.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('sales.screens.unitColumn'),
      role: 'text',
      width: 'minmax(6rem,max-content)',
      card: 'pair',
    },
    ...(delivering
      ? [
          {
            key: 'onHand',
            header: t('sales.screens.delivery.draft.onHand'),
            role: 'quantity' as const,
            width: '5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    ...(running && kind === 'quotation'
      ? [
          {
            key: 'orderedQty',
            header: t('sales.screens.quotation.orderedColumn'),
            role: 'quantity' as const,
            width: '4.75rem',
            card: 'pair' as const,
          },
        ]
      : []),
    ...(running && kind === 'order'
      ? [
          ...(noStock
            ? []
            : [
                {
                  key: 'deliveredQty',
                  header: t('sales.screens.order.deliveredColumn'),
                  role: 'quantity' as const,
                  width: '5.5rem',
                  wrapHeader: true,
                  card: 'pair' as const,
                },
              ]),
          {
            key: 'invoicedQty',
            header: t('sales.screens.order.invoicedColumn'),
            role: 'quantity' as const,
            width: '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
          // Read only, and only while Sản xuất is on: what the work orders took of the line and what they have made of it.
          ...(manufacturingOff
            ? []
            : [
                {
                  key: 'workOrderQty',
                  header: t('sales.screens.order.workOrderColumn'),
                  role: 'quantity' as const,
                  width: '5.5rem',
                  wrapHeader: true,
                  card: 'pair' as const,
                },
                {
                  key: 'producedQty',
                  header: t('sales.screens.order.producedColumn'),
                  role: 'quantity' as const,
                  width: '5.5rem',
                  wrapHeader: true,
                  card: 'pair' as const,
                },
              ]),
        ]
      : []),
    ...(running && kind === 'delivery'
      ? [
          {
            key: 'invoicedQty',
            header: t('sales.screens.order.invoicedColumn'),
            // Words ("Không cần", "Đã trả 2") stand in this column of a return and of a note that was returned, so it is a text
            // column there (rule 22b keeps the figure columns to figures).
            role:
              record?.isReturn === true ||
              items.some((row) => numberOf(row.values.returnedQty) > 0)
                ? ('text' as const)
                : ('quantity' as const),
            width: '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    ...(prices
      ? [
          {
            key: 'rate',
            header: t('sales.screens.rate'),
            role: live ? ('rate' as const) : ('amount' as const),
            width: live ? '5.5rem' : '6rem',
            card: 'pair' as const,
            // The price columns of a delivery draft start hidden, for the person who holds the price group to turn on with "Cấu hình cột".
            defaultHidden: kind === 'delivery' && live,
          },
          {
            key: 'amount',
            header: t('sales.screens.amount'),
            role: 'amount' as const,
            width: '6.5rem',
            card: 'pair' as const,
            defaultHidden: kind === 'delivery' && live,
          },
        ]
      : []),
  ];

  if (asColumns) {
    // # Mặt hàng, Số lượng, ĐVT, Đơn giá, CK, Thuế, Thành tiền, [Tồn sau khi giao, Ngày giao riêng, Kho riêng]; the
    // description stands under the item's name.
    const widths: Readonly<Record<string, string>> = {
      qty: SHORT_WIDTH.qty,
      uom: SHORT_WIDTH.uom,
      rate: SHORT_WIDTH.rate,
      amount: SHORT_WIDTH.amount,
      available: SHORT_WIDTH.stockAfter,
    };
    columns.forEach((column, at) => {
      columns[at] = {
        ...column,
        width: widths[column.key] ?? column.width,
        wrapHeader: false,
      };
    });
    const priceExtras: DocLineColumn[] = [
      ...(lineField('discountPercentage')
        ? [
            {
              key: 'discountPercentage',
              header: t('shortForms.quotation.discount'),
              role: 'percent' as const,
              width: SHORT_WIDTH.discount,
              card: 'pair' as const,
            },
          ]
        : []),
      ...(lineField('itemTaxTemplate')
        ? [
            {
              key: 'itemTaxTemplate',
              header: t('shortForms.quotation.tax'),
              role: 'text' as const,
              width: SHORT_WIDTH.tax,
              card: 'pair' as const,
            },
          ]
        : []),
    ];
    const at = columns.findIndex((column) => column.key === 'amount');
    if (at >= 0) columns.splice(at, 0, ...priceExtras);
    if (shortOrder) {
      const stockAt = columns.findIndex((column) => column.key === 'available');
      if (stockAt >= 0) {
        const [stock] = columns.splice(stockAt, 1);
        columns.push({
          ...stock,
          header: t('salesShort.stockAfter'),
          align: 'start',
        });
      }
      if (lineField('deliveryDate'))
        columns.push({
          key: 'deliveryDate',
          header: t('shortForms.order.ownDay'),
          role: 'text',
          // "Theo ngày chung" beside the calendar mark needs more than the frame's `own` width.
          width: 'var(--col-own-day,188px)',
          card: 'pair',
          defaultHidden: followsHead('deliveryDate'),
          quietWhenHidden: followsHead('deliveryDate'),
        });
      if (!noStock && lineField('warehouse'))
        columns.push({
          key: 'warehouse',
          header: t('shortForms.order.ownWarehouse'),
          role: 'text',
          width: SHORT_WIDTH.own,
          card: 'pair',
          defaultHidden: followsHead('warehouse'),
          quietWhenHidden: followsHead('warehouse'),
        });
    }
  }

  if (shortNote) {
    // # Mặt hàng, [Còn phải giao], Số lượng, ĐVT, Tồn sau khi giao, [money, hidden], [Lô], [Sê-ri], Kho riêng.
    const held = new Map(columns.map((column) => [column.key, column]));
    const next: DocLineColumn[] = [];
    const keep = (key: string, more: Partial<DocLineColumn> = {}): void => {
      const column = held.get(key);
      if (column) next.push({ ...column, wrapHeader: false, ...more });
    };
    const money = (
      key: string,
      header: string,
      role: DocLineColumn['role'],
      width: string,
    ): void => {
      if (prices && lineField(key))
        next.push({
          key,
          header,
          role,
          width,
          card: 'pair',
          defaultHidden: true,
        });
    };
    keep('item');
    if (items.some((row) => row.values.soDetail))
      keep('remaining', { width: SHORT_WIDTH.noteQty });
    keep('qty', { width: SHORT_WIDTH.qty });
    keep('uom', { width: SHORT_WIDTH.uom });
    keep('onHand', {
      width: SHORT_WIDTH.stockAfter,
      header: t('salesShort.stockAfter'),
      align: 'start',
    });
    keep('rate', { width: SHORT_WIDTH.rate });
    money(
      'discountPercentage',
      t('shortForms.quotation.discount'),
      'percent',
      SHORT_WIDTH.discount,
    );
    money(
      'itemTaxTemplate',
      t('shortForms.quotation.tax'),
      'text',
      SHORT_WIDTH.tax,
    );
    keep('amount', { width: SHORT_WIDTH.amount });
    const column = (
      key: string,
      header: string,
      width: string,
      role: DocLineColumn['role'] = 'text',
    ): void => {
      next.push({ key, header, role, width, card: 'pair' });
    };
    if (
      delivering &&
      lineField('batchNo') &&
      items.some(
        (row) => context.get(row.key)?.hasBatchNo || row.values.batchNo,
      )
    )
      column('batchNo', t('sales.deliveryShort.lot'), SHORT_WIDTH.lot);
    if (
      !serialsOff &&
      lineField('serialNo') &&
      items.some((row) => context.get(row.key)?.hasSerialNo)
    )
      column('serialNo', t(lineField('serialNo')!.title), SHORT_WIDTH.own);
    if (!noStock && lineField('warehouse'))
      column('warehouse', t('shortForms.order.ownWarehouse'), SHORT_WIDTH.own);
    columns.splice(0, columns.length, ...next);
  }

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = idOf(index, column.key);
    // A line with no item yet is blank (mock bao-gia).
    if (framed && !row.values.itemCode && column.key === 'itemTaxTemplate')
      return null;
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'available':
        return availableCell(row);
      case 'remaining':
        return remainingCell(row);
      case 'onHand':
        return onHandCell(row);
      case 'qty':
        return qtyCell(row, index, id);
      case 'uom':
        return uomCell(row, id);
      case 'orderedQty':
        return progressCell(row.values.orderedQty);
      case 'deliveredQty':
        return progressCell(row.values.deliveredQty);
      case 'invoicedQty':
        // A return note is never invoiced (Bán hàng dot 4): its invoice is the return invoice, so the cell says so.
        if (record?.isReturn === true)
          return (
            <span className='block text-right text-muted-foreground'>
              {t('sales.returns.notBilled')}
            </span>
          );
        // A source row says how much of it came back ("Đã trả 2", phieu-giao-da-tra); all of it back leaves only that.
        if (numberOf(row.values.returnedQty) > 0) {
          const back = (
            <span className='block text-right text-muted-foreground'>
              {t('sales.returns.returnedCell', {
                qty: numberOf(row.values.returnedQty),
              })}
            </span>
          );
          return numberOf(row.values.returnedQty) >=
            numberOf(row.values.qty) ? (
            back
          ) : (
            <span className='block text-right'>
              {progressCell(row.values.invoicedQty)}
              {back}
            </span>
          );
        }
        return progressCell(row.values.invoicedQty);
      case 'workOrderQty':
        return progressCell(row.values.workOrderQty);
      case 'producedQty':
        return progressCell(row.values.producedQty);
      case 'rate':
        return rateCell(row, index, id);
      case 'discountPercentage':
      case 'itemTaxTemplate':
      case 'description':
        return lineCell(column.key, row, index, id);
      case 'batchNo': {
        const view = context.get(row.key);
        const place = row.values.warehouse || values.setWarehouse || '';
        // An item that is not kept by lot has a box that stays shut.
        return view?.hasBatchNo || row.values.batchNo ? (
          <LotCell
            id={id}
            itemCode={row.values.itemCode ?? ''}
            warehouse={place}
            factor={numberOf(row.values.conversionFactor) || 1}
            unit={unitName(row)}
            value={row.values.batchNo ?? ''}
            expiry={view?.batchExpiry}
            invalid={Boolean(errorOf(index, 'batchNo'))}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, batchNo: next }))
            }
          />
        ) : (
          <span
            data-slot='cell-off'
            aria-disabled
            className='block h-8 w-full rounded-lg border bg-muted/60 pointer-coarse:h-11'
          />
        );
      }
      case 'serialNo':
        return context.get(row.key)?.hasSerialNo ? (
          <SerialCell id={id} row={row} onScan={() => setScanning(row.key)} />
        ) : null;
      case 'deliveryDate':
      case 'warehouse': {
        const name = column.key;
        const field = lineField(name);
        return field ? (
          <OrderOwnCell
            docType={docKey}
            name={name}
            row={row}
            id={id}
            field={field}
            headValue={
              (name === 'warehouse'
                ? values.setWarehouse
                : values.deliveryDate) ?? ''
            }
            refs={refs}
            invalid={Boolean(errorOf(index, name))}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, [name]: next }))
            }
          />
        ) : null;
      }
      case 'amount':
        return row.values.itemCode ? (
          <span className='font-semibold tabular-nums'>
            {figure(amountOfRow(row))}
          </span>
        ) : null;
      default:
        return null;
    }
  };

  /**
   * A read line on a phone, in three rows under the name (don-ban-cho-giao-hd-390): the quantity with its unit and the price per unit,
   * then what became of it, "Đã giao 8, hẹn 18/12, trễ 1 ngày" and "Hoá đơn 0". Only the words "trễ" and "đủ" take a status colour.
   */
  const cardLines = (row: LineDraft): ReactNode => {
    const qty = numberOf(row.values.qty);
    const unit = unitName(row);
    const delivered = numberOf(row.values.deliveredQty);
    const invoiced = numberOf(row.values.invoicedQty);
    const workOrders = numberOf(row.values.workOrderQty);
    const produced = numberOf(row.values.producedQty);
    const due = row.values.deliveryDate ?? '';
    const days = due && delivered < qty ? daysPast(due) : 0;
    const showDelivery = running && kind === 'order' && !noStock;
    const showInvoice = running && (kind === 'order' || kind === 'delivery');
    return (
      <span className='mt-1 grid gap-0.5 tabular-nums'>
        <span
          className={cn(
            'flex flex-wrap items-baseline justify-between gap-x-3',
            kind === 'delivery' && !prices && 'hidden',
          )}
        >
          {kind === 'delivery' ? null : <span>{`${figure(qty)} ${unit}`}</span>}
          {prices ? (
            <span className='text-muted-foreground'>
              {t('sales.screens.perUnit', {
                rate: figure(
                  (shortQuote ? boxPrice(row.values) : row.values.rate) || 0,
                ),
                unit,
              })}
            </span>
          ) : null}
        </span>
        {kind === 'order' &&
        running &&
        !manufacturingOff &&
        (workOrders > 0 || produced > 0) ? (
          <span className='flex flex-wrap items-baseline justify-between gap-x-3 text-muted-foreground'>
            <span>
              {t('sales.screens.order.lineWorkOrder', {
                qty: figure(workOrders),
              })}
            </span>
            <span>
              {t('sales.screens.order.lineProduced', { qty: figure(produced) })}
            </span>
          </span>
        ) : null}
        {showDelivery || showInvoice ? (
          <span className='flex flex-wrap items-baseline justify-between gap-x-3'>
            {showDelivery ? (
              delivered >= qty ? (
                <span className='font-medium text-tone-green-foreground'>
                  {t('sales.screens.order.lineDeliveredAll')}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {t('sales.screens.order.lineDelivered', {
                    qty: figure(delivered),
                  })}
                  {due
                    ? `, ${t('sales.screens.order.lineDue', { day: shortDay(due) })}`
                    : ''}
                  {days > 0 ? (
                    <>
                      {', '}
                      <span className='font-medium text-destructive'>
                        {t('sales.screens.order.lineLate')}
                      </span>
                      {` ${t('sales.screens.order.lineLateDays', { count: days })}`}
                    </>
                  ) : null}
                </span>
              )
            ) : (
              <span />
            )}
            {showInvoice ? (
              record?.isReturn === true ? (
                <span className='text-muted-foreground'>
                  {t('sales.returns.notBilled')}
                </span>
              ) : numberOf(row.values.returnedQty) > 0 ? (
                <span className='text-muted-foreground'>
                  {t('sales.returns.returnedCell', {
                    qty: numberOf(row.values.returnedQty),
                  })}
                </span>
              ) : invoiced >= qty ? (
                <span className='font-medium text-tone-green-foreground'>
                  {t('sales.screens.order.lineInvoicedAll')}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {t('sales.screens.order.lineInvoiced', {
                    qty: figure(invoiced),
                  })}
                </span>
              )
            ) : null}
          </span>
        ) : null}
      </span>
    );
  };

  /** A draft line on a phone: quantity beside price, then the amount. */
  const editCard = (row: LineDraft, index: number): ReactNode => (
    <div className='grid gap-2 text-13'>
      <div className={cn('grid gap-2', prices ? 'grid-cols-2' : null)}>
        <div className='min-w-0'>
          <div className='mb-1 text-12 text-muted-foreground'>
            {t('sales.screens.qty')}
          </div>
          {qtyCell(row, index, idOf(index, 'qty'))}
        </div>
        {prices ? (
          <div className='min-w-0'>
            <div className='mb-1 text-12 text-muted-foreground'>
              {t('sales.screens.rate')}
            </div>
            {rateCell(row, index, idOf(index, 'rate'))}
          </div>
        ) : null}
      </div>
      {showAvailable && availableOf(row) !== undefined ? (
        <div className='text-12 text-muted-foreground tabular-nums'>
          {t('sales.screens.order.availableLine', {
            qty: figure(availableOf(row) ?? 0),
          })}
        </div>
      ) : null}
      {prices && row.values.itemCode ? (
        <div className='flex justify-end font-semibold tabular-nums'>
          {figure(amountOfRow(row))}
        </div>
      ) : null}
    </div>
  );

  const cellBox = (key: string, node: ReactNode): ReactNode =>
    key === 'item' ? (
      <div className={cn('min-w-0', !live && 'pt-1.5 pointer-coarse:pt-3')}>
        {node}
      </div>
    ) : (
      <div className='flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11'>
        {node}
      </div>
    );

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    const control = (name: string, group: string): void => {
      const field = lineField(name);
      if (!field) return;
      const id = fieldId(idPrefix, `items-${index}-${name}`);
      const error = errorOf(index, name);
      found.push({
        key: name,
        label: t(field.title),
        kind: 'edit',
        group,
        node: (
          <DocField label={t(field.title)} error={error} htmlFor={id}>
            <DocControl
              docType={docKey}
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
    if (live) {
      const general = t('sales.screens.details.goods');
      if (kind === 'order') control('deliveryDate', general);
      if (kind === 'order' && !noStock) control('warehouse', general);
      if (kind === 'delivery') {
        control('warehouse', general);
        // The lot and the serials of what leaves (an item kept by lot takes the first to expire when this stays empty).
        control('batchNo', general);
        control('serialNo', general);
      }
      control('description', general);
      if (prices) {
        const priceGroup = t('sales.screens.details.money');
        control('itemTaxTemplate', priceGroup);
        control('discountPercentage', priceGroup);
      }
    } else if (
      kind === 'delivery' &&
      (row.values.batchNo || row.values.serialNo)
    ) {
      // The lot is already the chip under the name; only the serial numbers have no other place on the read line.
      for (const name of ['serialNo'])
        if (row.values[name] && lineField(name))
          found.push({
            key: name,
            label: t(lineField(name)!.title),
            kind: 'info',
            value: row.values[name],
          });
    } else if (
      row.values.description &&
      row.values.description !== itemName(row)
    ) {
      found.push({
        key: 'description',
        label: t('sales.screens.details.description'),
        kind: 'info',
        value: row.values.description,
      });
    }
    // "Đơn giá" is the price before the discount, so the read line says the discount that makes the amount.
    if (!live && shortQuote && numberOf(row.values.discountPercentage) > 0)
      found.push({
        key: 'discountPercentage',
        label: t('shortForms.quotation.discount'),
        kind: 'info',
        value: figure(row.values.discountPercentage),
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
        label: t('sales.screens.rowError', {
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
      label:
        path === 'discountAmount'
          ? message
          : `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const control = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
      readonly placeholder?: string;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    const lineTax = lineField('itemTaxTemplate');
    // The totals' tax box sets every line's "Thuế" at once; it is not a second tax (#191).
    if (shortEntry && name === 'taxesAndCharges' && lineTax)
      return (
        <QuickTax
          docType={docKey}
          field={lineTax}
          id={id}
          head={values}
          refs={refs}
          invalid={Boolean(error)}
          items={items}
          details={figures?.itemWiseTaxDetails ?? []}
          onItems={writeRows}
          onClear={(next) =>
            onChange?.({
              ...draft,
              values: { ...draft.values, taxesAndCharges: '' },
              lines: { ...draft.lines, items: next, taxes: [] },
            })
          }
        />
      );
    return name === 'currency' ? (
      <CurrencyField
        id={id}
        label={label(name)}
        value={values.currency ?? ''}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        clearable={false}
        onChange={options.onPick ?? ((next) => setValues({ [name]: next }))}
      />
    ) : (
      <DocControl
        docType={docKey}
        field={field}
        id={id}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={options.onPick ?? ((next) => setValues({ [name]: next }))}
        head={values}
        refs={refs}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        clearable={!options.required}
        oneLine={
          name === 'remarks' ||
          name === 'contactEmail' ||
          (name === 'shippingAddress' && kind !== 'delivery')
        }
        placeholder={
          shortEntry && name === 'taxesAndCharges'
            ? t('muaForm.noTax')
            : options.placeholder
        }
        {...(shortEntry && name === 'taxesAndCharges'
          ? { nameAs: wholeTax }
          : {})}
        clamp={1}
        className='w-full min-w-0'
      />
    );
  };

  const optional = (
    name: string,
    onPick?: (next: string) => void,
  ): ReactElement | null => {
    if (!byName.has(name)) return null;
    const value = values[name] ?? '';
    // The names the record page sends are keyed by catalog (`refs.catalogs.salesTaxesAndChargesTemplate`), not by field:
    // reading them by field name found nothing and printed the template's id (owner 2026-12-21).
    const catalog = byName.get(name)?.catalog;
    const named = catalog ? refs?.[catalog]?.[value]?.name : undefined;
    return (
      <OptionalRow
        key={name}
        name={name}
        label={
          name === 'taxesAndCharges' && shortEntry ? t('doc.vat') : label(name)
        }
        hint={t(`sales.screens.hints.${name}`)}
        wrap={name === 'shippingAddress'}
        phoneField
        value={!value ? '' : textOf(named ?? value)}
        error={problems[name]}
        control={control(name, { onPick })}
      />
    );
  };

  const cell = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
      readonly placeholder?: string;
    } = {},
  ): ReactElement | null => {
    if (!byName.has(name)) return null;
    const id = fieldId(idPrefix, name);
    return (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={problems[name]}
        htmlFor={id}
      >
        <div className='min-w-0 [&>*]:max-w-full'>{control(name, options)}</div>
      </DocField>
    );
  };

  const dateCell = (name: string, required: boolean): ReactElement | null =>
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
          clearable={!required}
          className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
        />
      </DocField>
    ) : null;

  // The time of a delivery: "14:00" for the person, "14:00:00" for the server.
  const timeCell = (): ReactElement | null =>
    byName.has('postingTime') ? (
      <DocField
        key='postingTime'
        name='postingTime'
        label={label('postingTime')}
        required
        error={problems.postingTime}
        htmlFor={fieldId(idPrefix, 'postingTime')}
      >
        <TimeInput
          id={fieldId(idPrefix, 'postingTime')}
          label={label('postingTime')}
          value={(values.postingTime ?? '').slice(0, 5)}
          className={cn(
            'w-full min-w-0',
            problems.postingTime && DOC_INVALID_CLASS,
          )}
          onChange={(clock) =>
            setValues({
              postingTime: clock ? `${clock}:00` : '',
              setPostingTime: 'true',
            })
          }
        />
      </DocField>
    ) : null;
  const customerName = String(
    refs?.customer?.[values.customer ?? '']?.name ?? values.customerName ?? '',
  );
  // A note made from an order: who and which order stand in a line of facts, nothing to change; the person sets the warehouse, the
  // day, the hour and a word for the one who delivers (mock phieu-giao-nhap-kt). A note written by hand still picks its customer.
  const deliveryTop =
    kind === 'delivery' && live ? (
      <div data-slot='selling-fields' className='grid min-w-0 gap-3'>
        {orderId ? (
          <div
            className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-13'
            data-slot='delivery-facts'
          >
            <span className='min-w-0'>
              <span className='text-muted-foreground'>
                {label('customer')}{' '}
              </span>
              <span className='text-14 font-medium break-words'>
                {customerName}
              </span>
            </span>
            <span className='min-w-0'>
              <span className='text-muted-foreground'>
                {t('sales.screens.delivery.order')}{' '}
              </span>
              <RecordLink
                to={`${ORDER_PATH}/${orderId}`}
                className='text-primary'
              >
                {order?.number || values.salesOrderNumber || '…'}
              </RecordLink>
            </span>
            {order?.poNo || values.poNo ? (
              <span className='min-w-0'>
                <span className='text-muted-foreground'>{label('poNo')} </span>
                <span className='text-14 font-medium break-words'>
                  {order?.poNo || values.poNo}
                </span>
              </span>
            ) : null}
          </div>
        ) : null}
        <div className={BAND_FRAME}>
          <div
            className={cn(
              BAND_ROW,
              '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=customer]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=setWarehouse]]:col-span-2 @max-[30rem]/band:[&>[data-doc-field=remarks]]:col-span-2',
            )}
          >
            {orderId
              ? null
              : cell('customer', { required: true, onPick: pickCustomer })}
            {noStock
              ? null
              : cell('setWarehouse', {
                  required: needsWarehouse,
                })}
            {dateCell('postingDate', true)}
            {timeCell()}
            {orderId ? null : cell('poNo')}
            {foreign ? cell('currency') : null}
            {cell('remarks', {
              placeholder: t('sales.screens.delivery.draft.remarksHint'),
            })}
          </div>
        </div>
      </div>
    ) : null;
  /** A new day or warehouse of the order: the lines that followed the old one go on following. */
  const pickHead = (
    name: 'deliveryDate' | 'setWarehouse',
    next: string,
  ): void => {
    const line = name === 'setWarehouse' ? 'warehouse' : name;
    const before = values[name] ?? '';
    for (const row of items)
      if (row.values[line] && row.values[line] === before)
        patchRow(row.key, (held) => ({ ...held, [line]: '' }));
    setValues({ [name]: next });
  };
  // A new order, however it starts: the warehouse fills itself and the cursor waits at "Ngày giao", which stays the
  // person's to choose.
  const newOrder = kind === 'order' && live && !record;
  useDefaultWarehouse({
    active: (newOrder || (kind === 'delivery' && live && !record)) && !noStock,
    rows: items.map((row) => ({
      item: row.values.itemCode ?? '',
      warehouse: row.values.warehouse ?? '',
    })),
    value: values.setWarehouse ?? '',
    company: companyWarehouse,
    warehouses: warehouses.rows,
    readItem: (id) => readRecord('item', id),
    // A value the machine puts in belongs to the document as it opened: closing it untouched asks nothing. It never
    // empties a line's own warehouse, as the person's choice at the head does.
    pick: (next) =>
      onFill
        ? onFill({ setWarehouse: next })
        : setValues({ setWarehouse: next }),
  });
  useOwnWarehouses({
    active: kind === 'order' && live && !noStock,
    saved: Boolean(record),
    rows: items.map((row) => ({
      key: row.key,
      item: isService(row.values.itemCode) ? '' : (row.values.itemCode ?? ''),
      warehouse: row.values.warehouse ?? '',
    })),
    head: values.setWarehouse ?? '',
    warehouses: warehouses.rows,
    readItem: (id) => readRecord('item', id),
    place: (key, warehouse) =>
      patchRow(key, (held) => ({ ...held, warehouse })),
  });
  // The caret starts in the first box still empty: the customer, then the delivery day.
  const firstEmpty = useRef(
    !newOrder
      ? null
      : !values.customer
        ? 'customer'
        : !values.deliveryDate
          ? 'deliveryDate'
          : null,
  );
  useEffect(() => {
    const field = firstEmpty.current;
    if (!field) return;
    // A finger gets no keyboard it did not ask for.
    if (window.matchMedia?.('(pointer: coarse)').matches) return;
    // After the drawer has taken its own focus.
    const timer = setTimeout(() => focusDocField(field), 350);
    return () => clearTimeout(timer);
  }, []);
  const dayError =
    problems.deliveryDate ??
    (dayMissing && !values.deliveryDate
      ? t('shortForms.order.dayRequired')
      : undefined);

  const rowsNow = (): readonly LineDraft[] => draft.lines.items ?? [];
  const writeRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, items: next } });
  const top = deliveryTop ? (
    deliveryTop
  ) : live ? (
    <div data-slot='selling-fields' className={BAND_FRAME}>
      <div
        className={cn(
          BAND_ROW,
          '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=customer]]:col-span-2',
        )}
      >
        {cell('customer', { required: true, onPick: pickCustomer })}
        {kind === 'delivery'
          ? dateCell('postingDate', true)
          : dateCell('transactionDate', true)}
        {kind === 'quotation'
          ? dateCell('validTill', false)
          : kind === 'order'
            ? dateCell('deliveryDate', true)
            : null}
        {kind !== 'quotation' && !noStock
          ? cell('setWarehouse', {
              required: needsWarehouse,
            })
          : null}
        {kind !== 'quotation' ? cell('poNo') : null}
        {foreign ? cell('currency') : null}
      </div>
    </div>
  ) : (
    <div data-slot='selling-fields' className='min-w-0'>
      <DocView facts meta={facts ?? []} />
    </div>
  );

  // ---- Right column ------------------------------------------------------------------------------------------------
  const net = figures ? figures.netTotal : numberOf(values.netTotal);
  const grand = figures ? figures.grandTotal : numberOf(values.grandTotal);
  const discount = documentDiscount({
    total: figures ? figures.total : values.total,
    netTotal: net,
    discountAmount: figures ? figures.discountAmount : values.discountAmount,
    percent: values.additionalDiscountPercentage,
    taxes: (draft.lines.taxes ?? []).map((row) => row.values),
  });
  const discountLabel = discount?.percent
    ? `${t(values.applyDiscountOn === 'netTotal' ? 'shortForms.frame.docDiscount' : 'shortForms.frame.docDiscountAfterTax')} ${figure(String(discount.percent))}%`
    : t(
        values.applyDiscountOn === 'netTotal'
          ? 'shortForms.frame.docDiscount'
          : 'shortForms.frame.docDiscountAfterTax',
      );
  const taxRows = (draft.lines.taxes ?? []).map((row, index) => ({
    key: row.key,
    name: row.values.description || t('sales.screens.tax'),
    rate: row.values.rate,
    amount: figures
      ? (figures.taxes[index]?.taxAmountAfterDiscountAmount ?? 0)
      : numberOf(row.values.taxAmountAfterDiscountAmount),
  }));

  const progress = (
    key: 'delivered' | 'invoiced' | 'ordered',
    value: number,
  ): ReactElement => (
    <div className='grid gap-1' data-slot={`progress-${key}`}>
      <FigureRow
        name={key}
        label={t(`sales.screens.progress.${key}`)}
        value={
          kind === 'delivery' && value <= 0
            ? t('sales.screens.delivery.noneYet')
            : `${shownPercent(value)}%`
        }
      />
      <ProgressBar value={value} label={t(`sales.screens.progress.${key}`)} />
    </div>
  );

  // What this order adds to the debt: the part of its total not yet invoiced, in the company's money.
  const rate = foreign ? numberOf(values.conversionRate) || 1 : 1;
  const adds =
    kind === 'order'
      ? live
        ? grand * rate
        : numberOf(record?.baseGrandTotal) *
          ((100 - numberOf(record?.progressInvoiced)) / 100)
      : 0;
  const creditShown =
    kind === 'order' &&
    credit &&
    (live || status === 'review' || status === 'draft');
  const customerId = values.customer ?? '';
  // The red box stands over the lines, the whole width of the body; the usage is a group of the property column.
  const creditOver =
    creditShown && credit ? (
      <CreditOverBox
        status={credit}
        adds={adds}
        money={baseMoney}
        customer={customerName}
        customerId={customerId}
        wide={shortOrder}
      />
    ) : null;
  const creditUsage =
    creditShown && credit ? (
      <PropertyGroup title={t('sales.screens.credit.title')}>
        <CreditUsage status={credit} adds={adds} money={baseMoney} />
      </PropertyGroup>
    ) : null;

  // The progress stands first: above the tabs on one column (the mock, 390) and first in the right column wide.
  const progressGroup = (
    <>
      {running && record?.isReturn !== true ? (
        <PropertyGroup title={t('sales.screens.groups.progress')}>
          {kind === 'quotation' ? (
            progress('ordered', numberOf(record?.progressOrdered))
          ) : kind === 'delivery' ? (
            progress('invoiced', numberOf(record?.progressInvoiced))
          ) : (
            <>
              {noStock || record?.skipDeliveryNote === true
                ? null
                : progress('delivered', numberOf(record?.progressDelivered))}
              {progress('invoiced', numberOf(record?.progressInvoiced))}
            </>
          )}
        </PropertyGroup>
      ) : null}
    </>
  );
  const totals = (
    <>
      {prices ? (
        <PropertyGroup title={t('sales.screens.groups.money')}>
          {discount ? (
            <>
              <FigureRow
                name='goods'
                label={t('sales.screens.goodsBeforeDiscount')}
                value={money(discount.goods)}
              />
              <FigureRow
                name='discount'
                label={discountLabel}
                value={money(-discount.off)}
              />
            </>
          ) : null}
          {taxRows.length > 0 || money(net) !== money(grand) ? (
            <FigureRow
              name='net'
              label={t('sales.screens.net')}
              value={money(net)}
            />
          ) : null}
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
            label={t(
              kind === 'delivery' && record?.isReturn === true
                ? 'sales.returns.goodsReturned'
                : kind === 'delivery'
                  ? 'sales.screens.delivery.goodsTotal'
                  : 'sales.screens.total',
            )}
            value={money(grand)}
          />
          {kind === 'delivery' && taxRows.length === 0 ? (
            <p className='text-12 text-muted-foreground'>
              {t('sales.screens.delivery.goodsHint')}
            </p>
          ) : null}
        </PropertyGroup>
      ) : null}
    </>
  );

  const terms = values.paymentTermsTemplate;
  const advance = kind === 'order' && byName.has('advancePaid');
  const payment =
    kind !== 'delivery' &&
    ((live && byName.has('paymentTermsTemplate')) || terms || advance) ? (
      <PropertyGroup title={t('sales.screens.groups.payment')}>
        {live ? (
          cell('paymentTermsTemplate')
        ) : terms ? (
          <ReadRow label={label('paymentTermsTemplate')}>
            {String(refs?.paymentTermsTemplate?.[terms]?.name ?? '')}
          </ReadRow>
        ) : null}
        {advance ? (
          <ReadRow label={label('advancePaid')}>
            {money(numberOf(values.advancePaid))}
          </ReadRow>
        ) : null}
      </PropertyGroup>
    ) : null;

  const afterField = (name: string): ReactNode =>
    after && AFTER_APPROVAL.includes(name) ? (
      optional(name)
    ) : values[name] && byName.has(name) ? (
      <ReadRow label={label(name)} long={name === 'remarks'}>
        {values[name]}
      </ReadRow>
    ) : null;

  // "Giao hàng" (an order): where it goes and who receives it. A quotation keeps the same rows in "Khác".
  const deliveryNames = ['shippingAddress', 'contactPerson', 'contactEmail'];
  const contactRows = (): ReactNode =>
    live ? (
      <>
        {optional('shippingAddress')}
        {optional('contactPerson')}
        {optional('contactEmail')}
      </>
    ) : (
      <>
        {afterField('shippingAddress')}
        {afterField('contactPerson')}
        {afterField('contactEmail')}
      </>
    );
  const deliveryEmpty =
    !live &&
    !deliveryNames.some((name) => byName.has(name) && (after || values[name]));
  // A delivery note: who carries it, where it goes, how it prints (mock phieu-giao-chi-tiet-kt-1440).
  const groupOf = (
    title: string,
    names: readonly string[],
  ): ReactElement | null => {
    const present = names.filter((name) => byName.has(name));
    if (!present.length) return null;
    // A return note shows these groups only when it has something in them (phieu-giao-phieu-tra: no empty Vận chuyển / Giao đến).
    if (record?.isReturn === true && !present.some((name) => values[name]))
      return null;
    return (
      <PropertyGroup
        title={title}
        empty={!live && !present.some((name) => after || values[name])}
      >
        {live
          ? present.map((name) => optional(name))
          : present.map((name) => afterField(name))}
      </PropertyGroup>
    );
  };
  const transport =
    kind === 'delivery'
      ? groupOf(t('sales.screens.groups.transport'), [
          'transporterName',
          'driverName',
          'vehicleNo',
          'lrNo',
        ])
      : null;
  const shipTo =
    kind === 'delivery'
      ? groupOf(t('sales.screens.groups.shipTo'), [
          'businessLocation',
          'shippingAddress',
          'contactPerson',
        ])
      : null;
  // "Bút toán khi xác nhận": what the issue will post, at the cost the stock voucher estimates (voucher-figures `estimatedRate`, `provisional`
  // when the ledger settles it at posting). Only with Kế toán on and for a person who holds the price group (mock phieu-giao-nhap-kt).
  const estimated = delivering
    ? items.reduce((sum, row) => {
        const view = context.get(row.key);
        if (!view) return sum;
        return (
          sum +
          numberOf(row.values.qty) *
            (numberOf(row.values.conversionFactor) || 1) *
            view.estimatedRate
        );
      }, 0)
    : 0;
  const provisionalEntries =
    delivering && prices && !accountingOff && estimated > 0 ? (
      <PropertyGroup title={t('sales.screens.delivery.posted.draftTitle')}>
        <FigureRow
          name='debit'
          label={t('sales.screens.delivery.posted.debitCost')}
          value={figure(Math.round(estimated))}
        />
        <FigureRow
          name='credit'
          label={t('sales.screens.delivery.posted.creditStock')}
          value={figure(Math.round(estimated))}
        />
        <p className='text-12 text-muted-foreground'>
          {t('sales.screens.delivery.posted.draftHint')}
        </p>
      </PropertyGroup>
    ) : null;
  const printing =
    kind === 'delivery' &&
    prices &&
    record?.isReturn !== true &&
    byName.has('printWithoutAmount') ? (
      <PropertyGroup title={t('sales.screens.groups.print')}>
        {live || after ? (
          <div className='flex items-center justify-between gap-3 py-1'>
            <label
              htmlFor={fieldId(idPrefix, 'printWithoutAmount')}
              className='text-sm text-muted-foreground'
            >
              {t('salesShort.printWithoutAmount')}
            </label>
            <Switch
              id={fieldId(idPrefix, 'printWithoutAmount')}
              checked={values.printWithoutAmount === 'false'}
              onCheckedChange={(next) =>
                setValues({ printWithoutAmount: next ? 'false' : 'true' })
              }
            />
          </div>
        ) : (
          <ReadRow label={t('salesShort.printWithoutAmount')}>
            {values.printWithoutAmount === 'false'
              ? t('sales.screens.yes')
              : t('sales.screens.no')}
          </ReadRow>
        )}
      </PropertyGroup>
    ) : null;
  const delivery =
    kind === 'order' ? (
      <PropertyGroup
        title={t('sales.screens.groups.delivery')}
        empty={deliveryEmpty}
      >
        {contactRows()}
      </PropertyGroup>
    ) : null;

  // What the mock has no place for is kept, after the groups it has: the customer's order date, the tax template, the notes.
  const otherNames = [
    ...(kind === 'order'
      ? ['poDate']
      : kind === 'delivery'
        ? []
        : deliveryNames),
    ...(prices ? ['taxesAndCharges'] : []),
    'remarks',
  ];
  // A delivery draft keeps its note in the head (mock phieu-giao-nhap-kt): "Khác" holds only the tax template, for who sees prices.
  const hideOther = kind === 'delivery' && live;
  const othersEmpty =
    !live &&
    !otherNames.some((name) => byName.has(name) && (after || values[name]));
  const other = (
    <PropertyGroup title={t('sales.screens.groups.other')} empty={othersEmpty}>
      {live ? (
        <>
          {kind === 'order'
            ? optional('poDate')
            : kind === 'delivery'
              ? null
              : contactRows()}
          {prices ? optional('taxesAndCharges') : null}
          {kind === 'delivery' ? null : optional('remarks')}
        </>
      ) : (
        <>
          {kind === 'order' && values.poDate ? (
            <ReadRow label={label('poDate')}>{dayText(values.poDate)}</ReadRow>
          ) : null}
          {kind === 'quotation' ? contactRows() : null}
          {afterField('remarks')}
        </>
      )}
    </PropertyGroup>
  );

  // The warehouse of a row holds less than it takes: the way out is offered over the lines (mock phieu-giao-thieu-ton).
  const shortRows: ShortRow[] = delivering
    ? items.flatMap((row) => {
        const view = context.get(row.key);
        const stock = shortNote ? rowStock.get(row.key) : undefined;
        if (!view || !view.warehouse) return [];
        if (!(shortNote ? (stock?.short ?? 0) > 0 : view.shortBy > 0))
          return [];
        const factor = numberOf(row.values.conversionFactor) || 1;
        const best = [...view.otherWarehouses].sort((a, b) => b.qty - a.qty)[0];
        return [
          {
            key: row.key,
            name: itemName(row),
            unit: unitName(row),
            // What is left for this line: the whole stock, less what the lines above took of it.
            onHand: stock
              ? Math.max(
                  Math.round((numberOf(row.values.qty) - stock.short) * 1e6) /
                    1e6,
                  0,
                )
              : Math.floor((view.onHand / factor) * 1e6) / 1e6,
            qty: numberOf(row.values.qty),
            short: stock
              ? stock.short
              : Math.ceil((view.shortBy / factor) * 1e6) / 1e6,
            warehouse: view.warehouse,
            warehouseName: warehouses.name(view.warehouse),
            other: best
              ? {
                  id: best.warehouse,
                  name: warehouses.name(best.warehouse),
                  qty: Math.floor((best.qty / factor) * 1e6) / 1e6,
                }
              : undefined,
          },
        ];
      })
    : [];
  const fixShortage = (
    row: ShortRow,
    change: (held: LineDraft) => readonly LineDraft[],
  ): void =>
    writeRows(
      rowsNow().flatMap((held) =>
        held.key === row.key ? change(held) : [held],
      ),
    );
  // More than the order still waits for (lines of one order line add up): the server refuses it at "Xác nhận".
  const over = ((): ComponentProps<typeof ShortagePanel>['over'] => {
    if (!delivering) return undefined;
    const taken = new Map<string, number>();
    for (const row of items) {
      const limit = context.get(row.key)?.deliverable;
      const detail = row.values.soDetail;
      if (!detail || limit === null || limit === undefined) continue;
      const before = taken.get(detail) ?? 0;
      const qty = numberOf(row.values.qty);
      taken.set(detail, before + qty);
      const owed = context.get(row.key)?.remaining ?? 0;
      const rest = (value: number) =>
        Math.max(Math.round((value - before) * 1e6) / 1e6, 0);
      if (before + qty > limit + 1e-6)
        return {
          key: row.key,
          name: itemName(row),
          unit: unitName(row),
          qty,
          left: rest(owed),
          max: rest(limit),
        };
    }
    return undefined;
  })();
  const shortMark = String(
    t('docs.errors.ACCOUNTING_STOCK_NEGATIVE', { detail: '§' }),
  ).split('§')[0];
  const shortage = (
    <ShortagePanel
      over={over}
      onCap={(key, left) =>
        writeRows(
          rowsNow().map((held) =>
            held.key === key
              ? { ...held, values: { ...held.values, qty: String(left) } }
              : held,
          ),
        )
      }
      // Not said twice: a refusal at "Xác nhận" that already lists what is short stands alone (#314).
      rows={
        refused && errors.some((one) => String(one.label).includes(shortMark))
          ? []
          : shortRows
      }
      figure={figure}
      // Deliver what is here now; the rest stays on the order for a later note.
      onLater={(row) =>
        fixShortage(row, (held) => [
          {
            ...held,
            values: { ...held.values, qty: String(Math.max(row.onHand, 0)) },
          },
        ])
      }
      // The row splits: what is here from this warehouse, the rest from the other one.
      onSplit={(row) =>
        fixShortage(row, (held) => [
          {
            ...held,
            values: { ...held.values, qty: String(Math.max(row.onHand, 0)) },
          },
          {
            ...held,
            key: `${held.key}-split`,
            values: {
              ...held.values,
              qty: String(row.short),
              warehouse: row.other?.id ?? '',
              serialNo: '',
            },
          },
        ])
      }
      onMove={(row) =>
        fixShortage(row, (held) => [
          {
            ...held,
            values: { ...held.values, warehouse: row.other?.id ?? '' },
          },
        ])
      }
    />
  );
  const missing =
    delivering && !serialsOff ? missingSerials(items, context, itemName) : [];
  const scanTarget = scanning
    ? items.find((row) => row.key === scanning)
    : undefined;

  const taxTotal = figures ? figures.grandTotal - figures.netTotal : 0;
  const lines = (
    <>
      {creditOver}
      {delivering ? shortage : null}
      {delivering ? (
        <SerialBanner missing={missing} onScan={setScanning} />
      ) : null}
      {scanTarget ? (
        <SerialDialog
          row={scanTarget}
          rows={items}
          name={itemName(scanTarget)}
          onRows={writeRows}
          onClose={() => setScanning(null)}
        />
      ) : null}
      {note}
      <div data-slot='selling-lines' className='min-w-0'>
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          rows={items.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={(row, column, index, layout) =>
            layout === 'card' && column.key === 'item' ? (
              <div
                className={cn(
                  CARD_NAME,
                  row.values.itemCode && '[&_svg]:hidden',
                  !live &&
                    prices &&
                    'flex items-baseline justify-between gap-3',
                )}
              >
                {itemCell(row, index, idOf(index, 'item'))}
                {/* The amount stands on the name's row (row 1 of the card). */}
                {!live && prices ? (
                  <span className='shrink-0 font-semibold tabular-nums'>
                    {figure(amountOfRow(row))}
                  </span>
                ) : null}
              </div>
            ) : (
              cellBox(column.key, renderCell(row, column, index))
            )
          }
          cardBody={(row, index) =>
            live ? editCard(row, index) : cardLines(row)
          }
          cardMain={
            kind === 'delivery' && !live
              ? (row) => (
                  <span className='tabular-nums'>{`${figure(numberOf(row.values.qty))} ${unitName(row)}`}</span>
                )
              : undefined
          }
          renderDetails={(row, index) => details(row, index)}
          cellDeps={[
            t,
            language,
            refs,
            live,
            status,
            figures,
            problems,
            warehouses.rows,
            uoms.rows,
            values.currency,
          ]}
          addLabel={live ? t('sales.screens.addLine') : undefined}
          addExtra={
            live ? (
              <>
                {kind === 'order' && !quotesOff && onChange ? (
                  <TakeQuotationLines
                    short={false}
                    draft={draft}
                    description={description}
                    onChange={onChange}
                  />
                ) : null}
                {kind === 'delivery' && onChange && !noStock ? (
                  <TakeOrderLines
                    short={false}
                    draft={draft}
                    description={description}
                    onChange={onChange}
                  />
                ) : null}
                {addExtra}
              </>
            ) : undefined
          }
          onAdd={live ? addRow : undefined}
          onRemove={live ? (row) => removeRow(row.id) : undefined}
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('sales.screens.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) => itemName(row)}
        />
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
          ? t('sales.screens.lineCount', { count: items.length })
          : undefined
      }
      primary={{
        label: t('sales.screens.saveDraft'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  const onPage = useOnRecordPage();
  if (framed) {
    const widths: Readonly<Record<string, string>> = {
      qty: SHORT_WIDTH.qty,
      uom: SHORT_WIDTH.uom,
      rate: SHORT_WIDTH.rate,
      amount: SHORT_WIDTH.amount,
    };
    const fact = (
      name: string,
      options: {
        readonly label?: string;
        readonly required?: boolean;
        readonly secondary?: boolean;
        readonly placeholder?: string;
      } = {},
    ): ReactNode => {
      if (!byName.has(name)) return null;
      const id = fieldId(idPrefix, name);
      const title = options.label ?? label(name);
      const date = byName.get(name)?.type === 'date';
      const typed = [
        'poNo',
        'vehicleNo',
        'contactPerson',
        'shippingAddress',
        'remarks',
      ].includes(name);
      const error = name === 'deliveryDate' ? dayError : problems[name];
      return (
        <ShortFact
          name={name}
          label={title}
          htmlFor={id}
          required={options.required}
          secondary={options.secondary}
          error={error}
        >
          {date ? (
            <DatePicker
              id={id}
              label={title}
              value={values[name] ?? ''}
              onChange={(next) =>
                name === 'deliveryDate'
                  ? pickHead('deliveryDate', next)
                  : setValues({ [name]: next })
              }
              clearable={!options.required}
              className='w-full min-w-0'
            />
          ) : name === 'setWarehouse' ? (
            control(name, {
              required: true,
              onPick: (next) => pickHead('setWarehouse', next),
            })
          ) : typed ? (
            <Input
              id={id}
              value={values[name] ?? ''}
              placeholder={options.placeholder}
              aria-invalid={Boolean(error) || undefined}
              onChange={(event) => setValues({ [name]: event.target.value })}
            />
          ) : (
            control(name, {
              required: options.required,
              placeholder: options.placeholder,
            })
          )}
        </ShortFact>
      );
    };
    const delivery = kind === 'delivery';
    const lineRows = items.map((row) => ({ ...row, id: row.key }));
    // A new note its source gave nothing: nothing to save until goods are on it (#309).
    const noGoods = delivery && !items.some((row) => row.values.itemCode);
    const lacking = delivery
      ? shortRows.length
      : [...lineStock.values()].filter((stock) => stock.short > 0).length;
    const count = t('shortForms.frame.items', {
      count: items.filter((row) => row.values.itemCode).length,
    });
    // "Ngày giao" starts empty and is asked for at its own box before anything is sent.
    const guarded = (go: () => void) => (): void => {
      if (shortOrder && !values.deliveryDate) {
        setDayMissing(true);
        focusDocField('deliveryDate');
        return;
      }
      go();
    };
    const owed = numberOf(credit?.outstanding);
    const limit = numberOf(credit?.limit);
    const poNo = order?.poNo || values.poNo;
    return (
      // On the record's page the form fills the drawer, so its save bar stands at the foot; a create drawer sizes it itself.
      <div
        className={
          onPage ? cn('flex min-w-0 flex-col', FRAME_FILL_FLUSH) : 'contents'
        }
      >
        {scanTarget ? (
          <SerialDialog
            row={scanTarget}
            rows={items}
            name={itemName(scanTarget)}
            onRows={writeRows}
            onClose={() => setScanning(null)}
          />
        ) : null}
        <ShortForm
          className={`short-sale-${kind}`}
          strip={
            errors.length && !(refused && over) ? (
              <DocErrorStrip errors={errors} />
            ) : undefined
          }
          left={
            <>
              {delivery && orderId ? (
                <ShortParty
                  field='customer'
                  label={label('customer')}
                  id={values.customer ?? ''}
                  name={customerName || order?.customerName}
                  sub={partyLine(party, (taxId) =>
                    t('shortForms.frame.taxLine', { taxId }),
                  )}
                >
                  <ShortLink label={t('sales.screens.delivery.order')}>
                    <RecordLink
                      to={`${ORDER_PATH}/${orderId}`}
                      className='text-primary'
                    >
                      {order?.number || values.salesOrderNumber || '…'}
                    </RecordLink>
                  </ShortLink>
                  {poNo ? (
                    <ShortLink label={t('sales.deliveryShort.poNo')}>
                      {poNo}
                    </ShortLink>
                  ) : null}
                </ShortParty>
              ) : (
                <ShortParty
                  field='customer'
                  label={label('customer')}
                  required
                  id={values.customer ?? ''}
                  name={party?.name ?? customerName}
                  control={control('customer', {
                    required: true,
                    placeholder: t('shortForms.frame.pickCustomer'),
                    onPick: (next) => {
                      pickCustomer(next);
                      // Another customer, another tax rule.
                      if (!delivery) pickTaxTemplate('');
                    },
                  })}
                  sub={partyLine(party, (taxId) =>
                    t('shortForms.frame.taxLine', { taxId }),
                  )}
                  error={problems.customer}
                >
                  {creditShown && credit && limit > 0 ? (
                    <ShortCredit
                      label={t('shortForms.order.owesWithThis')}
                      used={owed + adds}
                      adds={adds}
                      unbilled={unbilledOf(credit)}
                      limit={limit}
                      money={figure}
                    />
                  ) : undefined}
                </ShortParty>
              )}
              <ShortFacts>
                {kind === 'quotation' ? (
                  <>
                    {fact('transactionDate', { required: true })}
                    {fact('validTill')}
                    {fact('contactEmail', {
                      label: t('shortForms.quotation.email'),
                    })}
                    {fact('remarks', {
                      placeholder: t('shortForms.quotation.remarksHint'),
                    })}
                    {foreign ? fact('currency', { secondary: true }) : null}
                    {fact('shippingAddress', { secondary: true })}
                    {fact('contactPerson', { secondary: true })}
                    {fact('paymentTermsTemplate', { secondary: true })}
                  </>
                ) : delivery ? (
                  <>
                    {fact('postingDate', { required: true, secondary: true })}
                    {noStock
                      ? null
                      : fact('setWarehouse', {
                          label: t('sales.deliveryShort.warehouse'),
                          required: needsWarehouse,
                        })}
                    {fact('vehicleNo', {
                      placeholder: t('sales.deliveryShort.vehicleHint'),
                    })}
                    {fact('contactPerson', {
                      label: t('sales.deliveryShort.receiver'),
                      placeholder: t('sales.deliveryShort.receiverHint'),
                      secondary: true,
                    })}
                    {fact('shippingAddress', {
                      placeholder:
                        party?.address || t('salesShort.addressHint'),
                      secondary: true,
                    })}
                    {fact('remarks', {
                      placeholder: t('sales.deliveryShort.remarksHint'),
                      secondary: true,
                    })}
                    {fact('businessLocation', { secondary: true })}
                    {foreign ? fact('currency', { secondary: true }) : null}
                  </>
                ) : (
                  <>
                    {fact('transactionDate', {
                      required: true,
                      secondary: true,
                    })}
                    {fact('deliveryDate', { required: true })}
                    {noStock
                      ? null
                      : fact('setWarehouse', {
                          label: t('shortForms.order.warehouse'),
                          required: needsWarehouse,
                        })}
                    {fact('poNo', {
                      label: t('salesShort.poNo'),
                      placeholder: t('salesShort.poNoHint'),
                      secondary: true,
                    })}
                    {fact('shippingAddress', {
                      placeholder:
                        party?.address || t('salesShort.addressHint'),
                      secondary: true,
                    })}
                    {fact('remarks', {
                      placeholder: t('salesShort.remarksHint'),
                      secondary: true,
                    })}
                    {foreign ? fact('currency', { secondary: true }) : null}
                  </>
                )}
                <ShortMore />
              </ShortFacts>
              {delivery && prices && byName.has('printWithoutAmount') ? (
                <div data-slot='delivery-print' className='contents'>
                  <ShortSwitch
                    label={t('salesShort.printWithoutAmount')}
                    title={t('sales.deliveryShort.printHint')}
                    checked={values.printWithoutAmount === 'false'}
                    onCheckedChange={(next) =>
                      setValues({
                        printWithoutAmount: next ? 'false' : 'true',
                      })
                    }
                  />
                </div>
              ) : null}
            </>
          }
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
                discardOnPhone
                send={
                  bar.send
                    ? {
                        ...bar.send,
                        disabled: bar.send.disabled || noGoods,
                        onSelect: guarded(bar.send.onSelect),
                      }
                    : undefined
                }
                sendInline
                busy={bar.busy}
                primary={{
                  disabled: noGoods,
                  label: t('sales.screens.saveDraft'),
                  shortcut: 'Ctrl S',
                  onSelect: guarded(bar.onSave),
                }}
              />
            ) : undefined
          }
        >
          <ShortToolbar
            title={t(
              delivery
                ? 'salesShort.deliveryItems'
                : shortOrder
                  ? 'salesShort.orderItems'
                  : 'shortForms.frame.quotationItems',
            )}
            count={
              lacking > 0
                ? `${count}, ${t('salesShort.lacking', { count: lacking })}`
                : count
            }
          >
            {delivering ? (
              <div>
                <ScanInput
                  rows={items}
                  onRows={writeRows}
                  fields={{
                    item: 'itemCode',
                    qty: 'qty',
                    uom: 'uom',
                    stockUom: 'stockUom',
                    conversionFactor: 'conversionFactor',
                    batch: 'batchNo',
                  }}
                  apply={(rows, match) =>
                    deliveryScan(rows, match, {
                      fromOrder: Boolean(orderId),
                      serials: !serialsOff,
                      words: (key, more) =>
                        t(`sales.deliveryShort.scan.${key}`, more),
                    })
                  }
                  onWarehouse={(next) => pickHead('setWarehouse', next)}
                />
              </div>
            ) : null}
            {shortOrder && !quotesOff && onChange ? (
              <QuotationLines
                orderId={textOf(record?.id)}
                draft={draft}
                description={description}
                onChange={onChange}
              />
            ) : null}
            {delivery && onChange && !noStock ? (
              <TakeOrderLines
                short
                draft={draft}
                description={description}
                onChange={onChange}
              />
            ) : null}
            {addExtra}
          </ShortToolbar>
          {creditOver}
          {delivering ? shortage : null}
          {delivering ? (
            <SerialBanner framed missing={missing} onScan={setScanning} />
          ) : null}
          {note}
          <ShortTable>
            <DocLines<LineDraft & { readonly id: string }>
              short
              mode='edit'
              tableId={`${docKey}.short`}
              rows={lineRows}
              columns={columns
                .filter((column) => column.key !== 'description')
                .map((column) => ({
                  ...column,
                  width: widths[column.key] ?? column.width,
                  wrapHeader: false,
                }))}
              shortCardColumns={delivery ? ['qty'] : undefined}
              cardSub={(row) => {
                if (shortOrder) {
                  const stock = lineStock.get(row.key);
                  if (!stock) return null;
                  const words = stockWords(t, language, {
                    onHand: stock.available,
                    qty: numberOf(row.values.qty),
                    short: stock.short,
                  });
                  // A phone card has no warehouse column: the line's own place is said with its stock (#293).
                  const own = row.values.warehouse;
                  return own && own !== (values.setWarehouse ?? '')
                    ? {
                        ...words,
                        text: `${warehouses.name(own)}, ${words.text}`,
                      }
                    : words;
                }
                const view = context.get(row.key);
                if (!delivery || !view?.hasBatchNo) return null;
                const batch = row.values.batchNo;
                const day = view.batchExpiry
                  ? `, ${t('sales.deliveryShort.expires', { date: dayText(view.batchExpiry) })}`
                  : '';
                return {
                  text: batch
                    ? `${t('sales.deliveryShort.lot')} ${batch}${day}`
                    : t('sales.deliveryShort.auto'),
                };
              }}
              cardLead={
                delivery
                  ? (row) => {
                      const stock = rowStock.get(row.key);
                      if (!stock) return null;
                      const words = stockWords(t, language, {
                        onHand: stock.onHand,
                        qty: numberOf(row.values.qty),
                        short: stock.short,
                      });
                      return words.tone === 'danger' ? (
                        <span className='text-destructive'>{words.text}</span>
                      ) : (
                        words.text
                      );
                    }
                  : undefined
              }
              hiddenStayHidden={delivery}
              renderCell={(row, column, index) =>
                column.key === 'item' ? (
                  <ShortItem
                    itemCode={row.values.itemCode ?? ''}
                    title={itemName(row)}
                    description={row.values.description}
                    descriptionLabel={
                      lineField('description')
                        ? t(lineField('description')!.title)
                        : undefined
                    }
                    onDescription={
                      lineField('description')
                        ? (next) =>
                            patchRow(row.key, (held) => ({
                              ...held,
                              description: next,
                            }))
                        : undefined
                    }
                  >
                    {itemCell(row, index, idOf(index, 'item'))}
                  </ShortItem>
                ) : (
                  renderCell(row, column, index)
                )
              }
              enterFlow={{
                item: 'item',
                stops: delivery ? ['qty'] : ['qty', 'rate'],
                picked: (row) => row.values.itemCode ?? '',
              }}
              addLabel={t('shortForms.order.addLine')}
              addHint={t('shortForms.enterHint')}
              onAdd={addRow}
              onRemove={(row) => removeRow(row.id)}
              onDuplicate={(row) => duplicateRow(row.id)}
              cellDeps={[
                t,
                language,
                refs,
                figures,
                problems,
                warehouses.rows,
                uoms.rows,
                values.currency,
                values.setWarehouse,
                values.deliveryDate,
                context,
                lineStock,
                rowStock,
              ]}
              openControl={openRow}
              rowLabel={(_row, index) =>
                t('sales.screens.rowLabel', { number: index + 1 })
              }
              rowTitle={(row) => itemName(row)}
            />
          </ShortTable>
          {prices && !delivery ? (
            <ShortTotals
              cells={[
                {
                  key: 'net',
                  label: t('sales.screens.net'),
                  value: plainMoney(discount ? discount.goods : net),
                },
                discount && {
                  key: 'discount',
                  label: discountLabel,
                  value: plainMoney(-discount.off),
                },
                {
                  key: 'tax',
                  label: t('doc.vat'),
                  control: (
                    <div className='w-48 min-w-0'>
                      {control('taxesAndCharges', {
                        onPick: pickTaxTemplate,
                        placeholder: t('shortForms.quotation.taxTemplate'),
                      })}
                    </div>
                  ),
                  value: plainMoney(taxTotal),
                },
                shortOrder &&
                  numberOf(values.advancePaid) > 0 && {
                    key: 'advance',
                    label: t('shortForms.order.advance'),
                    value: money(numberOf(values.advancePaid)),
                  },
              ]}
              total={{
                key: 'total',
                // A phone shows no tax line beside it, so the words say the figure holds the tax.
                label: (
                  <>
                    {t('sales.screens.total')}
                    {taxTotal ? (
                      <span className='@min-[40rem]/doc:hidden'>
                        {t('shortForms.frame.inclTax')}
                      </span>
                    ) : null}
                  </>
                ),
                value: money(grand),
              }}
            />
          ) : null}
        </ShortForm>
      </div>
    );
  }
  return (
    <DocumentFrame
      summary={[
        String(refs?.customer?.[values.customer ?? '']?.name ?? ''),
        (kind === 'delivery' ? values.postingDate : values.transactionDate)
          ? dayText(
              (kind === 'delivery'
                ? values.postingDate
                : values.transactionDate) ?? '',
            )
          : '',
        prices && grand ? money(grand) : '',
      ].filter(Boolean)}
      strip={
        live && !(refused && over) ? <DocErrorStrip errors={errors} /> : null
      }
      top={top}
      lines={lines}
      // Rule 34 (owner 2026-12-19, again 12-19 after the picture review): the body comes first and the property column closes the
      // page, but the progress stands above the tabs (the summary slot) as in the mock; money and the rest ride in the properties slot.
      totals={
        onPage ? (
          running ? (
            progressGroup
          ) : undefined
        ) : (
          <>
            {progressGroup}
            {kind === 'delivery' && live ? null : totals}
          </>
        )
      }
      totalsWide
      placement='page'
      afterAside
      after={
        <>
          {onPage && !(kind === 'delivery' && live) ? totals : null}
          {payment}
          {creditUsage}
          {delivery}
          {transport}
          {shipTo}
          {provisionalEntries}
          {posted && posted.id && status !== 'draft' ? (
            <PostedEntries
              type={posted.type}
              id={posted.id}
              version={posted.version}
              draft={false}
            />
          ) : null}
          {printing}
          {hideOther ? null : other}
        </>
      }
      bar={barNode}
    />
  );
}
