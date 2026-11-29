import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import {
  REPOST_ACCOUNTING,
  REPOST_COLUMNS,
  REPOST_PAYMENT,
} from './config.js';
import {
  REPOST_ACCOUNTING_SCREEN,
  REPOST_PAYMENT_SCREEN,
} from './screens.js';

const list = (kind: typeof REPOST_ACCOUNTING, screen: typeof REPOST_ACCOUNTING_SCREEN) => () =>
  import('../doc-screen/list-page.js').then((page) => ({
    default: () =>
      createElement(page.ScreenListPage, {
        config: screen,
        columns: REPOST_COLUMNS[kind.kind],
        common:
          kind.kind === 'payment'
            ? ['voucherType', 'postingDate', 'ownerId']
            : ['ownerId'],
      }),
  }));
const record = (screen: typeof REPOST_ACCOUNTING_SCREEN) => () =>
  import('../doc-screen/record-screen.js').then((page) => ({
    default: () => createElement(page.DocRecordScreen, { config: screen }),
  }));
const create = (screen: typeof REPOST_ACCOUNTING_SCREEN) => () =>
  import('../doc-screen/create-screen.js').then((page) => ({
    default: () => createElement(page.DocCreateScreen, { config: screen }),
  }));

/** The two repost documents: Ghi lại sổ cái and Ghi lại sổ công nợ, under the module's Chứng từ group. */
export const REPOST_ACCOUNTING_ROUTE = screenRoute(
  REPOST_ACCOUNTING_SCREEN,
  list(REPOST_ACCOUNTING, REPOST_ACCOUNTING_SCREEN),
  record(REPOST_ACCOUNTING_SCREEN),
  create(REPOST_ACCOUNTING_SCREEN),
);
export const REPOST_PAYMENT_ROUTE = screenRoute(
  REPOST_PAYMENT_SCREEN,
  list(REPOST_PAYMENT, REPOST_PAYMENT_SCREEN),
  record(REPOST_PAYMENT_SCREEN),
  create(REPOST_PAYMENT_SCREEN),
);
