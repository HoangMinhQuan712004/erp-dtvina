// @vitest-environment node
// What a new return to a supplier is picked from: only receipts and invoices that still give goods back.
import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  enableLegacyMethods,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  receiptLines,
  strangerOf,
  type World,
} from './purchasing-cases.js';
import {
  invoice,
  invoiceReturn,
  returnOf,
  stocked,
  supplierOf,
} from './purchasing-returns-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

async function goods(w: World, name: string, extra = {}) {
  return create(w.admin, 'item', {
    name,
    uom: w.uom,
    itemGroup: w.itemGroup,
    ...extra,
  });
}

async function receipt(
  app: Application,
  w: World,
  lines: { itemCode: string; qty: number; batchNo?: string }[],
): Promise<string> {
  const order = await makeOrder(
    w,
    lines.map((line) => ({
      itemCode: line.itemCode,
      qty: line.qty,
      rate: 1000,
    })),
  );
  await approve(w, 'purchaseOrder', order);
  const id = await makeReceipt(
    app,
    w,
    order,
    lines.map((line, from) => ({ ...line, from })),
  );
  await approve(w, 'purchaseReceipt', id);
  return id;
}

interface Page {
  items: Row[];
  next: string | null;
}

async function sources(session: Session, query = ''): Promise<Page> {
  const reply = await call(session, `/purchasing/returns/sources?${query}`);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Page;
}

const idsOf = (page: Page) => page.items.map((row) => String(row.id));

test('lists only what can still give goods back, searched and paged on the server', async ({
  app,
  testApp,
}) => {
  const w = await supplierOf(await buildWorld(app, testApp, 'vn_tt99_2025'));
  const resin = await goods(w, 'Hạt nhựa PP');
  const paint = await goods(w, 'Sơn theo lô', { hasBatchNo: true });
  const other = await goods(w, 'Bột màu');

  const open = await receipt(app, w, [{ itemCode: resin, qty: 10 }]);
  const batched = await receipt(app, w, [
    { itemCode: paint, qty: 5, batchNo: 'LO-XANH-01' },
    { itemCode: resin, qty: 1 },
    { itemCode: other, qty: 1 },
    { itemCode: await goods(w, 'Thùng thiếc'), qty: 1 },
  ]);
  const returned = await receipt(app, w, [{ itemCode: resin, qty: 3 }]);
  await returnOf(app, w, returned, resin, 3);

  // Billed in full: the invoice is picked, not the receipt. An invoice that brought its own goods in is picked too.
  const billed = await receipt(app, w, [{ itemCode: resin, qty: 4 }]);
  const [row] = await receiptLines(app, billed);
  const bill = await invoice(app, w, [
    {
      itemCode: resin,
      qty: 4,
      rate: 1000,
      purchaseReceipt: billed,
      purchaseReceiptItem: String(row.id),
    },
  ]);
  const stocked_ = await stocked(app, w, 2, 1000, {}, other);
  const spent = await stocked(app, w, 1, 1000);
  await invoiceReturn(app, w, spent.id, 1);

  const all = await sources(w.admin, 'pageSize=100');
  const found = idsOf(all);
  expect(found).toEqual(
    expect.arrayContaining([open, batched, bill, stocked_.id]),
  );
  for (const gone of [returned, billed, spent.id])
    expect(found).not.toContain(gone);
  // Every row is one the source screen accepts: the two share the rule.
  for (const row of all.items) {
    const source = await call(
      w.admin,
      `/purchasing/returns/source?type=${String(row.type)}&id=${String(row.id)}`,
    );
    expect((source.body.data as unknown as Row).canReturn).toBe(true);
  }
  const long = all.items.find((row) => row.id === batched)!;
  expect(long).toMatchObject({ type: 'purchaseReceipt', more: 1 });
  expect(long.items).toEqual(['Sơn theo lô', 'Hạt nhựa PP', 'Bột màu']);
  expect(JSON.stringify(all)).not.toMatch(/rate|amount|total/iu);

  expect(idsOf(await sources(w.admin, 'search=lo-xanh'))).toEqual([batched]);
  expect(idsOf(await sources(w.admin, 'search=thi%E1%BA%BFc'))).toEqual([
    batched,
  ]);
  expect(idsOf(await sources(w.admin, 'search=khong-co-gi'))).toEqual([]);
  expect(idsOf(await sources(w.admin, `supplier=${w.supplier}`))).toContain(
    open,
  );

  // Page by page: full pages, the same order, nothing twice and nothing left out.
  const walked: string[] = [];
  let after: string | null = null;
  do {
    const page: Page = await sources(
      w.admin,
      `pageSize=1${after ? `&after=${after}` : ''}`,
    );
    expect(page.items).toHaveLength(1);
    walked.push(...idsOf(page));
    after = page.next;
  } while (after);
  expect(walked).toEqual(found);

  // Who may not: not signed in, no role, and a role that reaches only its own unit.
  expect((await anonymous(testApp, '/purchasing/returns/sources')).status).toBe(
    401,
  );
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/purchasing/returns/sources')).status).toBe(
    403,
  );
  const authz = app.container.resolve(authorizationToken);
  const registry = app.container.resolve(documentRegistryToken);
  const key = `unit${Date.now()}`;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: {
          type: 'composite',
          id: registry.get('purchaseReceipt')!.compositeId,
        },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.unit' } },
          },
          { action: 'create' },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: stranger.userId },
  });
  expect(idsOf(await sources(stranger))).toEqual([]);
});
