// @vitest-environment node
import { expect } from 'vitest';

import {
  call,
  connectionOf,
  create,
  send,
  test,
  world,
} from './accounting-fx-world.js';

/** data-3 G33: the warehouse keeps its address by line and its contact (warehouse.json 132 to 195). */

test('a warehouse keeps its address by line and its contact', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await create(w.admin, 'warehouse', {
    name: 'Kho địa chỉ',
    addressLine1: '12 Lê Lợi',
    city: 'Hà Nội',
    emailId: 'kho@example.test',
    phoneNo: '024 1234 5678',
  });
  const row = await connectionOf(app)
    .query.selectFrom('warehouses')
    .select(['addressLine1', 'city', 'phoneNo'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Record<string, unknown>>();
  expect(row).toEqual({
    addressLine1: '12 Lê Lợi',
    city: 'Hà Nội',
    phoneNo: '024 1234 5678',
  });
  const refused = await call(
    w.admin,
    '/documents/warehouse/records',
    send({ values: { name: 'Kho cũ', address: 'cũ' } }),
  );
  expect(refused.status).toBe(400);
});
