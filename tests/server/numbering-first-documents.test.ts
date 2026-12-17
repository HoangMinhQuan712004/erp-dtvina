// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, send } from './accounting-fx-world.js';
import { buildWorld, newItem, today } from './purchasing-cases.js';

/**
 * Several people make the first document of a kind at once: the numbering pattern and the counter are made then. SQLite
 * serialises writers, so the race is proved on PostgreSQL (`.agents/rules/accounting.md`, "The ledger suite on PostgreSQL").
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the first documents of a kind, made at once, all get a number', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const pay = (note: string) =>
    call(
      w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: { supplier: w.supplier, postingDate: today, remarks: note },
        lines: {
          items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }],
        },
      }),
    );
  const made = await Promise.all(
    Array.from({ length: 4 }, () => pay(randomUUID())),
  );
  expect(
    made.map((one) => ({ status: one.status, error: one.body.error })),
  ).toEqual(
    Array.from({ length: 4 }, () => ({ status: 201, error: undefined })),
  );

  // The payment is made and approved in one transaction: its pattern must not be made inside it.
  const paid = await Promise.all(
    Array.from({ length: 4 }, () => {
      const made = send({
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 1000,
        allocations: [],
      });
      return call(w.admin, '/purchasing/pay', {
        ...made,
        headers: {
          ...made.headers,
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
      });
    }),
  );
  expect(
    paid.map((one) => ({ status: one.status, error: one.body.error })),
  ).toEqual(
    Array.from({ length: 4 }, () => ({ status: 200, error: undefined })),
  );
});
