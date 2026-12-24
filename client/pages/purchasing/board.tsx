/** The overview of Mua hàng on the short screens: its steps, their places and their columns. */
import type { ReactElement } from 'react';

import { BUY_ART } from '#components/module-board/art-buy';
import { ModuleBoard, type StepView } from '#components/module-board/board';

import {
  OPENING_DEBTS_PATH,
  ORDER_KEY,
  ORDER_PATH,
  PAYMENT_PATH,
  RECEIPT_PATH,
} from './config.js';
import { PurchasingHome } from './home.js';
import { INVOICE_PATH } from './invoice/goods-model.js';
import { REQUEST_PATH } from './request/model.js';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { StartItem } from '#components/module-board/start';
import { useDocumentCan } from '../../routing/document-view-access.js';
import { useCatalogLinks } from '../catalogs/links.js';

const SCOPES = [
  'documents/materialRequest',
  'documents/purchaseOrder',
  'documents/purchaseReceipt',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
];

/** Each step's list, its place in the drawing (grid column of the 9-column flow) and its columns. */
const STEPS: Readonly<Record<string, StepView>> = {
  requests: {
    list: REQUEST_PATH,
    column: '1',
    due: true,
    dateTitle: 'needBy',
    columns: ['date', 'item', 'qty', 'uom', 'usedFor', 'party'],
    titles: { qty: 'toOrder' },
  },
  orders: {
    list: ORDER_PATH,
    column: '3',
    due: true,
    dateTitle: 'due',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'received'],
    titles: { qty: 'toReceive' },
  },
  receipts: {
    list: RECEIPT_PATH,
    column: '5',
    dateTitle: 'receivedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'value'],
  },
  invoices: {
    list: INVOICE_PATH,
    column: '7',
    dateTitle: 'invoicedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'value'],
  },
  pay: {
    list: INVOICE_PATH,
    column: '9',
    due: true,
    dateTitle: 'payBy',
    columns: ['date', 'party', 'total', 'paid', 'outstanding'],
  },
  prepaid: {
    list: ORDER_PATH,
    column: '3',
    side: true,
    dateTitle: 'due',
    columns: ['date', 'party', 'item', 'value', 'paid'],
    titles: { paid: 'prepaid' },
  },
  rejects: {
    list: RECEIPT_PATH,
    column: '5 / 8',
    side: true,
    wide: true,
    dateTitle: 'receivedOn',
    columns: ['date', 'party', 'item', 'qty', 'uom', 'reason'],
  },
  refunds: {
    list: PAYMENT_PATH,
    column: '9',
    side: true,
    dateTitle: 'returnedOn',
    columns: ['date', 'party', 'record', 'value'],
    titles: { value: 'owed' },
  },
};

/** The first steps of a company that has bought nothing: each only to who may take it. */
function useStartSteps(): (done: ReadonlySet<string>) => readonly StartItem[] {
  const { t } = useTranslation();
  const links = useCatalogLinks('purchasing');
  const canOpening = useCan({
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'update',
  }).can;
  const canOrder = useDocumentCan(ORDER_KEY, 'create').can;
  return (done) => {
    const step = (key: string, to: string | undefined): StartItem[] =>
      to
        ? [
            {
              key,
              to,
              done: done.has(key),
              title: t(`purchasingPay.home.steps.${key}.title`),
              hint: t(`purchasingPay.home.steps.${key}.text`),
            },
          ]
        : [];
    return [
      ...step(
        'suppliers',
        links.opens('purchasingSuppliers')
          ? links.listPath('supplier')
          : undefined,
      ),
      ...step('items', links.listPath('item')),
      ...step(
        'openingDebts',
        canOpening && links.opens('purchasingPayables')
          ? OPENING_DEBTS_PATH
          : undefined,
      ),
      ...(canOrder
        ? [
            {
              key: 'order',
              to: `${ORDER_PATH}/new`,
              title: t('homeBoard.start.firstOrder.title'),
              hint: t('homeBoard.start.firstOrder.text'),
            },
          ]
        : []),
    ];
  };
}

export function PurchasingBoard(): ReactElement {
  const start = useStartSteps();
  const canOrder = useDocumentCan(ORDER_KEY, 'create').can;
  return (
    <ModuleBoard
      module='purchasing'
      steps={STEPS}
      art={BUY_ART}
      createStep='orders'
      canCreate={canOrder}
      createPath={`${ORDER_PATH}/new`}
      scopes={SCOPES}
      fallback={<PurchasingHome />}
      start={start}
    />
  );
}
