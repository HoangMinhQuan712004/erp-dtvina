/**
 * The view of a sent quotation, order or delivery note in a project of short forms (`de-bai-man-xem.md`, mocks
 * `mau-that/xem-{bao-gia,don-ban,phieu-giao}`): the left column, then the progress strip, the read table and the totals.
 * `record-drawer.tsx` puts both into `RecordPage`.
 */
import { draftStep } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  Factory,
  FileText,
  Receipt,
  Truck,
  TriangleAlert,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { savedLineTax } from '#lib/line-tax';
import { documentDiscount } from '#components/short-form/document-discount';
import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { RecordPeopleGroup } from '#components/record-page/record-people';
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
  ViewBar,
  ViewDone,
  ViewFact,
  ViewProgress,
  billedWords,
  lineWords,
  type ViewStep,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';

import { numberOf, relatedDocuments } from '../../purchasing/model.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { textOf } from '../../catalogs/form-model.js';
import { today } from '../../accounting/invoices/draft.js';
import { daysSince } from './days.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useRecipient } from './use-recipient.js';
import { useSalesDefaults } from './defaults.js';
import {
  DELIVERY_KEY,
  DELIVERY_PATH,
  ORDER_KEY,
  ORDER_PATH,
  QUOTATION_KEY,
  QUOTATION_PATH,
} from './config.js';
import { OrderSourceLink, ReturnSourceLink } from '../return/notice.js';
import { useCreditStatus } from './credit-status.js';
import { documentTax } from './document-tax.js';
import { CustomerDebt, PartySub } from './view-bits.js';
import { MailCard } from './mail-card.js';
// Project edition: dtvina, what the order waits for, and one box and column for the slip of goods out.
import { OrderNextSteps } from '../../../project/dtvina/order/next-steps.js';
import { oneIssue } from '../../../project/dtvina/order/one-issue.js';
import { mailsOf } from './mail-words.js';

export type ViewKind = 'quotation' | 'order' | 'delivery';
const KEYS = {
  quotation: QUOTATION_KEY,
  order: ORDER_KEY,
  delivery: DELIVERY_KEY,
};

type Line = Readonly<Record<string, unknown>> & { readonly id: string };

interface Delay {
  readonly kind: 'material' | 'overdue';
  readonly days: number;
  readonly item: string | null;
  readonly itemName: string | null;
  readonly needDate: string | null;
  readonly promisedDate: string | null;
  readonly document: {
    readonly type: string;
    readonly id: string | null;
    readonly number: string | null;
  } | null;
}

interface OrderViewMoney {
  /** Lines with a work order not yet approved. */
  readonly waiting?: Readonly<
    Record<string, readonly { number: string; status: string }[]>
  >;
  /** Lines the stock does not cover. */
  readonly short?: readonly string[];
  readonly invoices?: number;
  readonly billed?: number;
  readonly unbilled?: number;
  readonly collected?: number;
  readonly due?: number;
}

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

/** The left column: the customer and their debt, the facts of the document, the people. */
export function SellingViewLeft({
  kind,
  page,
  onMail,
}: {
  readonly kind: ViewKind;
  readonly page: RecordPageContextValue;
  /** Opens a letter of a quotation. */
  readonly onMail?: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const customerId = textOf(record.customer);
  // The person who delivers may have no right to the customer catalog: the record is then not asked for (a 404 otherwise).
  const seesCustomer = useDocumentCan('customer', 'view').can;
  const own = usePartyRecord(
    'customer',
    kind === 'delivery' && !seesCustomer ? '' : customerId,
  );
  // A delivery is read by people with no right to the customer catalog: the document says who and where.
  const recipient = useRecipient(
    'deliveryNotes',
    kind === 'delivery' ? textOf(record.id) : '',
  );
  const party = own ?? recipient;
  // What a customer owes is money: only for those who see the prices.
  const credit = useCreditStatus(
    customerId,
    // A view adds nothing to the debt: this order stays counted, so the card says what every other screen says.
    undefined,
    kind === 'order' && linesOf(page).some((line) => line.rate !== undefined),
    true,
  );
  const name =
    party?.name ??
    (refName(page, 'customer', customerId) || textOf(record.customerName));
  // The day the document waits for: the delivery of an order, the end of a quotation.
  const day = textOf(
    kind === 'quotation' ? record.validTill : record.deliveryDate,
  ).slice(0, 10);
  const open = ['approved', 'active', 'paused'].includes(textOf(record.status));
  // A day gone by says by how much it is past, unless everything has already left.
  const late = day < today();
  // A replaced or lost quotation has no days left to count.
  const waiting =
    day &&
    open &&
    record.isSuperseded !== true &&
    record.isLost !== true &&
    !(late && numberOf(record.progressDelivered) >= 100);
  // A return of goods ("Khách trả hàng") says where it came from and why, in place of the delivery's own facts.
  const back = kind === 'delivery' && record.isReturn === true;
  const related = relatedDocuments(page.bundle).filter(
    (item) => !item.forbidden,
  );
  const linked = (
    to: string,
    id: string | null | undefined,
    number: unknown,
  ): ReactElement | null =>
    id ? (
      <Link
        to={`${to}/${encodeURIComponent(id)}`}
        className='text-primary hover:underline'
      >
        {textOf(number) || id}
      </Link>
    ) : null;
  const order = related.find((item) => item.type === 'salesOrder');
  const soldOn = linesOf(page)
    .map((line) => textOf(line.againstSalesOrder))
    .find(Boolean);
  const credited = related.find(
    (item) => item.type === 'salesInvoice' && item.status !== 'cancelled',
  );
  return (
    <>
      <ShortParty
        label={t('sales.screens.customer')}
        id={customerId}
        name={name}
        to={
          own ? `/sales/customers/${encodeURIComponent(customerId)}` : undefined
        }
        sub={
          <PartySub
            wide={partyLine(party, (taxId) =>
              t('shortForms.frame.taxLine', { taxId }),
            )}
            credit={credit}
          />
        }
      >
        {credit ? (
          <CustomerDebt
            credit={credit}
            adds={
              kind === 'order' &&
              record.status === 'review' &&
              record.bypassCreditLimitCheck !== true &&
              !credit.bypass
                ? (numberOf(record.baseGrandTotal) *
                    (100 - numberOf(record.progressInvoiced))) /
                  100
                : 0
            }
          />
        ) : null}
      </ShortParty>
      {back ? (
        <ShortFacts>
          <ViewFact label={t('shortForms.view.returnFrom')}>
            {textOf(record.returnAgainst) ? (
              <ReturnSourceLink
                type='deliveryNote'
                id={textOf(record.returnAgainst)}
              />
            ) : null}
          </ViewFact>
          <ViewFact label={t('shortForms.view.types.order')}>
            {order?.id ? (
              linked(ORDER_PATH, order.id, order.number)
            ) : soldOn ? (
              <OrderSourceLink id={soldOn} />
            ) : null}
          </ViewFact>
          <ViewFact label={t('shortForms.view.returnedAt')}>
            {[
              dayText(textOf(record.postingDate)),
              textOf(record.postingTime).slice(0, 5),
            ]
              .filter(Boolean)
              .join(', ')}
          </ViewFact>
          <ViewFact label={t('shortForms.view.returnWarehouse')}>
            {refName(page, 'warehouse', record.setWarehouse)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.returnReason')}>
            {textOf(record.returnReason)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.creditInvoice')}>
            {linked('/sales/sales-invoices', credited?.id, credited?.number)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.remarks')} secondary>
            {textOf(record.remarks)}
          </ViewFact>
          <ShortMore title={t('shortForms.view.infoPaper')} />
        </ShortFacts>
      ) : (
        <ShortFacts>
          {kind === 'delivery' ? (
            <ViewFact label={t('shortForms.view.deliveredAt')}>
              {[
                dayText(textOf(record.postingDate)),
                textOf(record.postingTime).slice(0, 5),
              ]
                .filter(Boolean)
                .join(', ')}
            </ViewFact>
          ) : (
            <ViewFact
              label={t(
                kind === 'order'
                  ? 'sales.screens.order.dateOn'
                  : 'sales.screens.quotation.dateOn',
              )}
            >
              {dayText(textOf(record.transactionDate))}
            </ViewFact>
          )}
          {kind === 'delivery' ? null : (
            <ViewFact
              label={t(
                kind === 'order'
                  ? 'sales.screens.order.deliveryDate'
                  : 'sales.screens.quotation.validTill',
              )}
              aside={
                waiting
                  ? late
                    ? t('salesCollect.overdueDays', {
                        count: daysSince(day, today()),
                      })
                    : t('shortForms.view.daysLeft', {
                        count: daysSince(today(), day),
                      })
                  : undefined
              }
            >
              {day ? dayText(day) : ''}
            </ViewFact>
          )}
          {textOf(record.supersededBy) ? (
            <ViewFact label={t('sales.screens.quotation.replacedBy')}>
              {linked(
                QUOTATION_PATH,
                textOf(record.supersededBy),
                record.supersededByNumber,
              )}
            </ViewFact>
          ) : null}
          {textOf(record.supersedes) ? (
            <ViewFact label={t('sales.screens.quotation.replaces')}>
              {linked(
                QUOTATION_PATH,
                textOf(record.supersedes),
                record.supersedesNumber,
              )}
            </ViewFact>
          ) : null}
          {kind === 'quotation' ? (
            <ViewFact label={t('shortForms.view.email')}>
              {textOf(record.contactEmail) ? (
                <span
                  className='block min-w-0 truncate'
                  title={textOf(record.contactEmail)}
                >
                  {textOf(record.contactEmail)}
                </span>
              ) : null}
            </ViewFact>
          ) : (
            <ViewFact
              label={t(
                kind === 'order'
                  ? 'sales.screens.order.warehouse'
                  : 'sales.screens.delivery.warehouse',
              )}
            >
              {refName(page, 'warehouse', record.setWarehouse)}
            </ViewFact>
          )}
          {kind === 'order' ? (
            <ViewFact
              label={t('sales.screens.order.poNo')}
              empty={t('shortForms.view.noRemarks')}
              secondary
            >
              {textOf(record.poNo)}
            </ViewFact>
          ) : null}
          {kind === 'delivery' ? (
            <>
              <ViewFact label={t('shortForms.view.vehicle')}>
                {textOf(record.vehicleNo)}
              </ViewFact>
              <ViewFact label={t('shortForms.view.driver')}>
                {textOf(record.driverName)}
              </ViewFact>
              <ViewFact label={t('shortForms.view.lrNo')} secondary>
                {textOf(record.lrNo)}
              </ViewFact>
              {/* Without the price group there is no print with amounts to speak of. */}
              {linesOf(page).some((line) => line.rate !== undefined) ? (
                <ViewFact label={t('shortForms.view.printMoney')} secondary>
                  {record.printWithoutAmount === true
                    ? t('shortForms.view.no')
                    : t('shortForms.view.yes')}
                </ViewFact>
              ) : null}
            </>
          ) : null}
          {kind === 'quotation' ? null : (
            <ViewFact
              label={t('shortForms.view.address')}
              empty={t('shortForms.view.addressFollows')}
              secondary={kind !== 'delivery'}
            >
              {textOf(record.shippingAddress) ||
                (kind === 'delivery' ? (recipient?.address ?? '') : '')}
            </ViewFact>
          )}
          <ViewFact
            label={t('shortForms.view.remarks')}
            empty={t('shortForms.view.noRemarks')}
            secondary
          >
            {textOf(record.remarks)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.terms')} secondary>
            {refName(page, 'paymentTermsTemplate', record.paymentTermsTemplate)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.contact')} secondary>
            {refName(page, 'contact', record.contactPerson)}
          </ViewFact>
          <ViewFact label={t('shortForms.view.project')} secondary>
            {refName(page, 'project', record.project)}
          </ViewFact>
          <ShortMore
            title={t(
              kind === 'delivery'
                ? 'shortForms.view.infoPaper'
                : 'shortForms.view.infoOrder',
            )}
          />
        </ShortFacts>
      )}
      {kind === 'quotation' && onMail ? (
        <MailCard mails={mailsOf(page.bundle.extras)} onOpen={onMail} />
      ) : null}
      <RecordPeopleGroup />
    </>
  );
}

/** The one worst reason the order may be late, and the way to the document that causes it. */
function DelayNote({ delay }: { readonly delay: Delay }): ReactElement {
  const { t } = useTranslation();
  const late = delay.kind === 'material';
  const path =
    delay.document?.type === 'purchaseOrder'
      ? '/purchasing/orders'
      : '/manufacturing/work-orders';
  return (
    <p data-view-delay role='status'>
      <TriangleAlert aria-hidden />
      <span>
        <b>
          {t(
            late ? 'shortForms.view.lateMaterial' : 'shortForms.view.lateWork',
            {
              item: delay.itemName ?? delay.item ?? '',
              days: delay.days,
            },
          )}
        </b>{' '}
        {late && delay.needDate && delay.promisedDate
          ? t('shortForms.view.lateDates', {
              need: dayText(delay.needDate),
              promised: dayText(delay.promisedDate),
            })
          : null}
      </span>
      {delay.document?.id ? (
        <Link to={`${path}/${encodeURIComponent(delay.document.id)}`}>
          {t('shortForms.view.open', { number: delay.document.number ?? '' })}
        </Link>
      ) : null}
    </p>
  );
}

/** "Đã đặt 45% giá trị báo giá" between the figures of a quotation's strip. */
function ViewOrdered({ percent }: { readonly percent: number }): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <span data-short-total-label>
        {t('shortForms.view.orderedPercent', { percent })}
      </span>
      <ViewBar percent={percent} tone={percent > 0 ? 'done' : 'none'} />
    </>
  );
}

const share = (done: number, whole: number): number =>
  whole > 0 ? Math.round((done / whole) * 100) : 0;

/** The progress strip, the lines and the totals. */
export function SellingViewMain({
  kind,
  page,
}: {
  readonly kind: ViewKind;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const id = textOf(record.id);
  const noStock = useFeatureOff('stock');
  const manufacturingOff = useFeatureOff('manufacturing');
  const defaults = useSalesDefaults();
  const money = useMoney(textOf(record.currency), defaults.companyCurrency);
  const uoms = useCatalogRows('uom');
  const figures = useListData<{ data: OrderViewMoney }>(
    `sales/orders/${encodeURIComponent(id)}/viewFigures?v=${page.refreshKey}`,
    { active: kind === 'order' },
  ).data?.data;
  const delay = useListData<{ data: { delay: Delay | null } }>(
    `stock/delays/salesOrders/${encodeURIComponent(id)}?v=${page.refreshKey}`,
    { active: kind === 'order' && !noStock },
  ).data?.data.delay;
  const lines = linesOf(page);
  const service = (line: Line): boolean =>
    page.bundle.refs?.catalogs?.item?.[textOf(line.itemCode)]?.stock === false;
  const open = ['approved', 'active'].includes(
    textOf(page.bundle.record.status),
  );
  const deliveryDrafts = useDraftPapers(
    'salesOrder',
    textOf(page.bundle.record.id),
    'deliveryNote',
    kind === 'order' && open,
  );
  const invoiceDrafts = useDraftPapers(
    kind === 'order' ? 'salesOrder' : 'deliveryNote',
    textOf(page.bundle.record.id),
    'salesInvoice',
    kind !== 'quotation' &&
      textOf(page.bundle.record.status) !== 'cancelled' &&
      numberOf(page.bundle.record.progressInvoiced) < 100,
  );
  const related = relatedDocuments(page.bundle).filter(
    (item) => !item.forbidden,
  );
  const kept = (type: string): boolean =>
    relatedDocuments(page.bundle).some(
      (item) => item.forbidden && item.type === type,
    );
  const workOrders = related.filter(
    (item) => item.type === 'workOrder' && item.status !== 'cancelled',
  );
  // What an order counts of its work orders never passes what it sells: the rest is made for stock (#273).
  const sold = (line: Line): number =>
    numberOf(line.stockQty) || numberOf(line.qty);
  const workWanted = (line: Line): number =>
    Math.min(numberOf(line.workOrderQty), sold(line));
  const workMade = (line: Line): number =>
    Math.min(numberOf(line.producedQty), sold(line));
  const spareOf = (brought: number, spare: number): string =>
    t('shortForms.view.workSpare', {
      brought: number(brought),
      spare: number(spare),
    });
  // The order is made in the workshop once a work order was raised for it.
  const making =
    kind === 'order' &&
    !manufacturingOff &&
    lines.some((line) => numberOf(line.workOrderQty) > 0);
  const waiting = figures?.waiting ?? {};
  const waited = Object.keys(waiting).length > 0;
  // "Chờ duyệt LSX-…, Nháp LSX-…": the work orders not yet approved, by the step they are at.
  const waitingWords = (
    held: readonly { number: string; status: string }[],
  ): string =>
    [
      ['review', 'waitingWork'],
      ['draft', 'draftWork'],
      ['returned', 'returnedWork'],
    ]
      .flatMap(([status, key]) => {
        const numbers = [
          ...new Set(
            held
              .filter((order) => order.status === status)
              .map((order) => order.number),
          ),
        ];
        return numbers.length
          ? [t(`shortForms.view.${key}`, { numbers: numbers.join(', ') })]
          : [];
      })
      .join(', ');
  const quotation = related.find((item) => item.type === 'quotation');
  const notes = related.filter(
    (item) => item.type === 'deliveryNote' && item.status !== 'cancelled',
  );
  const order = related.find((item) => item.type === 'salesOrder');
  const prices = lines.some((line) => line.rate !== undefined);
  const grand = numberOf(record.grandTotal);
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      numberOf(value),
    );

  const back = kind === 'delivery' && record.isReturn === true;
  const sent = useRecipient(
    'deliveryNotes',
    kind === 'delivery' && !back ? textOf(record.id) : '',
  )?.ordered;
  const wanted = (sent ?? []).reduce((sum, row) => sum + row.qty, 0);
  const gone = (sent ?? []).reduce(
    (sum, row) => sum + Math.min(row.delivered, row.qty),
    0,
  );
  const sentPercent = wanted > 0 ? share(gone, wanted) : 100;
  const steps: ViewStep[] = [];
  if (kind === 'delivery' && !back) {
    const billed = Math.round(numberOf(record.progressInvoiced));
    if (order?.id)
      steps.push({
        key: 'order',
        icon: <FileText aria-hidden />,
        label: t('sales.screens.delivery.order'),
        link: {
          text: order.number ?? '',
          to: `${ORDER_PATH}/${encodeURIComponent(order.id)}`,
          short: 1,
        },
        title: t('shortForms.view.ordered'),
        percent: 100,
        tone: 'done',
      });
    steps.push({
      key: 'delivery',
      icon: <Truck aria-hidden />,
      label: t('shortForms.view.delivery'),
      link: { text: t('shortForms.view.thisNote'), tone: 'plain' },
      title:
        sentPercent >= 100
          ? t('shortForms.view.wholeItems', { count: lines.length })
          : sent?.length === 1 && gone > 0
            ? t('shortForms.view.sentOf', {
                done: number(gone),
                total: number(wanted),
              })
            : lineWords(t, {
                done: (sent ?? []).filter((row) => row.delivered >= row.qty)
                  .length,
                total: sent?.length ?? 0,
                percent: sentPercent,
                nothing: 'delivered',
              }),
      aside:
        sentPercent < 100 && sent?.length === 1
          ? t('shortForms.view.rest', { amount: number(wanted - gone) })
          : dayText(textOf(record.postingDate)),
      percent: sentPercent,
      tone: sentPercent >= 100 ? 'done' : 'part',
    });
    const withTax = numberOf(record.grandTotal);
    const invoiced = Math.round((withTax * billed) / 100);
    steps.push({
      key: 'invoice',
      icon: <Receipt aria-hidden />,
      label: t('shortForms.view.invoice'),
      link:
        billed > 0
          ? { text: `${billed}%`, tone: 'plain' }
          : { text: t('shortForms.view.notBilled'), tone: 'danger' },
      title: prices ? number(invoiced) : billedWords(t, billed),
      aside:
        prices && billed < 100
          ? t('shortForms.view.rest', { amount: number(withTax - invoiced) })
          : undefined,
      percent: billed,
      tone: billed >= 100 ? 'done' : billed > 0 ? 'part' : 'none',
    });
    if (prices)
      steps.push({
        key: 'money',
        icon: <Banknote aria-hidden />,
        label: t('shortForms.view.money'),
        title: billed > 0 ? t('shortForms.view.byInvoiceMoney') : number(0),
        aside: billed > 0 ? undefined : t('shortForms.view.afterInvoice'),
        percent: 0,
        tone: 'none',
      });
  }
  if (kind === 'order' && quotation?.id)
    steps.push({
      key: 'quotation',
      icon: <FileText aria-hidden />,
      label: t('shortForms.view.quotation'),
      link: {
        text: quotation.number ?? '',
        to: `${QUOTATION_PATH}/${encodeURIComponent(quotation.id)}`,
        short: 1,
      },
      title: t('shortForms.view.quotationAccepted'),
      percent: 100,
      tone: 'done',
    });
  if (making || (kind === 'order' && !manufacturingOff && waited)) {
    const held = Object.values(waiting).flat();
    const brought = lines.reduce(
      (sum, line) => sum + numberOf(line.workOrderQty),
      0,
    );
    const wanted = lines.reduce((sum, line) => sum + workWanted(line), 0);
    const made = lines.reduce((sum, line) => sum + workMade(line), 0);
    const spare = lines.reduce(
      (sum, line) => sum + numberOf(line.workOrderQty) - workWanted(line),
      0,
    );
    const spareWords = spare > 1e-9 ? spareOf(brought, spare) : undefined;
    const percent = share(made, wanted);
    steps.push({
      key: 'production',
      icon: <Factory aria-hidden />,
      label: t('shortForms.view.production'),
      link: workOrders.length
        ? {
            text: t('shortForms.view.workOrders', { count: workOrders.length }),
            to: `?detailTab=links`,
          }
        : held.length
          ? {
              text: t('shortForms.view.workOrders', {
                count: new Set(held.map((order) => order.number)).size,
              }),
              tone: 'plain',
            }
          : undefined,
      title: <span title={spareWords}>{number(made)}</span>,
      aside: !making
        ? waitingWords(held)
        : made < wanted
          ? t('shortForms.view.rest', { amount: number(wanted - made) })
          : undefined,
      hint: spareWords,
      percent,
      tone: percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none',
    });
  }
  if (kind === 'order' && !noStock && record.skipDeliveryNote !== true) {
    // A service is never delivered (#277).
    const goods = lines.filter((line) => !service(line));
    const whole = goods.filter(
      (line) => numberOf(line.deliveredQty) >= numberOf(line.qty),
    ).length;
    const percent = goods.length
      ? Math.round(numberOf(record.progressDelivered))
      : 0;
    steps.push({
      key: 'delivery',
      icon: <Truck aria-hidden />,
      label: t('shortForms.view.delivery'),
      link: notes.length
        ? {
            text: t('shortForms.view.notes', { count: notes.length }),
            to:
              notes.length === 1 && notes[0]?.id
                ? `${DELIVERY_PATH}/${encodeURIComponent(notes[0].id)}`
                : `?detailTab=links`,
          }
        : percent > 0 || !goods.length || kept('deliveryNote')
          ? undefined
          : { text: t('shortForms.view.none'), tone: 'plain' },
      title: goods.length
        ? lineWords(t, {
            done: whole,
            total: goods.length,
            percent,
            nothing: 'delivered',
          })
        : t('shortForms.view.noDelivery'),
      aside: goods.length ? `${percent}%` : undefined,
      percent,
      tone: percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none',
    });
  }
  if (kind === 'order') {
    const percent = Math.round(numberOf(record.progressInvoiced));
    const billed = figures?.billed;
    const unbilled = figures?.unbilled ?? 0;
    const none = percent <= 0 && !billed;
    steps.push({
      key: 'invoice',
      icon: <Receipt aria-hidden />,
      label: t('shortForms.view.invoice'),
      link: figures?.invoices
        ? {
            text: t('shortForms.view.invoices', { count: figures.invoices }),
            to: `?detailTab=links`,
          }
        : none && !kept('salesInvoice')
          ? { text: t('shortForms.view.none'), tone: 'plain' }
          : undefined,
      title: none
        ? t('shortForms.view.noInvoice')
        : billed === undefined
          ? billedWords(t, percent)
          : number(billed),
      aside:
        unbilled > 0
          ? t('shortForms.view.rest', { amount: number(unbilled) })
          : undefined,
      percent,
      tone: percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none',
    });
  }
  // Money only for those the server tells it to.
  if (kind === 'order' && figures?.billed !== undefined) {
    const collected = figures.collected ?? 0;
    const owed = Math.max(grand - collected, 0);
    const paid = share(collected, grand);
    steps.push({
      key: 'money',
      icon: <Banknote aria-hidden />,
      label: t('shortForms.view.money'),
      link:
        owed <= 0 && grand > 0
          ? { text: t('shortForms.view.collectedAll'), tone: 'plain' }
          : collected > 0
            ? undefined
            : { text: t('shortForms.view.notCollected'), tone: 'danger' },
      title: number(collected),
      aside:
        owed > 0
          ? t('shortForms.view.rest', { amount: number(owed) })
          : undefined,
      percent: paid,
      tone: paid >= 100 ? 'done' : paid > 0 ? 'part' : 'none',
    });
  }

  const running = !['draft', 'returned', 'review', 'cancelled'].includes(
    textOf(record.status),
  );
  const delivery = kind === 'delivery';
  const lots = delivery && lines.some((line) => textOf(line.batchNo));
  const lotRows = useCatalogRows('batch', lots);
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const noTax = t('shortForms.view.noTax');
  const tax = documentTax(page, number, noTax);
  // Beside the three progress columns the amount has no room for a column that says nothing: a discount and a tax
  // stand only when a line or the document has one, as on the buying side.
  const discounted = lines.some(
    (line) => numberOf(line.discountPercentage) > 0,
  );
  const taxed =
    tax !== noTax || lines.some((line) => textOf(line.itemTaxTemplate));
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
    { key: 'item', header: t('sales.screens.item'), role: 'name' },
    ...(lots
      ? [
          figure(
            'lot',
            t('shortForms.view.lot'),
            'text',
            'var(--col-lot,116px)',
          ),
        ]
      : []),
    figure(
      'qty',
      t(back ? 'shortForms.view.returnQty' : 'sales.screens.qty'),
      'quantity',
      'var(--col-qty,84px)',
    ),
    figure('uom', t('sales.screens.unitColumn'), 'text', 'var(--col-uom,60px)'),
    ...(running && kind === 'quotation'
      ? [
          figure(
            'ordered',
            t('sales.screens.quotation.orderedColumn'),
            'text',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(running && (making || (kind === 'order' && !manufacturingOff && waited))
      ? [
          figure(
            'made',
            t('sales.screens.order.producedColumn'),
            'text',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(running &&
    kind === 'order' &&
    !noStock &&
    record.skipDeliveryNote !== true
      ? [
          figure(
            'delivered',
            t('sales.screens.order.deliveredColumn'),
            'text',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(running && kind !== 'quotation' && !back
      ? [
          figure(
            'invoiced',
            t('sales.screens.order.invoicedColumn'),
            'text',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(prices
      ? [
          figure(
            'rate',
            t('sales.screens.rate'),
            'amount',
            'var(--col-rate,108px)',
          ),
          ...(delivery
            ? []
            : [
                ...(discounted
                  ? [
                      figure(
                        'discount',
                        t('shortForms.view.discount'),
                        'percent',
                        'var(--col-discount,52px)',
                      ),
                    ]
                  : []),
                ...(taxed
                  ? [
                      figure(
                        'tax',
                        t('shortForms.view.tax'),
                        'text',
                        wordedTax
                          ? 'var(--col-tax-view,136px)'
                          : 'var(--col-tax-view,66px)',
                      ),
                    ]
                  : []),
              ]),
          figure(
            'amount',
            t(back ? 'shortForms.view.refund' : 'sales.screens.amount'),
            'amount',
            'var(--col-amount,112px)',
          ),
        ]
      : []),
  ];

  const done = (line: Line, value: unknown): ReactElement => {
    const qty = numberOf(line.qty);
    const taken = numberOf(value);
    const percent = share(taken, qty);
    return (
      <ViewDone
        done={number(taken)}
        left={
          taken >= qty
            ? t('shortForms.view.full')
            : t('shortForms.view.rest', { amount: number(qty - taken) })
        }
        percent={percent}
      />
    );
  };

  // A phone's card says the quantity at the left and, in words, how far the goods are.
  const moved = (
    line: Line,
    value: unknown,
    kindOf: 'delivered' | 'ordered',
  ): ReactElement => {
    const qty = numberOf(line.qty);
    const taken = numberOf(value);
    return (
      <ViewDone
        done={`${number(qty)} ${uoms.name(line.uom)}`}
        left={
          taken >= qty
            ? t(`shortForms.view.card.${kindOf}All`)
            : taken > 0
              ? t('shortForms.view.rest', { amount: number(qty - taken) })
              : t(`shortForms.view.card.${kindOf}None`)
        }
        percent={share(taken, qty)}
      />
    );
  };

  const cell = (
    line: Line,
    column: DocLineColumn,
    surface?: string,
  ): ReactElement | string => {
    if (column.key === 'delivered' && service(line))
      return (
        <span className='text-muted-foreground'>
          {t('shortForms.view.noDelivery')}
        </span>
      );
    if (surface === 'card' && column.key === 'delivered')
      return moved(line, line.deliveredQty, 'delivered');
    if (surface === 'card' && column.key === 'ordered')
      return moved(line, line.orderedQty, 'ordered');
    switch (column.key) {
      case 'item': {
        const code = textOf(line.itemCode);
        const label = refName(page, 'item', code) || textOf(line.itemName);
        return (
          <ShortItem
            itemCode={code}
            title={label}
            sub={
              textOf(line.description) === label ? '' : textOf(line.description)
            }
          >
            <span data-short-item-name>{label}</span>
          </ShortItem>
        );
      }
      case 'qty':
        return (
          <b className='font-bold'>
            {number(back ? Math.abs(numberOf(line.qty)) : line.qty)}
          </b>
        );
      case 'lot': {
        const name = textOf(line.batchNo);
        const lot = lotRows.rows.find(
          (row) =>
            row.name === name &&
            (!row.itemCode || row.itemCode === line.itemCode),
        );
        if (!lot || surface === 'card') return name;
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
      case 'ordered':
        return done(line, line.orderedQty);
      case 'uom':
        return uoms.name(line.uom);
      case 'delivered': {
        // "giao được 400": made and in store, not yet delivered.
        const ready = Math.min(
          numberOf(line.producedQty) - numberOf(line.deliveredQty),
          numberOf(line.qty) - numberOf(line.deliveredQty),
        );
        return making && ready > 0 ? (
          <ViewDone
            done={number(line.deliveredQty)}
            left={t('shortForms.view.canDeliver', { amount: number(ready) })}
            percent={share(numberOf(line.deliveredQty), numberOf(line.qty))}
          />
        ) : (
          done(line, line.deliveredQty)
        );
      }
      case 'made': {
        const wanted = workWanted(line);
        if (wanted <= 0) {
          const held = waiting[textOf(line.id)];
          if (held)
            return (
              <span className='text-tone-amber-foreground'>
                {waitingWords(held)}
              </span>
            );
          return (
            <span className='text-muted-foreground'>
              {t(
                figures?.short?.includes(textOf(line.id))
                  ? 'shortForms.view.noOrderYet'
                  : 'shortForms.view.noWork',
              )}
            </span>
          );
        }
        const made = workMade(line);
        const spare = numberOf(line.workOrderQty) - wanted;
        return (
          <ViewDone
            hint={
              spare > 1e-9
                ? spareOf(numberOf(line.workOrderQty), spare)
                : undefined
            }
            done={number(made)}
            left={
              made >= wanted
                ? t('shortForms.view.full')
                : t('shortForms.view.rest', { amount: number(wanted - made) })
            }
            percent={share(made, wanted)}
          />
        );
      }
      case 'invoiced':
        return done(line, line.invoicedQty);
      case 'rate':
        // The list price only beside its discount; a price typed outright is the price.
        return (
          <span className='font-normal'>
            {number(
              numberOf(line.discountPercentage) > 0
                ? numberOf(line.priceListRate) || numberOf(line.rate)
                : numberOf(line.rate),
            )}
          </span>
        );
      case 'discount':
        return numberOf(line.discountPercentage) > 0
          ? number(line.discountPercentage)
          : '';
      case 'tax': {
        const name = refName(page, 'itemTaxTemplate', line.itemTaxTemplate);
        const { rate } = savedLineTax(
          page.bundle.record,
          lines.indexOf(line),
          name,
          textOf(line.itemTaxTemplate) !== '',
        );
        return rate === null ? shortTaxName(name) || tax : `${number(rate)}%`;
      }
      case 'amount':
        return number(back ? Math.abs(numberOf(line.amount)) : line.amount);
      case 'workOrder':
        return number(line.workOrderQty);
      default:
        return '';
    }
  };

  const net = numberOf(record.netTotal);
  const discount = documentDiscount({
    total: record.total,
    netTotal: net,
    discountAmount: record.discountAmount,
    percent: record.additionalDiscountPercentage,
    taxes: (record.lines as { taxes?: { includedInPrintRate?: unknown }[] })
      ?.taxes,
  });
  const advance = numberOf(record.advancePaid);
  return (
    <div data-slot='view-main'>
      <OrderNextSteps kind={kind} page={page} />
      <ViewProgress
        steps={oneIssue.steps(
          kind,
          steps.map((step) =>
            step.key === 'invoice'
              ? draftStep(t, step, 'salesInvoice', invoiceDrafts)
              : step.key === 'delivery' && kind === 'order'
                ? draftStep(t, step, 'deliveryNote', deliveryDrafts)
                : step,
          ),
          t('dtvOrder.issued'),
        )}
        label={t('sales.screens.groups.progress')}
      />
      {delay ? <DelayNote delay={delay} /> : null}
      <ShortTable>
        <DocLines<Line>
          mode='view'
          short
          tableId={`${KEYS[kind]}.view`}
          rows={lines}
          columns={oneIssue.columns(kind, columns, lines.some(service))}
          readQuantityLeads={delivery}
          renderCell={(row, column, _index, surface) =>
            cell(row, column, surface)
          }
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) =>
            refName(page, 'item', row.itemCode) || textOf(row.itemName)
          }
        />
      </ShortTable>
      {prices ? (
        delivery ? (
          <ShortTotals
            total={{
              key: 'net',
              label: t(
                back
                  ? 'shortForms.view.returnValue'
                  : 'shortForms.view.netBeforeTax',
              ),
              value: money(back ? Math.abs(net) : net),
            }}
          />
        ) : (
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
              { key: 'tax', label: t('doc.vat'), value: number(grand - net) },
              kind === 'order' && {
                key: 'advance',
                label: t('shortForms.order.advance'),
                value: number(advance),
              },
            ]}
            middle={
              kind === 'quotation' && running ? (
                <ViewOrdered
                  percent={Math.round(numberOf(record.progressOrdered))}
                />
              ) : undefined
            }
            total={{
              key: 'grand',
              label: t('shortForms.view.total'),
              value: money(grand),
            }}
          />
        )
      ) : null}
    </div>
  );
}
