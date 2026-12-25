/** The overview of Kho on the short screens: its steps and their columns; the drawing is {@link StockMap}. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ModuleBoard, type StepView } from '#components/module-board/board';
import type { StartItem } from '#components/module-board/start';
import { StockMap } from '#components/module-board/stock-map';
import { STOCK_ART, STORE_ART } from '#components/module-board/art-stock';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../routing/document-view-access.js';
import { formatAmount } from '../catalogs/form-model.js';
import { ORDER_PATH as PURCHASE_ORDERS } from '../purchasing/config.js';
import { ORDER_PATH as SALES_ORDERS } from '../sales/selling/config.js';
import { StockHome } from './reports/home-page.js';
import { catalogModule } from '../catalogs/modules.js';
import { ENTRY_PATH } from './voucher-config.js';

const SCOPES = [
  'documents/purchaseOrder',
  'documents/purchaseReceipt',
  'documents/salesOrder',
  'documents/deliveryNote',
  'documents/stockEntry',
  'documents/stockReconciliation',
  'documents/manufactureEntry',
  'documents/workOrder',
];

const STEPS: Readonly<Record<string, StepView>> = {
  receive: {
    list: PURCHASE_ORDERS,
    column: '1',
    due: true,
    dateTitle: 'due',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'received'],
    titles: { qty: 'toReceive', party: 'supplier' },
  },
  finished: {
    list: '/manufacturing/entries',
    column: '1',
    dateTitle: 'receivedIn',
    columns: ['date', 'item', 'qty', 'uom'],
    titles: { qty: 'madeQty' },
  },
  customerReturn: {
    list: '/sales/returns',
    column: '1',
    dateTitle: 'returnedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom'],
    titles: { party: 'customer' },
  },
  stockLevel: {
    list: '/stock/reports/summary?period=month',
    column: '3',
    dateTitle: 'due',
    columns: ['item', 'usedFor', 'qty', 'uom', 'reason', 'suggest'],
    titles: {
      usedFor: 'warehouse',
      qty: 'onHand',
      reason: 'level',
      suggest: 'suggest',
    },
  },
  transfer: {
    list: ENTRY_PATH,
    column: '3',
    dateTitle: 'issuedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'reason'],
    titles: { party: 'route', reason: 'sender' },
  },
  count: {
    list: '/stock/counts',
    column: '3',
    dateTitle: 'issuedOn',
    columns: ['date', 'usedFor', 'party', 'received'],
    titles: { usedFor: 'warehouse', party: 'counter', received: 'counted' },
  },
  deliver: {
    list: SALES_ORDERS,
    column: '5',
    due: true,
    dateTitle: 'deliverBy',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'received'],
    titles: { qty: 'toDeliver', received: 'delivered', party: 'customer' },
  },
  issue: {
    list: '/manufacturing/work-orders',
    column: '5',
    due: true,
    dateTitle: 'doneBy',
    columns: ['date', 'item', 'qty', 'uom', 'received'],
    titles: { qty: 'toIssue', received: 'made' },
  },
  supplierReturn: {
    list: '/purchasing/purchase-receipts',
    column: '5',
    dateTitle: 'receivedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'reason'],
    titles: { qty: 'toGiveBack', party: 'supplier' },
  },
};

/** The first steps of a company that has moved nothing: each only to who may take it. */
function useStartSteps(): (done: ReadonlySet<string>) => readonly StartItem[] {
  const { t } = useTranslation();
  const canOrder = useDocumentCan('purchaseOrder', 'create').can;
  const canEntry = useDocumentCan('stockEntry', 'create').can;
  return () => {
    const item = (key: string, to: string): StartItem => ({
      key,
      to,
      title: t(`homeBoard.stock.first.${key}.title`),
      hint: t(`homeBoard.stock.first.${key}.text`),
    });
    return [
      ...(canOrder ? [item('receive', `${PURCHASE_ORDERS}/new`)] : []),
      ...(canEntry ? [item('entry', `${ENTRY_PATH}/new`)] : []),
    ];
  };
}

export function StockBoard(): ReactElement {
  const { t, i18n } = useTranslation();
  const start = useStartSteps();
  const canEntry = useDocumentCan('stockEntry', 'create').can;
  const amount = (value: string): string => formatAmount(value, i18n.language);
  // The server sends a row's level or expiry as a code with its figures.
  const note = (code: string): string => {
    const [kind, ...parts] = code.split(':');
    if (kind === 'low') {
      const [level, , coming] = parts;
      return t('homeBoard.stock.note.low', {
        level: amount(level),
        coming: Number(coming)
          ? t('homeBoard.stock.note.incoming', { count: amount(coming) })
          : t('homeBoard.stock.note.none'),
      });
    }
    if (kind === 'lot') {
      const [date, days] = parts;
      const left = Number(days);
      return t('homeBoard.stock.note.lot', {
        date: dayText(date),
        left: t(`homeBoard.stock.note.${left < 0 ? 'over' : 'left'}`, {
          count: Math.abs(left),
        }),
      });
    }
    return code;
  };
  return (
    <ModuleBoard
      module='stock'
      steps={STEPS}
      art={{ ...STOCK_ART, stockLevel: STORE_ART }}
      createStep='transfer'
      createLabel={t('homeBoard.stock.create')}
      canCreate={canEntry}
      createPath={`${ENTRY_PATH}/new`}
      scopes={SCOPES}
      fallback={<StockHome module={catalogModule('stock')} />}
      start={start}
      noteText={note}
      map={(board, pick) => (
        <StockMap steps={board.steps} open={board.open} pick={pick} />
      )}
    />
  );
}
