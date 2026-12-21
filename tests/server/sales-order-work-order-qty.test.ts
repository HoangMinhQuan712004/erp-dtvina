// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  buildWorld,
  newItem,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Chạy thử qt-mold mục 1: đơn bán lưu 500 `NOT NULL constraint failed: sales_order_items.work_order_qty`.
 * Hai số do Sản xuất ghi (`workOrderQty`, `producedQty`) là cột NOT NULL default 0; ô không nhập, form gửi null,
 * hoặc dòng chép từ báo giá đều phải ra 0, không phải NULL.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);

async function toggle(w: World, disabled: string[]) {
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled }, 'PUT'),
  );
  expect(saved.status).toBe(200);
}

const quantities = async (
  app: Parameters<typeof connectionOf>[0],
  id: string,
) =>
  connectionOf(app)
    .query.selectFrom('salesOrderItems')
    .select(['workOrderQty', 'producedQty'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

test('a sales order saves whatever the form sends for the two manufacturing quantities, with Sản xuất on or off', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const items = [await newItem(w), await newItem(w), await newItem(w)];
  const customer = await create(w.admin, 'customer', {
    name: `Khach ${tag()}`,
  });
  const line = (at: number, extra: Row = {}) => ({
    values: {
      itemCode: items[at],
      qty: 2,
      rate: 1000,
      warehouse: w.warehouse,
      deliveryDate: today,
      ...extra,
    },
  });
  for (const disabled of [[], ['manufacturing']]) {
    await toggle(w, disabled);
    const reply = await call(
      w.admin,
      '/documents/salesOrder/records',
      send({
        values: { customer, transactionDate: today, deliveryDate: today },
        lines: {
          items: [
            line(0),
            ...(disabled.length
              ? []
              : [line(1, { workOrderQty: null, producedQty: null })]),
            line(2),
          ],
          taxes: [],
        },
      }),
    );
    expect({ disabled, status: reply.status, error: reply.body.error }).toEqual(
      { disabled, status: 201, error: undefined },
    );
    const rows = await quantities(app, reply.body.data!.id);
    for (const row of rows)
      expect([Number(row.workOrderQty), Number(row.producedQty)]).toEqual([
        0, 0,
      ]);
  }
});
