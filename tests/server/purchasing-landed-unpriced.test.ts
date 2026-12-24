// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { describe, expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, send } from './accounting-fx-world.js';
import { approve, buildWorld, strangerOf, today } from './purchasing-cases.js';
import { received, supplierOf } from './purchasing-returns-cases.js';

/** Someone who may open a voucher but has no price group sees neither the stock value nor the books of it. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<Awaited<ReturnType<typeof buildWorld>>> | undefined;
const base = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

describe('a voucher seen without the price group', () => {
  test('the stock ledger carries no value and the books refuse it', async ({
    app,
    testApp,
  }) => {
    const w = await supplierOf(await base(app, testApp));
    const goods = await received(app, w, 10, 100_000);
    const made = await call(
      w.admin,
      '/documents/landedCostVoucher/records',
      send({
        values: { postingDate: today },
        lines: {
          receipts: [
            {
              values: {
                receiptType: 'purchaseReceipt',
                receiptId: goods.receipt,
              },
            },
          ],
          charges: [
            {
              values: {
                chargeType: 'transport',
                sourceKind: 'manual',
                amount: 50_000,
                supplier: w.supplier,
              },
            },
          ],
        },
      }),
    );
    expect(made.status).toBe(201);
    const id = made.body.data!.id as string;
    await approve(w, 'landedCostVoucher', id);

    // A role that views vouchers and receipts, with no `price` group in any grant.
    const authz = app.container.resolve(authorizationToken);
    const registry = app.container.resolve(documentRegistryToken);
    const keeper = await strangerOf(testApp, w);
    const key = `keeperNoPrice${Date.now()}`;
    await authz.permissionSets.create({
      key,
      grants: ['landedCostVoucher', 'purchaseReceipt'].map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      })) as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: keeper.userId },
    });

    // The person with the price sees both.
    const full = await call(w.admin, `/purchasing/landedCosts/${id}/ledger`);
    expect(full.status).toBe(200);
    const fullRows = (
      full.body.data as unknown as { rows: Record<string, unknown>[] }
    ).rows;
    expect(fullRows.length).toBeGreaterThan(0);
    expect(fullRows.some((row) => row.stockValue != null)).toBe(true);
    expect(
      (
        await call(
          w.admin,
          `/accounting/ledger/entries/landedCostVoucher/${id}`,
        )
      ).status,
    ).toBe(200);

    // The keeper: rows stay (the quantities are theirs) but no value is sent at all (`withoutCost`).
    const seen = await call(keeper, `/purchasing/landedCosts/${id}/ledger`);
    expect(seen.status).toBe(200);
    const rows = (
      seen.body.data as unknown as { rows: Record<string, unknown>[] }
    ).rows;
    expect(rows.length).toBe(fullRows.length);
    for (const row of rows) {
      expect(row).not.toHaveProperty('stockValue');
      expect(row).not.toHaveProperty('stockValueDifference');
      expect(row).not.toHaveProperty('valuationRate');
    }
    expect(JSON.stringify(seen.body)).not.toContain('50000');

    const books = await call(
      keeper,
      `/accounting/ledger/entries/landedCostVoucher/${id}`,
    );
    expect(books.status).toBe(403);
  });

  test('someone with no accounting right reads the company currency and no more', async ({
    app,
    testApp,
  }) => {
    const w = await base(app, testApp);
    const stranger = await strangerOf(testApp, w);
    const read = await call(stranger, '/settings/system');
    expect(read.status).toBe(200);
    expect(read.body.data).toMatchObject({ companyCurrency: 'VND' });
    // The company itself stays closed to them, and the field cannot be written back.
    expect((await call(stranger, '/accounting/company')).status).toBe(403);
    const keys = Object.keys(read.body.data as object);
    expect(keys).not.toContain('companyName');
    expect(keys).not.toContain('taxId');
    expect(
      (
        await call(
          w.admin,
          '/settings/system',
          send({ companyCurrency: 'USD' }, 'PUT'),
        )
      ).status,
    ).toBe(400);
  });
});
