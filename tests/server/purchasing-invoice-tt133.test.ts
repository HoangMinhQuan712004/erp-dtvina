// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { lastMonthEnd } from '../../server/purchasing/transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, send } from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  periodic,
  buildWorld,
  newItem,
  receiptLines,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * The worked examples 6.1, 6.3 and 6.6 of docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md under Circular 133,
 * perpetual and periodic, with accounting on and off.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));

async function receive(
  app: Application,
  w: World,
  item: string,
  qty: number,
  rate: number,
) {
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: today,
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: { itemCode: item, qty, rate, warehouse: w.warehouse },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  const [line] = await receiptLines(app, id);
  return { id, line: String(line.id) };
}

async function vat(app: Application) {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: '1331' })
    .first('id');
  return String(row.id);
}

let booksOff = false;

async function sendInvoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const account = booksOff ? undefined : await vat(app);
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: items.map((row) => ({ values: row })),
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              ...(account ? { accountHead: account } : {}),
              rate: 10,
              description: 'VAT 10%',
            },
          },
        ],
      },
    }),
  );
}

async function invoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const made = await sendInvoice(app, w, items, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

/** The payment ledger's balance of what is owed for each voucher. */
async function owed(app: Application, ...vouchers: string[]) {
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('payment_ledger_entries')
    .whereIn('against_voucher_no', vouchers)
    .where({ delinked: false })
    .select('against_voucher_no', 'amount');
  return vouchers.map((id) =>
    rows
      .filter((row) => String(row.against_voucher_no) === id)
      .reduce((sum, row) => sum + Number(row.amount), 0),
  );
}

const cases = [
  { name: 'books on, perpetual', off: false, periodic: false, goods: '156' },
  { name: 'books off', off: true, periodic: false, goods: '156' },
  { name: 'books on, periodic', off: false, periodic: true, goods: '611' },
];

for (const mode of cases)
  test(`6.1 and 6.6 under TT133, ${mode.name}`, async ({ app, testApp }) => {
    const w = await world(app, testApp);
    await books(app, mode.off, w.admin);
    booksOff = mode.off;
    await periodic(app, mode.periodic);
    try {
      const sum = async () => ({
        payable: -(await accountBalance(app, '331')),
        vat: await accountBalance(app, '133'),
        goods: await accountBalance(app, mode.goods),
        transit: await accountBalance(app, '151'),
      });
      const moved = async (before: Awaited<ReturnType<typeof sum>>) => {
        const now = await sum();
        return {
          payable: now.payable - before.payable,
          vat: now.vat - before.vat,
          goods: now.goods - before.goods,
          transit: now.transit - before.transit,
        };
      };

      let before = await sum();
      const item = await newItem(w);
      const receipt = await receive(app, w, item, 10, 1000);
      const priced = await invoice(app, w, [
        {
          itemCode: item,
          qty: 10,
          rate: 1100,
          purchaseReceiptItem: receipt.line,
        },
      ]);
      expect(await moved(before)).toEqual({
        payable: 12100,
        vat: 1100,
        goods: 11000,
        transit: 0,
      });
      expect(await owed(app, priced, receipt.id)).toEqual([12100, 0]);

      before = await sum();
      const late = await newItem(w);
      const bill = await invoice(
        app,
        w,
        [{ itemCode: late, qty: 10, rate: 1000 }],
        {
          updateStock: false,
          postingDate: lastMonthEnd(),
          setPostingTime: true,
        },
      );
      expect(await moved(before)).toEqual({
        payable: 11000,
        vat: 1000,
        goods: 0,
        transit: 10000,
      });
      const made = await call(
        w.admin,
        `/purchasing/invoices/${bill}/receipt`,
        send({ setWarehouse: w.warehouse }),
      );
      expect({ status: made.status, error: made.body.error }).toEqual({
        status: 200,
        error: undefined,
      });
      await approve(w, 'purchaseReceipt', made.body.data!.id);
      expect(await moved(before)).toEqual({
        payable: 11000,
        vat: 1000,
        goods: 10000,
        transit: 0,
      });
    } finally {
      await periodic(app, false);
      await books(app, false, w.admin);
      booksOff = false;
    }
  });
