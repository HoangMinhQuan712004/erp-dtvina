// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { closedBy } from '../../server/features/closed.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, send, type Session } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  named,
  newCustomer,
  ok,
  personAtLevel,
} from './project-dtv-world.js';

/** "Khu vực" of a customer: a province out of the core's catalog, open here while the rest of the long forms stays closed. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const RECORDS = '/documents/customer/records';

/** What the box offers, and with `purpose=filter` what the filter of the list does. */
async function offered(
  session: Session,
  search: string,
  purpose = 'edit',
): Promise<{ id: string; name: string }[]> {
  const reply = await call(
    session,
    `/documents/customer/options/territory?purpose=${purpose}&search=${encodeURIComponent(search)}`,
  );
  ok(reply, 200);
  return reply.body.data as unknown as { id: string; name: string }[];
}

async function province(session: Session, name: string): Promise<string> {
  const found = (await offered(session, name)).find((one) => one.name === name);
  expect([name, found?.name]).toEqual([name, name]);
  return found?.id ?? '';
}

/** The name the screen writes for the territory of a customer. */
async function territoryOf(
  session: Session,
  id: string,
): Promise<string | undefined> {
  const response = await session.fetch(`${RECORDS}/${id}`);
  expect(response.status).toBe(200);
  const { data, meta } = (await response.json()) as {
    data: { territory: string | null };
    meta: {
      refs: { catalogs?: Record<string, Record<string, { name: string }>> };
    };
  };
  return meta.refs.catalogs?.territory?.[data.territory ?? '']?.name;
}

test('Kinh doanh chọn tỉnh thành khi thêm và sửa khách, người chỉ xem đọc được tên, danh sách lọc đúng', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const seller = await personAtLevel(app, testApp, w, 'sales', 'work');
  const reader = await personAtLevel(app, testApp, w, 'sales', 'view');
  const hanoi = await province(seller, 'Hà Nội');
  const phutho = await province(seller, 'Phú Thọ');
  // "Việt Nam" holds the provinces: the box leaves it out, the filter takes it.
  expect(await offered(seller, 'Việt Nam')).toEqual([]);
  expect(
    (await offered(seller, 'Việt Nam', 'filter')).map((one) => one.name),
  ).toEqual(['Việt Nam']);

  const customer = ok(
    await call(
      seller,
      RECORDS,
      send({ values: { name: named('Cơ khí'), territory: hanoi } }),
    ),
    201,
  );
  // Not required.
  const without = await newCustomer(w);
  expect(await territoryOf(reader, customer)).toBe('Hà Nội');
  expect(await territoryOf(reader, without)).toBeUndefined();

  const inside = async (territory: string): Promise<string[]> => {
    const filter = [{ field: 'territory', op: 'in', value: [territory] }];
    const reply = await call(
      reader,
      `${RECORDS}?filter=${encodeURIComponent(JSON.stringify(filter))}`,
    );
    ok(reply, 200);
    const { items } = reply.body.data as unknown as { items: { id: string }[] };
    return items.map((one) => one.id);
  };
  expect(await inside(hanoi)).toEqual([customer]);
  expect(await inside(phutho)).toEqual([]);

  ok(
    await call(
      seller,
      `${RECORDS}/${customer}`,
      send({ values: { territory: phutho } }, 'PATCH'),
    ),
    200,
  );
  expect(await territoryOf(reader, customer)).toBe('Phú Thọ');
  expect(await inside(hanoi)).toEqual([]);
  expect(await inside(phutho)).toEqual([customer]);
});

test('chỉ ô của khách hàng mở: hóa đơn, thiết lập bán hàng và các trang của danh mục vẫn đóng', () => {
  const closed = closedBy(PROJECT_CEILING);
  expect(closed.types.has('territory')).toBe(false);
  expect(closed.hiddenFields.customer?.fields).not.toContain('territory');
  expect(closed.types.has('salesInvoice')).toBe(true);
  expect(closedBy(['fullEntry']).hiddenFields.salesInvoice?.fields).toContain(
    'territory',
  );
  expect(closed.hiddenSettings.selling).toContain('territory');
  for (const page of [
    'salesTerritories',
    'salesTerritoriesNew',
    'salesTerritoriesRecord',
  ])
    expect([page, closed.routes.has(page)]).toEqual([page, true]);
});
