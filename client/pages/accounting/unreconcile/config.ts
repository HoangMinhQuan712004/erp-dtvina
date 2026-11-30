import { Unlink } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';

/**
 * Gỡ đối trừ (Unreconcile Payment, unreconcile_payment.json), listed in ERPNext's Accounting workspace under Reconciliation. The
 * documents are made from the voucher itself (the payment's or the invoice's "Gỡ đối trừ" menu, `UnreconcileDialog`), which asks
 * the payment ledger for the rows and ticks them, so the list has no "Thêm" button and a record is read here.
 */
export const UNRECONCILE_KEY = 'unreconcilePayment';
export const UNRECONCILE_PATH = '/unreconcile-payments';
export const UNRECONCILE_LINES = 'allocations';

export const UNRECONCILE_STATIC: ScreenStatic = {
  key: UNRECONCILE_KEY,
  icon: Unlink,
  path: UNRECONCILE_PATH,
  routeName: 'accountingUnreconcilePayments',
  titleKey: 'accounting.unreconcilePayment.title',
  text: {
    new: 'accounting.unreconcileScreen.new',
    newTitle: 'accounting.unreconcileScreen.newTitle',
    created: 'accounting.unreconcileScreen.created',
    createFailed: 'accounting.unreconcileScreen.createFailed',
    infoTab: 'accounting.unreconcileScreen.infoTab',
  },
};

/** The columns of the list: the number, the state, the voucher and when. */
export const UNRECONCILE_COLUMNS = [
  'number',
  'status',
  'voucherType',
  'ownerId',
  'createdAt',
] as const;
