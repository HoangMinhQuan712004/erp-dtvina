// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, type Row } from './accounting-fx-world.js';
import { entries } from './purchasing-cases.js';
import { binQty, cardOf, ok, repair, submit, world } from './asset-stock-world.js';

/**
 * K57d under TT133 (docs/design/kho-fields/k57d-noi-kho-tai-san.md, 6 and 8): the chart has no 6274 and no 2414, so the material of a repair
 * that is not added to the cost goes to the expense account of the category (6422), and the one that is added goes through 2413 "Sửa chữa lớn
 * TSCĐ" (TT133 Điều 37, tt133full.txt:2705-2717) to 2111.
 */
vi.setConfig({ testTimeout: 280_000, hookTimeout: 280_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('TT133: a repair that is not added to the cost goes to 6422; the one that is goes 2413 then 2111 (TT133 splits 211 by kind); cancelling gives it back', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp, 'vn_tt133_2016');
  const rows = [{ itemCode: k.part, warehouse: k.store, consumedQuantity: 2 }];
  const plain = await repair(app, k, rows);
  ok(await submit(k, plain));
  expect(await entries(app, plain)).toEqual(['152 C 2000', '6422 D 2000'].sort());
  ok(await submit(k, plain, 'cancel'));
  expect(await binQty(app, k.part, k.store)).toBe(10);

  const before = Number((await cardOf(app, k.card)).totalAssetCost);
  const capitalised = await repair(app, k, rows, { capitalizeRepairCost: true });
  ok(await submit(k, capitalised));
  expect(await entries(app, capitalised)).toEqual(
    ['152 C 2000', '2413 C 2000', '2413 D 2000', '2111 D 2000'].sort(),
  );
  expect(Number((await cardOf(app, k.card)).totalAssetCost)).toBe(before + 2000);
  ok(await submit(k, capitalised, 'cancel'));
  expect(Number((await cardOf(app, k.card)).totalAssetCost)).toBe(before);
  expect(await entries(app, capitalised)).toEqual([]);
  const head = await connectionOf(app)
    .query.selectFrom('assetRepairs')
    .selectAll()
    .where('id', '=', capitalised)
    .executeTakeFirstOrThrow<Row>();
  expect(Number(head.consumedItemsCost)).toBe(2000);
});
