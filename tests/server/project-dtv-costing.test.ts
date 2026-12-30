// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import {
  priceOf,
  suggestLines,
  totalsOf,
} from '../../server/project/dtvina/costing/formula.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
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
  named,
  newCustomer,
  newItem,
  ok,
  personWith,
  type DtvWorld,
} from './project-dtv-world.js';

/** Tính giá thành: the figures of the demo counted by hand, the way from a bill to a quotation, and who sees the money. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});
let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp, ['manufacturing']));

test('năm nhóm chi phí của một sản phẩm 2,2 kg, khớp số tính tay theo công thức của bản demo', () => {
  const lines = suggestLines({
    kilos: 2.2,
    unit: 'Cái',
    materials: [
      {
        itemId: 'phoi',
        name: 'Nhôm tấm A6061',
        group: 'Phôi kim loại',
        unit: 'Kg',
        qty: 2.5,
        price: 100_000,
      },
      {
        itemId: 'dao',
        name: 'Dao phay',
        group: 'Dụng cụ cắt',
        unit: 'Cái',
        qty: 0.01,
        price: 200_000,
      },
    ],
    operations: [
      {
        name: 'Phay thô',
        workstationId: 'cnc',
        station: 'CNC 01',
        hasMachine: true,
        hourRate: 120_000,
        minutes: 30,
      },
      {
        name: 'Phay tinh',
        workstationId: 'cnc',
        station: 'CNC 01',
        hasMachine: true,
        hourRate: 120_000,
        minutes: 15,
      },
      {
        name: 'Làm sạch',
        workstationId: 'ban',
        station: 'Bàn nguội',
        hasMachine: false,
        hourRate: 60_000,
        minutes: 15,
      },
    ],
  });
  expect(
    lines
      .filter((line) => line.group === 'mgmt')
      .map(({ name, price }) => [name, price]),
  ).toEqual([
    ['Tiền điện', 4200], // 900 + 1.500 × 2,2
    ['Tiền nước', 700], // 150 + 250 × 2,2
    ['Thuê mặt bằng', 3200], // 600 + 1.200 × 2,2 = 3.240
    ['Chi phí quản lý khác', 11_300], // 4,5% × 252.000 = 11.340
  ]);
  expect(totalsOf(lines, 500)).toEqual({
    matTotal: 250_000,
    addTotal: 2000,
    deprTotal: 56_250, // 0,75 giờ × (120.000 − 45.000)
    laborTotal: 50_550, // 0,75 × 45.000 + 0,25 × 60.000 + 1.800
    mgmtTotal: 19_400,
    unitCost: 378_200,
    lotTotal: 189_100_000,
  });
  expect(priceOf(378_200, 20)).toBe(453_800); // 453.840
});

/**
 * A product with an approved bill, declared as `scripts/dtv-seed-demo.mjs` does: with the short forms a bill always may have
 * operations, and an hour of a station is one figure.
 */
async function billed(w: DtvWorld): Promise<string> {
  const item = await newItem(w);
  const material = await create(w.admin, 'item', {
    name: named('Thép tấm'),
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationRate: 1000,
  });
  const workstationId = await create(w.admin, 'workstation', {
    name: named('Bàn nguội'),
    hourRate: 60_000,
  });
  const operationId = await create(w.admin, 'operation', {
    name: named('Làm sạch'),
    defaultWorkstationId: workstationId,
  });
  const bom = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 10,
          withOperations: true,
          isActive: true,
          isDefault: true,
        },
        lines: {
          items: [{ values: { itemId: material, qty: 20 } }],
          operations: [
            {
              values: {
                sequence: 1,
                operationId,
                workstationId,
                timeInMins: 30,
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', bom, 'submit'), 200);
  ok(
    await call(
      w.admin,
      `/dtv/itemSpecs/${item}`,
      send(
        {
          drawing: null,
          revision: null,
          material: null,
          tolerance: null,
          roughness: null,
          hardness: null,
          surface: null,
          measure: 2,
        },
        'PUT',
      ),
    ),
    200,
  );
  return item;
}

const suggest = (session: Session, itemId: string) =>
  call(session, '/dtv/costing/suggest', send({ itemId }));

test('từ định mức ra bảng tính giá rồi ra báo giá nháp; không có quyền giá vốn thì không thấy số', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await billed(w);
  const suggested = await suggest(w.admin, item);
  ok(suggested, 200);
  const { lot, lines } = suggested.body.data as unknown as {
    lot: number;
    lines: Row[];
  };
  expect(lot).toBe(500);
  const id = ok(
    await call(
      w.admin,
      '/documents/dtvCosting/records',
      send({
        values: {
          name: 'Tính giá thử',
          itemId: item,
          postingDate: TODAY,
          lot,
          // The server counts it whatever is sent.
          unitCost: 1,
        },
        lines: { items: lines.map((values) => ({ values })) },
      }),
    ),
    201,
  );
  const row = await rowOf(app, 'dtvCostings', id);
  expect(
    ['matTotal', 'addTotal', 'deprTotal', 'laborTotal', 'mgmtTotal'].map(
      (name) => Number(row[name]),
    ),
    // 2 × 1.000; 0,05 giờ × 60.000 + 1.700; 3.900 + 700 + 3.000 + 100.
  ).toEqual([0, 2000, 0, 4700, 7700]);
  expect([Number(row.unitCost), Number(row.lotTotal)]).toEqual([
    14_400, 7_200_000,
  ]);

  const quoted = await call(
    w.admin,
    `/dtv/costing/${id}/quote`,
    send({ customerId: await newCustomer(w), margin: 25, qty: 10 }),
  );
  const quotation = ok(quoted, 200);
  const made = (
    await call(w.admin, `/documents/quotation/records/${quotation}`)
  ).body.data as unknown as Row & { lines: { items: Row[] } };
  expect(made.status).toBe('draft');
  expect([
    made.lines.items[0]?.itemCode,
    Number(made.lines.items[0]?.qty),
    Number(made.lines.items[0]?.rate),
  ]).toEqual([item, 10, 18_000]);
  expect(
    (await call(w.admin, `/dtv/costing/${id}/quotations`)).body.data,
  ).toMatchObject([{ id: quotation, margin: 25 }]);

  const empty = ok(
    await call(
      w.admin,
      '/documents/dtvCosting/records',
      send({
        values: { name: 'Bảng trống', itemId: item, postingDate: TODAY, lot },
      }),
    ),
    201,
  );
  const nothing = await call(
    w.admin,
    `/dtv/costing/${empty}/quote`,
    send({ customerId: await newCustomer(w), margin: 25, qty: 1 }),
  );
  expect([nothing.status, nothing.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_DTV_COSTING_ZERO',
  ]);
  const unsigned = await step(w.admin, 'dtvCosting', empty, 'submit');
  expect(unsigned.body.error?.reason).toBe('ACCOUNTING_DTV_COSTING_NO_LINES');

  const blind = await personWith(app, testApp, w, {
    dtvCosting: ['view', 'create', 'update'],
    quotation: ['view', 'create'],
    item: ['view'],
    customer: ['view'],
  });
  const seen = await call(blind, `/documents/dtvCosting/records/${id}`);
  ok(seen, 200);
  expect(JSON.stringify(seen.body)).not.toMatch(
    /unitCost|lotTotal|matTotal|"price"/u,
  );
  for (const reply of [
    await suggest(blind, item),
    await call(blind, `/dtv/costing/${id}/quotations`),
    await call(
      blind,
      `/dtv/costing/${id}/quote`,
      send({ customerId: 'x', margin: 25, qty: 1 }),
    ),
  ])
    expect([reply.status, reply.body.error?.reason]).toEqual([
      403,
      'ACTION_DENIED',
    ]);
});
