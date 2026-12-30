// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import {
  debtOf,
  dueOf,
  orderFilter,
  ordersOf,
  salesOf,
  spanOf,
  type OrderRow,
} from '../../client/project/dtvina/overview/model.js';
import type { ReportData } from '../../client/pages/reports/model.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, TODAY, type Session } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  issued,
  newCustomer,
  newItem,
  personWith,
  received,
  salesVat,
  sold,
} from './project-dtv-world.js';

/**
 * Tổng quan kinh doanh adds up what the core's reports answer, so with the invoices behind the slips closed it still says what
 * the goods slips say, and a person without the price right is sent no money.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const span = spanOf('months6', TODAY)!;
const days = `period=range&from=${span.from}&to=${span.to}`;

async function report(who: Session, path: string): Promise<ReportData> {
  const reply = await call(who, `/reports/${path}`);
  expect({ path, status: reply.status }).toEqual({ path, status: 200 });
  return reply.body.data as unknown as ReportData;
}
async function orderRows(who: Session): Promise<readonly OrderRow[]> {
  const reply = await call(
    who,
    `/documents/salesOrder/records?${new URLSearchParams({
      filter: orderFilter(span),
      sort: '-transactionDate',
      limit: '200',
    }).toString()}`,
  );
  expect(reply.status).toBe(200);
  return (reply.body.data as unknown as { items: readonly OrderRow[] }).items;
}

test('số trên trang bằng số của phiếu và báo cáo; không có quyền giá thì không có tiền', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 10, rate: 1000 }]);
  const customer = await newCustomer(w);
  const taxesAndCharges = await salesVat(app, 8);
  const order = await sold(
    app,
    w,
    customer,
    [{ itemCode: item, qty: 10, rate: 5000 }],
    { taxesAndCharges },
  );
  await issued(w, [{ itemId: item, qty: 4, from: 0 }], order);

  // 4 of 10 went out at 5 000, bought at 1 000: 20 000 before VAT, 16 000 of it profit.
  const sales = salesOf(
    (await report(w.admin, `sales-profit?${days}`)).rows,
    span,
  );
  expect(sales).toMatchObject({ amount: 20_000, profit: 16_000, rate: 0.8 });
  expect(sales.quantities.map(({ qty }) => qty)).toEqual([4]);
  for (const parts of [sales.months, sales.groups, sales.customers])
    expect(parts.reduce((total, { amount }) => total + amount, 0)).toBe(
      sales.amount,
    );

  const { receivable } = await figuresOf(app, w, { item, customer });
  expect(debtOf((await report(w.admin, 'sales-debt')).rows).owed).toBe(
    receivable,
  );
  expect(ordersOf(await orderRows(w.admin), span)).toEqual({
    count: 1,
    before: 0,
    average: 50_000,
  });
  expect(dueOf((await report(w.admin, 'sales-orders')).rows)).toMatchObject([
    { id: order.id, value: 30_000 },
  ]);

  const seller = await personWith(app, testApp, w, {
    salesOrder: ['view'],
    'settings:sales.reports': ['view'],
  });
  const listed = await call(seller, '/reports');
  expect(listed.body.data).toEqual(['sales-orders']);
  expect((await call(seller, `/reports/sales-profit?${days}`)).status).toBe(
    403,
  );
  expect(ordersOf(await orderRows(seller), span)).toMatchObject({
    count: 1,
    average: null,
  });
  expect(dueOf((await report(seller, 'sales-orders')).rows)).toMatchObject([
    { id: order.id, value: null },
  ]);
});
