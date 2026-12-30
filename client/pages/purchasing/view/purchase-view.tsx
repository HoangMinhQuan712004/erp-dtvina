/**
 * The view of a confirmed purchase order, goods receipt or purchase invoice in a project of short forms
 * (`de-bai-man-xem.md`, lượt 2, mocks `mau-that/xem-{don-mua,phieu-nhan,hoa-don-mua}`): the supplier, their debt and the
 * facts at the left; the progress strip, the read table and the totals. The record drawers put both into `RecordPage`.
 */
import { useReturnedOff } from '#hooks/use-returned-off';
import { Link } from 'react-router';
import { cn } from 'cn';
import { RequestWorkOrders, WorkOrderTag } from '../order/work-order-tag.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  ClipboardList,
  FileText,
  PackageCheck,
  Receipt,
} from 'lucide-react';
import type { ReactElement } from 'react';

import { draftStep } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import { documentDiscount } from '#components/short-form/document-discount';
import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  partyLine,
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortParty,
  ShortTable,
  ShortTotals,
  shortTaxName,
  usePartyRecord,
} from '#components/short-form';
import {
  ViewDone,
  ViewFact,
  ViewProgress,
  billedWords,
  type ViewStep,
} from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { today } from '../../accounting/invoices/draft.js';
import { textOf } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { RECEIPT_PATH, ORDER_PATH } from '../config.js';
import { useOrderLines } from '../receipt/use-order-lines.js';
import { ReceiptStrip } from './receipt-strip.js';
import { usePaidOnOrder } from '../../../project/dtvina/cash/use-money-step.js';
import { receivedWords, type ReceivedRow } from './received-words.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { savedLineTax } from '#lib/line-tax';
import { INVOICE_PATH, useInvoiceGoods } from '../invoice/goods-model.js';
import { numberOf, relatedDocuments } from '../model.js';
import { REQUEST_PATH } from '../request/model.js';
import {
  useMoney,
  usePurchaseDefaults,
  useSeesDebts,
} from '../shared-hooks.js';

export type PurchaseViewKind = 'order' | 'receipt' | 'invoice';

type Line = Readonly<Record<string, unknown>> & { readonly id: string };

const linesOf = (page: RecordPageContextValue): Line[] =>
  (
    (page.bundle.record.lines as Record<string, Line[]> | undefined)?.items ??
    []
  ).map((line) => ({ ...line, id: textOf(line.id) }));

const refName = (
  page: RecordPageContextValue,
  catalog: string,
  id: unknown,
): string =>
  textOf(page.bundle.refs?.catalogs?.[catalog]?.[textOf(id)]?.name ?? '');

const share = (done: number, whole: number): number =>
  whole > 0 ? Math.round((done / whole) * 100) : 0;

const toneOf = (percent: number): ViewStep['tone'] =>
  percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none';

interface Payables {
  readonly rows: readonly {
    readonly supplier: string;
    readonly currency: string;
    readonly debt: number;
    readonly overdue: number;
    /** Returns not paid back and money paid ahead. */
    readonly prepaid?: number;
  }[];
}

export function PurchaseViewLeft({
  kind,
  page,
}: {
  readonly kind: PurchaseViewKind;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const supplier = textOf(record.supplier);
  const party = usePartyRecord('supplier', supplier);
  const currency = textOf(record.currency);
  // Without the right to the debt reports the two rows are not there, and nothing is asked.
  const seesDebt = useSeesDebts();
  const owed = useListData<{ data: Payables }>(
    `purchasing/payables?view=supplier&supplier=${encodeURIComponent(supplier)}`,
    { active: seesDebt && Boolean(supplier) },
  ).data?.data.rows.find(
    (row) =>
      row.supplier === supplier && (!currency || row.currency === currency),
  );
  // What is owed with returns and money ahead netted off, as on the payment form and Công nợ phải trả.
  const net = owed ? Math.max(0, owed.debt - (owed.prepaid ?? 0)) : 0;
  // Only for those who see the price of what is bought.
  const showsPrices = linesOf(page).some((line) => line.rate !== undefined);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const day = (field: string): string => {
    const value = textOf(record[field]).slice(0, 10);
    return value ? dayText(value) : '';
  };
  const due = textOf(record.dueDate).slice(0, 10);
  const daysTo = (value: string): number =>
    Math.round((Date.parse(value) - Date.parse(today())) / 86_400_000);
  const needed = textOf(record.scheduleDate).slice(0, 10);
  const waiting =
    ['approved', 'active', 'paused'].includes(textOf(record.status)) &&
    (kind === 'order'
      ? numberOf(record.progressReceived) < 100
      : numberOf(record.outstandingAmount) > 0);
  const aside = (value: string): string | undefined => {
    if (!value || !waiting) return undefined;
    const left = daysTo(value);
    return left < 0
      ? t('homeBoard.lateDays', { count: -left })
      : t('homeBoard.inDays', { count: left });
  };
  return (
    <>
      <ShortParty
        label={t('homeBoard.columns.supplier')}
        id={supplier}
        to={
          supplier
            ? `/purchasing/suppliers/${encodeURIComponent(supplier)}`
            : undefined
        }
        name={
          party?.name ??
          (refName(page, 'supplier', supplier) || textOf(record.supplierName))
        }
        sub={
          <>
            <span data-view-wide>
              {partyLine(party, (taxId) =>
                t('shortForms.frame.taxLine', { taxId }),
              )}
            </span>
            {/* A phone says the debt under the name, in place of the block below (mock xem-dien-thoai). */}
            {showsPrices && owed && owed.debt > 0 ? (
              <span data-view-narrow data-view-debt>
                {t('shortForms.view.owing', { amount: number(net) })}
                {owed.overdue > 0
                  ? `, ${t('shortForms.view.overdue').toLocaleLowerCase(i18n.language)} ${number(owed.overdue)}`
                  : null}
              </span>
            ) : null}
          </>
        }
      >
        {showsPrices && owed && owed.debt > 0 ? (
          <div data-slot='supplier-owed' className='grid gap-1.5'>
            <div data-short-link className='flex-wrap gap-x-2'>
              <span>{t('shortForms.purchaseView.owedTo')}</span>
              <b className='tabular-nums'>{number(net)}</b>
            </div>
            {owed.prepaid ? (
              <p
                data-slot='owed-netted'
                className='text-12 text-muted-foreground'
              >
                {t('shortForms.view.netPrepaid', {
                  amount: number(owed.prepaid),
                })}
              </p>
            ) : null}
            <div
              data-short-meter
              role='progressbar'
              aria-label={t('shortForms.purchaseView.overdue')}
              aria-valuenow={share(owed.overdue, owed.debt)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i
                className='bg-destructive!'
                style={{ width: `${share(owed.overdue, owed.debt)}%` }}
              />
              <i data-adds style={{ flex: 1 }} />
            </div>
            <p className='flex flex-wrap items-baseline gap-x-1 text-13 text-muted-foreground'>
              <span>{t('shortForms.view.overdue')}</span>
              <b
                className={cn(
                  'tabular-nums',
                  owed.overdue > 0 ? 'text-destructive' : 'text-foreground',
                )}
              >
                {number(owed.overdue)}
              </b>
              <span>{t('shortForms.purchaseView.notDueWord')}</span>
              <b className='text-foreground tabular-nums'>
                {number(Math.max(0, owed.debt - owed.overdue))}
              </b>
            </p>
          </div>
        ) : null}
      </ShortParty>
      <ShortFacts>
        {kind === 'order' ? (
          <>
            <ViewFact label={t('shortForms.purchaseView.orderedOn')}>
              {day('transactionDate')}
            </ViewFact>
            <ViewFact
              label={t('shortForms.purchaseView.neededOn')}
              aside={aside(needed)}
            >
              {needed ? dayText(needed) : ''}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.warehouse')}>
              {refName(page, 'warehouse', record.setWarehouse)}
            </ViewFact>
          </>
        ) : kind === 'receipt' ? (
          <>
            <ViewFact label={t('shortForms.purchaseView.order')}>
              {orderLinks(page)}
            </ViewFact>
            <ViewFact label={t('homeBoard.columns.receivedOn')}>
              {[day('postingDate'), textOf(record.postingTime).slice(0, 5)]
                .filter(Boolean)
                .join(', ')}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.warehouse')}>
              {refName(page, 'warehouse', record.setWarehouse)}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.deliveryNote')}>
              {textOf(record.supplierDeliveryNote) || t('shortForms.view.none')}
            </ViewFact>
          </>
        ) : (
          <>
            <ViewFact label={t('homeBoard.columns.invoicedOn')}>
              {day('postingDate')}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.billNo')}>
              {textOf(record.billNo)}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.billDate')} secondary>
              {day('billDate')}
            </ViewFact>
            <ViewFact label={t('homeBoard.columns.payBy')} aside={aside(due)}>
              {due ? dayText(due) : ''}
            </ViewFact>
            <ViewFact label={t('shortForms.purchaseView.warehouse')}>
              {refName(page, 'warehouse', record.setWarehouse)}
            </ViewFact>
          </>
        )}
        <ViewFact
          label={t('shortForms.view.remarks')}
          empty={t('shortForms.view.noRemarks')}
        >
          {textOf(record.remarks)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.terms')} secondary>
          {refName(page, 'paymentTermsTemplate', record.paymentTermsTemplate)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.contact')} secondary>
          {refName(page, 'contact', record.contactPerson)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.address')} secondary>
          {textOf(record.shippingAddress)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.project')} secondary>
          {refName(page, 'project', record.project)}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

/**
 * "Thuế GTGT" of an invoice whose cash payments took tax away: a few words beside the label, so the strip keeps its
 * height (#268); the whole sentence on hover, or on a tap.
 */
function VatLost({
  short,
  full,
}: {
  readonly short: string;
  readonly full: string;
}): ReactElement {
  return (
    <Popover>
      <PopoverTrigger
        data-slot='vat-lost'
        title={full}
        className='ml-2 cursor-help text-xs font-normal whitespace-nowrap text-tone-amber-foreground underline decoration-dotted underline-offset-2'
      >
        {short}
      </PopoverTrigger>
      <PopoverContent side='top' className='w-64 text-13'>
        {full}
      </PopoverContent>
    </Popover>
  );
}

/** The orders a receipt took from, each a link; nothing when it stands alone. */
function orderLinks(page: RecordPageContextValue): ReactElement | null {
  const orders = relatedDocuments(page.bundle).flatMap((item) =>
    item.type === 'purchaseOrder' && !item.forbidden && item.id && item.number
      ? [{ id: item.id, number: item.number }]
      : [],
  );
  return orders.length ? (
    <span className='flex flex-wrap gap-x-2'>
      {orders.map((order) => (
        <Link
          key={order.id}
          to={`${ORDER_PATH}/${encodeURIComponent(order.id)}`}
          className='font-bold text-primary'
        >
          {order.number}
        </Link>
      ))}
    </span>
  ) : null;
}

export function PurchaseViewMain({
  kind,
  page,
}: {
  readonly kind: PurchaseViewKind;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const defaults = usePurchaseDefaults();
  const money = useMoney(textOf(record.currency), defaults.companyCurrency);
  const uoms = useCatalogRows('uom');
  const lines = linesOf(page);
  const vatLost = useInvoiceGoods(
    kind === 'invoice' ? textOf(record.id) : undefined,
  )?.vatLost;
  const companyMoney = useMoney(
    defaults.companyCurrency,
    defaults.companyCurrency,
  );
  // What a receipt's order still waits for (mock xem-phieu-nhan).
  const orderLines = useOrderLines(
    lines.map((line) => textOf(line.purchaseOrder)),
    kind !== 'order',
  );
  const fromOrder = lines.some((line) => textOf(line.purchaseOrderItem));
  const rejected = lines.filter((line) => numberOf(line.rejectedQty) > 0);
  const distinct = (values: readonly string[]): string =>
    [...new Set(values.filter(Boolean))].join(', ');
  const rejectedAt = distinct(
    rejected.map((line) =>
      refName(
        page,
        'warehouse',
        line.rejectedWarehouse ?? record.rejectedWarehouse,
      ),
    ),
  );
  const related = relatedDocuments(page.bundle).filter(
    (item) => !item.forbidden && item.status !== 'cancelled',
  );
  const of = (type: string) => related.filter((item) => item.type === type);
  const prices = lines.some((line) => line.rate !== undefined);
  const lots = useCatalogRows(
    'batch',
    lines.some((line) => textOf(line.batchNo) !== ''),
  );
  const taxRows =
    (page.bundle.record.lines as Record<string, Line[]> | undefined)?.taxes ??
    [];
  const documentRate =
    taxRows.length === 1 && taxRows[0]?.chargeType === 'onNetTotal'
      ? numberOf(taxRows[0].rate)
      : null;
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      numberOf(value),
    );
  // Kept in the company's currency: named only on an invoice written in another one.
  const lostFigure = (value: number): string =>
    textOf(record.currency) === defaults.companyCurrency
      ? number(value)
      : companyMoney(value);
  const grand = numberOf(record.roundedTotal || record.grandTotal);
  const net = numberOf(record.netTotal);
  const discount = documentDiscount({
    total: record.total,
    netTotal: net,
    discountAmount: record.discountAmount,
    percent: record.additionalDiscountPercentage,
    taxes: (record.lines as { taxes?: { includedInPrintRate?: unknown }[] })
      ?.taxes,
  });
  const due = numberOf(record.outstandingAmount);
  const orderRunning =
    kind === 'order' &&
    !['draft', 'returned', 'review', 'cancelled'].includes(
      textOf(record.status),
    );
  const receiptDrafts = useDraftPapers(
    'purchaseOrder',
    textOf(record.id),
    'purchaseReceipt',
    orderRunning,
  );
  const billDrafts = useDraftPapers(
    'purchaseOrder',
    textOf(record.id),
    'purchaseInvoice',
    orderRunning && Math.round(numberOf(record.progressInvoiced)) < 100,
  );
  // What returned goods took off the debt was not paid by anybody (#263).
  const returnedOff = useReturnedOff(
    'purchaseInvoice',
    kind === 'invoice' && record.isReturn !== true ? textOf(record.id) : '',
  );
  const paid = Math.max(grand - due - returnedOff, 0);
  // A cancelled invoice owes nothing and nothing was paid on it: its total stands alone.
  const cancelled = textOf(record.status) === 'cancelled';
  const advance = numberOf(record.advancePaid);
  // Project edition: dtvina, the money paid on the slips of an order is paid too.
  const settled = usePaidOnOrder(kind, record, advance);
  const running = !['draft', 'returned', 'review', 'cancelled'].includes(
    textOf(record.status),
  );

  /** One block of the strip that names the documents of a type: one opens, several lead to "Chứng từ". */
  const linked = (
    type: string,
    path: string,
    count: (amount: number) => string,
  ): ViewStep['link'] => {
    const found = of(type);
    // Nothing to show is "none" only when nothing was made and nothing is kept from this reader.
    const made =
      type === 'purchaseInvoice'
        ? numberOf(record.progressInvoiced)
        : type === 'purchaseReceipt'
          ? numberOf(record.progressReceived)
          : 0;
    if (!found.length)
      return made > 0 ||
        relatedDocuments(page.bundle).some(
          (item) => item.forbidden && item.type === type,
        )
        ? undefined
        : { text: t('shortForms.view.none'), tone: 'plain' };
    const only = found.length === 1 ? found[0] : undefined;
    return only?.id
      ? {
          text: only.number ?? '',
          to: `${path}/${encodeURIComponent(only.id)}`,
        }
      : { text: count(found.length), to: '?detailTab=links' };
  };
  const step = (
    key: string,
    icon: ReactElement,
    label: string,
    percent: number,
    title: string,
    link: ViewStep['link'],
  ): ViewStep => ({
    key,
    icon,
    label,
    link,
    title,
    percent,
    tone: toneOf(percent),
  });
  const documents = (count: number): string =>
    t('shortForms.purchaseView.documents', { count });

  // A service is never received: it is left out of what the order waits for (#277).
  const service = (line: Line): boolean =>
    page.bundle.refs?.catalogs?.item?.[textOf(line.itemCode)]?.stock === false;
  const noReceive = (): ReactElement => (
    <span className='text-muted-foreground'>
      {t('shortForms.purchaseView.noReceive')}
    </span>
  );

  const steps: ViewStep[] = [];
  if (kind === 'order') {
    if (of('materialRequest').length)
      steps.push(
        step(
          'request',
          <ClipboardList aria-hidden />,
          t('shortForms.purchaseView.request'),
          100,
          t('shortForms.purchaseView.asked'),
          linked('materialRequest', REQUEST_PATH, documents),
        ),
      );
    const goods = lines.filter((line) => !service(line));
    const got = receivedWords(
      t,
      number,
      uoms.name,
      goods.map((line) => ({
        qty: numberOf(line.qty),
        received: numberOf(line.receivedQty),
        uom: textOf(line.uom),
      })),
    );
    steps.push({
      ...step(
        'receive',
        <PackageCheck aria-hidden />,
        t('shortForms.purchaseView.receive'),
        goods.length ? got.percent : 0,
        goods.length ? got.title : t('shortForms.purchaseView.noReceive'),
        goods.length
          ? linked('purchaseReceipt', RECEIPT_PATH, documents)
          : undefined,
      ),
      aside: goods.length ? got.rest : undefined,
    });
  }
  if (kind !== 'order' && of('purchaseOrder').length)
    steps.push(
      step(
        'order',
        <ClipboardList aria-hidden />,
        t('shortForms.purchaseView.order'),
        100,
        t('shortForms.purchaseView.ordered'),
        linked('purchaseOrder', ORDER_PATH, documents),
      ),
    );
  if (kind === 'invoice' && of('purchaseReceipt').length) {
    // What the orders behind this invoice have received; a receipt with no order has brought all it lists.
    const ordered = new Map<string, ReceivedRow>();
    for (const line of lines) {
      const key = textOf(line.purchaseOrderItem);
      const order = orderLines.get(key);
      if (order)
        ordered.set(key, {
          qty: order.qty,
          received: order.received,
          uom: textOf(line.uom),
        });
    }
    const got = ordered.size
      ? receivedWords(t, number, uoms.name, [...ordered.values()])
      : {
          title: t('shortForms.view.wholeItems', { count: lines.length }),
          rest: undefined,
          percent: 100,
        };
    steps.push({
      ...step(
        'receive',
        <PackageCheck aria-hidden />,
        t('shortForms.purchaseView.receive'),
        got.percent,
        got.title,
        linked('purchaseReceipt', RECEIPT_PATH, documents),
      ),
      aside: got.rest,
    });
  }
  if (kind !== 'invoice') {
    const billed = Math.round(numberOf(record.progressInvoiced));
    steps.push(
      step(
        'invoice',
        <Receipt aria-hidden />,
        t('shortForms.view.invoice'),
        billed,
        billedWords(t, billed),
        linked('purchaseInvoice', INVOICE_PATH, documents),
      ),
    );
  } else {
    steps.push({
      key: 'invoice',
      icon: <FileText aria-hidden />,
      label: t('shortForms.view.invoice'),
      link: { text: t('shortForms.view.thisInvoice'), tone: 'plain' },
      title: prices ? number(grand) : '',
      percent: 100,
      tone: 'done',
    });
  }
  if (kind === 'invoice' && prices && running && record.isReturn !== true)
    steps.push({
      ...step(
        'money',
        <Banknote aria-hidden />,
        t('shortForms.purchaseView.pay'),
        share(paid, grand),
        number(paid),
        undefined,
      ),
      aside:
        [
          returnedOff > 0
            ? t('shortForms.view.returnedOffAmount', {
                amount: number(returnedOff),
              })
            : '',
          due > 0 ? t('shortForms.view.rest', { amount: number(due) }) : '',
        ]
          .filter(Boolean)
          .join(', ') || undefined,
    });
  if (kind === 'order' && prices)
    steps.push(
      step(
        'money',
        <Banknote aria-hidden />,
        t('shortForms.purchaseView.pay'),
        share(settled, grand),
        number(settled),
        advance > 0 && settled === advance
          ? { text: t('shortForms.purchaseView.prepaidWord'), tone: 'plain' }
          : undefined,
      ),
    );

  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const has = (field: string): boolean =>
    lines.some((line) =>
      field === 'rejectedQty' ? numberOf(line[field]) > 0 : textOf(line[field]),
    );
  const done = 'var(--col-done,128px)';
  // A line that shows its tax by name ("Không chịu thuế GTGT") needs the wide column (#282).
  const wordedTax = lines.some(
    (line, index) =>
      textOf(line.itemTaxTemplate) !== '' &&
      savedLineTax(
        page.bundle.record,
        index,
        refName(page, 'itemTaxTemplate', line.itemTaxTemplate),
        true,
      ).rate === null,
  );
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('homeBoard.columns.item'), role: 'name' },
    // An invoice gives the room to its tax money and its store: the lot stands only when a line has one.
    ...(has('batchNo')
      ? [
          figure(
            'lot',
            t('shortForms.view.lot'),
            'text',
            // The lot number and its expiry are each one line: the column is as wide as the longer of them.
            'minmax(var(--col-lot-view,116px),max-content)',
          ),
        ]
      : []),
    figure(
      'qty',
      kind === 'receipt'
        ? t('shortForms.purchaseView.accepted')
        : t('homeBoard.columns.qty'),
      'quantity',
      'var(--col-qty,84px)',
    ),
    ...(kind === 'receipt' && has('rejectedQty')
      ? [
          figure(
            'rejected',
            t('shortForms.purchaseView.rejected'),
            'quantity',
            'var(--col-qty,84px)',
          ),
        ]
      : []),
    figure('uom', t('homeBoard.columns.uom'), 'text', 'var(--col-uom,60px)'),
    ...(kind === 'order' && running
      ? [
          figure(
            'received',
            t('shortForms.purchaseView.received'),
            'text',
            done,
          ),
          figure(
            'invoiced',
            t('shortForms.purchaseView.invoiced'),
            'text',
            done,
          ),
        ]
      : []),
    ...(kind === 'receipt' && running && fromOrder
      ? [
          figure(
            'missing',
            t('shortForms.purchaseView.stillOnOrder'),
            'quantity',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(prices
      ? [
          figure(
            'rate',
            t('shortForms.purchaseView.rate'),
            'quantity',
            'var(--col-rate,120px)',
          ),
          ...(lines.some((line) => numberOf(line.discountPercentage) > 0)
            ? [
                figure(
                  'discount',
                  t('shortForms.view.discount'),
                  'percent',
                  'var(--col-discount,52px)',
                ),
              ]
            : []),
          // A receipt carries no tax of its own: the column stands only when there is something to say.
          ...(documentRate !== null || has('itemTaxTemplate')
            ? [
                figure(
                  'tax',
                  t('shortForms.view.tax'),
                  'percent',
                  wordedTax
                    ? 'var(--col-tax-view,136px)'
                    : 'var(--col-tax-view,66px)',
                ),
                ...(kind === 'invoice'
                  ? [
                      figure(
                        'taxAmount',
                        t('shortForms.purchaseView.taxAmount'),
                        'amount',
                        'var(--col-tax-amount,100px)',
                      ),
                    ]
                  : []),
              ]
            : []),
          figure(
            'amount',
            t('shortForms.purchaseView.amount'),
            'amount',
            'var(--col-amount,112px)',
          ),
        ]
      : []),
    ...(kind === 'invoice' && (has('warehouse') || record.setWarehouse)
      ? [
          figure(
            'warehouse',
            t('shortForms.purchaseView.store'),
            'text',
            'var(--col-store,104px)',
          ),
        ]
      : []),
  ];

  /** What was recorded of a line's tax (#282). */
  const taxOf = (line: Line) =>
    savedLineTax(
      record,
      lines.indexOf(line),
      refName(page, 'itemTaxTemplate', line.itemTaxTemplate),
      textOf(line.itemTaxTemplate) !== '',
    );

  const doneCell = (
    line: Line,
    value: unknown,
    word?: string,
  ): ReactElement => {
    const qty = numberOf(line.qty);
    const taken = numberOf(value);
    return (
      <ViewDone
        word={word}
        done={number(taken)}
        left={
          taken >= qty
            ? t('shortForms.view.full')
            : t('shortForms.view.rest', { amount: number(qty - taken) })
        }
        percent={share(taken, qty)}
      />
    );
  };
  const cell = (line: Line, column: DocLineColumn): ReactElement | string => {
    if (column.key === 'received' && service(line)) return noReceive();
    switch (column.key) {
      case 'item': {
        const code = textOf(line.itemCode);
        const label = refName(page, 'item', code) || textOf(line.itemName);
        const reason = textOf(line.rejectedReason);
        const description = textOf(line.description);
        return (
          <ShortItem
            itemCode={code}
            title={label}
            sub={
              (kind === 'receipt' ? '' : reason) ||
              (description === label ? '' : description)
            }
          >
            <span data-short-item-name>{label}</span>
            <WorkOrderTag item={textOf(line.materialRequestItem)} />
          </ShortItem>
        );
      }
      case 'lot': {
        const name = textOf(line.batchNo);
        const lot = lots.rows.find(
          (row) =>
            row.name === name &&
            (!row.itemCode || row.itemCode === line.itemCode),
        );
        if (!lot) return name;
        const expiry = textOf(lot.expiryDate).slice(0, 10);
        return (
          <span className='grid whitespace-nowrap'>
            <Link
              to={`/stock/batches/${encodeURIComponent(lot.id)}`}
              className='font-bold text-primary hover:underline'
            >
              {name}
            </Link>
            {expiry ? (
              <small className='text-13 text-muted-foreground'>
                {t('shortForms.purchaseView.expiresOn', {
                  date: dayText(expiry),
                })}
              </small>
            ) : null}
          </span>
        );
      }
      case 'qty':
        return <b>{number(line.qty)}</b>;
      case 'rejected':
        return numberOf(line.rejectedQty) > 0 ? (
          <b className='text-destructive'>{number(line.rejectedQty)}</b>
        ) : (
          number(0)
        );
      case 'uom':
        return uoms.name(line.uom);
      case 'received':
        return doneCell(
          line,
          line.receivedQty,
          t('shortForms.purchaseView.received').toLocaleLowerCase(
            i18n.language,
          ),
        );
      case 'invoiced':
        return doneCell(line, line.invoicedQty);
      case 'missing': {
        const order = orderLines.get(textOf(line.purchaseOrderItem));
        if (!order) return '';
        const left = Math.max(order.qty - order.received, 0);
        return left > 0 ? (
          <b className='text-(--status-warning)'>{number(left)}</b>
        ) : (
          number(0)
        );
      }
      case 'rate':
        // The price before the discount only beside its "CK (%)"; else the price really paid, so that it multiplies out.
        return number(
          numberOf(line.discountPercentage) > 0
            ? numberOf(line.priceListRate) || numberOf(line.rate)
            : numberOf(line.rate),
        );
      case 'discount':
        return numberOf(line.discountPercentage) > 0
          ? number(line.discountPercentage)
          : '';
      case 'tax': {
        const { rate } = taxOf(line);
        return rate === null
          ? shortTaxName(refName(page, 'itemTaxTemplate', line.itemTaxTemplate))
          : `${number(rate)}%`;
      }
      case 'taxAmount': {
        const { rate, amount } = taxOf(line);
        if (amount !== null) return number(amount);
        return rate === null
          ? ''
          : number(Math.round((numberOf(line.amount) * rate) / 100));
      }
      case 'warehouse':
        return refName(
          page,
          'warehouse',
          line.warehouse ?? record.setWarehouse,
        );
      case 'amount':
        return number(line.amount);
      default:
        return '';
    }
  };

  return (
    <div data-slot='view-main'>
      {kind === 'receipt' ? (
        <ReceiptStrip page={page} />
      ) : (
        <ViewProgress
          steps={steps.map((step) =>
            step.key === 'receive'
              ? draftStep(t, step, 'purchaseReceipt', receiptDrafts)
              : step.key === 'invoice'
                ? draftStep(t, step, 'purchaseInvoice', billDrafts)
                : step,
          )}
          label={t('sales.screens.groups.progress')}
        />
      )}
      <RequestWorkOrders
        items={
          kind === 'order'
            ? lines.map((line) => textOf(line.materialRequestItem))
            : []
        }
      >
        <ShortTable>
          <DocLines<Line>
            mode='view'
            short
            tableId={`purchase.${kind}.view`}
            rows={lines}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) =>
              refName(page, 'item', row.itemCode) || textOf(row.itemName)
            }
          />
        </ShortTable>
      </RequestWorkOrders>
      {kind === 'receipt' && (prices || rejected.length) ? (
        <ShortTotals
          cells={
            rejected.length
              ? [
                  // The short forms keep no store for rejected goods: the cell stands only when the server names one.
                  rejectedAt !== '' && {
                    key: 'rejectedAt',
                    label: t('shortForms.purchaseView.rejectedAt'),
                    value: rejectedAt,
                  },
                  {
                    key: 'reason',
                    label: t('shortForms.purchaseView.reason'),
                    value: distinct(
                      rejected.map((line) => textOf(line.rejectedReason)),
                    ),
                  },
                ]
              : []
          }
          total={
            prices
              ? {
                  key: 'net',
                  label: t('shortForms.purchaseView.goodsBeforeTax'),
                  value: money(net),
                }
              : {
                  key: 'count',
                  label: t('shortForms.purchaseView.rejected'),
                  value: number(
                    rejected.reduce(
                      (sum, line) => sum + numberOf(line.rejectedQty),
                      0,
                    ),
                  ),
                }
          }
        />
      ) : null}
      {prices && kind !== 'receipt' ? (
        <ShortTotals
          cells={[
            {
              key: 'net',
              label: t('shortForms.view.net'),
              value: number(discount ? discount.goods : net),
            },
            discount && {
              key: 'discount',
              label: discount.percent
                ? `${t(record.applyDiscountOn === 'netTotal' ? 'shortForms.frame.docDiscount' : 'shortForms.frame.docDiscountAfterTax')} ${discount.percent.toLocaleString('vi-VN')}%`
                : t(
                    record.applyDiscountOn === 'netTotal'
                      ? 'shortForms.frame.docDiscount'
                      : 'shortForms.frame.docDiscountAfterTax',
                  ),
              value: number(-discount.off),
            },
            {
              key: 'tax',
              label:
                vatLost && !cancelled ? (
                  <>
                    {t('doc.vat')}
                    <VatLost
                      short={
                        vatLost.vat - vatLost.lost < 0.5
                          ? t('shortForms.purchaseView.vatLost')
                          : t('shortForms.purchaseView.vatPartLost', {
                              lost: lostFigure(vatLost.lost),
                            })
                      }
                      full={
                        vatLost.vat - vatLost.lost < 0.5
                          ? t('shortForms.purchaseView.vatLostFull')
                          : t('shortForms.purchaseView.vatPartLostFull', {
                              kept: companyMoney(vatLost.vat - vatLost.lost),
                              lost: companyMoney(vatLost.lost),
                            })
                      }
                    />
                  </>
                ) : kind === 'invoice' &&
                  taxRows.length > 0 &&
                  taxRows.every(
                    (row) => String(row.vatDeductible) !== 'false',
                  ) ? (
                  t('shortForms.purchaseView.deductibleVat')
                ) : (
                  t('doc.vat')
                ),
              value: number(numberOf(record.grandTotal) - net),
              phone: Boolean(vatLost && !cancelled),
            },
            kind === 'order' &&
              advance > 0 && {
                key: 'advance',
                label: t('shortForms.purchaseView.prepaidDone'),
                value: number(advance),
              },
            kind === 'invoice' &&
              !cancelled && {
                key: 'grand',
                label: t('shortForms.view.total'),
                value: number(grand),
              },
            kind === 'invoice' &&
              !cancelled &&
              returnedOff > 0 && {
                key: 'returned',
                label: t('shortForms.view.returnedOff'),
                value: number(returnedOff),
              },
            kind === 'invoice' &&
              !cancelled && {
                key: 'paid',
                label: t('homeBoard.columns.paid'),
                value: number(paid),
              },
          ]}
          total={
            kind === 'invoice' && !cancelled
              ? {
                  key: 'due',
                  label: t('homeBoard.columns.outstanding'),
                  value: money(due),
                }
              : {
                  key: 'grand',
                  label: t('shortForms.view.total'),
                  value: money(grand),
                }
          }
        />
      ) : null}
    </div>
  );
}
