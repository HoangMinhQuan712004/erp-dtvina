import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { spreadValueChange } from '../../server/stock/spread.js';
import { connectionOf, step } from './accounting-fx-world.js';
import {
  buildScenario,
  entriesOf,
  runClosing,
} from './stock-period-closing-cases.js';
import { book, settle, type World } from './stock-value-world.js';

/**
 * The K1c scenario with the purchase made dearer by 300 after the issue: a company that counts at the end of the period enters all of
 * it on the account of purchases, and the closing shares it (closing 3 at 180 = 540; issued 3700 − 540 = 3160).
 */
export async function changeThenClose(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  chart: string,
  entered: string,
): Promise<string[]> {
  const w = await buildScenario(app, testApp, chart);
  const knex = await connectionOf(app).client<Knex>();
  const receipt = await knex('stock_ledger_entries')
    .where({ voucher_no: w.receipt })
    .first('voucher_detail_no');
  const service = app.container.resolve(stockLedgerServiceToken);
  const result = await connectionOf(app).transaction((tx) =>
    spreadValueChange(tx, service, {
      voucher: { voucherType: 'changeTest', voucherId: 'periodic' },
      postingDate: `${w.year}-03-20`,
      lines: [
        {
          receipt: {
            voucherType: 'stockEntry',
            voucherId: w.receipt,
            detailNo: String(receipt!.voucher_detail_no),
          },
          amount: 300,
        },
      ],
    }),
  );
  const account = await knex('accounts')
    .where('account_number', entered)
    .first('id');
  expect(result.issued).toEqual([]);
  expect(result.adjustments).toEqual([
    {
      warehouse: w.warehouse,
      batchNo: null,
      amount: 300,
      account: String(account!.id),
    },
  ]);
  const payable = String(
    (await knex('accounts').where('account_number', '3388').first('id'))!.id,
  );
  await book(
    app,
    { payable } as World,
    'changeTest',
    'periodic',
    `${w.year}-03-20`,
    [
      { account: String(account!.id), amount: 300, detail: null },
      { account: payable, amount: -300, detail: null },
    ],
  );
  await settle(app);
  await runClosing(app, w.closing);
  const done = await step(w.admin, 'stockPeriodClosing', w.closing, 'submit');
  expect(done.body.error ?? done.status).toBe(200);
  return entriesOf(app, w.closing);
}
