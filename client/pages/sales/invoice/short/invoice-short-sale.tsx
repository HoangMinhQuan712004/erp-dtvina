/**
 * The sales invoice of a project of short forms (`fullEntry` off; chủ dự án 2026-12-22, storage/ui-workflow/qt-bo-o/
 * mb-moi-hoa-don-ban), in the shared frame of `#components/short-form`: the customer, their credit limit, the facts and the
 * switches at the left, the lines and the money at the right. `accounting/invoices/form.tsx` keeps the state, the figures and
 * the checks and draws this instead of its own frame; the confirmed invoice, the return, the price reduction and the full
 * form are untouched.
 */
import { useMoneySide } from '../../../../hooks/use-money-side.js';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, X } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { lineRateText } from '#components/short-form/tax-names';
import { BarcodeTag } from '#components/barcode-tag';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocLines,
  focusDocField,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type useOpenRowControl,
} from '#components/document-form';
import { Off } from '#components/document-form/short-cells';
import { selectAll } from '#components/document-form/short-select-all';
import type { CatalogRefs } from '#components/document-list';
import { ScanInput, type ScanFields } from '#components/scan-input';
import {
  SHORT_WIDTH,
  ShortCredit,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortMore,
  ShortNotices,
  ShortParty,
  ShortStock,
  stockWords,
  ShortSwitch,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  partyLine,
  shortTaxName,
  usePartyRecord,
} from '#components/short-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useServiceItems } from '#hooks/use-services-only';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { amountOf } from '../../../accounting/invoices/calc.js';
import type { FieldKit } from '../../../accounting/invoices/doc-fields.js';
import { NumberCell } from '../../../accounting/invoices/number-cell.js';
import {
  shownValue,
  type InvoiceTotalsView,
} from '../../../accounting/invoices/totals.js';
import { DocControl } from '../../../accounting/payments/doc-control.js';
import { formatAmount } from '../../../catalogs/form-model.js';
import type { CatalogDraft, LineDraft } from '../../../catalogs/form-model.js';
import { ChoiceField } from '../../../catalogs/inputs.js';
import { fieldId } from '../../../catalogs/noun.js';
import { lineTaxes } from '../../../purchasing/invoice/invoice-short-model.js';
import { ShortTax } from '../../../purchasing/invoice/invoice-short-tax.js';
import {
  sourceName,
  type PaySource,
} from '../../../purchasing/invoice/pay-sources.js';
import { AdvanceRow } from '../../../purchasing/invoice/side-groups.js';
import { DELIVERY_PATH, ORDER_PATH } from '../../selling/config.js';
import {
  boxPrice,
  withDiscount,
  withPrice,
} from '../../selling/quotation-price.js';
import { unbilledOf, useCreditStatus } from '../../selling/credit-status.js';
import { useDeliveryContext } from '../../selling/use-delivery-context.js';
import { LotSelect } from '../../../stock/lot-select.js';
import { useBatchTracked } from '../../../stock/use-batch-tracked.js';
import { CHAIN_PATHS, useChainHead } from '../chain-head.js';
import { InvoiceNotices } from '../notices.js';
import { useCustomerSources } from '../source-lines.js';
import { daysText } from './days-text.js';
import {
  addsToDebt,
  fromSource,
  noteIdsOf,
  orderIdsOf,
  scanIntoSources,
  stockOfLines,
} from './model.js';
import { useSalePrices } from './use-prices.js';
import { useHeads } from './use-heads.js';

const TYPE = 'salesInvoice';
const RECEIPTS_PATH = '/sales/receipts';
const LINK = 'font-medium text-primary underline-offset-4 hover:underline';

type Engine = {
  readonly latest: () => CatalogDraft;
  readonly change: (draft: CatalogDraft) => void;
  readonly commit: (draft: CatalogDraft) => void;
};

/** The cells of a line that have a column of their own below. */
const COLUMN_FIELDS = new Set([
  'description',
  'itemTaxTemplate',
  'warehouse',
  'batchNo',
  'discountPercentage',
  'discountAmount',
  'conversionFactor',
]);

function NoteNumber({ id }: { readonly id: string }): ReactElement {
  return <>{useChainHead('deliveryNote', id).number || '…'}</>;
}

export interface InvoiceShortSaleProps {
  readonly kit: FieldKit;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly recordId?: string;
  readonly problems: Readonly<Record<string, string>>;
  readonly engine: Engine;
  readonly draft: CatalogDraft;
  readonly precision: number;
  /** The strip of errors and refusals above the head. */
  readonly strip: ReactNode;
  /** The customer's tax id and address. */
  readonly partyHint?: string;
  /** Whether "Xuất kho luôn" is offered (the warehouse is on, no note delivered the goods). */
  readonly takesStock: boolean;
  /** "Thu tiền luôn": no due day. */
  readonly paidAtOnce: boolean;
  /** How many places the company sells from. */
  readonly locations: number;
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
  /** "Lấy từ phiếu giao, đơn bán". */
  readonly takeSources: ReactNode;
  readonly fromAddress: ReactNode;
  readonly totals: InvoiceTotalsView;
  readonly money: (value: number) => string;
  readonly baseTotal: number;
  readonly foreignCode?: string;
  readonly rate: ReactNode;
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

export function InvoiceShortSale(props: InvoiceShortSaleProps): ReactElement {
  const {
    kit,
    refs,
    idPrefix,
    recordId,
    problems,
    engine,
    draft,
    money,
    save,
    totals,
    foreignCode,
    takesStock,
  } = props;
  const { t, i18n } = useTranslation();
  const values = draft.values;
  const items = draft.lines.items ?? [];
  const customer = values.customer ?? '';
  const common = values.setWarehouse ?? '';
  const noStock = useFeatureOff('stock');
  // With the short forms the level "Quản lý" of Bán hàng confirms, not a role: the words `…_manager`.
  const managed = useFeatureOff('fullEntry') ? { context: 'manager' } : {};
  const isService = useServiceItems(items.map((row) => row.values.itemCode));
  // Services move no goods: the warehouse switch would do nothing for them, so it is not there.
  const hasGoods = items.some(
    (row) => row.values.itemCode && !isService(row.values.itemCode),
  );
  const stocked = takesStock && hasGoods && values.updateStock === 'true';
  const has = (name: string): boolean => Boolean(kit.lineField('items', name));
  const title = (name: string): string => {
    const field = kit.lineField('items', name);
    return field ? t(field.title) : name;
  };
  const priced = has('rate');

  const notes = noteIdsOf(items);
  const orders = orderIdsOf(items);
  const sourced = items.some(fromSource);
  const codes = items.map((row) => row.values.itemCode ?? '');
  const batchItems = useBatchTracked(codes);
  const showBatch =
    stocked &&
    has('batchNo') &&
    (batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo)));

  const context = useDeliveryContext({
    rows: items,
    warehouse: common,
    active: stocked && !noStock,
  });
  const held = stockOfLines(items, common, context);
  const taxOfLine = lineTaxes(items, draft.lines.itemWiseTaxDetails ?? []);
  const showLineTax = [...taxOfLine.values()].some((amount) => amount !== 0);

  const typePrice = useSalePrices({
    rows: items,
    customer,
    priceList: values.sellingPriceList ?? '',
    currency: values.currency ?? '',
    active: priced,
    latest: engine.latest,
    change: engine.change,
  });
  const setRow = (
    key: string,
    change: (held: Readonly<Record<string, string>>) => Record<string, string>,
  ): void => {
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
  };

  const converting = items.some(
    (row) =>
      row.values.uom &&
      row.values.stockUom &&
      row.values.uom !== row.values.stockUom,
  );
  // Only a discount somebody gave is shown (#302): a price typed below the list price also leaves a difference in
  // `discountAmount`, with no percentage, and that is not a discount.
  const discounted = items.some(
    (row) => amountOf(row.values.discountPercentage) > 0,
  );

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
  const figure = (key: string, header: string, width: string): DocLineColumn =>
    column(key, header, width, { role: 'amount' });
  const columns: DocLineColumn[] = [
    column('item', t('accountingInvoice.doc.columns.item'), undefined, {
      role: 'name',
      card: 'full',
      defaultPinned: true,
    }),
    ...(notes.length > 1
      ? [
          column(
            'note',
            t('sales.screens.invoice.columns.deliveryNote'),
            SHORT_WIDTH.note,
          ),
        ]
      : []),
    column('qty', t('accountingInvoice.doc.columns.qty'), SHORT_WIDTH.qty, {
      role: 'rate',
      required: true,
    }),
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
    ...(priced
      ? [
          column(
            'rate',
            t('accountingInvoice.doc.columns.rate'),
            SHORT_WIDTH.rate,
            {
              role: 'rate',
            },
          ),
        ]
      : []),
    ...(has('discountPercentage')
      ? [
          column(
            'percent',
            t('shortForms.quotation.discount'),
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
    ...(priced
      ? [
          figure(
            'amount',
            t('accountingInvoice.doc.columns.amount'),
            SHORT_WIDTH.amount,
          ),
        ]
      : []),
    ...(showLineTax
      ? [
          // Kept for the column settings; the totals already say the tax (mock hoa-don-ban).
          {
            ...figure(
              'taxAmount',
              t('invoiceShort.lineTax'),
              SHORT_WIDTH.taxAmount,
            ),
            defaultHidden: true,
          },
        ]
      : []),
    ...(stocked && !noStock
      ? [
          {
            ...figure(
              'onHand',
              t('salesShort.stockAfter'),
              SHORT_WIDTH.stockAfter,
            ),
            align: 'start' as const,
          },
        ]
      : []),
    ...(showBatch
      ? [column('batchNo', t('saleInvoiceShort.lot'), SHORT_WIDTH.lot)]
      : []),
    ...(stocked && has('warehouse')
      ? [column('warehouse', t('invoiceShort.lineWarehouse'), SHORT_WIDTH.own)]
      : []),
    ...[...extras.values()].map((detail) =>
      column(`x-${detail.key}`, detail.label, SHORT_WIDTH.own),
    ),
  ];

  const amount = (value: string | undefined): ReactNode =>
    value ? money(amountOf(value)) : '';
  const numberText = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 }).format(
      value,
    );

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
        docType={TYPE}
        field={field}
        line='items'
        id={fieldId(idPrefix, `items-${index}-${name}`)}
        label={title(name)}
        value={value}
        onChange={(next) => kit.setCell('items', row.key, name, next)}
        head={row.values}
        refs={refs}
        {...(name === 'itemTaxTemplate' ? { nameAs: shortTaxName } : {})}
        invalid={Boolean(problems[`lines.items.${index}.${name}`])}
        clearable
        clamp={2}
        placeholder={placeholder}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    );
  };

  const renderCell = (
    row: LineDraft,
    { key }: DocLineColumn,
    index: number,
  ): ReactNode => {
    const invalid = (name: string): boolean =>
      Boolean(problems[`lines.items.${index}.${name}`]);
    // A line with no item yet is blank, not a row of zeros and defaults (mock hoa-don-ban).
    if (
      !row.values.itemCode &&
      ['amount', 'taxAmount', 'itemTaxTemplate', 'warehouse'].includes(key)
    )
      return null;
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
            {fromSource(row) ? (
              <span className='block min-w-0 font-medium break-words'>
                {row.values.itemName || row.values.itemCode}
              </span>
            ) : (
              kit.cell('items', row, 'itemCode', index)
            )}
            <BarcodeTag code={row.values.barcode} />
          </ShortItem>
        );
      case 'note':
        return row.values.deliveryNote ? (
          <Link
            to={`${CHAIN_PATHS.note}/${encodeURIComponent(row.values.deliveryNote)}`}
            className='text-primary underline-offset-4 hover:underline'
          >
            <NoteNumber id={row.values.deliveryNote} />
          </Link>
        ) : null;
      case 'onHand': {
        const stock = held.get(row.key);
        return stock ? (
          <ShortStock
            onHand={stock.onHand}
            qty={amountOf(row.values.qty)}
            short={stock.short}
          />
        ) : null;
      }
      case 'qty':
        return (
          <span className='block w-full min-w-0' onFocus={selectAll}>
            {kit.cell('items', row, 'qty', index)}
          </span>
        );
      case 'uom':
        // A line with nothing picked has no unit to choose yet (and the column is too narrow for the words that ask).
        return row.values.itemCode || row.values.itemName || row.values.uom ? (
          kit.cell('items', row, 'uom', index, { clamp: 2 })
        ) : (
          <Off />
        );
      case 'conversionFactor':
        return row.values.uom && row.values.uom !== row.values.stockUom ? (
          kit.cell('items', row, 'conversionFactor', index)
        ) : (
          <Off />
        );
      case 'rate':
        // "Đơn giá" is the price before "CK (%)", as on the quotation and the order.
        return (
          <span className='block w-full min-w-0' onFocus={selectAll}>
            <NumberCell
              id={fieldId(idPrefix, `items-${index}-rate`)}
              label={t('accountingInvoice.doc.columns.rate')}
              unit='money'
              value={row.values.itemCode ? boxPrice(row.values) : ''}
              onChange={(next) => {
                typePrice(row.key);
                setRow(row.key, (now) => withPrice(now, next));
              }}
              invalid={invalid('rate')}
              className='pointer-coarse:h-11'
            />
          </span>
        );
      case 'percent':
        return (
          <NumberCell
            id={fieldId(idPrefix, `items-${index}-discountPercentage`)}
            label={t('shortForms.quotation.discount')}
            unit='percent'
            value={
              amountOf(row.values.discountPercentage)
                ? (row.values.discountPercentage ?? '')
                : ''
            }
            onChange={(next) =>
              setRow(row.key, (now) => {
                const made = withDiscount(now, next);
                // Cleared: the price before it is the price again.
                return amountOf(next)
                  ? made
                  : { ...made, rate: made.priceListRate || made.rate };
              })
            }
            invalid={invalid('discountPercentage')}
            className='pointer-coarse:h-11'
          />
        );
      case 'discountAmount':
        // Read from the percentage beside it, never typed here.
        return amountOf(row.values.discountPercentage) > 0 ? (
          <span className='block text-right tabular-nums'>
            {formatAmount(row.values.discountAmount ?? '', i18n.language)}
          </span>
        ) : null;
      case 'itemTaxTemplate':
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
        return (
          <span className='block text-right font-semibold tabular-nums'>
            {amount(row.values.amount)}
          </span>
        );
      case 'taxAmount':
        return (
          <span
            data-slot='line-tax'
            className='tabular-nums text-muted-foreground'
          >
            {taxOfLine.has(row.key) ? money(taxOfLine.get(row.key) ?? 0) : ''}
          </span>
        );
      case 'batchNo':
        return batchItems.has(row.values.itemCode ?? '') ? (
          <LotSelect
            id={fieldId(idPrefix, `items-${index}-batchNo`)}
            label={title('batchNo')}
            itemCode={row.values.itemCode ?? ''}
            warehouse={row.values.warehouse || common}
            value={row.values.batchNo ?? ''}
            onChange={(next) => kit.setCell('items', row.key, 'batchNo', next)}
            invalid={invalid('batchNo')}
          />
        ) : (
          <Off>{row.values.batchNo}</Off>
        );
      case 'warehouse': {
        // A line in the common warehouse reads as following it: the server writes that warehouse into an empty line.
        const own =
          (row.values.warehouse ?? '') === common
            ? ''
            : (row.values.warehouse ?? '');
        return (
          <span className='flex w-full min-w-0 items-center gap-1'>
            <span className='min-w-0 flex-1'>
              {picker(
                'warehouse',
                row,
                index,
                own,
                t('invoiceShort.followHead'),
              )}
            </span>
            {own ? (
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                className='shrink-0 pointer-coarse:size-11'
                aria-label={t('invoiceShort.followHead')}
                title={t('invoiceShort.followHead')}
                onClick={() => kit.setCell('items', row.key, 'warehouse', '')}
              >
                <X aria-hidden />
              </Button>
            ) : null}
          </span>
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

  // ---- Scanning. On an invoice made from orders and notes a code goes to the row that has it, never past what is left.
  const sources = useCustomerSources(
    `customer=${encodeURIComponent(customer)}`,
    Boolean(customer) && sourced,
  );
  const remaining = useMemo(
    () =>
      new Map(
        sources
          ? [...sources.notes, ...sources.orders].flatMap((one) =>
              one.lines.map((line) => [line.id, line.qty] as const),
            )
          : [],
      ),
    [sources],
  );
  const scanFields: ScanFields = {
    item: 'itemCode',
    qty: 'qty',
    uom: 'uom',
    stockUom: 'stockUom',
    conversionFactor: 'conversionFactor',
    barcode: 'barcode',
    scanned: 'hasItemScanned',
    ...(stocked ? { batch: 'batchNo' } : {}),
  };

  // ---- The left column ----------------------------------------------------------------------------------------------
  const sourceMade = notes.length > 0 || orders.length > 0;
  const orderHeads = useHeads('salesOrder', orders);
  const noteHeads = useHeads('deliveryNote', notes);
  const delivered = daysText(
    noteHeads.map((head) => head.date),
    (first, last) => t('saleInvoiceShort.and', { first, last }),
  );
  const party = usePartyRecord('customer', customer);
  const customerName = values.customerName || party?.name || '';
  const sourceLink = (
    label: string,
    path: string,
    ids: readonly string[],
    heads: typeof orderHeads,
    words: string,
  ): ReactNode =>
    ids.length ? (
      <ShortLink label={label}>
        {ids.length === 1 ? (
          <Link to={`${path}/${encodeURIComponent(ids[0])}`} className={LINK}>
            {heads[0]?.number || '…'}
          </Link>
        ) : (
          [
            t(`saleInvoiceShort.${words}`, { count: ids.length }),
            words === 'notes' ? delivered : '',
          ]
            .filter(Boolean)
            .join(', ')
        )}
      </ShortLink>
    ) : null;

  const rows = draft.lines.advances ?? [];
  const orderQuery = orders.join(',');
  const advancePath =
    customer && priced && !props.paidAtOnce
      ? `sales/customerAdvances?${new URLSearchParams({
          customer,
          ...(orderQuery ? { orders: orderQuery } : {}),
        }).toString()}`
      : '';
  const available = useListData<{
    data: readonly { unallocatedAmount: number }[];
  }>(advancePath, { active: Boolean(advancePath) }).data?.data;
  const paidAhead = (available ?? []).reduce(
    (all, item) => all + item.unallocatedAmount,
    0,
  );
  const automatic = values.allocateAdvancesAutomatically === 'true';
  const takenByRows = rows.reduce(
    (all, row) => all + amountOf(row.values.allocatedAmount),
    0,
  );
  const taken = automatic ? Math.min(totals.total, paidAhead) : takenByRows;
  const showAdvance = rows.length > 0 || paidAhead > 0;
  const paidLine = totals.lines.find((line) => line.key === 'paid');
  const others = totals.lines.filter(
    (line) =>
      !['total', 'netTotal', 'discount', 'taxes', 'advance', 'paid'].includes(
        line.key,
      ) && !line.key.startsWith('tax-'),
  );
  const owed = Math.max(
    0,
    totals.total - taken - (paidLine ? Math.abs(paidLine.value) : 0),
  );
  const split = showAdvance || Boolean(paidLine);

  const status = useCreditStatus(customer, undefined, priced);
  const debtTotal =
    amountOf(values.baseRoundedTotal) ||
    amountOf(values.baseGrandTotal) ||
    totals.total;
  const debt = addsToDebt(items, debtTotal, Boolean(status?.bypass));
  const adds = debt.applies && !props.paidAtOnce ? debt.adds : 0;
  const limit = Number(status?.limit ?? 0);
  const owes = Number(status?.outstanding ?? 0);
  const over = Boolean(status) && debt.applies && owes + adds > limit;
  const blocked = over && !status?.controller;

  // ---- "Thu tiền luôn" (ERPNext `is_pos`): the account follows from the source on the server.
  const paying = values.isPos === 'true' && values.isReturn !== 'true';
  const collects = useMoneySide('collect');
  const canPay =
    collects && Boolean(kit.field('isPos')) && values.isReturn !== 'true';
  const paySources =
    useListData<{ data: readonly PaySource[] }>('sales/invoicePaymentSources', {
      active: canPay && paying,
      remember: true,
    }).data?.data ?? [];
  const togglePay = (): void => {
    const now = engine.latest();
    const on = now.values.isPos !== 'true';
    engine.change({
      ...now,
      values: {
        ...now.values,
        isPos: on ? 'true' : 'false',
        paymentSource: on ? now.values.paymentSource || 'cash' : '',
        paidAmount: '',
      },
    });
  };

  const fieldTitle = (name: string): string => {
    const field = kit.field(name);
    return field ? t(field.title) : name;
  };
  const usable = (name: string): boolean =>
    Boolean(kit.field(name)) && kit.shown(name);
  const fact = (
    name: string,
    label: string = fieldTitle(name),
    secondary = false,
  ): ReactNode =>
    usable(name) ? (
      <ShortFact
        key={name}
        name={name}
        label={label}
        htmlFor={fieldId(idPrefix, name)}
        secondary={secondary}
        error={problems[name]}
      >
        {kit.headControl(name, fieldId(idPrefix, name), label)}
      </ShortFact>
    ) : null;
  const dayLabel = t('sales.screens.invoice.head.invoiceDate');

  const left = (
    <div data-slot='invoice-short-head' className='contents'>
      <ShortParty
        field='customer'
        label={t('sales.screens.invoice.chain.customer')}
        required={!sourceMade}
        id={customer}
        name={customerName}
        control={
          sourceMade ? (
            <Link
              to={`/sales/customers/${encodeURIComponent(customer)}`}
              className={LINK}
            >
              {customerName}
            </Link>
          ) : (
            kit.headControl('customer')
          )
        }
        sub={
          partyLine(party, (taxId) =>
            t('shortForms.frame.taxLine', { taxId }),
          ) || props.partyHint
        }
        error={problems.customer}
      >
        {sourceMade || (status && limit > 0) ? (
          <>
            {sourceLink(
              t('sales.screens.invoice.chain.order'),
              ORDER_PATH,
              orders,
              orderHeads,
              'orders',
            )}
            {sourceLink(
              t('sales.screens.invoice.chain.note'),
              DELIVERY_PATH,
              notes,
              noteHeads,
              'notes',
            )}
            {notes.length === 1 && delivered ? (
              <ShortLink label={t('sales.screens.invoice.chain.deliveredOn')}>
                {delivered}
              </ShortLink>
            ) : null}
            {status && limit > 0 ? (
              <ShortCredit
                label={t('saleInvoiceShort.debt')}
                used={owes + adds}
                adds={adds}
                unbilled={unbilledOf(status)}
                limit={limit}
                money={money}
              />
            ) : null}
          </>
        ) : undefined}
      </ShortParty>
      <ShortFacts>
        <ShortFact
          name='postingDate'
          label={dayLabel}
          required
          htmlFor={`${idPrefix}-postingDate`}
          error={problems.postingDate}
        >
          {/* The paper is mostly older than today: its day is typed straight away, with no padlock to open first. */}
          <DatePicker
            id={`${idPrefix}-postingDate`}
            label={dayLabel}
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
        {props.paidAtOnce
          ? null
          : fact('dueDate', t('sales.screens.invoice.head.dueDate'), true)}
        {usable('remarks') ? (
          <ShortFact
            name='remarks'
            secondary
            label={t('invoiceShort.note')}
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
        {values.taxMode === 'plain' ? (
          <ShortFact
            name='taxMode'
            label={t('sales.screens.invoice.head.taxMode')}
          >
            <span
              data-slot='tax-mode'
              title={t('sales.screens.invoice.head.taxModeHint')}
            >
              {t('sales.screens.invoice.taxModePlain')}
            </span>
          </ShortFact>
        ) : null}
        {kit.field('businessLocation') &&
        (props.locations > 1 || values.businessLocation)
          ? fact(
              'businessLocation',
              t('sales.screens.invoice.head.businessLocation'),
              true,
            )
          : null}
        {paying
          ? null
          : fact(
              'paymentTermsTemplate',
              fieldTitle('paymentTermsTemplate'),
              true,
            )}
        {fact('currency', t('sales.screens.invoice.head.currency'), true)}
        <ShortMore />
      </ShortFacts>
      {props.rate ? (
        <div data-short-facts className='p-3'>
          {props.rate}
        </div>
      ) : null}
      {takesStock && hasGoods ? (
        <div data-doc-field='updateStock' className='contents'>
          <ShortSwitch
            label={fieldTitle('updateStock')}
            checked={stocked}
            onCheckedChange={(on) =>
              kit.set('updateStock', on ? 'true' : 'false')
            }
          >
            {fact('setWarehouse', t('saleInvoiceShort.headWarehouse'), true)}
          </ShortSwitch>
        </div>
      ) : null}
      {canPay ? (
        <div data-doc-field='isPos' className='contents'>
          <ShortSwitch
            label={t('sales.screens.invoice.pay.now')}
            checked={paying}
            onCheckedChange={togglePay}
          >
            <ShortFact
              name='paymentSource'
              label={t('sales.screens.invoice.pay.source')}
              htmlFor={`${idPrefix}-paymentSource`}
              error={problems.paymentSource}
            >
              <ChoiceField
                search
                id={`${idPrefix}-paymentSource`}
                label={t('sales.screens.invoice.pay.source')}
                value={values.paymentSource ?? ''}
                options={paySources.map((source) => ({
                  value: source.id,
                  label: sourceName(
                    source,
                    t('sales.screens.invoice.pay.cash'),
                  ),
                }))}
                onChange={(next) => kit.set('paymentSource', next)}
                compact
                className='w-full min-w-0'
              />
            </ShortFact>
            {usable('paidAmount') ? (
              <ShortFact
                name='paidAmount'
                label={t('sales.screens.invoice.pay.amount')}
                htmlFor={`${idPrefix}-paidAmount`}
                error={problems.paidAmount}
              >
                <NumberCell
                  id={`${idPrefix}-paidAmount`}
                  label={t('sales.screens.invoice.pay.amount')}
                  unit='money'
                  value={values.paidAmount ?? ''}
                  onChange={(next) => kit.set('paidAmount', next)}
                  placeholder={t('sales.screens.invoice.pay.whole', {
                    amount: formatAmount(String(totals.total), i18n.language),
                  })}
                  invalid={Boolean(problems.paidAmount)}
                  className='text-left'
                />
              </ShortFact>
            ) : null}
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
  const footer = priced ? (
    <ShortTotals
      slot='doc-totals'
      cells={[
        {
          key: 'goods',
          label: t('saleInvoiceShort.goods'),
          phone: Boolean(split),
          value: inCurrency(money(amountOf(values.total))),
        },
        Boolean(kit.field('discountAmount')) && {
          key: 'discount',
          // A percentage taken from the order leaves the box empty: the label says it, the placeholder what it takes off.
          label: amountOf(values.additionalDiscountPercentage)
            ? `${t(values.applyDiscountOn === 'netTotal' ? 'saleInvoiceShort.discount' : 'shortForms.frame.docDiscountAfterTax')} ${amountOf(values.additionalDiscountPercentage).toLocaleString('vi-VN')}%`
            : t(
                values.applyDiscountOn === 'netTotal'
                  ? 'saleInvoiceShort.discount'
                  : 'shortForms.frame.docDiscountAfterTax',
              ),
          control: (
            <span className='block w-32' data-doc-field='discountAmount'>
              <NumberCell
                id={`${idPrefix}-discountAmount`}
                label={t('saleInvoiceShort.discount')}
                placeholder={
                  amountOf(values.additionalDiscountPercentage)
                    ? money(amountOf(values.total) - amountOf(values.netTotal))
                    : '0'
                }
                unit='money'
                value={
                  amountOf(values.discountAmount)
                    ? (values.discountAmount ?? '')
                    : ''
                }
                onChange={(next) => kit.set('discountAmount', next)}
                invalid={Boolean(problems.discountAmount)}
              />
            </span>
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
              docType={TYPE}
              noDeductible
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
        split && {
          key: 'total',
          label: t('saleInvoiceShort.total'),
          value: inCurrency(money(totals.total)),
          phone: true,
        },
        // Gone while the customer has nothing paid ahead (short-form.css).
        {
          key: 'advance',
          phone: true,
          label: (
            <>
              {t('saleInvoiceShort.advance')}
              {paidAhead > 0 ? (
                <span className='ml-2 font-normal whitespace-nowrap'>
                  {t('shortForms.view.advanceHeld', {
                    amount: money(paidAhead),
                  })}
                </span>
              ) : null}
            </>
          ),
          control: (
            <div
              data-slot='foot-advance'
              className='w-28 empty:hidden [&_[data-doc-field]>div:first-child]:hidden'
            >
              {props.paidAtOnce ? null : (
                <AdvanceRow
                  rows={rows}
                  draft={engine.latest}
                  onCommit={engine.commit}
                  path={advancePath}
                  total={totals.total}
                  idPrefix={idPrefix}
                  words={t('saleInvoiceShort.advance')}
                  auto={automatic}
                />
              )}
            </div>
          ),
        },
        Boolean(paidLine) && {
          key: 'paid',
          label: t('accountingInvoice.totals.paid'),
          value: inCurrency(money(paidLine ? shownValue(paidLine) : 0)),
        },
      ]}
      total={{
        key: 'outstanding',
        label: t('saleInvoiceShort.owed'),
        value: sign(owed),
      }}
    />
  ) : null;

  const send = save.send
    ? { ...save.send, disabled: save.send.disabled || blocked }
    : undefined;

  const filled = items.filter((row) => row.values.itemCode).length;
  const lacking = [...held.values()].filter((one) => one.short > 0).length;
  return (
    <ShortForm
      className='short-sale-invoice'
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
            send={send}
            primary={save.primary}
            busy={save.busy}
          />
        ) : undefined
      }
    >
      <ShortToolbar
        title={t(
          // "Hàng đã giao" only when every row came off a delivery note (#275).
          notes.length &&
            items.every(
              (row) => !row.values.itemCode || row.values.deliveryNote,
            )
            ? 'salesShort.deliveryDone'
            : 'salesShort.orderItems',
        )}
        count={[
          t('shortForms.frame.items', { count: filled }),
          lacking ? t('salesShort.lacking', { count: lacking }) : '',
        ]
          .filter(Boolean)
          .join(', ')}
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
            fields={scanFields}
            apply={
              sourced
                ? (current, match) => {
                    if (match.kind === 'warehouse') return undefined;
                    const done = scanIntoSources(
                      current,
                      match,
                      scanFields,
                      remaining,
                    );
                    if (!('refused' in done)) return done;
                    return {
                      error:
                        done.refused === 'full'
                          ? t('saleInvoiceShort.scanFull', {
                              line: done.line,
                              qty: numberText(done.left),
                            })
                          : t('saleInvoiceShort.scanOutside'),
                    };
                  }
                : undefined
            }
          />
        </div>
        {props.takeSources}
      </ShortToolbar>
      <ShortNotices
        items={[
          props.postingNote
            ? { key: 'posting', tone: 'warn', title: props.postingNote }
            : null,
          values.taxMode === 'plain'
            ? {
                key: 'plain',
                tone: 'info',
                slot: 'plain-tax-note',
                title: t('sales.screens.invoice.plainNote'),
              }
            : null,
          over
            ? {
                key: 'credit',
                tone: status?.controller ? 'warn' : 'danger',
                slot: 'credit-box',
                title: t(
                  `saleInvoiceShort.${status?.controller ? 'overController' : 'overTitle'}`,
                  { amount: money(owes + adds - limit), ...managed },
                ),
                // A desktop says who can lift it, in one line: the sums are on the customer's card.
                text: (
                  <>
                    <span data-credit-full>
                      {t('saleInvoiceShort.overBody', {
                        owes: money(owes),
                        adds: money(adds),
                        sum: money(owes + adds),
                        limit: money(limit),
                      })}
                    </span>
                    {status?.controller ? null : (
                      <span data-credit-short>
                        {t('saleInvoiceShort.askController', managed)}
                      </span>
                    )}
                  </>
                ),
                actions: (
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    nativeButton={false}
                    render={
                      <Link
                        to={`${RECEIPTS_PATH}/new?party=${encodeURIComponent(customer)}`}
                      />
                    }
                  >
                    <Banknote data-icon='inline-start' />
                    <span data-credit-full>
                      {t('saleInvoiceShort.collect')}
                    </span>
                    <span data-credit-short>
                      {t('saleInvoiceShort.collectShort')}
                    </span>
                  </Button>
                ),
              }
            : null,
        ]}
      />
      {recordId ? (
        <InvoiceNotices
          id={recordId}
          postingDate={values.postingDate ?? ''}
          active
        />
      ) : null}
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          hiddenStayHidden
          mode='edit'
          short
          shortCardColumns={['qty', 'rate', 'amount']}
          // A phone says the stock under the name, not in a box of the number row.
          cardSub={(row) => {
            const stock = held.get(row.key);
            return stock
              ? stockWords(t, i18n.language, {
                  onHand: stock.onHand,
                  qty: amountOf(row.values.qty),
                  short: stock.short,
                })
              : null;
          }}
          tableId='salesInvoice.short'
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
          onDuplicate={sourced ? undefined : (row) => props.addItem(row)}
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
            sourced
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
            context,
            common,
            values.updateStock,
            showLineTax,
            [...taxOfLine].join(';'),
            [...held]
              .map(([key, one]) => `${key}:${one.onHand}:${one.short}`)
              .join(),
            notes.join(),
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
