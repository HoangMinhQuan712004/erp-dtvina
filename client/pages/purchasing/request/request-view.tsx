/**
 * The view of a confirmed material request in a project of short forms (`de-bai-man-xem.md`, mock
 * `mau-that/xem-yeu-cau`): three steps, what each line needs and what was ordered and received of it. The names of the
 * second step and its column follow the purpose. Every figure is the server's request view.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRight,
  ClipboardList,
  PackageCheck,
  PackageMinus,
  ShoppingBasket,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortTable,
} from '#components/short-form';
import {
  ViewDone,
  ViewFact,
  ViewProgress,
  lineWords,
  type ViewStep,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import { today } from '../../accounting/invoices/draft.js';
import { textOf } from '../../catalogs/form-model.js';
import { ENTRY_PATH } from '../../stock/voucher-config.js';
import { ORDER_PATH, RECEIPT_PATH } from '../config.js';
import type { RequestView, ViewLine } from './model.js';
import { useSupplierCell } from './use-supplier-cell.js';

const share = (done: number, whole: number): number =>
  whole > 0 ? Math.round((done / whole) * 100) : 0;

const toneOf = (percent: number): ViewStep['tone'] =>
  percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none';

export function RequestViewLeft({
  view,
  page,
}: {
  readonly view: RequestView;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const asked = textOf(page.bundle.record.transactionDate).slice(0, 10);
  const needed = (view.scheduleDate ?? '').slice(0, 10);
  const days = needed
    ? Math.round((Date.parse(needed) - Date.parse(today())) / 86_400_000)
    : 0;
  const waiting =
    ['approved', 'active', 'paused'].includes(view.status) &&
    view.progressReceived < 100;
  return (
    <ShortFacts>
      <ViewFact label={t('purchasingDocs.request.fields.purpose')}>
        {t(`purchasingDocs.options.purpose.${view.purpose}`)}
      </ViewFact>
      <ViewFact label={t('shortForms.purchaseView.askedOn')}>
        {asked ? dayText(asked) : ''}
      </ViewFact>
      <ViewFact
        label={t('shortForms.purchaseView.neededOn')}
        aside={
          needed && waiting
            ? days < 0
              ? t('homeBoard.lateDays', { count: -days })
              : t('homeBoard.inDays', { count: days })
            : undefined
        }
      >
        {needed ? dayText(needed) : ''}
      </ViewFact>
      {view.setFromWarehouse ? (
        <ViewFact label={t('purchasingDocs.request.fields.setFromWarehouse')}>
          {view.setFromWarehouse.name}
        </ViewFact>
      ) : null}
      <ViewFact label={t('shortForms.purchaseView.warehouse')}>
        {view.setWarehouse?.name ?? ''}
      </ViewFact>
      <ViewFact
        label={t('shortForms.view.remarks')}
        empty={t('shortForms.view.noRemarks')}
      >
        {view.remarks ?? ''}
      </ViewFact>
      <ShortMore />
    </ShortFacts>
  );
}

export function RequestViewMain({
  view,
  description,
  canSupply,
}: {
  readonly view: RequestView;
  readonly description: DocumentTypeDescription;
  readonly canSupply: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const supplierCell = useSupplierCell(view, description, canSupply);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const buying = view.purpose === 'purchase';
  // Waiting for approval: nothing has been ordered or received yet, so there is no progress to draw.
  const confirmed = view.status !== 'review';
  const issue = view.purpose === 'issue';
  const word = buying ? 'order' : issue ? 'issue' : 'move';
  const receives = buying || view.viaTransit;
  const linked = (type: string, path: string): ViewStep['link'] => {
    const found = view.documents.filter(
      (item) => item.type === type && item.status !== 'cancelled',
    );
    if (!found.length)
      return { text: t('shortForms.view.none'), tone: 'plain' };
    return found.length === 1
      ? {
          text: found[0].number ?? t('docs.statuses.draft'),
          to: `${path}/${encodeURIComponent(found[0].id)}`,
        }
      : {
          text: t('shortForms.purchaseView.documents', { count: found.length }),
          to: '?detailTab=links',
        };
  };
  const total = view.lines.length;
  const arrived = view.lines.filter(
    (line) => line.receivedQty >= line.qty,
  ).length;
  const whole = (
    done: number,
    percent: number,
    nothing: 'received' | 'ordered' | 'moved',
  ): string => lineWords(t, { done, total, percent, nothing });
  const second = Math.round(view.progressOrdered);
  const third = Math.round(view.progressReceived);
  const steps: ViewStep[] = [
    {
      key: 'request',
      icon: <ClipboardList aria-hidden />,
      label: t('shortForms.purchaseView.request'),
      link: { text: t('shortForms.view.thisNote'), tone: 'plain' },
      title: t('shortForms.view.wholeItems', { count: total }),
      percent: 100,
      tone: 'done',
    },
    {
      key: 'order',
      icon: buying ? (
        <ShoppingBasket aria-hidden />
      ) : issue ? (
        <PackageMinus aria-hidden />
      ) : (
        <ArrowLeftRight aria-hidden />
      ),
      label: t(`shortForms.purchaseView.purpose.${word}`),
      link: buying
        ? linked('purchaseOrder', ORDER_PATH)
        : linked('stockEntry', ENTRY_PATH),
      title: whole(
        view.orderedLines.done,
        second,
        buying ? 'ordered' : 'moved',
      ),
      percent: second,
      tone: toneOf(second),
    },
    ...(receives
      ? [
          {
            key: 'receive',
            icon: <PackageCheck aria-hidden />,
            label: t('shortForms.purchaseView.receive'),
            link: buying
              ? linked('purchaseReceipt', RECEIPT_PATH)
              : linked('stockEntry', ENTRY_PATH),
            title: whole(arrived, third, buying ? 'received' : 'moved'),
            percent: third,
            tone: toneOf(third),
          },
        ]
      : []),
  ];

  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const done = 'var(--col-done,112px)';
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('homeBoard.columns.item'), role: 'name' },
    figure(
      'qty',
      t('shortForms.purchaseView.need'),
      'quantity',
      'var(--col-qty,84px)',
    ),
    figure('uom', t('homeBoard.columns.uom'), 'text', 'var(--col-uom,60px)'),
    ...(view.lines.some((line) => line.onHandQty !== null)
      ? [
          figure(
            'onHand',
            t('shortForms.purchaseView.onHand'),
            'quantity',
            'var(--col-rate,108px)',
          ),
        ]
      : []),
    ...(confirmed
      ? [
          figure(
            'ordered',
            t(`shortForms.purchaseView.purposeDone.${word}`),
            'text',
            done,
          ),
        ]
      : []),
    ...(confirmed && receives
      ? [
          figure(
            'received',
            t('shortForms.purchaseView.received'),
            'text',
            done,
          ),
        ]
      : []),
    figure('needed', t('shortForms.purchaseView.neededOn'), 'text', '7rem'),
    ...(buying
      ? [figure('supplier', t('homeBoard.columns.supplier'), 'text', '12rem')]
      : []),
  ];
  const bar = (line: ViewLine, taken: number): ReactElement => (
    <ViewDone
      done={number(taken)}
      left={
        taken >= line.qty
          ? t('shortForms.view.full')
          : t('shortForms.view.rest', { amount: number(line.qty - taken) })
      }
      percent={share(taken, line.qty)}
    />
  );
  const cell = (line: ViewLine, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item': {
        const name = line.item.name || line.itemName || '';
        return (
          <ShortItem
            itemCode={line.item.id}
            title={name}
            sub={line.description === name ? '' : (line.description ?? '')}
          >
            <span data-short-item-name>{name}</span>
          </ShortItem>
        );
      }
      case 'qty':
        return <b>{number(line.qty)}</b>;
      case 'uom':
        return line.uom?.name ?? '';
      case 'onHand':
        return line.onHandQty === null ? '' : number(line.onHandQty);
      case 'ordered':
        return bar(line, line.orderedQty);
      case 'received':
        return bar(line, line.receivedQty);
      case 'needed':
        return line.scheduleDate ? dayText(line.scheduleDate) : '';
      case 'supplier':
        return line.remainingQty > 0
          ? supplierCell(line) || t('homeBoard.notChosen')
          : (line.supplier?.name ?? '');
      default:
        return '';
    }
  };

  return (
    <div data-slot='view-main'>
      {confirmed ? (
        <ViewProgress
          steps={steps}
          label={t('sales.screens.groups.progress')}
        />
      ) : null}
      <ShortTable>
        <DocLines<ViewLine>
          mode='view'
          short
          shortCardLabels
          shortCardColumns={['qty', 'ordered', 'received']}
          tableId='purchase.request.view'
          rows={view.lines}
          columns={columns}
          renderCell={(row, column) => cell(row, column)}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => row.item.name || row.itemName || ''}
        />
      </ShortTable>
    </div>
  );
}
