// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { closedBy } from '../../server/features/closed.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import {
  applyLevels,
  deriveLevels,
  LEVEL_SUBSYSTEMS,
  LEVELS,
  type Level,
} from '../../server/permissions/levels.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  rowOf,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  ISSUE,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  RECEIPT,
  received,
  slipRow,
  sold,
  type DtvWorld,
  type Order,
} from './project-dtv-world.js';

/** Who writes the slips and who sees what they owe: the quick levels of a role, and the person in charge (task 6). */
vi.setConfig({ testTimeout: 300_000 });

type TestApp = Parameters<typeof dtvWorld>[1];
const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (app: Application, testApp: TestApp): Promise<DtvWorld> =>
  (built ??= dtvWorld(app, testApp));

const SLIPS = { [RECEIPT]: 'purchasing', [ISSUE]: 'sales' } as const;
const SCOPES = ['erp.personal', 'erp.unit', 'erp.all'] as const;

test('mọi mức của mọi phân hệ, gán rồi đọc lại ra đúng mức đó, có đủ hai phiếu', ({
  app,
}) => {
  const { types: off } = closedBy(PROJECT_CEILING);
  const types = app.container
    .resolve(documentRegistryToken)
    .list()
    .filter((type) => !off.has(type.key));
  for (const prices of [
    { sell: true, buy: false },
    { sell: false, buy: true },
    { sell: false, buy: false },
  ])
    for (const key of LEVEL_SUBSYSTEMS)
      for (const level of LEVELS)
        for (const scope of SCOPES) {
          const grants = applyLevels(
            types,
            [],
            {
              prices,
              subsystems: {
                [key]: {
                  level,
                  scope: level === 'none' ? null : scope,
                  ...(key === 'money'
                    ? { sides: level === 'none' ? [] : ['collect', 'pay'] }
                    : {}),
                },
              },
            },
            'r',
          );
          const read = deriveLevels(types, grants);
          for (const other of LEVEL_SUBSYSTEMS)
            expect([
              key,
              level,
              scope,
              other,
              read.subsystems[other].level,
              read.subsystems[other].differing,
            ]).toEqual([
              key,
              level,
              scope,
              other,
              other === key ? level : 'none',
              [],
            ]);
          for (const [slip, home] of Object.entries(SLIPS)) {
            const held = grants
              .filter((grant) => grant.resource.id === `doc.${slip}`)
              .flatMap((grant) => grant.actions.map((item) => item.action));
            const has = level !== 'none' && (key === home || key === 'stock');
            expect([key, level, slip, held.includes('view')]).toEqual([
              key,
              level,
              slip,
              has,
            ]);
            expect([key, level, slip, held.includes('create')]).toEqual([
              key,
              level,
              slip,
              has && level !== 'view',
            ]);
            // The money of a slip follows the price its order shows.
            const money = slip === RECEIPT ? prices.buy : prices.sell;
            expect([
              key,
              level,
              slip,
              held.some((action) => action.startsWith('group.')),
            ]).toEqual([key, level, slip, has && money]);
          }
        }
});

/** Somebody whose only role has this level of Kho, given as the role page gives it. */
async function storekeeper(
  app: Application,
  testApp: TestApp,
  w: DtvWorld,
  level: Level,
): Promise<Session> {
  const key = `kho_${randomUUID().slice(0, 8)}`;
  const made = await call(
    w.admin,
    '/erp/permissions/roles',
    send({ key, title: key }),
  );
  ok(made, 201);
  const levels = {
    subsystems: { stock: { level, scope: 'erp.all' } },
    prices: { sell: false, buy: false },
  };
  const saved = await call(
    w.admin,
    `/erp/permissions/roles/${key}/levels`,
    send(
      {
        expectedRevision: (made.body.data as unknown as { revision: string })
          .revision,
        ...levels,
      },
      'PUT',
    ),
  );
  ok(saved, 200);
  expect(saved.body.data).toMatchObject({
    levels: { subsystems: { stock: { level, scope: 'erp.all' } } },
  });
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const password = 'Member-test-123!';
  const userId = ok(
    await call(
      w.admin,
      '/users',
      send({
        name: username,
        username,
        email: `${username}@example.test`,
        password,
      }),
    ),
    201,
  );
  await app.container.resolve(authorizationToken).permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: userId },
  });
  return signIn(testApp, { username, password });
}

/** What the button of an order asks (`useDocumentCan`), from the list the browser reads. */
const mayMake = async (session: Session, type: string): Promise<boolean> =>
  (
    (await call(session, '/documents')).body.data as unknown as {
      key: string;
      actions: string[];
    }[]
  ).some((one) => one.key === type && one.actions.includes('create'));

const slipOf = (
  session: Session,
  w: DtvWorld,
  type: string,
  source: string,
  order: Order,
  item: string,
  qty: number,
) =>
  call(
    session,
    `/documents/${type}/records`,
    send({
      values: { postingDate: TODAY, warehouseId: w.warehouse },
      sources: [{ type: source, id: order.id }],
      lines: {
        items: [
          {
            values: { itemId: item, qty: String(qty) },
            source: { type: source, id: order.id, lineId: order.lines[0] },
          },
        ],
      },
    }),
  );

test('mức "Làm" của Kho lập và duyệt được cả hai phiếu mà không thấy giá, mức "Xem" chỉ đọc', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const customer = await newCustomer(w);
  const buying = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const selling = await sold(app, w, customer, [
    { itemCode: item, qty: 4, rate: 2000 },
  ]);
  const works = await storekeeper(app, testApp, w, 'work');
  const reads = await storekeeper(app, testApp, w, 'view');

  for (const [type, source, order, qty] of [
    [RECEIPT, 'purchaseOrder', buying, 10],
    [ISSUE, 'salesOrder', selling, 4],
  ] as const) {
    expect([
      type,
      await mayMake(works, type),
      await mayMake(reads, type),
    ]).toEqual([type, true, false]);
    expect([
      type,
      (await slipOf(reads, w, type, source, order, item, qty)).status,
    ]).toEqual([type, 403]);
    const start = await call(
      works,
      `/documents/${type}/draft`,
      send({ sources: [{ type: source, id: order.id }] }),
    );
    expect([type, start.status]).toEqual([type, 200]);
    const id = ok(await slipOf(works, w, type, source, order, item, qty), 201);
    ok(await step(works, type, id, 'submit'), 200);
    for (const session of [works, reads]) {
      const seen = await call(session, `/documents/${type}/records/${id}`);
      expect([type, seen.status]).toEqual([type, 200]);
      for (const answer of [
        start,
        seen,
        await call(session, `/documents/${type}`),
      ])
        expect(JSON.stringify(answer.body.data)).not.toMatch(
          /"(?:rate|vatPercent|totalAmount)"/u,
        );
    }
  }
  expect(
    await figuresOf(app, w, {
      item,
      supplier,
      customer,
      purchaseOrder: buying.id,
      salesOrder: selling.id,
    }),
  ).toMatchObject({ stock: 6, payable: 11000, receivable: 8000 });
});

test('đổi người phụ trách của phiếu đã duyệt: người mới thấy khoản nợ, người cũ thôi thấy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const slip = await received(w, [{ itemId: item, qty: 10 }], order);
  const hidden = String((await slipRow(app, slip)).hidden_id);
  // Each reads only the slips that are theirs, and every order, so the supplier is within reach of both.
  const rights = {
    [`${RECEIPT}@personal`]: ['view', 'group.cost.view'],
    purchaseOrder: ['view', 'group.cost.view'],
    supplier: ['view'],
    'settings:purchasing.reports': ['view'],
  };
  const before = await personWith(app, testApp, w, rights);
  const after = await personWith(app, testApp, w, rights);
  const debts = async (session: Session) =>
    (
      (
        await call(
          session,
          `/purchasing/payables?view=invoice&supplier=${supplier}`,
        )
      ).body.data as unknown as { rows: Row[] }
    ).rows.map((row) => row.voucherId);
  const handTo = async (userId: string) =>
    expect(
      (
        await call(
          w.admin,
          `/documents/${RECEIPT}/records/${slip}/owner`,
          send({ ownerId: userId }, 'PUT'),
        )
      ).status,
    ).toBe(204);

  expect([await debts(before), await debts(after)]).toEqual([[], []]);
  await handTo(before.userId);
  expect([await debts(before), await debts(after)]).toEqual([[hidden], []]);
  await handTo(after.userId);
  expect([await debts(before), await debts(after)]).toEqual([[], [hidden]]);

  const voucher = await rowOf(app, 'purchaseInvoices', hidden);
  const row = await slipRow(app, slip);
  expect(voucher).toMatchObject({
    ownerId: after.userId,
    scopeUsers: row.scope_users,
    scopeUnits: row.scope_units,
  });

  // Many at once, and the way back, go through the same place.
  const bulk = await call(
    w.admin,
    `/documents/${RECEIPT}/owner`,
    send({ ids: [slip], ownerId: before.userId }, 'PUT'),
  );
  expect([bulk.status, bulk.body.error]).toEqual([200, undefined]);
  expect([await debts(before), await debts(after)]).toEqual([[hidden], []]);
});

test('đổi người phụ trách bị từ chối thì chứng từ ngầm cũng giữ nguyên', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const slip = await received(
    w,
    [{ itemId: item, qty: 1, rate: 1000 }],
    undefined,
    { supplierId: await newSupplier(w) },
  );
  const hidden = String((await slipRow(app, slip)).hidden_id);
  const held = await rowOf(app, 'purchaseInvoices', hidden);
  // Somebody who could not open the slip may not be put in charge of it.
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  const reply = await call(
    w.admin,
    `/documents/${RECEIPT}/records/${slip}/owner`,
    send({ ownerId: stranger.userId }, 'PUT'),
  );
  expect([reply.status, reply.body.error?.reason]).toEqual([
    400,
    'OWNER_CANNOT_VIEW',
  ]);
  expect(await rowOf(app, 'purchaseInvoices', hidden)).toMatchObject({
    ownerId: held.ownerId,
    scopeUsers: held.scopeUsers,
  });
});
