// @vitest-environment node
import { expect } from 'vitest';

import { precisionOf, roundTo } from '../../server/accounting/posting-math.js';
import { call, create, send, test, world } from './accounting-fx-world.js';

/** data-3 G3: a currency's digits come from its number format (frappe `get_precision_from_currency_format`). */

test('a currency rounds to the digits of its number format: VND none, USD two, a three-digit format three', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(precisionOf('VND')).toBe(0);
  expect(precisionOf('USD')).toBe(2);
  expect(roundTo(1234.567, precisionOf('VND'))).toBe(1235);
  expect(roundTo(1.005, precisionOf('USD'))).toBe(1.01);
  // A new currency takes the digits of its format as soon as it is saved; with no format, the system's two.
  const id = await create(w.admin, 'currency', {
    name: 'KWD',
    numberFormat: 'commaDot3',
  });
  expect(precisionOf('KWD')).toBe(3);
  expect(
    (
      await call(
        w.admin,
        `/documents/currency/records/${id}`,
        send({ values: { numberFormat: 'dot0' } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect(precisionOf('KWD')).toBe(0);
  expect(
    (
      await call(
        w.admin,
        `/documents/currency/records/${id}`,
        send({ values: { numberFormat: null } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  expect(precisionOf('KWD')).toBe(2);
  // The column is gone: a body that sends it is refused as an unknown field.
  const refused = await call(
    w.admin,
    '/documents/currency/records',
    send({ values: { name: 'AAA', precision: 3 } }),
  );
  expect(refused.status).toBe(400);
});
