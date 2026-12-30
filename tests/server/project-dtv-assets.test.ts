// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { installProjectMasters } from '../../server/project/masters.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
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
  ok,
  personWith,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * "Danh sách máy" is the core's asset card, which needs a place and writes an asset movement when it is approved: both types
 * stay open under the ceiling of DT Vina although neither has a page.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const placesFor = async (session: Session): Promise<Row[]> => {
  const reply = await call(session, '/documents/asset/options/location');
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  const data = reply.body.data as unknown as { items?: Row[] } | Row[];
  return Array.isArray(data) ? data : (data.items ?? []);
};

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> =>
  (built ??= dtvWorld(app, testApp, ['fixedAssets', 'manufacturing']));

test('lập một thẻ máy có vị trí rồi duyệt: thẻ có hiệu lực, có một phiếu điều chuyển đi kèm', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // The core's tests run without the masters of this project; an installation has them from the setup.
  const { query } = connectionOf(app);
  expect(await installProjectMasters(query)).toMatchObject({ locations: 1 });
  expect(await installProjectMasters(query)).toMatchObject({ locations: 0 });

  // Who may make cards and no places has one to pick.
  const keeper = await personWith(app, testApp, w, {
    asset: ['view', 'create', 'update', 'submit'],
    assetMovement: ['view', 'create', 'submit'],
    location: ['view'],
  });
  const offered = await placesFor(keeper);
  expect(offered.map((place) => place.name)).toEqual(['Xưởng']);
  // An administrator adds another from the box itself.
  const yard = await create(w.admin, 'location', { name: named('Sân') });

  const knex = await connectionOf(app).client<Knex>();
  for (const [session, location] of [
    [w.admin, yard],
    [keeper, String(offered[0].id)],
  ] as const) {
    const id = ok(
      await call(
        session,
        '/documents/asset/records',
        send({
          values: {
            assetName: named('Máy phay'),
            location,
            availableForUseDate: TODAY,
          },
        }),
      ),
      201,
    );
    ok(await step(session, 'asset', id, 'submit'), 200);
    const card = (await call(session, `/documents/asset/records/${id}`)).body
      .data as unknown as Row;
    expect(card).toMatchObject({
      status: 'approved',
      assetStatus: 'submitted',
      location,
    });
    const moves = (await knex('asset_movement_items')
      .join(
        'asset_movements',
        'asset_movements.id',
        'asset_movement_items.document_id',
      )
      .where('asset_movement_items.asset', id)
      .select(
        'asset_movements.status',
        'asset_movements.purpose',
        'asset_movement_items.target_location',
      )) as Row[];
    expect(moves).toEqual([
      { status: 'approved', purpose: 'receipt', target_location: location },
    ]);
  }
});

test('không trang đầu nào có ô hay nút dẫn tới màn DT Vina không có', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const board = async (path: string): Promise<Row> => {
    const reply = await call(w.admin, path);
    expect([path, reply.status, reply.body.error]).toEqual([
      path,
      200,
      undefined,
    ]);
    return reply.body.data as unknown as Row;
  };
  const steps = async (module: string): Promise<string[]> =>
    ((await board(`/${module}/home/board`)).steps as { key: string }[]).map(
      (step) => step.key,
    );
  // Of the steps the core draws, those of job cards and of closed papers are not there; the others are, with the money paid ahead.
  expect(await steps('purchasing')).toEqual(['requests', 'orders', 'prepaid']);
  expect(await steps('sales')).toEqual(['quotations', 'orders', 'deposits']);
  const workshop = await steps('manufacturing');
  expect(workshop).toEqual(expect.arrayContaining(['orders', 'receive']));
  expect(workshop).not.toContain('jobCards');
  const machines = await board('/assets/home/board');
  expect(machines).toHaveProperty('drafts');
  expect(machines).not.toHaveProperty('movements');
  for (const path of [
    '/purchasing/home/board',
    '/sales/home/board',
    '/stock/home/board',
    '/manufacturing/home/board',
    '/assets/home/board',
    '/accounting/homeWork',
  ])
    expect(JSON.stringify(await board(path))).not.toMatch(
      /"\/(?:manufacturing\/job-cards|fixed-assets\/asset-movements)/u,
    );
  // Only the boards leave them out: the cards and the movements themselves are read as before.
  for (const type of ['assetMovement', 'jobCard', 'paymentEntry'])
    expect([
      type,
      (await call(w.admin, `/documents/${type}/records`)).status,
    ]).toEqual([type, 200]);
});

test('đổi quyền của một vai trò thì trang đầu của người giữ vai trò đổi theo ngay', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const buyer = await personWith(app, testApp, w, { purchaseOrder: ['view'] });
  const zones = async (): Promise<string[]> => {
    const reply = await call(buyer, '/accounting/homeWork');
    expect([reply.status, reply.body.error]).toEqual([200, undefined]);
    // The core answers the zone of Tài sản to everybody, with nothing in it; the page draws the modules of the menu.
    return (reply.body.data as unknown as { zones: { key: string }[] }).zones
      .map((zone) => zone.key)
      .filter((key) => key !== 'assets');
  };
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const [held] = (await sets.list()).filter((one) =>
    JSON.stringify(one.grants).includes('doc.purchaseOrder'),
  );
  const grant = (type: string) => ({
    resource: { type: 'composite', id: `doc.${type}` },
    actions: [
      {
        action: 'view',
        policy: { type: 'composite', scopes: { records: 'erp.all' } },
      },
    ],
  });
  // Written past the service that keeps the audit trail, so the answer cannot be made again because of its row.
  const give = (...types: readonly string[]) =>
    sets.update(held.key, {
      key: held.key,
      title: held.title,
      grants: types.map(grant),
    } as never);
  expect(await zones()).toEqual(['purchasing']);
  for (const [types, seen] of [
    [
      ['purchaseOrder', 'salesOrder'],
      ['purchasing', 'sales'],
    ],
    [['salesOrder'], ['sales']],
    [['purchaseOrder'], ['purchasing']],
  ] as const) {
    await give(...types);
    expect([types, await zones()]).toEqual([types, seen]);
  }
});
