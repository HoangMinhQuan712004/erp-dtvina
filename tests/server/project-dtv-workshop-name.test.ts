// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import rename from '../../database/main/migrations/202612311300_dtv_workshop_name.js';
import { installCompanyMasters } from '../../server/catalogs/default-masters/install.js';
import { nameWorkshop } from '../../server/project/masters.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, type Row } from './accounting-fx-world.js';

/** The warehouse of the workshop is "Kho xưởng" to everybody, in a new installation and in one whose company is declared. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('kho dở dang của lõi mang tên Kho xưởng; tên người dùng đặt thì giữ nguyên', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const { query } = connection;
  const context = {
    builder: database.builder(),
    query,
    connection,
  } as unknown as MigrationContext;
  // The core's masters alone: `underTest` leaves ours out.
  await installCompanyMasters(query);
  const settings = await query
    .selectFrom('manufacturingSettings')
    .select(['defaultWipWarehouseId'])
    .executeTakeFirst<Row>();
  const id = String(settings?.defaultWipWarehouseId);
  const workshop = async () => {
    const row = await query
      .selectFrom('warehouses')
      .select(['name', 'code', 'searchText'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    return [row?.name, row?.code, row?.searchText];
  };
  const core = await workshop();
  const ours = ['Kho xưởng', 'Kho xưởng', '|kho xuong|kho xuong|'];
  expect(core[0]).toBe('Kho sản xuất dở dang');

  await nameWorkshop(query);
  expect(await workshop()).toEqual(ours);
  await rename.down!(context);
  expect(await workshop()).toEqual(core);
  await rename.up(context);
  expect(await workshop()).toEqual(ours);
  // Again, on the name it has now: nothing.
  await nameWorkshop(query);
  await rename.up(context);
  expect(await workshop()).toEqual(ours);

  const named = 'Xưởng 2';
  await query
    .updateTable('warehouses')
    .set({ name: named })
    .where('id', '=', id)
    .execute();
  await nameWorkshop(query);
  await rename.up(context);
  expect((await workshop())[0]).toBe(named);
});
