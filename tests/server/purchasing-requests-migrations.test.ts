// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import requests from '../../database/main/migrations/202612190100_material_requests.js';
import reorder from '../../database/main/migrations/202612190110_reorder_levels.js';
import relations from '../../database/main/migrations/202612190120_material_request_relations.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, send } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  newItem,
  strangerOf,
} from './purchasing-cases.js';
import { makeRequest, orderFrom, viewOf } from './purchasing-requests-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('who sees only their own unit, and the migrations down and up', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const id = await makeRequest(w, [
    { itemCode: item, qty: 3, supplier: w.supplier },
  ]);
  await approve(w, 'materialRequest', id);
  const [line] = (await viewOf(w, id)).lines;
  expect((await orderFrom(w, id, [{ lineId: line.id }])).status).toBe(200);

  // Someone who may view requests of their own unit only: not this one, and nothing to make from it.
  const viewer = await strangerOf(testApp, w);
  const authz = app.container.resolve(authorizationToken);
  const type = app.container
    .resolve(documentRegistryToken)
    .get('materialRequest')!;
  const key = `own${Date.now()}`;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: { type: 'composite', id: type.compositeId },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.unit' } },
          },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: viewer.userId },
  });
  expect((await call(viewer, `/purchasing/requests/${id}`)).status).toBe(404);
  expect((await call(viewer, '/purchasing/requests')).body.data).toMatchObject({
    total: 0,
    rows: [],
  });
  expect(
    (
      await call(
        viewer,
        `/purchasing/requests/${id}/createOrders`,
        send({ lines: [{ lineId: line.id }] }),
      )
    ).status,
  ).toBe(404);

  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const shape = async () => [
    await knex.schema.hasTable('material_requests'),
    await knex.schema.hasTable('item_reorders'),
    await knex.schema.hasColumn(
      'purchase_order_items',
      'material_request_item',
    ),
    await knex.schema.hasColumn('stock_entry_items', 'material_request'),
    await knex.schema.hasColumn('items', 'lead_time_days'),
    await knex.schema.hasColumn('suppliers', 'email'),
    await knex.schema.hasColumn('stock_settings', 'auto_reorder'),
  ];
  const all = (value: boolean) => Array.from({ length: 7 }, () => value);
  expect(await shape()).toEqual(all(true));
  await relations.down(context);
  await reorder.down(context);
  await requests.down(context);
  expect(await shape()).toEqual(all(false));
  // The order made from the request stays, without its links.
  const [kept] = (await knex('purchase_order_items').select('*')) as {
    item_code: string;
  }[];
  expect(kept.item_code).toBe(item);
  await requests.up(context);
  await reorder.up(context);
  await relations.up(context);
  expect(await shape()).toEqual(all(true));
  expect(await knex('material_requests').select('id')).toEqual([]);
});
