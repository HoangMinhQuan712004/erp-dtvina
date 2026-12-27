import { RequestWorkOrders, WorkOrderTag } from './work-order-tag.js';
import { needsHeadWarehouse, useServiceItems } from '#hooks/use-services-only';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, type ReactElement, type ReactNode } from 'react';

import { documentDiscount } from '#components/short-form/document-discount';
import { useMediaQuery } from '#components/list-detail/layout';
import { useSendEstimate } from '#components/approval/send-preview';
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
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortMore,
  ShortParty,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  SHORT_WIDTH,
  partyLine,
  usePartyRecord,
} from '#components/short-form';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import type { CardSub } from '#components/short-form/card-line';
import { lineRateText } from '#components/short-form/tax-names';
import { QuickTax } from '#components/short-form/quick-tax';
import { Input } from '#components/ui/input';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { compute, NO_CONTEXT } from '../../accounting/invoices/calc.js';
import { today } from '../../accounting/invoices/draft.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
  textOf,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ORDER_KEY } from '../config.js';
import {
  daysPast,
  numberOf,
  priceInLineUnit,
  remainingQty,
  shownPercent,
} from '../model.js';
import { Progress } from '../shared.js';
import {
  useManyCurrencies,
  useMoney,
  usePurchaseDefaults,
} from '../shared-hooks.js';
import { useBuyingReads } from '#hooks/use-buying-reads';
import { useRateDateNote } from '#hooks/use-exchange-rate';
import { OptionalRow } from '../optional-row.js';
import { useBuyingPrices } from '../use-buying-prices.js';
import { useItemTaxRows, useOrderDraft } from './use-order-draft.js';
import { ShortLineCell } from './order-short-cell.js';
import {
  focusAfterPick,
  isShortExtra,
  shortColumns,
  useLineFacts,
  useOrderTaxes,
} from './order-short.js';
import {
  boxPrice,
  withDiscount,
  withPrice,
} from '../../sales/selling/quotation-price.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/** On a phone the head's fields stand two to a row, the supplier on a row of its own (mock, 390). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=supplier]]:col-span-2';

/**
 * Without the currency field the head has four fields: the warehouse fills its phone row, and in a band too narrow for four in
 * one row the supplier takes the first, so no place stands empty.
 */
const NO_CURRENCY =
  '@max-[30rem]/band:[&>[data-doc-field=setWarehouse]]:col-span-2 @min-[30rem]/band:@max-[52rem]/band:[&>[data-doc-field=supplier]]:max-w-none @min-[30rem]/band:@max-[52rem]/band:[&>[data-doc-field=supplier]]:basis-full';

export interface OrderFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the order is read only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  /** The stored record, for the progress and the figures of an order that is not a draft. */
  readonly record?: Readonly<Record<string, unknown>>;
  readonly facts?: readonly DocMetaItem[];
  /** The notice over the lines (a receipt someone is writing, a cancelled order). */
  readonly note?: ReactNode;
  /** Beside "Thêm dòng hàng": where the lines can also come from (a new order takes them from material requests). */
  /** A function is given the supplier pick, for lines that name their supplier. */
  readonly addExtra?: ReactNode | ((pick: (id: string) => void) => ReactNode);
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

/** The fields the supplier and the buyer still settle after the order is approved (server `afterApproval`). */
const AFTER_APPROVAL = [
  'scheduleDate',
  'contactPerson',
  'shippingAddress',
  'orderConfirmationNo',
  'orderConfirmationDate',
  'remarks',
];

const RUNNING = new Set([
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
]);

/**
 * Đơn mua hàng as one frame, for the add form, the draft and the read view alike (docs/design/mua-hang-ui.md, mục 1;
 * mockups/mua-hang/don-mua.html). The totals on screen come from the same package the server saves with.
 */
export function OrderFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  status,
  record,
  facts,
  note,
  addExtra,
  bar,
}: OrderFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const noAccounting = useFeatureOff('accounting');
  const noStock = useFeatureOff('stock');
  const defaults = usePurchaseDefaults();
  const manyCurrencies = useManyCurrencies(defaults.companyCurrency);
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  // A sent-back document is corrected on the same lines as a draft (the server takes both).
  const open = status === 'draft' || status === 'returned';
  const live = Boolean(onChange) && open;
  // The short order (a project with `fullEntry` off) is the one being written; an approved or read order is unchanged.
  const shortEntry = useFeatureOff('fullEntry') && live;
  const supplier = usePartyRecord(
    'supplier',
    shortEntry ? (draft.values.supplier ?? '') : '',
  );
  const after = Boolean(onChange) && !open;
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
    duplicateRow,
  } = useOrderDraft(draft, onChange, defaults.companyCurrency, {
    serverRows: shortEntry,
  });
  const added =
    typeof addExtra === 'function' ? addExtra(pickSupplier) : addExtra;
  // The price of the line's item as soon as it is chosen, with the rule the save uses.
  useBuyingPrices({
    active: shortEntry,
    type: 'order',
    supplier: draft.values.supplier ?? '',
    priceList: draft.values.buyingPriceList ?? '',
    currency: draft.values.currency ?? '',
    conversionRate: draft.values.conversionRate ?? '',
    rows: draft.lines.items ?? [],
    patchRow,
  });
  const reads = useBuyingReads();
  // "Tỷ giá ngày …" when the day had no rate and an earlier one was taken, as on the purchase invoice.
  const rateDate = useRateDateNote({
    from:
      live && reads !== 'pending'
        ? draft.values.currency || undefined
        : undefined,
    buying: reads !== 'accounting',
    to: defaults.companyCurrency,
    date: draft.values.transactionDate,
    value: draft.values.conversionRate,
    forType: ORDER_KEY,
    side: 'forBuying',
  });
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const phone = useMediaQuery('(max-width: 639px)');
  useTrailingBlank(
    shortEntry,
    items.length ? (items[items.length - 1].values.itemCode ?? '') : undefined,
    items.length,
    addRow,
  );
  const currency = values.currency || defaults.companyCurrency;
  const foreign = currency !== defaults.companyCurrency;
  const money = useMoney(currency, defaults.companyCurrency);
  const figure = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value) * 1e6) / 1e6), language);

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
    // The short form's table has a warehouse of its own per line, so the head's says it is for all of them.
    if (name === 'setWarehouse' && shortEntry)
      return t('muaForm.headWarehouse');
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  // The "Giá" information group: without it the server leaves the price columns out of the description.
  const prices = Boolean(lineField('rate'));

  // A service has no stock to show and needs no warehouse (#288).
  const isService = useServiceItems(items.map((row) => row.values.itemCode));
  const needsWarehouse = needsHeadWarehouse(items, isService);
  const storedFactOf = useLineFacts(
    items,
    values.setWarehouse ?? '',
    live && !noStock,
    shortEntry,
  );
  const factOf = (row: LineDraft) =>
    isService(row.values.itemCode) ? undefined : storedFactOf(row);
  const lineTaxTemplates = items.map((row) => row.values.itemTaxTemplate ?? '');
  const recordTaxes = useItemTaxRows(
    live && !shortEntry ? lineTaxTemplates : [],
  );
  const served = useOrderTaxes(
    shortEntry && prices,
    values.taxesAndCharges ?? '',
    lineTaxTemplates,
    draft.lines.taxes ?? NO_ROWS,
  );
  const itemTaxes = shortEntry ? served.itemTaxTemplates : recordTaxes;

  const figures = useMemo(() => {
    if (!live || !prices) return undefined;
    // The server takes the price list's price when no price was typed: the estimate on screen does the same.
    const priced = {
      ...draft,
      lines: {
        ...draft.lines,
        ...(shortEntry ? { taxes: served.taxes } : {}),
        items: items.map((row) =>
          row.values.rate ||
          !row.values.priceListRate ||
          // The short form's discount is taken off the list price itself (`quotation-price.ts`).
          (shortEntry && numberOf(row.values.discountPercentage) > 0)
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
      kind: 'purchase',
      roundingMethod: defaults.roundingMethod as 'bankers',
      itemTaxTemplates: itemTaxes,
    });
    return result.ok ? result.computed.calculation : undefined;
  }, [
    live,
    prices,
    draft,
    items,
    itemTaxes,
    shortEntry,
    served.taxes,
    defaults.roundingMethod,
  ]);
  useSendEstimate(figures);

  const lastPrice = (row: LineDraft): number | undefined => {
    const stored = numberOf(row.values.lastPurchaseRate);
    if (!live) return stored > 0 ? stored : undefined;
    return (
      priceInLineUnit(
        factOf(row)?.lastBaseRate,
        numberOf(row.values.conversionFactor) || 1,
        foreign ? numberOf(values.conversionRate) : 1,
      ) ?? (stored > 0 ? stored : undefined)
    );
  };

  const running = RUNNING.has(status);
  const late = (row: LineDraft): number =>
    remainingQty(row.values.qty, row.values.receivedQty) > 0 &&
    status !== 'closed' &&
    status !== 'completed'
      ? daysPast(row.values.scheduleDate || values.scheduleDate || '', today())
      : 0;

  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];
  const unitName = (row: LineDraft): string =>
    uoms.name(row.values.uom || row.values.stockUom);
  const stockUnit = (row: LineDraft): string =>
    uoms.name(row.values.stockUom || row.values.uom);
  const converted = (row: LineDraft): boolean =>
    Boolean(row.values.uom && row.values.stockUom) &&
    row.values.uom !== row.values.stockUom;
  const stockQty = (row: LineDraft): number =>
    numberOf(row.values.qty) * (numberOf(row.values.conversionFactor) || 1);

  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const chip =
      converted(row) && numberOf(row.values.qty) ? (
        <span className='mt-1 inline-flex w-fit rounded-md bg-muted px-1.5 py-0.5 text-12 text-muted-foreground tabular-nums'>
          = {figure(stockQty(row))} {stockUnit(row)}
        </span>
      ) : null;
    const field = lineField('itemCode');
    if (!live || !field)
      return (
        <span className='flex min-w-0 flex-col'>
          <span className='break-words'>{itemName(row)}</span>
          <WorkOrderTag item={row.values.materialRequestItem} />
          {chip}
        </span>
      );
    return (
      <span className='flex min-w-0 flex-col'>
        <DocControl
          docType={ORDER_KEY}
          field={field}
          line='items'
          id={id}
          label={t(field.title)}
          value={row.values.itemCode ?? ''}
          onChange={(next) => {
            pickItem(row.key, next);
          }}
          head={row.values}
          refs={refs}
          invalid={Boolean(errorOf(index, 'itemCode'))}
          clearable={false}
          bare
          placeholder={t('purchasingScreens.pickItem')}
        />
        {chip}
        <WorkOrderTag item={row.values.materialRequestItem} />
      </span>
    );
  };

  const stockCell = (row: LineDraft): ReactNode => {
    const fact = factOf(row);
    if (!fact) return null;
    // The short table has the unit in its own column, so the stock is a figure only (chủ dự án 2026-12-22).
    const unit = shortEntry
      ? ''
      : uoms.name(row.values.stockUom || fact.stockUom);
    return (
      <span className='flex flex-col items-end leading-tight tabular-nums'>
        <span>
          {figure(fact.stockQty)}{' '}
          <span className='text-muted-foreground'>{unit}</span>
        </span>
        {fact.incomingQty > 0 ? (
          <span className='text-12 whitespace-nowrap text-muted-foreground'>
            {t('purchasingScreens.order.incoming', {
              qty: `${figure(fact.incomingQty)} ${unit}`.trim(),
            })}
          </span>
        ) : null}
      </span>
    );
  };

  /** The line's net price on the short form: typed, else with a discount the one worked out, else the price list's. */
  const netRate = (row: LineDraft): string => {
    if (row.values.rate) return row.values.rate;
    const net =
      shortEntry && numberOf(row.values.discountPercentage) > 0
        ? figures?.items.find((item) => item.key === row.key)?.rate
        : 0;
    return net ? String(net) : (row.values.priceListRate ?? '');
  };
  /**
   * "Đơn giá" of the short form is the price before "CK (%)" (mau-don-mua: 180.000, 3, 60 kg make 10.476.000), so a discounted
   * line shows and takes `priceListRate` and leaves the net `rate` to be worked out (`quotation-price.ts`).
   */
  const boxRate = (row: LineDraft): string =>
    shortEntry
      ? boxPrice(row.values)
      : row.values.rate || row.values.priceListRate || '';
  const typeRate = (row: LineDraft, next: string): void =>
    patchRow(row.key, (held) =>
      shortEntry ? withPrice(held, next) : { ...held, rate: next },
    );

  // The last price found is written into an empty box, so the line has an amount at once; a box cleared by hand stays.
  useEffect(() => {
    if (!live || !shortEntry || !prices) return;
    for (const row of items) {
      if (!row.values.itemCode || row.values.rateAuto || boxRate(row)) continue;
      const last = lastPrice(row);
      if (last === undefined) continue;
      patchRow(row.key, (held) => ({
        ...withPrice(held, String(last)),
        rateAuto: 'true',
      }));
    }
  });

  const lastCell = (row: LineDraft): ReactNode => {
    const last = lastPrice(row);
    if (last === undefined) return null;
    // The short form compares the price as typed, before "CK (%)", and says just "tăng"/"giảm" (mau-don-mua).
    const rate = numberOf(shortEntry ? boxRate(row) : netRate(row));
    const change = rate > 0 ? Math.round((rate - last) * 100) / 100 : 0;
    return (
      <span className='flex flex-col items-end leading-tight tabular-nums'>
        <span className={shortEntry ? undefined : 'text-muted-foreground'}>
          {figure(last)}
        </span>
        {change > 0 ? (
          <span
            className={cn(
              'text-12 text-tone-amber-foreground',
              shortEntry && 'font-semibold',
            )}
          >
            {t(
              shortEntry
                ? 'shortForms.frame.priceUp'
                : 'purchasingScreens.order.priceUp',
              { amount: figure(change) },
            )}
          </span>
        ) : change < 0 ? (
          <span
            className={cn(
              'text-12 text-tone-green-foreground',
              shortEntry && 'font-semibold',
            )}
          >
            {t(
              shortEntry
                ? 'shortForms.frame.priceDown'
                : 'purchasingScreens.order.priceDown',
              {
                amount: figure(-change),
              },
            )}
          </span>
        ) : null}
      </span>
    );
  };

  /** A closed line card of a phone says the last price and how today's differs, else what is in stock (mock mb-moi-dt-mua). */
  const cardSub = (row: LineDraft): CardSub | null => {
    const low = (words: string): string =>
      words.charAt(0).toLocaleLowerCase(language) + words.slice(1);
    const last = prices ? lastPrice(row) : undefined;
    if (last !== undefined) {
      const rate = numberOf(boxRate(row));
      const change = rate > 0 ? Math.round((rate - last) * 100) / 100 : 0;
      return {
        text: [
          `${low(t('purchasingScreens.order.lastPrice'))} ${figure(last)}`,
          change > 0
            ? t('purchasingScreens.order.priceUp', { amount: figure(change) })
            : change < 0
              ? t('purchasingScreens.order.priceDown', {
                  amount: figure(-change),
                })
              : '',
        ]
          .filter(Boolean)
          .join(', '),
        tone: change > 0 ? 'warn' : undefined,
      };
    }
    const fact = hasStock ? factOf(row) : undefined;
    return fact
      ? {
          text: low(
            t('shortForms.request.held', { qty: figure(fact.stockQty) }),
          ),
        }
      : null;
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
        label={t('purchasingScreens.order.qty')}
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
            // A price per tonne means nothing per bag: the server and the estimate work it out again.
            rate: '',
            priceListRate: '',
            rateAuto: '',
          }))
        }
        className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
      />
    ) : (
      <span>{unitName(row)}</span>
    );

  const rateCell = (row: LineDraft, index: number, id: string): ReactNode => {
    if (!live)
      return (
        <span className='tabular-nums'>
          {figure((shortEntry ? boxPrice(row.values) : row.values.rate) || 0)}
        </span>
      );
    const estimate = lastPrice(row);
    return (
      <NumberCell
        id={id}
        value={boxRate(row)}
        onChange={(next) => typeRate(row, next)}
        unit='money'
        label={t('purchasingScreens.order.rate')}
        invalid={Boolean(errorOf(index, 'rate'))}
        placeholder={estimate === undefined ? undefined : figure(estimate)}
        className='pointer-coarse:h-11'
      />
    );
  };

  const amountOfRow = (row: LineDraft): number => {
    if (!live) return numberOf(row.values.amount);
    const found = figures?.items.find((item) => item.key === row.key);
    return found?.amount ?? 0;
  };

  // A figure column holds a figure and nothing else (rule 22b): the state of the line ("Đủ", "trễ 3 ngày") stands in the "Ngày cần" column.
  const receivedCell = (row: LineDraft): ReactNode => {
    const got = numberOf(row.values.receivedQty);
    return got > 0 ? (
      <span className='tabular-nums'>{figure(got)}</span>
    ) : (
      <span className='text-muted-foreground'>—</span>
    );
  };

  const leftCell = (row: LineDraft): ReactNode => {
    const left = remainingQty(row.values.qty, row.values.receivedQty);
    return left ? (
      <span className='tabular-nums'>{figure(left)}</span>
    ) : (
      <span className='text-muted-foreground'>—</span>
    );
  };

  const neededCell = (row: LineDraft): ReactNode => {
    const left = remainingQty(row.values.qty, row.values.receivedQty);
    const days = late(row);
    const state = !left
      ? {
          text: t('purchasingScreens.order.full'),
          tone: 'text-tone-green-foreground',
        }
      : status === 'closed'
        ? {
            text: t('purchasingScreens.order.notAwaited'),
            tone: 'text-muted-foreground',
          }
        : days > 0
          ? {
              text: t('purchasingScreens.order.late', { count: days }),
              tone: 'text-destructive',
            }
          : null;
    return (
      <span className='flex flex-col leading-tight'>
        <span className='tabular-nums'>
          {dayText(row.values.scheduleDate || values.scheduleDate || '')}
        </span>
        {state ? (
          <span className={cn('text-12 font-medium', state.tone)}>
            {state.text}
          </span>
        ) : null}
      </span>
    );
  };

  // The short table keeps both columns while the lines are being picked, so they do not come and go.
  const hasStock =
    live &&
    !noStock &&
    (shortEntry || items.some((row) => Boolean(factOf(row))));
  const hasLast =
    live && prices && (shortEntry || items.some((row) => lastPrice(row)));

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      // 7rem, not 10rem: the unit took a column of its own (rule 22b) and a read line (nine columns with the progress ones) still has
      // to fit the 784 px of a 1440 screen with the side column, or the last figures are cut (seen 20/12/2026 on DMH-2026-00060).
      width: live ? 'minmax(10rem,1fr)' : 'minmax(7rem,1fr)',
      keepFloor: true,
    },
    ...(hasStock
      ? [
          {
            key: 'stock',
            header: t('purchasingScreens.order.stock'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: running
        ? t('purchasingScreens.order.ordered')
        : t('purchasingScreens.order.qty'),
      role: 'quantity',
      width: live ? '6rem' : '4.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('purchasingScreens.unitColumn'),
      role: 'text',
      width: 'minmax(4.5rem,max-content)',
      card: 'pair',
    },
    ...(running
      ? [
          {
            key: 'received',
            header: t('purchasingScreens.order.received'),
            role: 'quantity' as const,
            width: '4.5rem',
            card: 'pair' as const,
          },
          {
            key: 'left',
            header: t('purchasingScreens.order.left'),
            role: 'quantity' as const,
            width: '4.75rem',
            card: 'pair' as const,
          },
          {
            key: 'needed',
            header: t('purchasingScreens.order.needed'),
            role: 'text' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
    ...(hasLast
      ? [
          {
            key: 'last',
            header: t('purchasingScreens.order.lastPrice'),
            // Text, not a price box: the frame's 7rem floor of a money input is not for it.
            role: 'quantity' as const,
            width: live ? '5rem' : '5.5rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
        ]
      : []),
    ...(prices
      ? [
          {
            key: 'rate',
            header: t('purchasingScreens.order.rate'),
            role: live ? ('rate' as const) : ('amount' as const),
            width: live ? '5.5rem' : '6rem',
            card: 'pair' as const,
          },
          {
            key: 'amount',
            header: t('purchasingScreens.order.amount'),
            role: 'amount' as const,
            width: '6.5rem',
            card: 'pair' as const,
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
    if (shortEntry && isShortExtra(column.key)) {
      const field = lineField(column.key);
      // The empty last line stays blank.
      if (!field || (column.key === 'itemTaxTemplate' && !row.values.itemCode))
        return null;
      return (
        <ShortLineCell
          name={column.key}
          row={row}
          id={id}
          field={field}
          head={{
            scheduleDate: values.scheduleDate ?? '',
            setWarehouse: values.setWarehouse ?? '',
          }}
          headDay={values.scheduleDate ? dayText(values.scheduleDate) : ''}
          refs={refs}
          invalid={Boolean(errorOf(index, column.key))}
          {...(column.key === 'itemTaxTemplate'
            ? {
                rateText: lineRateText(
                  items,
                  figures?.itemWiseTaxDetails ?? [],
                  row.key,
                ),
              }
            : {})}
          onChange={(next) =>
            patchRow(row.key, (held) =>
              column.key === 'discountPercentage'
                ? withDiscount(held, next)
                : { ...held, [column.key]: next },
            )
          }
        />
      );
    }
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'stock':
        return stockCell(row);
      case 'qty':
        return qtyCell(row, index, id);
      case 'uom':
        return uomCell(row, id);
      case 'received':
        return receivedCell(row);
      case 'left':
        return leftCell(row);
      case 'needed':
        return neededCell(row);
      case 'last':
        return lastCell(row);
      case 'rate':
        return rateCell(row, index, id);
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

  /** A read line on a phone: what was ordered and received, what is missing and by when, under the name (mock, 390). */
  const cardLines = (row: LineDraft): ReactNode => {
    const left = remainingQty(row.values.qty, row.values.receivedQty);
    const got = numberOf(row.values.receivedQty);
    const days = late(row);
    const needed = row.values.scheduleDate || values.scheduleDate || '';
    const unit = unitName(row);
    return (
      <span className='mt-1 flex flex-col gap-0.5 text-muted-foreground tabular-nums'>
        <span className='flex flex-wrap items-baseline justify-between gap-x-3'>
          <span>
            {[
              t('purchasingScreens.order.card.ordered', {
                qty: `${figure(row.values.qty ?? 0)} ${unit}`,
              }),
              running && got > 0
                ? t('purchasingScreens.order.card.received', {
                    qty: figure(got),
                  })
                : '',
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          {!running ? null : !left ? (
            <span className='font-semibold text-tone-green-foreground'>
              {t('purchasingScreens.order.full')}
            </span>
          ) : status === 'closed' ? (
            <span>{t('purchasingScreens.order.notAwaited')}</span>
          ) : (
            <span
              className={cn(
                'font-semibold text-foreground',
                days > 0 && 'text-destructive',
              )}
            >
              {t('purchasingScreens.order.card.short', {
                qty: `${figure(left)} ${unit}`,
              })}
            </span>
          )}
        </span>
        <span className='flex flex-wrap items-baseline justify-between gap-x-3'>
          <span className={cn(days > 0 && 'text-destructive')}>
            {!left || !needed || status === 'closed'
              ? null
              : days > 0
                ? t('purchasingScreens.order.card.neededLate', {
                    date: dayText(needed),
                    count: days,
                  })
                : t('purchasingScreens.order.card.needed', {
                    date: dayText(needed),
                  })}
          </span>
          {prices ? (
            <span className='ml-auto font-semibold text-foreground'>
              {figure(amountOfRow(row))}
            </span>
          ) : null}
        </span>
      </span>
    );
  };

  const idOf = (index: number, key: string): string =>
    fieldId(idPrefix, `items-${index}-${key}`);

  /** A draft line on a phone (mock "Đơn mua nháp", 390): stock, then quantity beside price, the last price and the amount. */
  const editCard = (row: LineDraft, index: number): ReactNode => {
    const fact = factOf(row);
    const unit = uoms.name(row.values.stockUom || fact?.stockUom);
    const last = lastPrice(row);
    const rate = numberOf(row.values.rate || row.values.priceListRate);
    const changed = last !== undefined && rate > 0 && rate !== last;
    return (
      <div className='grid gap-2 text-13'>
        {hasStock && fact ? (
          <div className='flex flex-wrap justify-between gap-x-3'>
            <span className='text-muted-foreground'>
              {t('purchasingScreens.order.stock')}
            </span>
            <span className='tabular-nums'>
              {[
                `${figure(fact.stockQty)} ${unit}`,
                fact.incomingQty > 0
                  ? t('purchasingScreens.order.incoming', {
                      qty: `${figure(fact.incomingQty)} ${unit}`,
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          </div>
        ) : null}
        <div className={cn('grid gap-2', prices ? 'grid-cols-2' : null)}>
          <div className='min-w-0'>
            <div className='mb-1 text-12 text-muted-foreground'>
              {t('purchasingScreens.order.qty')}
            </div>
            {qtyCell(row, index, idOf(index, 'qty'))}
          </div>
          {prices ? (
            <div className='min-w-0'>
              <div className='mb-1 text-12 text-muted-foreground'>
                {t('purchasingScreens.order.rate')}
              </div>
              {rateCell(row, index, idOf(index, 'rate'))}
            </div>
          ) : null}
        </div>
        {prices && row.values.itemCode ? (
          <div className='flex flex-wrap justify-between gap-x-3 tabular-nums'>
            <span
              className={cn(
                'text-muted-foreground',
                changed &&
                  (rate > (last ?? 0)
                    ? 'text-tone-amber-foreground'
                    : 'text-tone-green-foreground'),
              )}
            >
              {last === undefined
                ? null
                : t('purchasingScreens.order.card.last', {
                    price: figure(last),
                  })}
            </span>
            <span className='ml-auto font-semibold'>
              {figure(amountOfRow(row))}
            </span>
          </div>
        ) : null}
      </div>
    );
  };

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
              docType={ORDER_KEY}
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
    const info = (key: string, name: string, value: ReactNode): void => {
      found.push({ key, label: name, kind: 'info', value });
    };
    if (live) {
      const general = t('purchasingScreens.details.goods');
      control('scheduleDate', general);
      if (!noStock) control('warehouse', general);
      control('description', general);
      if (prices) {
        const money_ = t('purchasingScreens.details.money');
        control('itemTaxTemplate', money_);
        control('discountPercentage', money_);
      }
      control('project', t('purchasingScreens.details.other'));
      if (!noAccounting) {
        control('costCenter', t('purchasingScreens.details.other'));
        control('expenseAccount', t('purchasingScreens.details.other'));
      }
    } else {
      if (row.values.description && row.values.description !== itemName(row))
        info(
          'description',
          t('purchasingScreens.details.description'),
          row.values.description,
        );
      if (
        !noStock &&
        row.values.warehouse &&
        row.values.warehouse !== values.setWarehouse
      )
        info(
          'warehouse',
          label('setWarehouse'),
          warehouses.name(row.values.warehouse),
        );
    }
    // The short form's "Đơn giá" is the price before the discount, so a read line says the discount that makes the amount.
    if (!live && shortEntry && numberOf(row.values.discountPercentage) > 0)
      info(
        'discountPercentage',
        t('shortForms.quotation.discount'),
        figure(row.values.discountPercentage ?? 0),
      );
    if (converted(row) && numberOf(row.values.qty))
      info(
        'stockQty',
        t('purchasingScreens.details.stockQty'),
        `${figure(stockQty(row))} ${stockUnit(row)}`,
      );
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
      label:
        // "Chọn kho nhận." names its box itself.
        path === 'discountAmount' || path === 'setWarehouse'
          ? message
          : `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const control = (
    name: string,
    options: {
      readonly required?: boolean;
      readonly onPick?: (next: string) => void;
    } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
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
        docType={ORDER_KEY}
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
        oneLine={name === 'remarks' || name === 'shippingAddress'}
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
    const named =
      name === 'project'
        ? refs?.project?.[value]?.name
        : name === 'costCenter'
          ? refs?.costCenter?.[value]?.name
          : name === 'taxesAndCharges'
            ? refs?.taxesAndCharges?.[value]?.name
            : undefined;
    return (
      <OptionalRow
        key={name}
        name={name}
        label={label(name)}
        hint={t(`purchasingScreens.order.hints.${name}`)}
        value={
          !value
            ? ''
            : name === 'orderConfirmationDate'
              ? dayText(value)
              : textOf(named ?? value)
        }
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
        label={label(name)}
        required={options.required}
        error={error}
        htmlFor={id}
      >
        <div className='min-w-0 [&>*]:max-w-full'>{control(name, options)}</div>
      </DocField>
    );
  };

  const dateCell = (
    name: 'transactionDate' | 'scheduleDate',
    onPick: (next: string) => void,
  ): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DatePicker
          id={fieldId(idPrefix, name)}
          label={label(name)}
          value={values[name] ?? ''}
          onChange={onPick}
          clearable={false}
          className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
        />
      </DocField>
    ) : null;

  const pickScheduleDate = (next: string): void => {
    setValues({ scheduleDate: next });
    // Lines whose own day is the header's follow it.
    for (const row of items)
      if ((row.values.scheduleDate ?? '') === (values.scheduleDate ?? ''))
        patchRow(row.key, (held) => ({ ...held, scheduleDate: '' }));
  };

  /** Lines that received at the head's warehouse follow it when it changes, as they follow the needed day. */
  const pickWarehouse = (next: string): void => {
    setValues({ setWarehouse: next });
    for (const row of items)
      if ((row.values.warehouse ?? '') === (values.setWarehouse ?? ''))
        patchRow(row.key, (held) => ({ ...held, warehouse: '' }));
  };

  const top = live ? (
    <div data-slot='purchase-order-fields' className={BAND_FRAME}>
      <div
        className={cn(
          BAND_ROW,
          PHONE_PAIRS,
          manyCurrencies || foreign || noStock ? null : NO_CURRENCY,
        )}
      >
        {cell('supplier', {
          required: true,
          onPick: (next) => {
            pickSupplier(next);
            // A supplier just added from the picker: the cursor goes on to the next box of the order.
            if (
              shortEntry &&
              next &&
              document.querySelector('[data-slot="quick-create"]')
            )
              focusAfterPick(fieldId(idPrefix, 'transactionDate'), 300);
          },
        })}
        {dateCell('transactionDate', pickDate)}
        {dateCell('scheduleDate', pickScheduleDate)}
        {noStock
          ? null
          : cell('setWarehouse', {
              required: needsWarehouse,
              ...(shortEntry ? { onPick: pickWarehouse } : {}),
            })}
        {manyCurrencies || foreign
          ? cell('currency', { onPick: pickCurrency })
          : null}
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
    <div data-slot='purchase-order-fields' className='min-w-0'>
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
    ? `${t(values.applyDiscountOn === 'netTotal' ? 'shortForms.frame.docDiscount' : 'shortForms.frame.docDiscountAfterTax')} ${discount.percent.toLocaleString('vi-VN')}%`
    : t(
        values.applyDiscountOn === 'netTotal'
          ? 'shortForms.frame.docDiscount'
          : 'shortForms.frame.docDiscountAfterTax',
      );
  const taxRows = (draft.lines.taxes ?? []).map((row, index) => ({
    key: row.key,
    name: row.values.description || t('purchasingScreens.tax'),
    rate: row.values.rate,
    amount: figures
      ? (figures.taxes[index]?.taxAmountAfterDiscountAmount ?? 0)
      : numberOf(row.values.taxAmountAfterDiscountAmount),
  }));

  const progress = (
    key: 'received' | 'invoiced',
    value: number,
  ): ReactElement => (
    <div className='grid gap-1' data-slot={`progress-${key}`}>
      <FigureRow
        name={key}
        label={t(`purchasingScreens.order.progress.${key}`)}
        value={
          value > 0
            ? `${shownPercent(value)}%`
            : t('purchasingScreens.order.none')
        }
      />
      <Progress
        value={value}
        late={
          key === 'received' &&
          value < 100 &&
          items.some((row) => late(row) > 0)
        }
        label={t(`purchasingScreens.order.progress.${key}`)}
      />
    </div>
  );

  const afterField = (name: string): ReactNode =>
    after && AFTER_APPROVAL.includes(name) ? (
      optional(name)
    ) : values[name] && byName.has(name) ? (
      <ReadRow label={label(name)} long={name === 'remarks'}>
        {name === 'orderConfirmationDate'
          ? dayText(values[name])
          : values[name]}
      </ReadRow>
    ) : null;

  const totals = (
    <>
      {running ? (
        <PropertyGroup title={t('purchasingScreens.order.groups.progress')}>
          {noStock
            ? null
            : progress('received', numberOf(record?.progressReceived))}
          {progress('invoiced', numberOf(record?.progressInvoiced))}
        </PropertyGroup>
      ) : null}
      {prices ? (
        <PropertyGroup title={t('purchasingScreens.order.groups.money')}>
          {discount ? (
            <>
              <FigureRow
                name='goods'
                label={t('purchasingScreens.order.goodsBeforeDiscount')}
                value={money(discount.goods)}
              />
              <FigureRow
                name='discount'
                label={discountLabel}
                value={money(-discount.off)}
              />
            </>
          ) : null}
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
      ) : null}
    </>
  );

  const terms = values.paymentTermsTemplate;
  const paid = numberOf(values.advancePaid);
  const payment =
    (live && byName.has('paymentTermsTemplate')) || terms || paid > 0 ? (
      <PropertyGroup title={t('purchasingScreens.order.groups.payment')}>
        {!live && paid > 0 ? (
          <FigureRow
            name='advance'
            label={label('advancePaid')}
            value={money(paid)}
          />
        ) : null}
        {live ? (
          cell('paymentTermsTemplate')
        ) : terms ? (
          <ReadRow label={label('paymentTermsTemplate')}>
            {String(refs?.paymentTermsTemplate?.[terms]?.name ?? '')}
          </ReadRow>
        ) : null}
      </PropertyGroup>
    ) : null;

  // A read order with none of these filled leaves the whole group out, heading included.
  const othersEmpty =
    !live &&
    !values.project &&
    ![
      'contactPerson',
      'shippingAddress',
      'orderConfirmationNo',
      'remarks',
    ].some((name) => byName.has(name) && (after || values[name]));
  const other = (
    <PropertyGroup
      title={t('purchasingScreens.order.groups.other')}
      empty={othersEmpty}
    >
      {live ? (
        <>
          {prices && !noAccounting
            ? optional('taxesAndCharges', pickTemplate)
            : null}
          {optional('project')}
          {noAccounting ? null : optional('costCenter')}
          {optional('contactPerson')}
          {optional('shippingAddress')}
          {optional('orderConfirmationNo')}
          {optional('remarks')}
        </>
      ) : (
        <>
          {values.project ? (
            <ReadRow label={label('project')}>
              {String(refs?.project?.[values.project]?.name ?? '')}
            </ReadRow>
          ) : null}
          {afterField('contactPerson')}
          {afterField('shippingAddress')}
          {afterField('orderConfirmationNo')}
          {afterField('remarks')}
        </>
      )}
    </PropertyGroup>
  );

  const lines = (
    <>
      {note}
      <div data-slot='purchase-order-lines' className='min-w-0'>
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
                )}
              >
                {itemCell(row, index, idOf(index, 'item'))}
              </div>
            ) : (
              cellBox(column.key, renderCell(row, column, index))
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
            factOf,
            figures,
            problems,
            warehouses.rows,
            uoms.rows,
            values.currency,
            values.conversionRate,
            values.scheduleDate,
          ]}
          addLabel={live ? t('purchasingScreens.addLine') : undefined}
          addExtra={live ? added : undefined}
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

  // The short version: the shared frame of the short forms (mb-moi-don-mua).
  if (shortEntry) {
    const order = [
      'item',
      'qty',
      'uom',
      'rate',
      'discountPercentage',
      'itemTaxTemplate',
      'amount',
      'stock',
      'last',
      'scheduleDate',
      'warehouse',
      'project',
      'costCenter',
      'expenseAccount',
    ];
    const widths: Readonly<Record<string, string>> = {
      qty: SHORT_WIDTH.qty,
      uom: SHORT_WIDTH.uom,
      rate: SHORT_WIDTH.rate,
      discountPercentage: SHORT_WIDTH.discount,
      itemTaxTemplate: SHORT_WIDTH.tax,
      amount: SHORT_WIDTH.amount,
      stock: SHORT_WIDTH.stock,
      last: SHORT_WIDTH.lastRate,
      scheduleDate: SHORT_WIDTH.own,
      warehouse: SHORT_WIDTH.own,
      project: SHORT_WIDTH.own,
      costCenter: SHORT_WIDTH.own,
      expenseAccount: SHORT_WIDTH.own,
    };
    const all = shortColumns(columns, {
      lineField,
      prices,
      stockOn: !noStock,
      header: (name, lineOf) =>
        name === 'scheduleDate'
          ? t('shortForms.request.ownDate')
          : name === 'warehouse'
            ? t('muaForm.ownWarehouse')
            : name === 'discountPercentage'
              ? t('shortForms.quotation.discount')
              : name === 'itemTaxTemplate'
                ? t('shortForms.quotation.tax')
                : t(lineOf.title),
    });
    const linesDiffer = (key: 'scheduleDate' | 'warehouse'): boolean =>
      items.some((row) => {
        const own = row.values[key];
        const head =
          key === 'warehouse' ? values.setWarehouse : values.scheduleDate;
        return Boolean(own) && own !== head;
      });
    // A day or a warehouse of the lines' own needs a column: "last price" gives it the room while it says nothing.
    const noRoomForLast =
      (linesDiffer('scheduleDate') || linesDiffer('warehouse')) &&
      !items.some((row) => lastPrice(row));
    const framedColumns = order.flatMap((key): DocLineColumn[] => {
      const column = all.find((one) => one.key === key);
      if (!column) return [];
      // While every line follows the order's own day and warehouse, their columns wait in "Column settings" (the
      // mock's table fits at 1440 without them). A phone's line sheet keeps them.
      const followsHead =
        !phone &&
        (((key === 'scheduleDate' || key === 'warehouse') &&
          !linesDiffer(key)) ||
          (key === 'last' && noRoomForLast));
      return [
        {
          ...column,
          width: widths[key] ?? column.width,
          defaultHidden: followsHead || column.defaultHidden,
          quietWhenHidden: followsHead,
        },
      ];
    });
    const party = values.supplier ? supplier : undefined;
    const fact = (
      name: string,
      node: ReactNode,
      options: {
        readonly required?: boolean;
        readonly secondary?: boolean;
      } = {},
    ): ReactElement | null =>
      byName.has(name) ? (
        <ShortFact
          name={name}
          label={label(name)}
          required={options.required}
          secondary={options.secondary}
          error={problems[name]}
          htmlFor={fieldId(idPrefix, name)}
        >
          {node}
        </ShortFact>
      ) : null;
    const date = (
      name: 'transactionDate' | 'scheduleDate',
      onPick: (next: string) => void,
    ): ReactElement => (
      <DatePicker
        id={fieldId(idPrefix, name)}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={onPick}
        clearable={false}
        className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
      />
    );
    const extra = (name: string): ReactElement | null =>
      fact(name, control(name), { secondary: true });
    const taxSelect = prices ? byName.get('taxesAndCharges') : undefined;
    const filled = items.filter((row) => row.values.itemCode).length;
    // Lines taken from material requests say so beside the title (noi-2).
    const taken = items.filter(
      (row) => row.values.itemCode && row.values.materialRequest,
    );
    const asked = new Set(taken.map((row) => row.values.materialRequest)).size;
    return (
      <ShortForm
        className='short-buy-order'
        strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
        left={
          <>
            <ShortParty
              field='supplier'
              label={label('supplier')}
              required
              id={values.supplier}
              name={party?.name}
              control={control('supplier', {
                required: true,
                onPick: (next) => {
                  pickSupplier(next);
                  // A supplier just added from the picker: the cursor goes on to the next box of the order.
                  if (
                    next &&
                    document.querySelector('[data-slot="quick-create"]')
                  )
                    focusAfterPick(fieldId(idPrefix, 'transactionDate'), 300);
                },
              })}
              sub={partyLine(party, (taxId) =>
                t('shortForms.frame.taxLine', { taxId }),
              )}
              error={problems.supplier}
            />
            <ShortFacts>
              {fact('transactionDate', date('transactionDate', pickDate), {
                required: true,
                secondary: true,
              })}
              {fact('scheduleDate', date('scheduleDate', pickScheduleDate), {
                required: true,
              })}
              {noStock
                ? null
                : fact(
                    'setWarehouse',
                    control('setWarehouse', {
                      required: needsWarehouse,
                      onPick: pickWarehouse,
                    }),
                    { required: needsWarehouse },
                  )}
              {manyCurrencies || foreign
                ? fact(
                    'currency',
                    control('currency', { onPick: pickCurrency }),
                  )
                : null}
              {foreign
                ? fact(
                    'conversionRate',
                    <span className='grid min-w-0'>
                      <NumberCell
                        id={fieldId(idPrefix, 'conversionRate')}
                        value={values.conversionRate ?? ''}
                        onChange={(next) => setValues({ conversionRate: next })}
                        unit='number'
                        label={label('conversionRate')}
                        invalid={rateMissing}
                      />
                      {rateMissing || rateDate ? (
                        <small
                          className={cn(
                            'text-12 font-normal',
                            rateMissing
                              ? 'text-destructive'
                              : 'text-muted-foreground',
                          )}
                        >
                          {rateMissing
                            ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
                            : rateDate}
                        </small>
                      ) : null}
                    </span>,
                    { required: true },
                  )
                : null}
              {fact(
                'remarks',
                <Input
                  id={fieldId(idPrefix, 'remarks')}
                  value={values.remarks ?? ''}
                  onChange={(event) =>
                    setValues({ remarks: event.target.value })
                  }
                  placeholder={t('muaForm.noteHint')}
                />,
                { secondary: true },
              )}
              {extra('paymentTermsTemplate')}
              {extra('project')}
              {noAccounting ? null : extra('costCenter')}
              {extra('contactPerson')}
              {extra('shippingAddress')}
              {extra('orderConfirmationNo')}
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
        <ShortToolbar
          title={t('shortForms.frame.orderItems')}
          count={
            taken.length
              ? t('shortForms.frame.fromRequests', {
                  count: filled,
                  lines: taken.length,
                  requests: asked,
                })
              : t('shortForms.frame.items', { count: filled })
          }
        >
          {added}
        </ShortToolbar>
        {note}
        <ShortTable>
          <RequestWorkOrders
            items={items.map((row) => row.values.materialRequestItem ?? '')}
          >
            <DocLines<LineDraft & { readonly id: string }>
              mode='edit'
              short
              cardSub={cardSub}
              tableId='purchasing.orderLines'
              rows={items.map((row) => ({ ...row, id: row.key }))}
              columns={framedColumns}
              renderCell={(row, column, index) =>
                column.key === 'item' ? (
                  <ShortItem
                    itemCode={row.values.itemCode ?? ''}
                    title={itemName(row)}
                    description={
                      row.values.description === itemName(row)
                        ? ''
                        : row.values.description
                    }
                    descriptionLabel={t(
                      'purchasingScreens.details.description',
                    )}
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
              // Item, quantity, price, the next line: the table walks the lines on Enter.
              enterFlow={{
                item: 'item',
                stops: prices ? ['qty', 'rate'] : ['qty'],
                picked: (row) => row.values.itemCode ?? '',
              }}
              addHint={t('shortForms.enterHint')}
              cellDeps={[
                t,
                language,
                refs,
                factOf,
                figures,
                problems,
                warehouses.rows,
                uoms.rows,
                values.currency,
                values.conversionRate,
                values.scheduleDate,
                values.setWarehouse,
              ]}
              addLabel={t('purchasingScreens.addLine')}
              onAdd={addRow}
              onDuplicate={(row) => duplicateRow(row.id)}
              onRemove={(row) => removeRow(row.id)}
              openControl={openRow}
              rowLabel={(_row, index) =>
                t('purchasingScreens.rowLabel', { number: index + 1 })
              }
              rowTitle={(row) => itemName(row)}
            />
          </RequestWorkOrders>
        </ShortTable>
        {prices ? (
          <ShortTotals
            cells={[
              {
                key: 'net',
                label: t('purchasingScreens.order.net'),
                value: figure(discount ? discount.goods : net),
              },
              discount && {
                key: 'discount',
                label: discountLabel,
                value: figure(-discount.off),
              },
              {
                key: 'tax',
                label: t('doc.vat'),
                value: figure(grand - net),
                control: taxSelect ? (
                  <span
                    data-doc-field='taxesAndCharges'
                    className='w-auto min-w-32 max-w-48'
                  >
                    {lineField('itemTaxTemplate') ? (
                      // Sets every line's "Thuế" at once; it is not a second tax (#191).
                      <QuickTax
                        docType={ORDER_KEY}
                        field={lineField('itemTaxTemplate')!}
                        id={fieldId(idPrefix, 'taxesAndCharges')}
                        head={values}
                        refs={refs}
                        invalid={Boolean(problems.taxesAndCharges)}
                        items={items}
                        details={figures?.itemWiseTaxDetails ?? []}
                        onItems={(next) =>
                          onChange?.({
                            ...draft,
                            lines: { ...draft.lines, items: next },
                          })
                        }
                        onClear={(next) =>
                          onChange?.({
                            ...draft,
                            values: { ...draft.values, taxesAndCharges: '' },
                            lines: { ...draft.lines, items: next, taxes: [] },
                          })
                        }
                      />
                    ) : null}
                  </span>
                ) : undefined,
              },
            ]}
            total={{
              key: 'total',
              label: t('purchasingScreens.order.total'),
              value: money(grand),
            }}
          />
        ) : null}
      </ShortForm>
    );
  }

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
      after={
        <>
          {payment}
          {other}
        </>
      }
      bar={barNode}
    />
  );
}

const NO_ROWS: readonly LineDraft[] = [];

export function SupplierLink({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): ReactElement {
  return (
    <Link
      to={`/purchasing/suppliers/${encodeURIComponent(id)}`}
      // Under a finger the link is 44px tall; the negative margin keeps the line where it was.
      className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
    >
      {name}
    </Link>
  );
}
