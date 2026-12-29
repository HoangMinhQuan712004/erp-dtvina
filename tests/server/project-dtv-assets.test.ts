// @vitest-environment node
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

test('lập một thẻ máy có vị trí rồi duyệt: thẻ có hiệu lực, có một phiếu điều chuyển đi kèm', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp, ['fixedAssets']);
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
