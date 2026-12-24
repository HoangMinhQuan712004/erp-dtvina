/** The overview of Sản xuất on the short screens (`tq-cuoi-san-xuat-cong-doan`): its steps, their places and their columns. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { MANUFACTURING_ART } from '#components/module-board/art-manufacturing';
import { ModuleBoard, type StepView } from '#components/module-board/board';
import type { StartItem } from '#components/module-board/start';

import { useDocumentCan } from '../../routing/document-view-access.js';
import { ManufacturingHome } from './home.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from './work-order/model.js';

const SCOPES = [
  'documents/salesOrder',
  'documents/workOrder',
  'documents/jobCard',
  'documents/manufactureTransfer',
  'documents/manufactureEntry',
  'documents/bom',
];

const STEPS: Readonly<Record<string, StepView>> = {
  sales: {
    list: '/sales/orders',
    column: '1',
    due: true,
    dateTitle: 'deliverBy',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'reason'],
    titles: { item: 'product', qty: 'toMake', reason: 'bom' },
  },
  orders: {
    list: WORK_ORDER_PATH,
    column: '3',
    due: true,
    dateTitle: 'doneBy',
    columns: ['date', 'item', 'qty', 'uom', 'received', 'reason'],
    titles: {
      item: 'product',
      qty: 'toMake',
      received: 'made',
      reason: 'materials',
    },
    openWords: 'openOrders',
    leftWords: true,
  },
  issue: {
    list: WORK_ORDER_PATH,
    column: '5',
    dateTitle: 'doneBy',
    columns: ['date', 'item', 'qty', 'uom', 'reason'],
    titles: { item: 'product', qty: 'toMake', reason: 'materials' },
    openWords: 'openOrders',
  },
  jobCards: {
    list: '/manufacturing/job-cards',
    column: '7',
    dateTitle: 'doneBy',
    columns: ['date', 'party', 'item', 'usedFor'],
    titles: { item: 'product', party: 'operation', usedFor: 'machine' },
  },
  receive: {
    list: '/manufacturing/entries',
    column: '9',
    dateTitle: 'madeOn',
    columns: ['date', 'item', 'qty', 'uom'],
    titles: { item: 'product' },
  },
  boms: {
    list: '/manufacturing/boms',
    column: '3',
    side: true,
    dateTitle: 'issuedOn',
    columns: ['date', 'item', 'record'],
    titles: { item: 'product' },
  },
  short: {
    list: '/purchasing/material-requests',
    column: '5',
    side: true,
    dateTitle: 'doneBy',
    columns: ['date', 'item', 'qty', 'uom', 'record'],
    titles: { qty: 'shortQty' },
  },
  leftover: {
    list: WORK_ORDER_PATH,
    column: '9',
    side: true,
    dateTitle: 'doneBy',
    columns: ['date', 'item', 'qty', 'uom'],
    titles: { item: 'product', qty: 'leftQty' },
    openWords: 'openOrders',
  },
};

export function ManufacturingBoard(): ReactElement {
  const { t } = useTranslation();
  const canOrder = useDocumentCan(WORK_ORDER_KEY, 'create').can;
  const start = (): readonly StartItem[] =>
    canOrder
      ? [
          {
            key: 'order',
            to: `${WORK_ORDER_PATH}/new`,
            title: t('homeBoard.manufacturing.first.title'),
            hint: t('homeBoard.manufacturing.first.text'),
          },
        ]
      : [];
  const note = (code: string): ReactNode => {
    if (code === 'issued') return t('homeBoard.manufacturing.note.issued');
    if (code === 'enough')
      return (
        <span className='font-semibold text-(--status-success)'>
          {t('homeBoard.manufacturing.note.enough')}
        </span>
      );
    const short = /^short:(\d+)$/u.exec(code);
    return short ? (
      <span className='font-semibold text-(--status-warning)'>
        {t('homeBoard.manufacturing.note.short', { count: Number(short[1]) })}
      </span>
    ) : (
      code
    );
  };
  return (
    <ModuleBoard
      module='manufacturing'
      steps={STEPS}
      art={MANUFACTURING_ART}
      createStep='orders'
      canCreate={canOrder}
      createPath={`${WORK_ORDER_PATH}/new`}
      scopes={SCOPES}
      fallback={<ManufacturingHome />}
      start={start}
      drops={[3, 5, 9]}
      dotted={false}
      noteText={note}
    />
  );
}
