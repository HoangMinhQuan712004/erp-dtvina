/**
 * The view of a confirmed return to a supplier in a project of short forms (`de-bai-man-xem.md`, mock
 * `mau-that/xem-tra-hang`): what went back, why, what the order still lacks and what came off the debt. A draft opens the
 * entry form. Every figure comes from the server's return view.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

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
  usePartyRecord,
} from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf } from '../../catalogs/form-model.js';
import { ORDER_PATH, RECEIPT_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import {
  useMoney,
  usePurchaseDefaults,
  useSeesDebts,
} from '../shared-hooks.js';
import type { ReturnView } from './model.js';

type Line = ReturnView['lines'][number];

const link = (path: string, id: string, text: string): ReactElement => (
  <Link
    to={`${path}/${encodeURIComponent(id)}`}
    className='text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
  >
    {text}
  </Link>
);

/** What is owed to the supplier in all, in the return's currency; nothing without the right to the debt reports. */
function useSupplierDebt(view: ReturnView): number | undefined {
  const seesDebt = useSeesDebts();
  return useListData<{
    data: {
      rows: readonly { supplier: string; currency: string; debt: number }[];
    };
  }>(
    `purchasing/payables?view=supplier&supplier=${encodeURIComponent(view.supplier)}`,
    {
      active: seesDebt && Boolean(view.supplier) && view.money !== undefined,
    },
  ).data?.data.rows.find(
    (row) => row.supplier === view.supplier && row.currency === view.currency,
  )?.debt;
}

export function ReturnViewLeft({
  view,
  page,
}: {
  readonly view: ReturnView;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const party = usePartyRecord('supplier', view.supplier);
  const owed = useSupplierDebt(view);
  const warehouses = [
    ...new Set(view.lines.map((line) => line.warehouseName).filter(Boolean)),
  ];
  const at = view.postingDate
    ? [dayText(view.postingDate), (view.postingTime ?? '').slice(0, 5)]
        .filter(Boolean)
        .join(', ')
    : '';
  return (
    <>
      <ShortParty
        label={t('homeBoard.columns.supplier')}
        id={view.supplier}
        name={party?.name ?? view.supplierName ?? ''}
        sub={
          owed !== undefined
            ? t('shortForms.purchaseView.owesAfter', {
                amount: new Intl.NumberFormat(i18n.language, {
                  maximumFractionDigits: 2,
                }).format(owed),
              })
            : partyLine(party, (taxId) =>
                t('shortForms.frame.taxLine', { taxId }),
              )
        }
      />
      <ShortFacts>
        <ViewFact label={t('shortForms.view.returnFrom')}>
          {link(
            view.type === 'purchaseReceipt' ? RECEIPT_PATH : INVOICE_PATH,
            view.source.id,
            view.source.number ?? '',
          )}
        </ViewFact>
        {view.orders.length ? (
          <ViewFact label={t('shortForms.purchaseView.order')}>
            <span className='flex flex-wrap gap-x-2'>
              {view.orders.map((order) => (
                <span key={order.id}>
                  {link(ORDER_PATH, order.id, order.number ?? '')}
                </span>
              ))}
            </span>
          </ViewFact>
        ) : null}
        <ViewFact label={t('shortForms.purchaseView.handedAt')}>{at}</ViewFact>
        <ViewFact label={t('shortForms.purchaseView.fromWarehouse')}>
          {warehouses.join(', ')}
        </ViewFact>
        <ViewFact label={t('shortForms.view.remarks')}>
          {textOf(record.remarks)}
        </ViewFact>
        <ViewFact
          label={t('purchasingReturns.fields.returnDocumentNo')}
          secondary
        >
          {view.returnDocumentNo ?? ''}
        </ViewFact>
        <ViewFact label={t('purchasingReturns.fields.collectedBy')} secondary>
          {view.collectedBy ?? ''}
        </ViewFact>
        <ViewFact label={t('purchasingReturns.fields.billNo')} secondary>
          {view.billNo ?? ''}
        </ViewFact>
        <ViewFact label={t('purchasingReturns.fields.billDate')} secondary>
          {view.billDate ? dayText(view.billDate) : ''}
        </ViewFact>
        <ViewFact
          label={t('purchasingReturns.adjustment.receivedDate')}
          secondary
        >
          {view.adjustmentReceivedDate
            ? dayText(view.adjustmentReceivedDate)
            : ''}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function ReturnViewMain({
  view,
  page,
}: {
  readonly view: ReturnView;
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const owed = useSupplierDebt(view);
  const { companyCurrency } = usePurchaseDefaults();
  const withUnit = useMoney(view.currency, companyCurrency);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const stored =
    (
      page.bundle.record.lines as
        { items?: readonly Record<string, unknown>[] } | undefined
    )?.items ?? [];
  const lot = (line: Line): string =>
    textOf(stored.find((row) => textOf(row.id) === line.id)?.batchNo);
  const prices = view.money !== undefined;
  const short = view.lines.filter((line) => (line.orderShort ?? 0) > 0);
  const locked = view.buttons.cancel.shown && view.buttons.cancel.reason;

  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('homeBoard.columns.item'), role: 'name' },
    ...(view.lines.some(lot)
      ? [
          figure(
            'lot',
            t('shortForms.view.lot'),
            'text',
            'minmax(var(--col-lot,116px),max-content)',
          ),
        ]
      : []),
    figure(
      'qty',
      t('shortForms.view.returnQty'),
      'quantity',
      'var(--col-qty,84px)',
    ),
    figure('uom', t('homeBoard.columns.uom'), 'text', 'var(--col-uom,60px)'),
    figure('reason', t('homeBoard.columns.reason'), 'text', '10rem'),
    ...(view.lines.some((line) => line.orderShort !== null)
      ? [
          figure(
            'short',
            t('shortForms.purchaseView.orderShort'),
            'amount',
            'var(--col-done,112px)',
          ),
        ]
      : []),
    ...(prices
      ? [
          figure(
            'rate',
            t('shortForms.purchaseView.rate'),
            'amount',
            'var(--col-rate,108px)',
          ),
          figure(
            'amount',
            t('shortForms.view.refund'),
            'amount',
            'var(--col-amount,112px)',
          ),
        ]
      : []),
  ];
  const cell = (line: Line, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <ShortItem itemCode={line.itemCode} title={line.itemName ?? ''}>
            <span data-short-item-name>{line.itemName}</span>
          </ShortItem>
        );
      case 'lot':
        return <span className='whitespace-nowrap'>{lot(line)}</span>;
      case 'qty':
        return number(line.qty);
      case 'uom':
        return line.uomName ?? '';
      case 'reason':
        return line.returnReason ?? '';
      case 'short':
        return line.orderShort === null ? (
          ''
        ) : line.orderShort > 0 ? (
          <b className='text-tone-amber-foreground'>
            {number(line.orderShort)}
          </b>
        ) : (
          t('purchasingReturns.form.full')
        );
      case 'rate':
        return line.rate === undefined ? '' : number(line.rate);
      case 'amount':
        return line.amount === undefined ? '' : <b>{number(line.amount)}</b>;
      default:
        return '';
    }
  };
  const money = view.money;
  // A cancelled return, or one still being approved, has taken nothing off yet.
  const settled = view.status !== 'cancelled' && view.status !== 'review';
  // Credit of a paid invoice is netted later: "Trừ vào nợ 0 đ" would say nothing happened to it.
  const usedLater =
    settled && money?.takenOff === 0 && view.creditUsed && view.creditUsedIn;
  const notice = (children: ReactNode): ReactElement => (
    <div className='flex gap-3 rounded-xl border bg-card px-4 py-3 text-14'>
      <Info aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
      <p>{children}</p>
    </div>
  );
  return (
    <div data-slot='view-main'>
      {locked
        ? notice(
            t(`docs.errors.${view.buttons.cancel.reason}`, {
              list: view.buttons.cancel.list,
            }),
          )
        : null}
      <ShortTable>
        <DocLines<Line>
          mode='view'
          short
          shortCardLabels
          tableId='purchase.return.view'
          rows={view.lines}
          columns={columns}
          renderCell={(row, column) => cell(row, column)}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => row.itemName ?? ''}
        />
      </ShortTable>
      {short.length && view.closeOrders.length
        ? notice(
            <>
              <b>
                {t('shortForms.purchaseView.shortNotice', {
                  count: short.length,
                })}
              </b>{' '}
              {t('shortForms.purchaseView.shortHint')}
            </>,
          )
        : null}
      {money ? (
        <ShortTotals
          cells={[
            {
              key: 'goods',
              label: t('shortForms.view.returnValue'),
              value: number(money.goods),
            },
            {
              key: 'tax',
              label: t('doc.vat'),
              value: number(money.tax),
            },
            settled && {
              key: 'left',
              label: t('purchasingReturns.money.left'),
              // What is owed to the supplier in all, as the card beside says (mock xem-tra-hang); without the right to the
              // debt reports, what is left on the document returned.
              value: number(owed ?? money.sourceOwed),
            },
            settled &&
              money.owedBack > 0 && {
                key: 'back',
                label: t('purchasingReturns.money.owedBack'),
                value: number(money.owedBack),
              },
          ]}
          total={
            settled && !usedLater
              ? {
                  key: 'takenOff',
                  label: t('shortForms.purchaseView.takenOff'),
                  value: withUnit(money.takenOff),
                }
              : {
                  key: 'total',
                  label: t('shortForms.view.total'),
                  value: withUnit(money.total),
                }
          }
        />
      ) : null}
      {usedLater ? (
        <p data-slot='return-used' className='text-14 font-semibold'>
          {t(
            view.creditUsedByPayment
              ? 'purchasingReturns.view.usedInPayment'
              : 'purchasingReturns.view.usedInDocument',
            { list: view.creditUsedIn },
          )}
        </p>
      ) : null}
      {money && money.taxLater > 0 ? (
        <p className='text-13 text-muted-foreground'>
          {t('purchasingReturns.view.taxLater', {
            amount: withUnit(money.taxLater),
          })}
        </p>
      ) : null}
    </div>
  );
}
