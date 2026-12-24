/** The overview of Bán hàng on the short screens: its steps, their places and their columns. */
import type { ReactElement } from 'react';

import { SALES_ART } from '#components/module-board/art-sales';
import { ModuleBoard, type StepView } from '#components/module-board/board';

import { SalesHome } from './home.js';
import { DELIVERY_PATH, ORDER_PATH, QUOTATION_PATH } from './selling/config.js';
import { useTranslation } from '@nocobase/i18n/client';
import type { StartItem } from '#components/module-board/start';
import { useDocumentCan } from '../../routing/document-view-access.js';
import { useSalesStartSteps } from './start-steps.js';

const INVOICES = '/sales/sales-invoices';

const SCOPES = [
  'documents/quotation',
  'documents/salesOrder',
  'documents/deliveryNote',
  'documents/salesInvoice',
  'documents/paymentEntry',
];

const STEPS: Readonly<Record<string, StepView>> = {
  quotations: {
    list: QUOTATION_PATH,
    column: '1',
    dateTitle: 'validUntil',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'value'],
  },
  orders: {
    list: ORDER_PATH,
    column: '3',
    due: true,
    dateTitle: 'dueDeliver',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'have'],
    titles: {
      item: 'itemsToDeliver',
      qty: 'toDeliver',
      received: 'delivered',
      have: 'inStore',
    },
  },
  deliveries: {
    list: DELIVERY_PATH,
    column: '5',
    dateTitle: 'deliveredOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'value'],
  },
  invoices: {
    list: INVOICES,
    column: '7',
    dateTitle: 'invoicedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'value'],
  },
  collect: {
    list: INVOICES,
    column: '9',
    due: true,
    dateTitle: 'collectBy',
    columns: ['date', 'party', 'total', 'paid', 'outstanding'],
    titles: { paid: 'collected', outstanding: 'toCollect' },
  },
  deposits: {
    list: ORDER_PATH,
    column: '3',
    side: true,
    dateTitle: 'deliverBy',
    columns: ['date', 'party', 'item', 'value', 'paid'],
    titles: { paid: 'deposit' },
  },
  returns: {
    list: '/sales/returns',
    column: '5 / 8',
    side: true,
    wide: true,
    dateTitle: 'returnedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom'],
  },
  refunds: {
    list: '/sales/returns',
    column: '9',
    side: true,
    dateTitle: 'returnedOn',
    columns: ['date', 'party', 'item', 'value'],
    titles: { value: 'toRefund' },
  },
};

export function SalesBoard(): ReactElement {
  const { t } = useTranslation();
  const setup = useSalesStartSteps();
  const canOrder = useDocumentCan('salesOrder', 'create').can;
  const start = (): readonly StartItem[] => [
    ...setup.map((step) => ({
      key: step.key,
      to: step.to,
      title: t(`sales.home.start.${step.words ?? step.key}.title`),
      hint: t(`sales.home.start.${step.words ?? step.key}.hint`),
    })),
    ...(canOrder
      ? [
          {
            key: 'order',
            to: `${ORDER_PATH}/new`,
            title: t('homeBoard.start.firstSale.title'),
            hint: t('homeBoard.start.firstSale.text'),
          },
        ]
      : []),
  ];
  return (
    <ModuleBoard
      module='sales'
      steps={STEPS}
      art={SALES_ART}
      createStep='orders'
      canCreate={canOrder}
      createPath={`${ORDER_PATH}/new`}
      scopes={SCOPES}
      fallback={<SalesHome />}
      start={start}
    />
  );
}
