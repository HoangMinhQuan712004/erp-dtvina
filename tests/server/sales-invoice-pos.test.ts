// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { call, send } from './accounting-fx-world.js';
import { cashAccount, posCase } from './sales-invoice-pos-cases.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { buildWorld, type World } from './purchasing-cases.js';
import { customerOf, stocked, today } from './sales-invoice-cases.js';

/**
 * Bán hàng đợt 3, "Thu tiền luôn" (ERPNext `is_pos` and its payment row), under TT99 (TT133 is in sales-invoice-pos-tt133.test.ts): the invoice takes the money when it is
 * approved (Nợ tiền / Có 131, the second leg against the invoice itself) and owes what is left; a cancel takes it back.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worlds = new Map<string, Promise<World>>();
type App = Parameters<typeof buildWorld>[0];
const worldOf = (app: App, testApp: Parameters<typeof buildWorld>[1], chart: string) => {
  if (!worlds.has(chart)) worlds.set(chart, buildWorld(app, testApp, chart));
  return worlds.get(chart)!;
};

test('TT99: taking the money at once enters Nợ 111 / Có 131, a partial payment leaves the rest owed, a cancel reverses', async ({ app, testApp }) => {
  await posCase(await worldOf(app, testApp, 'vn_tt99_2025'), app);
});

test('a payment over the total, or with no account to take it, is refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp, 'vn_tt99_2025');
  const cash = await cashAccount(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const made = (values: Record<string, unknown>) =>
    call(
      w.admin,
      '/documents/salesInvoice/records',
      send({
        values: { customer, postingDate: today, dueDate: today, ...values },
        lines: {
          items: [{ values: { itemCode: item, qty: 2, rate: 100_000 } }],
          taxes: [],
        },
      }),
    );
  const over = await made({
    isPos: true,
    cashBankAccount: cash,
    paidAmount: 500_000,
  });
  expect(over.status).toBe(400);
  expect(over.body.error?.reason).toBe('ACCOUNTING_SI_PAID_AMOUNT_EXCEEDS');
  const wrong = await made({
    isPos: true,
    cashBankAccount: await cashAccount(app, ['131']),
  });
  expect(wrong.status).toBe(400);
  expect(wrong.body.error?.reason).toBe('ACCOUNTING_SI_PAID_ACCOUNT_REQUIRED');
});
