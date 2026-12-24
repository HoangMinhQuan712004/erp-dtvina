// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, newItem, type World } from './purchasing-cases.js';

/**
 * Sản xuất dot 1, Quy trình công đoạn (ERPNext `routing`): the catalog, its rows, and what a BOM takes from it
 * (bom.py `set_operations_from_routing`, `is_routing_changed_alone`, `validate_routing`).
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
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);

async function toggle(w: World, disabled: string[]) {
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  expect(
    (
      await call(
        w.admin,
        '/features/settings',
        send({ version: state.version, disabled }, 'PUT'),
      )
    ).status,
  ).toBe(200);
}

const operationsSwitch = async (w: World, on: boolean) =>
  expect(
    (
      await call(
        w.admin,
        '/settings/manufacturing',
        send({ enableOperationsAndJobCards: on }, 'PUT'),
      )
    ).status,
  ).toBe(200);

interface Parts {
  readonly stations: readonly string[];
  readonly operations: readonly string[];
}

async function parts(w: World): Promise<Parts> {
  const stations = [
    await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRateLabour: 60000,
    }),
    await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRateLabour: 120000,
    }),
  ];
  const operations = [
    await create(w.admin, 'operation', { name: `Cong doan ${tag()}` }),
    await create(w.admin, 'operation', { name: `Cong doan ${tag()}` }),
  ];
  return { stations, operations };
}

const rows = (p: Parts, minutes = [30, 90]) =>
  p.operations.map((operationId, index) => ({
    values: {
      operationId,
      workstationId: p.stations[index],
      timeInMins: minutes[index],
    },
  }));

const makeRouting = async (w: World, p: Parts, name = `QT ${tag()}`) => {
  const reply = await call(
    w.admin,
    '/documents/routing/records',
    send({ values: { name }, lines: { operations: rows(p) } }),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return reply.body.data!.id;
};

const routingOf = async (w: World, id: string) =>
  (await call(w.admin, `/documents/routing/records/${id}`)).body
    .data as unknown as Row;

const bomBody = async (w: World, extra: Row = {}, lines: Row = {}) => ({
  values: {
    itemId: await newItem(w),
    quantity: 10,
    uomId: w.uom,
    withOperations: true,
    ...extra,
  },
  lines: {
    items: [
      {
        values: {
          itemId: await create(w.admin, 'item', {
            name: `Vat tu ${tag()}`,
            uom: w.uom,
            itemGroup: w.itemGroup,
            valuationRate: 1000,
          }),
          qty: 2,
          uomId: w.uom,
        },
      },
    ],
    ...lines,
  },
});

const makeBom = async (w: World, extra: Row = {}, lines: Row = {}) => {
  const reply = await call(
    w.admin,
    '/documents/bom/records',
    send(await bomBody(w, extra, lines)),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return reply.body.data!.id;
};

const bomOperations = async (
  app: Parameters<typeof connectionOf>[0],
  id: string,
) =>
  connectionOf(app)
    .query.selectFrom('bomOperations')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

test('a routing: costs from the stations, the sequence ids, a repeated name answers 409', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const p = await parts(w);
  const name = `QT ${tag()}`;
  const id = await makeRouting(w, p, name);
  const row = await routingOf(w, id);
  expect(String(row.code)).toMatch(/^QT\d{2}/);
  expect(Number(row.operationCount)).toBe(2);
  const stored = await connectionOf(app)
    .query.selectFrom('routingOperations')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  // 60000 x 30 / 60 and 120000 x 90 / 60; the sequence follows the rows.
  expect(stored.map((r) => Number(r.hourRate))).toEqual([60000, 120000]);
  expect(stored.map((r) => Number(r.operatingCost))).toEqual([30000, 180000]);
  expect(stored.map((r) => Number(r.sequence))).toEqual([1, 2]);

  const dup = await call(
    w.admin,
    '/documents/routing/records',
    send({ values: { name } }),
  );
  expect([
    dup.status,
    (dup.body.error as { status?: string } | undefined)?.status,
  ]).toEqual([409, 'ALREADY_EXISTS']);

  // routing.py set_routing_id: a row that goes back in the sequence is refused.
  const back = await call(
    w.admin,
    '/documents/routing/records',
    send({
      values: { name: `QT ${tag()}` },
      lines: {
        operations: [
          { values: { ...rows(p)[0]!.values, sequence: 3 } },
          { values: { ...rows(p)[1]!.values, sequence: 2 } },
        ],
      },
    }),
  );
  expect([back.status, back.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_MFG_ROUTING_SEQUENCE',
  ]);
});

test('the routing asks for a session (401) and the right (403), and the switch closes it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, ['manufacturing']);
    const off = await call(w.admin, '/documents/routing/records');
    expect([off.status, off.body.error?.reason]).toEqual([404, 'FEATURE_OFF']);
    await toggle(w, []);
    expect(
      (await anonymous(testApp, '/documents/routing/records')).status,
    ).toBe(401);
    const name = `u${tag()}`;
    const password = 'Member-test-123!';
    expect(
      (
        await call(
          w.admin,
          '/users',
          send({
            name,
            username: name,
            email: `${name}@example.test`,
            password,
          }),
        )
      ).status,
    ).toBe(201);
    const member = await signIn(testApp, { username: name, password });
    const refused = await call(
      member,
      '/documents/routing/records',
      send({ values: { name: `QT ${tag()}` } }),
    );
    expect(refused.status).toBe(403);
  } finally {
    await toggle(w, []);
  }
});

test('a BOM takes the operations of its routing; changing the routing alone changes them; rows the person edited stay', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await operationsSwitch(w, true);
  try {
    const p = await parts(w);
    const first = await makeRouting(w, p);
    const second = await makeRouting(w, p);
    // The second routing has one row only, so a change is easy to see.
    expect(
      (
        await call(
          w.admin,
          `/documents/routing/records/${second}`,
          send(
            {
              values: {},
              lines: { operations: [rows(p, [10, 0])[0]] },
            },
            'PATCH',
          ),
        )
      ).status,
    ).toBe(200);

    // No rows given: the BOM takes them from the routing.
    const id = await makeBom(w, { routingId: first });
    const taken = await bomOperations(app, id);
    expect(taken.map((r) => Number(r.timeInMins))).toEqual([30, 90]);
    expect(taken.map((r) => String(r.operationId))).toEqual([...p.operations]);
    const head = (await call(w.admin, `/documents/bom/records/${id}`)).body
      .data as unknown as Row;
    expect(Number(head.operatingCost)).toBe(210000);

    // Only the routing changes: its operations replace the BOM's.
    const swapped = await call(
      w.admin,
      `/documents/bom/records/${id}`,
      send({ values: { routingId: second } }, 'PATCH'),
    );
    expect(swapped.status).toBe(200);
    expect(
      (await bomOperations(app, id)).map((r) => Number(r.timeInMins)),
    ).toEqual([10]);

    // The person edits a row after the fill: the edit is kept, and a later change of the routing does not overwrite it.
    const edited = await call(
      w.admin,
      `/documents/bom/records/${id}`,
      send(
        {
          values: {},
          lines: {
            operations: [
              {
                values: {
                  ...rows(p)[0]!.values,
                  timeInMins: 45,
                },
              },
            ],
          },
        },
        'PATCH',
      ),
    );
    expect(edited.status).toBe(200);
    expect(
      (await bomOperations(app, id)).map((r) => Number(r.timeInMins)),
    ).toEqual([45]);
    const both = await call(
      w.admin,
      `/documents/bom/records/${id}`,
      send(
        {
          values: { routingId: first },
          lines: {
            operations: [{ values: { ...rows(p)[0]!.values, timeInMins: 50 } }],
          },
        },
        'PATCH',
      ),
    );
    expect(both.status).toBe(200);
    expect(
      (await bomOperations(app, id)).map((r) => Number(r.timeInMins)),
    ).toEqual([50]);

    // Without operations on the BOM nothing is taken.
    const plain = await makeBom(w, { routingId: first, withOperations: false });
    expect(await bomOperations(app, plain)).toEqual([]);
  } finally {
    await operationsSwitch(w, false);
  }
});

test('a disabled routing cannot be picked; a BOM that already has it keeps it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await operationsSwitch(w, true);
  try {
    const p = await parts(w);
    const routing = await makeRouting(w, p);
    const id = await makeBom(w, { routingId: routing });
    expect(
      (
        await call(
          w.admin,
          `/documents/routing/records/${routing}/active`,
          send({ active: false }, 'PUT'),
        )
      ).status,
    ).toBe(204);
    const refused = await call(
      w.admin,
      '/documents/bom/records',
      send(await bomBody(w, { routingId: routing })),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'ACCOUNTING_MFG_BOM_ROUTING_OFF',
    ]);
    // The BOM made before keeps its routing and can still be saved.
    const kept = await call(
      w.admin,
      `/documents/bom/records/${id}`,
      send({ values: { quantity: 12 } }, 'PATCH'),
    );
    expect(kept.status).toBe(200);
  } finally {
    await operationsSwitch(w, false);
  }
});

test('Kế toán off: the routing rows carry no money to the client, the BOM still takes them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, ['accounting']);
    await operationsSwitch(w, true);
    const station = await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRate: 60000,
    });
    const operation = await create(w.admin, 'operation', {
      name: `Cong doan ${tag()}`,
    });
    const single: Parts = { stations: [station], operations: [operation] };
    const refused = await call(
      w.admin,
      '/documents/routing/records',
      send({
        values: { name: `QT ${tag()}` },
        lines: {
          operations: [
            {
              values: {
                operationId: operation,
                workstationId: station,
                timeInMins: 30,
                hourRate: 5,
              },
            },
          ],
        },
      }),
    );
    expect(refused.body.error?.reason).toBe('FIELD_NOT_ALLOWED');
    const id = await call(
      w.admin,
      '/documents/routing/records',
      send({
        values: { name: `QT ${tag()}` },
        lines: { operations: rows(single, [30]) },
      }),
    );
    expect(id.status).toBe(201);
    const bom = await makeBom(w, { routingId: id.body.data!.id });
    expect((await bomOperations(app, bom)).length).toBe(1);
  } finally {
    await operationsSwitch(w, false);
    await toggle(w, []);
  }
});
