/**
 * The four steps over a confirmed receipt and its "Thiết bị" tab (mocks xem-phieu-nhan, noi-4): Đơn mua, Nhận hàng, Hoá đơn,
 * Trả tiền, each leading to its document. Money paid is what the payments put against this receipt's invoices and orders.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, ClipboardList, PackageCheck, Receipt } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { draftStep } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  billedWords,
  ViewProgress,
  type ViewStep,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import { textOf } from '../../catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { receivedWords, type ReceivedRow } from './received-words.js';
import { ORDER_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { numberOf, relatedDocuments } from '../model.js';
import { useOrderLines } from '../receipt/use-order-lines.js';

type Row = Record<string, unknown>;

interface Chain {
  readonly orderDate: string;
  /** The payments that put money on this chain, and how much of it. */
  readonly payments: readonly string[];
  readonly paid: number;
  /** What the invoices still ask for, once payments and returns are taken off. */
  readonly owed: number;
  /** How many approved invoices the reader could read. */
  readonly billedBy: number;
  /** A payment of this chain the reader may not open. */
  readonly unread: boolean;
}

function useChain(
  orderIds: readonly string[],
  invoiceIds: readonly string[],
  version: unknown,
): Chain | undefined {
  const api = useApiClient();
  const [held, setHeld] = useState<Chain>();
  const orders = orderIds.join(',');
  const invoices = invoiceIds.join(',');
  useEffect(() => {
    let live = true;
    // A reader without the right to a document reads nothing of it: the step then says nothing of its money.
    const read = <T,>(path: string): Promise<T | undefined> =>
      api
        .request<{ data: T }>({ path })
        .then((answer) => answer.data)
        .catch(() => undefined);
    const run = async (): Promise<void> => {
      const ours = new Set([
        ...(orders ? orders.split(',') : []),
        ...(invoices ? invoices.split(',') : []),
      ]);
      const found = new Set<string>();
      let orderDate = '';
      for (const id of orders ? orders.split(',') : []) {
        const order = await read<Row>(`documents/purchaseOrder/records/${id}`);
        orderDate ||= textOf(order?.transactionDate);
      }
      for (const [type, id] of [
        ...(orders ? orders.split(',') : []).map((one) => [
          'purchaseOrder',
          one,
        ]),
        ...(invoices ? invoices.split(',') : []).map((one) => [
          'purchaseInvoice',
          one,
        ]),
      ]) {
        const bundle = await read<{
          related?: { ancestors: Row[]; descendants: Row[] };
        }>(`documents/${type}/records/${id}/page`);
        for (const item of [
          ...(bundle?.related?.ancestors ?? []),
          ...(bundle?.related?.descendants ?? []),
        ])
          if (item.type === 'paymentEntry' && item.status !== 'cancelled')
            found.add(textOf(item.id));
      }
      const payments: string[] = [];
      const counted = new Set<string>();
      let paid = 0;
      let unread = false;
      for (const id of found) {
        // A payment the reader may not open comes without its id.
        const payment = id
          ? await read<Row>(`documents/paymentEntry/records/${id}`)
          : undefined;
        unread ||= !payment;
        if (payment?.status !== 'approved') continue;
        const references =
          (payment.lines as Record<string, Row[]> | undefined)?.references ??
          [];
        const here = references
          .filter((row) => ours.has(textOf(row.referenceName)))
          .reduce((sum, row) => sum + numberOf(row.allocatedAmount), 0);
        if (here <= 0) continue;
        payments.push(id);
        counted.add(id);
        paid += here;
      }
      let owed = 0;
      let billedBy = 0;
      for (const id of invoices ? invoices.split(',') : []) {
        const invoice = await read<Row>(
          `documents/purchaseInvoice/records/${id}`,
        );
        if (invoice?.status !== 'approved') continue;
        billedBy += 1;
        owed += numberOf(invoice.outstandingAmount);
        // Money paid ahead and taken off the invoice is paid too, though its payment names no document of this chain.
        const advances =
          (invoice.lines as Record<string, Row[]> | undefined)?.advances ?? [];
        for (const row of advances) {
          const from = textOf(row.referenceName);
          const amount = numberOf(row.allocatedAmount);
          if (amount <= 0 || counted.has(from)) continue;
          paid += amount;
          if (from && !payments.includes(from)) payments.push(from);
        }
      }
      if (live) setHeld({ orderDate, payments, paid, owed, billedBy, unread });
    };
    void run();
    return () => {
      live = false;
    };
  }, [api, orders, invoices, version]);
  return held;
}

export function ReceiptStrip({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const lines =
    (record.lines as Record<string, Row[]> | undefined)?.items ?? [];
  const related = relatedDocuments(page.bundle).filter(
    (item) => !item.forbidden && item.status !== 'cancelled',
  );
  const ids = (type: string) =>
    related.flatMap((item) => (item.type === type && item.id ? [item.id] : []));
  const orders = ids('purchaseOrder');
  const invoices = ids('purchaseInvoice');
  const chain = useChain(orders, invoices, page.refreshKey);
  const orderLines = useOrderLines(
    lines.map((line) => textOf(line.purchaseOrder)),
    true,
  );
  const uoms = useCatalogRows('uom');
  const readsPayments = useDocumentCan('paymentEntry', 'view');
  const drafts = useDraftPapers(
    'purchaseReceipt',
    textOf(record.id),
    'purchaseInvoice',
    textOf(record.status) !== 'cancelled' &&
      Math.round(numberOf(record.progressInvoiced)) < 100,
  );
  if (record.isReturn === true) return null;
  const hidden = relatedDocuments(page.bundle).filter((item) => item.forbidden);

  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const share = (done: number, whole: number): number =>
    whole > 0 ? Math.min(100, Math.round((done / whole) * 100)) : 0;
  const tone = (percent: number): ViewStep['tone'] =>
    percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none';
  const named = (
    list: readonly string[],
    path: string,
    text: string | undefined,
  ): ViewStep['link'] =>
    !list.length
      ? { text: t('shortForms.view.none'), tone: 'plain' }
      : list.length === 1
        ? {
            text:
              related.find((item) => item.id === list[0])?.number ?? text ?? '',
            to: `${path}/${encodeURIComponent(list[0] ?? '')}`,
          }
        : {
            text: t('shortForms.purchaseView.documents', {
              count: list.length,
            }),
            to: '?detailTab=links',
          };

  // Each order line once, whatever number of rows of this receipt take from it.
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
  const grand = numberOf(record.roundedTotal || record.grandTotal);
  const billedShare = Math.round(numberOf(record.progressInvoiced));
  const billed = Math.round((grand * billedShare) / 100);

  // Said from the payments where the reader may open them, else from what the invoices still ask; else nothing.
  const moneyStep = (chain: Chain): ViewStep | undefined => {
    const base = {
      key: 'money',
      icon: <Banknote aria-hidden />,
      label: t('shortForms.purchaseView.pay'),
    };
    // Money still to pay: what the invoices ask for and what has no invoice yet.
    const unpaid = chain.owed + (chain.billedBy ? grand - billed : 0);
    if (chain.unread || !readsPayments.can) {
      if (!chain.billedBy) return undefined;
      const done = share(grand - unpaid, grand);
      return {
        ...base,
        title:
          unpaid > 0
            ? t('shortForms.view.stillOwed', { amount: number(unpaid) })
            : t('shortForms.view.settled'),
        percent: done,
        tone: tone(done),
      };
    }
    const done = chain.billedBy
      ? share(grand - unpaid, grand)
      : share(chain.paid, grand);
    return {
      ...base,
      link: chain.payments.length
        ? {
            text: t('shortForms.purchaseView.paymentNotes', {
              count: chain.payments.length,
            }),
            to:
              chain.payments.length === 1
                ? `/purchasing/payments/${encodeURIComponent(chain.payments[0] ?? '')}`
                : invoices[0]
                  ? `${INVOICE_PATH}/${encodeURIComponent(invoices[0])}?detailTab=payments`
                  : `${ORDER_PATH}/${encodeURIComponent(orders[0] ?? '')}`,
          }
        : unpaid <= 0 && chain.billedBy
          ? undefined
          : { text: t('shortForms.view.none'), tone: 'plain' },
      title:
        unpaid <= 0 && chain.billedBy && chain.paid <= 0
          ? t('shortForms.view.settled')
          : number(chain.paid),
      aside: !invoices.length
        ? chain.paid > 0
          ? t('shortForms.purchaseView.paidAhead')
          : undefined
        : chain.owed > 0
          ? t('shortForms.view.rest', { amount: number(chain.owed) })
          : undefined,
      percent: done,
      tone: tone(done),
    };
  };

  const steps: ViewStep[] = [];
  if (orders.length)
    steps.push({
      key: 'order',
      icon: <ClipboardList aria-hidden />,
      label: t('shortForms.purchaseView.order'),
      link: named(orders, ORDER_PATH, ''),
      title: t('shortForms.purchaseView.ordered'),
      aside: chain?.orderDate ? dayText(chain.orderDate) : undefined,
      percent: 100,
      tone: 'done',
    });
  steps.push({
    key: 'receive',
    icon: <PackageCheck aria-hidden />,
    label: t('shortForms.purchaseView.receive'),
    link: { text: t('shortForms.view.thisNote'), tone: 'plain' },
    title: got.title,
    aside: got.rest,
    percent: got.percent,
    tone: tone(got.percent),
  });
  // Without the money fields nothing is said of the amounts.
  const prices = grand > 0;
  steps.push({
    key: 'invoice',
    icon: <Receipt aria-hidden />,
    label: t('shortForms.view.invoice'),
    // An invoice the reader may not open is never "none".
    link:
      !invoices.length &&
      (billedShare > 0 ||
        hidden.some((item) => item.type === 'purchaseInvoice'))
        ? undefined
        : named(invoices, INVOICE_PATH, ''),
    title: prices ? number(billed) : billedWords(t, billedShare),
    aside:
      prices && grand > billed
        ? t('shortForms.view.rest', { amount: number(grand - billed) })
        : undefined,
    percent: billedShare,
    tone: tone(billedShare),
  });
  const money = prices && chain ? moneyStep(chain) : undefined;
  if (money) steps.push(money);
  return (
    <ViewProgress
      steps={steps.map((step) =>
        step.key === 'invoice'
          ? draftStep(t, step, 'purchaseInvoice', drafts)
          : step,
      )}
      label={t('sales.screens.groups.progress')}
    />
  );
}
