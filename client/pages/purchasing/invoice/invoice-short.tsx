/**
 * The purchase invoice of a project of short forms (`fullEntry` off; mb-moi-hoa-don-mua), in the shared frame of
 * `#components/short-form`. `accounting/invoices/form.tsx` keeps the state, the figures and the checks and draws this
 * instead of its own frame; the sales invoice and the full form are untouched.
 */
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useFeatureOff } from '#lib/features';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  DocBar,
  DocLines,
  focusDocField,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type useOpenRowControl,
} from '#components/document-form';
import { Off, Sub } from '#components/document-form/short-cells';
import { selectAll } from '#components/document-form/short-select-all';
import type { CatalogRefs } from '#components/document-list';
import { BarcodeTag } from '#components/barcode-tag';
import { ScanInput } from '#components/scan-input';
import { DatePicker } from '#components/date-picker';
import {
  SHORT_WIDTH,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortMore,
  ShortNotices,
  ShortParty,
  ShortSwitch,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  partyLine,
  usePartyRecord,
} from '#components/short-form';
import { shortTaxName, lineRateText } from '#components/short-form/tax-names';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { useServiceItems } from '#hooks/use-services-only';
import { useListData } from '#hooks/use-list-data';

import { amountOf } from '../../accounting/invoices/calc.js';
import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { itemDiffShown } from '../../accounting/invoices/row-rules.js';
import {
  shownValue,
  type InvoiceTotalsView,
} from '../../accounting/invoices/totals.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import { useSerialTracked } from '../../stock/use-serial-tracked.js';
import { RECEIPT_PATH } from '../config.js';
import {
  goodsCell,
  INVOICE_KEY,
  INVOICE_PATH,
  type InvoiceGoods,
} from './goods-model.js';
import { useBuyingPrices } from '../use-buying-prices.js';
import { lineTaxes } from './invoice-short-model.js';
import { ShortTax } from './invoice-short-tax.js';
import { usePayNow } from './pay-now.js';
import { sourceName } from './pay-sources.js';

type Engine = {
  readonly latest: () => CatalogDraft;
  readonly change: (draft: CatalogDraft) => void;
};

/** The cells of a line that have a column of their own below; anything else a line can hold follows the warehouse. */
const ORDER_PATH = '/purchasing/purchase-orders';
const LINK = 'font-medium text-primary underline-offset-4 hover:underline';
const COLUMN_FIELDS = new Set([
  'description',
  'itemTaxTemplate',
  'warehouse',
  'assetLocation',
  'batchNo',
  'serialNo',
  'manufacturingDate',
  'expiryDate',
  'discountPercentage',
  'discountAmount',
  'conversionFactor',
]);

function ReceiptNumber({ id }: { readonly id: string }): ReactElement {
  const read = useListData<{ data: { number?: string } }>(
    `documents/purchaseReceipt/records/${encodeURIComponent(id)}`,
  );
  return (
    <Link
      to={`${RECEIPT_PATH}/${encodeURIComponent(id)}`}
      className='font-medium text-primary underline-offset-4 hover:underline'
    >
      {read.data?.data.number ?? '…'}
    </Link>
  );
}

/** Another invoice of the supplier that carries this number: a warning under the box, never a refusal. */
function useBillTaken(
  supplier: string,
  billNo: string,
  except: string | undefined,
): { readonly id?: string; readonly number?: string } | undefined {
  const [typed, setTyped] = useState(billNo.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setTyped(billNo.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [billNo]);
  const query = new URLSearchParams({
    supplier,
    billNo: typed,
    ...(except ? { except } : {}),
  });
  const read = useListData<{
    data: { duplicate: { id?: string; number?: string } | null };
  }>(`purchasing/invoices/billCheck?${query.toString()}`, {
    active: Boolean(supplier && typed),
    scopes: [`documents/${INVOICE_KEY}`],
  });
  // Nothing while the box holds something newer than what was asked.
  if (!supplier || !typed || typed !== billNo.trim()) return undefined;
  return read.data?.data.duplicate ?? undefined;
}

export interface InvoiceShortProps {
  /** The document is being written: prices are asked for. */
  readonly editable: boolean;
  readonly kit: FieldKit;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly recordId?: string;
  readonly problems: Readonly<Record<string, string>>;
  readonly engine: Engine;
  readonly draft: CatalogDraft;
  readonly summary: readonly string[];
  readonly precision: number;
  /** The strip of errors and refusals above the head. */
  readonly strip: ReactNode;
  /** The questions of a saved invoice (dearer than ordered, not arrived, cash). */
  readonly notices: ReactNode;
  readonly quality: ReactNode;
  /** The inspection of one line, while the switch of quality is on. */
  readonly qualityCell?: (index: number) => ReactNode;
  readonly goods: InvoiceGoods | undefined;
  /** The supplier's tax id and address. */
  readonly partyHint?: string;
  /** "Loại", only while a buying list can be chosen: the control alone. */
  readonly kindControl: ReactNode;
  /** Where the supplier's name leads, for an invoice made from documents. */
  readonly supplierPath?: string;
  /** The head names what the invoice was made from instead of asking the supplier. */
  readonly fromSources: boolean;
  /** The invoice comes from an order or a receipt: no goods are taken into stock here. */
  readonly sourced: boolean;
  /** What a frozen period does to the posting day. */
  readonly postingNote?: ReactNode;
  readonly openRow: ReturnType<typeof useOpenRowControl>;
  readonly errors: readonly DocError[];
  readonly rowErrors: Readonly<Record<string, string>>;
  readonly rowDep: (row: unknown, index: number) => string;
  readonly cellDeps: readonly unknown[];
  readonly itemHolds: (row: LineDraft, name: string) => boolean;
  readonly itemDetails: (row: LineDraft, index: number) => readonly DocDetail[];
  readonly addItem: (source?: LineDraft) => void;
  /** "Lấy từ phiếu nhận". */
  readonly takeSources: ReactNode;
  readonly fromAddress: ReactNode;
  readonly totals: InvoiceTotalsView;
  readonly money: (value: number) => string;
  /** "Trừ tiền đã trả trước", nothing while the supplier has nothing paid ahead. */
  readonly advance: ReactNode;
  /** Beside that box's label: what there is to take from. */
  readonly advanceNote?: ReactNode;
  /** What the supplier holds paid ahead; '' where nothing can be taken. */
  readonly advancePath: string;
  /** A new invoice that takes by itself what was paid ahead: the rows are filled only on saving. */
  readonly advanceAuto: boolean;
  readonly foreignCode?: string;
  readonly baseTotal: number;
  /** Under the exchange rate: what it converts, its day; and why it is missing. */
  readonly rateNote?: string;
  readonly rateError?: string;
  readonly discountTyped: boolean;
  /** What a project with its books on still asks of this invoice. */
  readonly books: ReactNode;
  readonly save: {
    readonly primary: {
      readonly label: string;
      readonly onSelect: () => void;
      readonly shortcut?: string;
      readonly variant?: 'outline';
      readonly disabled?: boolean;
    };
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
  readonly showBar: boolean;
}

export function InvoiceShort(props: InvoiceShortProps): ReactElement {
  const {
    kit,
    refs,
    idPrefix,
    recordId,
    problems,
    engine,
    draft,
    goods,
    money,
    save,
    totals,
    foreignCode,
  } = props;
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const values = draft.values;
  const paysSuppliers = useMoneySide('pay');
  const items = draft.lines.items ?? [];
  const codes = items.map((row) => row.values.itemCode ?? '');
  const batchItems = useBatchTracked(codes);
  const serialItems = useSerialTracked(codes);
  const isService = useServiceItems(codes);
  // Services move no goods: the warehouse switch would do nothing for them, so it is not there. A machine counts.
  const hasGoods = items.some(
    (row) =>
      row.values.itemCode &&
      (row.values.isFixedAsset === 'true' || !isService(row.values.itemCode)),
  );
  const stocked = hasGoods && values.updateStock === 'true';
  // A machine takes a place instead of a warehouse (de-bai-noi-phan-he.md B): same column.
  const assetStockOff = useFeatureOff('assetStock');
  const hasMachine =
    !assetStockOff && items.some((row) => row.values.isFixedAsset === 'true');
  const showBatch =
    stocked &&
    (batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo)));
  const showSerial =
    stocked &&
    (serialItems.size > 0 || items.some((row) => Boolean(row.values.serialNo)));
  // The price of the line's item, asked of the server with the rule of the other buying forms.
  useBuyingPrices({
    active: props.editable,
    type: 'invoice',
    supplier: values.supplier ?? '',
    priceList: values.buyingPriceList ?? '',
    currency: values.currency ?? '',
    conversionRate: values.conversionRate ?? '',
    rows: items,
    patchRow: (key, change) => {
      const now = engine.latest();
      engine.change({
        ...now,
        lines: {
          ...now.lines,
          items: (now.lines.items ?? []).map((row) =>
            row.key === key ? { ...row, values: change(row.values) } : row,
          ),
        },
      });
    },
  });
  const taxOfLine = lineTaxes(items, draft.lines.itemWiseTaxDetails ?? []);
  const showLineTax = [...taxOfLine.values()].some((amount) => amount !== 0);
  useTrailingBlank(
    props.editable && !props.sourced,
    items.length ? (items[items.length - 1].values.itemCode ?? '') : undefined,
    items.length,
    () => props.addItem(),
  );
  // Only a discount somebody gave is shown (#302): a price typed below the list price also leaves a difference in
  // `discountAmount`, with no percentage, and that is not a discount.
  const discounted = items.some(
    (row) => amountOf(row.values.discountPercentage) > 0,
  );
  const converting = items.some(
    (row) =>
      row.values.uom &&
      row.values.stockUom &&
      row.values.uom !== row.values.stockUom,
  );
  const has = (name: string): boolean => Boolean(kit.lineField('items', name));
  const title = (name: string, fallback?: string): string => {
    const field = kit.lineField('items', name);
    return fallback ?? (field ? t(field.title) : name);
  };

  // What else a line may hold (a project with its books on, an asset): the same cells the full form keeps in a line's panel.
  const extras = new Map<string, DocDetail>();
  items.forEach((row, index) => {
    for (const detail of props.itemDetails(row, index))
      if (
        detail.kind !== 'info' &&
        !COLUMN_FIELDS.has(detail.key) &&
        !extras.has(detail.key)
      )
        extras.set(detail.key, detail);
  });

  const lines = goods?.lines ?? [];
  const short = lines.some(
    (line) => line.mode === 'matched' && Number(line.missingQty) > 0,
  );
  const goodsTitle = (key: string): string =>
    t(`purchasingScreens.invoice.columns.${key}`);
  const column = (
    key: string,
    header: string,
    width: string | undefined,
    more: Partial<DocLineColumn> = {},
  ): DocLineColumn => ({
    key,
    header,
    role: 'text',
    width,
    card: 'pair',
    keepFloor: true,
    ...more,
  });
  const figure = (
    key: string,
    header: string,
    width: string,
    more: Partial<DocLineColumn> = {},
  ): DocLineColumn => column(key, header, width, { role: 'amount', ...more });
  const columns: DocLineColumn[] = [
    column('item', t('accountingInvoice.doc.columns.item'), undefined, {
      role: 'name',
      card: 'full',
      defaultPinned: true,
    }),
    ...(props.quality
      ? [column('quality', t('stockQuality.voucher.column'), SHORT_WIDTH.own)]
      : []),
    ...(lines.some((line) => line.receipt) ||
    items.some((row) => row.values.purchaseReceipt)
      ? [column('receipt', goodsTitle('receipt'), SHORT_WIDTH.note)]
      : []),
    ...(lines.some((line) => line.orderRate != null)
      ? [figure('orderRate', goodsTitle('orderRate'), SHORT_WIDTH.lastRate)]
      : []),
    column(
      'qty',
      short ? goodsTitle('billed') : t('accountingInvoice.doc.columns.qty'),
      SHORT_WIDTH.qty,
      { role: 'rate', required: true },
    ),
    ...(short
      ? [
          figure('received', goodsTitle('received'), SHORT_WIDTH.taken),
          figure('missing', goodsTitle('missing'), SHORT_WIDTH.taken),
        ]
      : []),
    column('uom', t('invoiceShort.unit'), SHORT_WIDTH.uom),
    ...(converting && has('conversionFactor')
      ? [
          figure(
            'conversionFactor',
            title('conversionFactor'),
            SHORT_WIDTH.after,
          ),
        ]
      : []),
    column('rate', t('accountingInvoice.doc.columns.rate'), SHORT_WIDTH.rate, {
      role: 'rate',
    }),
    // A discount column only once a line carries one (they come with the order or the receipt): a hidden column would put
    // an arrow before every line to reach it.
    ...(discounted && has('discountPercentage')
      ? [
          column(
            'percent',
            t('accountingInvoice.doc.columns.percent'),
            SHORT_WIDTH.discount,
            { role: 'percent' },
          ),
        ]
      : []),
    ...(discounted && has('discountAmount')
      ? [
          column(
            'discountAmount',
            t('invoiceShort.discountPerUnit'),
            SHORT_WIDTH.rate,
            {
              role: 'amount',
            },
          ),
        ]
      : []),
    ...(has('itemTaxTemplate')
      ? [column('itemTaxTemplate', t('invoiceShort.tax'), SHORT_WIDTH.tax)]
      : []),
    figure(
      'amount',
      t('accountingInvoice.doc.columns.amount'),
      // With a discount on the invoice every line says "Sau CK …" under its amount, which needs the room.
      amountOf(values.discountAmount) ? '140px' : SHORT_WIDTH.amount,
    ),
    ...(showLineTax
      ? [
          {
            ...figure(
              'taxAmount',
              t('invoiceShort.lineTax'),
              SHORT_WIDTH.taxAmount,
            ),
            // Beside the lines' warehouse the table has no room for it; while every line follows the invoice's tax the
            // strip under the table says the whole tax.
            ...(((stocked && has('warehouse')) || hasMachine) &&
            !items.some((row) => row.values.itemTaxTemplate)
              ? { defaultHidden: true, quietWhenHidden: true }
              : {}),
          },
        ]
      : []),
    // "Kho riêng" stands before the lot columns, so a lot-tracked line never pushes it out of sight.
    ...((stocked && has('warehouse')) || hasMachine
      ? [
          column(
            'warehouse',
            t(
              hasMachine
                ? 'receiptShort.whereTo'
                : 'invoiceShort.lineWarehouse',
            ),
            SHORT_WIDTH.own,
          ),
        ]
      : []),
    ...(showBatch && has('batchNo')
      ? [column('batchNo', title('batchNo'), SHORT_WIDTH.lot)]
      : []),
    ...(showBatch && has('manufacturingDate')
      ? [
          column(
            'manufacturingDate',
            title('manufacturingDate'),
            SHORT_WIDTH.own,
          ),
        ]
      : []),
    ...(showBatch && has('expiryDate')
      ? [column('expiryDate', title('expiryDate'), SHORT_WIDTH.own)]
      : []),
    ...(showSerial && has('serialNo')
      ? [column('serialNo', title('serialNo'), SHORT_WIDTH.own)]
      : []),
    ...[...extras.values()].map((detail) =>
      column(`x-${detail.key}`, detail.label, SHORT_WIDTH.own),
    ),
  ];

  const picker = (
    name: string,
    row: LineDraft,
    index: number,
    value: string,
    placeholder: string,
  ): ReactNode => {
    const field = kit.lineField('items', name);
    if (!field) return null;
    return (
      <DocControl
        docType={INVOICE_KEY}
        field={field}
        line='items'
        id={fieldId(idPrefix, `items-${index}-${name}`)}
        label={title(name)}
        value={value}
        onChange={(next) => kit.setCell('items', row.key, name, next)}
        head={row.values}
        refs={refs}
        invalid={Boolean(problems[`lines.items.${index}.${name}`])}
        clearable
        clamp={2}
        {...(name === 'itemTaxTemplate' ? { nameAs: shortTaxName } : {})}
        placeholder={placeholder}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    );
  };
  const amount = (value: string | undefined): ReactNode =>
    value ? money(amountOf(value)) : '';

  const renderCell = (
    row: LineDraft,
    { key }: DocLineColumn,
    index: number,
  ): ReactNode => {
    if (key === 'receipt') {
      const found = goodsCell(goods, key, row.key, language, t);
      return (
        found ??
        (row.values.purchaseReceipt ? (
          <ReceiptNumber id={row.values.purchaseReceipt} />
        ) : null)
      );
    }
    const chain = goodsCell(goods, key, row.key, language, t);
    if (chain !== undefined) return chain;
    switch (key) {
      case 'item':
        return (
          <ShortItem
            itemCode={row.values.itemCode ?? ''}
            title={row.values.itemName}
            description={row.values.description ?? ''}
            descriptionLabel={`${title('description')} ${index + 1}`}
            onDescription={
              has('description')
                ? (next) => kit.setCell('items', row.key, 'description', next)
                : undefined
            }
          >
            {kit.cell('items', row, 'itemCode', index)}
            <BarcodeTag code={row.values.barcode} />
          </ShortItem>
        );
      case 'quality':
        return props.qualityCell?.(index);
      case 'qty':
        return (
          <span className='block w-full min-w-0' onFocus={selectAll}>
            {kit.cell('items', row, 'qty', index)}
          </span>
        );
      case 'uom':
        // The empty line stays blank but for the item and the figures to type.
        return row.values.itemCode
          ? kit.cell('items', row, 'uom', index, { clamp: 2 })
          : null;
      case 'rate': {
        if (!row.values.itemCode && !amountOf(row.values.rate)) return null;
        return (
          <span className='block w-full min-w-0' onFocus={selectAll}>
            {kit.cell('items', row, 'rate', index)}
            {itemDiffShown('priceListRate', row.values) ? (
              <Sub>
                {t('invoiceShort.listPrice', {
                  amount: amount(row.values.priceListRate),
                })}
              </Sub>
            ) : null}
          </span>
        );
      }
      case 'percent':
        return kit.cell('items', row, 'discountPercentage', index);
      case 'discountAmount':
        // Read from the percentage beside it, never typed here.
        return amountOf(row.values.discountPercentage) > 0 ? (
          <span className='block text-right tabular-nums'>
            {formatAmount(row.values.discountAmount ?? '', i18n.language)}
          </span>
        ) : null;
      case 'conversionFactor':
        return row.values.uom && row.values.uom !== row.values.stockUom ? (
          <span className='block w-full min-w-0'>
            {kit.cell('items', row, 'conversionFactor', index)}
            {row.values.stockQty ? (
              <Sub>
                {t('invoiceShort.inStock', {
                  qty: amount(row.values.stockQty),
                  unit: refs?.uom?.[row.values.stockUom ?? '']?.name ?? '',
                })}
              </Sub>
            ) : null}
          </span>
        ) : (
          <Off />
        );
      case 'itemTaxTemplate':
        if (!row.values.itemCode) return null;
        return picker(
          'itemTaxTemplate',
          row,
          index,
          row.values.itemTaxTemplate ?? '',
          lineRateText(
            items,
            (draft.lines.itemWiseTaxDetails ?? []).map((detail) => ({
              itemRow: detail.values.itemRow,
              rate: detail.values.rate,
            })),
            row.key,
          ) || t('shortForms.frame.taxPick'),
        );
      case 'amount':
        if (!row.values.itemCode) return null;
        return (
          <span className='block text-right font-semibold tabular-nums'>
            {amount(row.values.amount)}
            {itemDiffShown('netAmount', row.values) ? (
              <Sub>
                {t('invoiceShort.netAmount', {
                  amount: amount(row.values.netAmount),
                })}
              </Sub>
            ) : null}
          </span>
        );
      case 'taxAmount':
        if (!row.values.itemCode) return null;
        return (
          <span
            data-slot='line-tax'
            className='tabular-nums text-muted-foreground'
          >
            {taxOfLine.has(row.key) ? money(taxOfLine.get(row.key) ?? 0) : ''}
          </span>
        );
      case 'batchNo':
      case 'serialNo': {
        const known = key === 'batchNo' ? batchItems : serialItems;
        return known.has(row.values.itemCode ?? '') &&
          props.itemHolds(row, key) ? (
          kit.cell('items', row, key, index)
        ) : (
          <Off>{row.values[key]}</Off>
        );
      }
      case 'manufacturingDate':
      case 'expiryDate':
        return batchItems.has(row.values.itemCode ?? '') &&
          props.itemHolds(row, key) ? (
          <DatePicker
            id={fieldId(idPrefix, `items-${index}-${key}`)}
            label={title(key)}
            value={row.values[key] ?? ''}
            onChange={(next) => kit.setCell('items', row.key, key, next)}
            typable
            className='w-full min-w-0'
          />
        ) : (
          <Off>{row.values[key]}</Off>
        );
      case 'warehouse': {
        if (!row.values.itemCode) return null;
        if (hasMachine && row.values.isFixedAsset === 'true')
          return picker(
            'assetLocation',
            row,
            index,
            row.values.assetLocation ?? '',
            t('receiptShort.cards.location'),
          );
        if (!stocked) return null;
        const own = row.values.warehouse ?? '';
        // A line in the common warehouse reads as following it: the server writes that warehouse into an empty line.
        return picker(
          'warehouse',
          row,
          index,
          own === values.setWarehouse ? '' : own,
          t('invoiceShort.followHead'),
        );
      }
      default: {
        const name = key.slice(2);
        return props.itemHolds(row, name) ? (
          kit.cell('items', row, name, index)
        ) : (
          <Off />
        );
      }
    }
  };

  // ---- The left column ----------------------------------------------------------------------------------------------
  const taken = useBillTaken(
    values.supplier ?? '',
    values.billNo ?? '',
    recordId,
  );
  const billHint = taken ? (
    <span
      data-slot='bill-taken'
      className='block pb-1.5 text-12 font-normal text-tone-amber-foreground'
      role='status'
    >
      {taken.id ? (
        <>
          {t('invoiceShort.billTaken')}{' '}
          <Link
            to={`${INVOICE_PATH}/${encodeURIComponent(taken.id)}`}
            className='font-medium underline underline-offset-4'
          >
            {taken.number}
          </Link>
        </>
      ) : (
        t('invoiceShort.billTakenHidden')
      )}
    </span>
  ) : null;

  const pay = usePayNow(kit, engine.latest, engine.change);
  const party = usePartyRecord('supplier', values.supplier ?? '');
  const usable = (name: string): boolean =>
    Boolean(kit.field(name)) && kit.shown(name);
  const fieldTitle = (name: string): string => {
    const field = kit.field(name);
    return field ? t(field.title) : name;
  };
  const fact = (
    name: string,
    label: string = fieldTitle(name),
    more: {
      readonly required?: boolean;
      readonly secondary?: boolean;
      readonly children?: ReactNode;
    } = {},
  ): ReactNode =>
    usable(name) ? (
      <ShortFact
        key={name}
        name={name}
        label={label}
        htmlFor={fieldId(idPrefix, name)}
        required={more.required}
        secondary={more.secondary}
        error={problems[name]}
      >
        {kit.headControl(name, fieldId(idPrefix, name), label)}
        {more.children}
      </ShortFact>
    ) : null;
  const sources = (key: 'order' | 'receipt'): [string, string][] => [
    ...new Map(
      (goods?.lines ?? []).flatMap((line) =>
        line[key] ? [[line[key].id, line[key].number] as const] : [],
      ),
    ),
  ];
  const sourceLinks = (key: 'order' | 'receipt', path: string): ReactNode => {
    const found = sources(key);
    return found.length ? (
      <ShortLink label={t(`purchasingScreens.invoice.facts.${key}`)}>
        <span className='flex flex-wrap justify-end gap-x-2'>
          {found.map(([id, number]) => (
            <Link
              key={id}
              to={`${path}/${encodeURIComponent(id)}`}
              className={LINK}
            >
              {number}
            </Link>
          ))}
        </span>
      </ShortLink>
    ) : null;
  };
  const supplierName = values.supplierName || party?.name || '';
  const noteLabel = t('invoiceShort.note');
  const modeField = kit.field('modeOfPayment');

  const left = (
    <div data-slot='invoice-short-head' className='contents'>
      <ShortParty
        field='supplier'
        label={t('purchasingScreens.supplier')}
        required={!props.fromSources}
        id={values.supplier}
        name={supplierName}
        control={
          props.fromSources ? (
            props.supplierPath ? (
              <Link to={props.supplierPath} className={LINK}>
                {supplierName}
              </Link>
            ) : undefined
          ) : (
            kit.headControl('supplier')
          )
        }
        sub={
          props.partyHint ||
          partyLine(party, (taxId) => t('shortForms.frame.taxLine', { taxId }))
        }
        error={problems.supplier}
      >
        {props.fromSources ? (
          <>
            {sourceLinks('order', ORDER_PATH)}
            {sourceLinks('receipt', RECEIPT_PATH)}
          </>
        ) : undefined}
      </ShortParty>
      <ShortFacts>
        {props.kindControl ? (
          <ShortFact
            name='isReturn'
            label={t('accountingInvoice.doc.kinds.label')}
            htmlFor={`${idPrefix}-kind`}
          >
            {props.kindControl}
          </ShortFact>
        ) : null}
        <ShortFact
          name='postingDate'
          label={t('purchasingScreens.invoice.side.billDate')}
          required
          htmlFor={`${idPrefix}-postingDate`}
          error={problems.postingDate}
        >
          {/* The paper is mostly older than today: its day is typed straight away, with no padlock to open first. */}
          <DatePicker
            id={`${idPrefix}-postingDate`}
            label={t('purchasingScreens.invoice.side.billDate')}
            value={values.postingDate ?? ''}
            onChange={(next) => {
              const now = engine.latest();
              engine.change({
                ...now,
                values: {
                  ...now.values,
                  postingDate: next,
                  setPostingTime: 'true',
                },
              });
            }}
            clearable={false}
            className='w-full min-w-0'
          />
        </ShortFact>
        {/* A part may still be owed after paying at once: the due day stays (mb-moi-hoa-don-mua). */}
        {props.sourced
          ? null
          : fact('dueDate', t('purchasingScreens.invoice.side.dueDate'))}
        {usable('billNo') ? (
          <ShortFact
            name='billNo'
            label={t('purchasingScreens.invoice.side.billNo')}
            htmlFor={fieldId(idPrefix, 'billNo')}
            error={problems.billNo}
          >
            <Input
              id={fieldId(idPrefix, 'billNo')}
              maxLength={140}
              autoComplete='off'
              value={values.billNo ?? ''}
              placeholder={t('shortForms.invoice.billNoHint')}
              aria-invalid={Boolean(problems.billNo) || undefined}
              onChange={(event) => kit.set('billNo', event.target.value)}
            />
            {billHint}
          </ShortFact>
        ) : null}
        {usable('remarks') ? (
          <ShortFact
            name='remarks'
            label={noteLabel}
            htmlFor={`${idPrefix}-remarks`}
            error={problems.remarks}
          >
            <Input
              id={`${idPrefix}-remarks`}
              value={values.remarks ?? ''}
              placeholder={t('invoiceShort.noteHint')}
              onChange={(event) => kit.set('remarks', event.target.value)}
            />
          </ShortFact>
        ) : null}
        {pay.paying
          ? null
          : fact('paymentTermsTemplate', fieldTitle('paymentTermsTemplate'), {
              secondary: true,
            })}
        {fact('currency', fieldTitle('currency'), { secondary: true })}
        {props.foreignCode
          ? fact('conversionRate', fieldTitle('conversionRate'), {
              secondary: true,
              children: (
                <span
                  data-slot='rate-note'
                  className={
                    props.rateError
                      ? 'block pb-1.5 text-12 font-normal text-destructive'
                      : 'block pb-1.5 text-12 font-normal text-muted-foreground'
                  }
                >
                  {props.rateError ?? props.rateNote}
                </span>
              ),
            })
          : null}
        <ShortMore />
      </ShortFacts>
      {!props.sourced && hasGoods && usable('updateStock') ? (
        <div data-doc-field='updateStock' className='contents'>
          <ShortSwitch
            label={fieldTitle('updateStock')}
            checked={stocked}
            onCheckedChange={(on) =>
              kit.set('updateStock', on ? 'true' : 'false')
            }
          >
            {fact('setWarehouse', t('invoiceShort.headWarehouse'))}
          </ShortSwitch>
        </div>
      ) : null}
      {paysSuppliers && usable('isPaid') ? (
        <div data-doc-field='isPaid' className='contents'>
          <ShortSwitch
            label={t('purchasingScreens.invoice.pay.now')}
            checked={pay.paying}
            onCheckedChange={pay.toggle}
          >
            {kit.field('paymentSource') ? (
              <ShortFact
                name='paymentSource'
                label={t('purchasingScreens.invoice.pay.source')}
                htmlFor={`${idPrefix}-paymentSource`}
                error={problems.paymentSource}
              >
                <ChoiceField
                  search
                  id={`${idPrefix}-paymentSource`}
                  label={t('purchasingScreens.invoice.pay.source')}
                  value={values.paymentSource ?? ''}
                  options={pay.sources.map((source) => ({
                    value: source.id,
                    label: sourceName(
                      source,
                      t('purchasingScreens.invoice.pay.cash'),
                    ),
                  }))}
                  onChange={(next) => kit.set('paymentSource', next)}
                  compact
                  className='w-full min-w-0'
                />
              </ShortFact>
            ) : null}
            {values.paymentSource ? null : fact('cashBankAccount')}
            {usable('paidAmount') ? (
              <ShortFact
                name='paidAmount'
                label={t('shortForms.pay.amount')}
                htmlFor={`${idPrefix}-paidAmount`}
                error={problems.paidAmount}
              >
                <NumberCell
                  id={`${idPrefix}-paidAmount`}
                  label={t('shortForms.pay.amount')}
                  unit='money'
                  value={values.paidAmount ?? ''}
                  onChange={(next) => kit.set('paidAmount', next)}
                  placeholder={t('shortForms.invoice.paidWhole')}
                  invalid={Boolean(problems.paidAmount)}
                  className='text-left'
                />
              </ShortFact>
            ) : null}
            {modeField && usable('modeOfPayment') ? (
              <ShortFact
                name='modeOfPayment'
                label={t('invoiceShort.mode')}
                htmlFor={fieldId(idPrefix, 'modeOfPayment')}
                error={problems.modeOfPayment}
              >
                <DocControl
                  docType={INVOICE_KEY}
                  field={modeField}
                  id={fieldId(idPrefix, 'modeOfPayment')}
                  label={t('invoiceShort.mode')}
                  value={values.modeOfPayment ?? ''}
                  onChange={(next) => kit.set('modeOfPayment', next)}
                  head={values}
                  refs={refs}
                  invalid={Boolean(problems.modeOfPayment)}
                  clearable
                  placeholder={t('invoiceShort.modeHint')}
                  className='w-full min-w-0'
                />
              </ShortFact>
            ) : null}
            {values.clearanceDate ? fact('clearanceDate') : null}
          </ShortSwitch>
        </div>
      ) : null}
      {props.books}
    </div>
  );

  // ---- The totals ----------------------------------------------------------------------------------------------------
  const inCurrency = (text: string): string =>
    foreignCode ? `${text} ${foreignCode}` : text;
  const sign = (value: number): string =>
    foreignCode ? inCurrency(money(value)) : `${money(value)} đ`;
  const paidLine = totals.lines.find((line) => line.key === 'paid');
  const advanced = totals.lines.some((line) => line.key === 'advance');
  const others = totals.lines.filter(
    (line) =>
      !['total', 'netTotal', 'discount', 'taxes', 'advance', 'paid'].includes(
        line.key,
      ) && !line.key.startsWith('tax-'),
  );
  // What is taken off the debt, as on a sales invoice: the big figure is what is still owed.
  const available = useListData<{
    data: readonly { unallocatedAmount: number }[];
  }>(props.advancePath, { active: Boolean(props.advancePath) }).data?.data;
  const paidAhead = (available ?? []).reduce(
    (all, item) => all + item.unallocatedAmount,
    0,
  );
  const advanceRows = draft.lines.advances ?? [];
  const takenAhead = props.advanceAuto
    ? Math.min(totals.total, paidAhead)
    : advanceRows.reduce(
        (all, row) => all + amountOf(row.values.allocatedAmount),
        0,
      );
  const owes =
    advanced || advanceRows.length > 0 || paidAhead > 0 || Boolean(paidLine);
  // A debt paid down to nothing has no `outstanding` of its own: it is the total less what the lines above took off.
  const lessPaid = totals.lines
    .filter((line) => ['writeOff', 'paid'].includes(line.key))
    .reduce((sum, line) => sum + line.value, totals.total);
  const owed =
    takenAhead > 0
      ? Math.max(0, lessPaid - takenAhead)
      : (totals.outstanding ?? Math.max(0, lessPaid));
  const cashDiscount = kit.field('isCashOrNonTradeDiscount');
  const footer = (
    <ShortTotals
      slot='doc-totals'
      cells={[
        {
          key: 'goods',
          label: t('purchasingScreens.invoice.side.goods'),
          phone: owes,
          value: inCurrency(money(amountOf(values.total))),
        },
        Boolean(kit.field('discountAmount')) && {
          key: 'discount',
          // A percentage taken from the order leaves the box empty: the label says it, the placeholder what it takes off.
          label: amountOf(values.additionalDiscountPercentage)
            ? `${t(values.applyDiscountOn === 'netTotal' ? 'invoiceShort.discount' : 'shortForms.frame.docDiscountAfterTax')} ${amountOf(values.additionalDiscountPercentage).toLocaleString('vi-VN')}%`
            : t(
                values.applyDiscountOn === 'netTotal'
                  ? 'invoiceShort.discount'
                  : 'shortForms.frame.docDiscountAfterTax',
              ),
          control: (
            <span className='block w-32' data-doc-field='discountAmount'>
              <NumberCell
                id={`${idPrefix}-discountAmount`}
                label={t('invoiceShort.discount')}
                placeholder={
                  amountOf(values.additionalDiscountPercentage)
                    ? money(amountOf(values.total) - amountOf(values.netTotal))
                    : '0'
                }
                unit='money'
                value={values.discountAmount ?? ''}
                onChange={(next) => kit.set('discountAmount', next)}
                invalid={Boolean(problems.discountAmount)}
              />
            </span>
          ),
        },
        props.discountTyped &&
          Boolean(cashDiscount) && {
            key: 'cashDiscount',
            label: fieldTitle('isCashOrNonTradeDiscount'),
            control: (
              <Checkbox
                aria-label={fieldTitle('isCashOrNonTradeDiscount')}
                checked={values.isCashOrNonTradeDiscount === 'true'}
                onCheckedChange={(on) =>
                  kit.set('isCashOrNonTradeDiscount', on ? 'true' : 'false')
                }
              />
            ),
          },
      ]}
      middle={
        <>
          <span data-short-total-label>{t('doc.vat')}</span>
          <div data-short-total-value>
            <ShortTax
              compact
              kit={kit}
              refs={refs}
              idPrefix={idPrefix}
              draft={engine.latest}
              onChange={engine.change}
              precision={props.precision}
              money={money}
              invalid={Boolean(problems.taxesAndCharges)}
            />
          </div>
        </>
      }
      after={[
        ...others.map((line) => ({
          key: line.key,
          label: line.text
            ? line.label
            : t(`accountingInvoice.totals.${line.label}`),
          value: inCurrency(money(shownValue(line))),
        })),
        Boolean(foreignCode && props.baseTotal) && {
          key: 'baseTotal',
          label: t('accounting.invoiceFx.baseTotal'),
          value: `${money(props.baseTotal)} ${t('purchasingScreens.currency')}`,
        },
        owes && {
          key: 'total',
          label: t('purchasingScreens.invoice.side.total'),
          value: inCurrency(money(totals.total)),
          phone: true,
        },
        // "Trừ tiền đã trả trước": the cell is gone while there is nothing paid ahead (short-form.css).
        {
          key: 'advance',
          phone: true,
          label: (
            <>
              {t('purchasingScreens.invoice.side.advance')}
              {props.advanceNote}
            </>
          ),
          control: (
            <div data-slot='foot-advance' className='w-36 empty:hidden'>
              {props.advance}
            </div>
          ),
        },
        Boolean(paidLine) && {
          key: 'paid',
          label: t('accountingInvoice.totals.paid'),
          value: inCurrency(money(paidLine ? shownValue(paidLine) : 0)),
        },
      ]}
      total={
        owes
          ? {
              key: 'outstanding',
              label: t('purchasingScreens.invoice.side.owed'),
              value: sign(owed),
            }
          : {
              key: 'total',
              label: t('purchasingScreens.invoice.side.total'),
              value: sign(totals.total),
            }
      }
    />
  );

  const filled = items.filter((row) => row.values.itemCode).length;
  return (
    <ShortForm
      className='short-buy-invoice'
      strip={props.strip}
      left={left}
      bar={
        props.showBar ? (
          <DocBar
            edited={save.edited}
            errors={props.errors.length}
            onNextError={() => {
              const first = props.errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={save.onDiscard}
            shortcuts={!save.pageSaves}
            discardOnPhone
            sendInline
            send={save.send}
            primary={save.primary}
            busy={save.busy}
          />
        ) : undefined
      }
    >
      <ShortToolbar
        title={t('shortForms.frame.orderItems')}
        count={t('shortForms.frame.items', { count: filled })}
      >
        <div>
          <ScanInput
            rows={items}
            onRows={(next) =>
              engine.change({
                ...draft,
                lines: { ...draft.lines, items: next },
              })
            }
            fields={{
              item: 'itemCode',
              qty: 'qty',
              uom: 'uom',
              stockUom: 'stockUom',
              conversionFactor: 'conversionFactor',
              barcode: 'barcode',
              scanned: 'hasItemScanned',
            }}
          />
        </div>
        {props.takeSources}
      </ShortToolbar>
      <ShortNotices
        items={[
          props.postingNote
            ? { key: 'posting', tone: 'warn', title: props.postingNote }
            : null,
        ]}
      />
      {props.notices}
      {props.quality}
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          shortCardColumns={['qty', 'rate', 'amount']}
          tableId='purchaseInvoice.short'
          rows={items.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          addLabel={t('accountingInvoice.doc.items.add')}
          addHint={t('invoiceShort.addHint')}
          openControl={props.openRow}
          rowLabel={(_row, index) =>
            t('accountingInvoice.doc.items.row', { row: index + 1 })
          }
          rowTitle={(row) => row.values.itemName || row.values.itemCode || ''}
          rowErrors={props.rowErrors}
          onAdd={() => props.addItem()}
          onDuplicate={(row) => props.addItem(row)}
          onRemove={(row) =>
            engine.change({
              ...draft,
              lines: {
                ...draft.lines,
                items: items.filter((item) => item.key !== row.key),
              },
            })
          }
          enterFlow={
            props.sourced
              ? undefined
              : {
                  item: 'item',
                  stops: ['qty', 'rate'],
                  picked: (row) => row.values.itemCode ?? '',
                }
          }
          renderCell={renderCell}
          cellDeps={[
            ...props.cellDeps,
            batchItems,
            serialItems,
            values.setWarehouse,
            values.updateStock,
            showLineTax,
            [...taxOfLine].join(';'),
            problems,
          ]}
          rowDep={props.rowDep}
        />
      </ShortTable>
      {props.fromAddress}
      {footer}
    </ShortForm>
  );
}
