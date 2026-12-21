// @vitest-environment node
import type { Knex } from 'knex';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { salesCostLines } from '../../server/sales/invoice-stock.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  periodic,
  stockRows,
  type World,
} from './purchasing-cases.js';
import {
  customerOf,
  invoiceOf,
  link,
  outputVat,
  stocked,
} from './sales-invoice-cases.js';

/**
 * Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 4, 7), TT133: the same invoice as under TT99. Revenue is 511 and the
 * tax the 3331 family (33311), the stock account is 156 (a sub-account of it), and a company that counts at the end of the period
 * (TT133 Điều 22 khoản 12b) enters no cost in the period.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));

type App = Parameters<typeof buildWorld>[0];

async function costOf(app: App, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const out: string[] = [];
  for (const line of await salesCostLines(connectionOf(app), id)) {
    const account = (await knex('accounts')
      .where({ id: String(line.account) })
      .first('account_number')) as { account_number: string };
    const debit = Number(line.debit ?? 0);
    out.push(
      `${account.account_number} ${debit ? `D ${debit}` : `C ${Number(line.credit)}`}`,
    );
  }
  return out.sort();
}

test('TT133: 4 of 10 at 200,000 with 8 per cent VAT enters 131 / 511 / 3331, and a plain invoice is 131 / 511', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const taxed = await invoiceOf(w, customer, item, 4, { rate: 200_000, tax: 8, taxAccount: await outputVat(app) });
  await approve(w, 'salesInvoice', taxed);
  const lines = await entries(app, taxed);
  expect(lines).toContain('131 D 864000');
  expect(lines.filter((line) => /^511\d* C 800000$/u.test(line))).toHaveLength(1);
  expect(lines.filter((line) => /^3331\d* C 64000$/u.test(line))).toHaveLength(1);
  const plain = await invoiceOf(w, customer, item, 4, { rate: 200_000 });
  await approve(w, 'salesInvoice', plain);
  const flat = await entries(app, plain);
  expect(flat).toHaveLength(2);
  expect(flat).toContain('131 D 800000');
  expect(flat.filter((line) => /^511\d* C 800000$/u.test(line))).toHaveLength(1);
});

test('TT133: an invoice that takes the goods out enters Nợ 632 / Có 156 of the cost into the ledger; at the end of the period it enters none', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 2);
  await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
  await approve(w, 'salesInvoice', invoice);
  expect(await stockRows(app, invoice)).toEqual(['-2 x 0']);
  // Through the real approval: revenue 511 (a sub-account) and the cost of goods, line by line (TT133 Điều 41, Điều 62).
  const posted = await entries(app, invoice);
  expect(posted).toHaveLength(4);
  expect(posted).toContain('632 D 160000');
  expect(posted.filter((line) => /^131\d* D 200000$/u.test(line))).toHaveLength(1);
  expect(posted.filter((line) => /^511\d* C 200000$/u.test(line))).toHaveLength(1);
  expect(posted.filter((line) => /^156\d* C 160000$/u.test(line))).toHaveLength(1);

  await periodic(app, true);
  try {
    expect(await costOf(app, invoice)).toEqual([]);
  } finally {
    await periodic(app, false);
  }
});
