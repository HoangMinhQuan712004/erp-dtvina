// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  send,
  TODAY,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newCustomer,
  ok,
  personWith,
  type DtvWorld,
} from './project-dtv-world.js';

/** Lịch làm việc: the rights are those of the customer, and a plan is done only with a result. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

const PATH = '/dtv/activities';
const plan = (
  session: Session,
  customerId: string,
  values: Row = {},
): Promise<Reply> =>
  call(
    session,
    PATH,
    send({
      customerId,
      kind: 'survey',
      day: TODAY,
      time: '09:30',
      content: 'Khảo sát nhu cầu',
      ...values,
    }),
  );
const done = (
  session: Session,
  id: string,
  result: string,
  day = TODAY,
): Promise<Reply> =>
  call(session, `${PATH}/${id}/done`, send({ result, day, time: '10:00' }));
const seen = async (session: Session, query: string): Promise<Row[]> =>
  (await call(session, `${PATH}?${query}`)).body.data as unknown as Row[];

test('kế hoạch thành đã làm phải có kết quả, không làm trước ngày, và chỉ một lần', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const id = ok(await plan(w.admin, customer), 201);
  expect((await done(w.admin, id, '   ')).status).toBe(400);
  expect((await done(w.admin, id, 'Xong', '2999-01-01')).status).toBe(400);
  ok(await done(w.admin, id, 'Khách chốt mẫu'), 200);
  expect((await done(w.admin, id, 'Lần hai')).body.error?.reason).toBe(
    'NOT_EDITABLE',
  );
  expect(
    (await call(w.admin, `${PATH}/${id}/cancel`, send({}))).body.error?.reason,
  ).toBe('NOT_EDITABLE');

  const dropped = ok(await plan(w.admin, customer, { time: '14:00' }), 201);
  ok(await call(w.admin, `${PATH}/${dropped}/cancel`, send({})), 200);
  expect(await seen(w.admin, `customerId=${customer}`)).toMatchObject([
    { id: dropped, day: TODAY, status: 'cancelled', result: null },
    { id, day: TODAY, status: 'done', result: 'Khách chốt mẫu' },
  ]);
  expect(await seen(w.admin, 'from=2999-01-01&to=2999-12-31')).toEqual([]);
});

test('chỉ thấy lịch của khách mình được xem; chỉ người sửa được khách hoặc người phụ trách mới ghi', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const reader = await personWith(app, testApp, w, { customer: ['view'] });
  const other = await personWith(app, testApp, w, {
    'customer@personal': ['view', 'update'],
  });
  const none = await personWith(app, testApp, w, { item: ['view'] });
  const id = ok(await plan(w.admin, customer), 201);
  const theirs = ok(
    await plan(w.admin, customer, { salesUserId: reader.userId }),
    201,
  );

  expect((await call(none, PATH)).status).toBe(403);
  expect((await call(other, `${PATH}?customerId=${customer}`)).status).toBe(
    404,
  );
  expect(
    (await seen(other, `from=${TODAY}&to=${TODAY}`)).map((row) => row.id),
  ).not.toContain(id);
  expect((await done(other, id, 'Xong')).status).toBe(404);

  const read = await seen(reader, `customerId=${customer}`);
  expect(Object.fromEntries(read.map((row) => [row.id, row.canEdit]))).toEqual({
    [id]: false,
    [theirs]: true,
  });
  expect((await plan(reader, customer)).status).toBe(403);
  expect((await done(reader, id, 'Xong')).status).toBe(403);
  ok(await done(reader, theirs, 'Đã gặp'), 200);
});
