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
  newItem,
  ok,
  personWith,
  sold,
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

test('việc đã làm tạo luôn lịch hẹn tiếp cùng khách, cùng người; mã chạy tiếp và không trùng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const next = { kind: 'call', day: '2999-01-02', time: '09:30' };
  expect((await plan(w.admin, customer, { status: 'done' })).status).toBe(400);
  // A plan leads nowhere yet, and an appointment about nothing is none.
  expect(
    (await plan(w.admin, customer, { nextStep: 'Gọi lại', next })).status,
  ).toBe(400);
  expect(
    (await plan(w.admin, customer, { status: 'done', result: 'Xong', next }))
      .status,
  ).toBe(400);
  ok(
    await plan(w.admin, customer, {
      status: 'done',
      result: 'Khách xem mẫu',
      minutes: 45,
      place: 'Nhà máy',
      nextStep: 'Gọi lại chốt giá',
      nextDay: '2999-01-02',
      next,
    }),
    201,
  );
  const first = await seen(w.admin, `customerId=${customer}`);
  expect(first).toMatchObject([
    {
      kind: 'call',
      day: '2999-01-02',
      status: 'planned',
      content: 'Gọi lại chốt giá',
      // Another kind of work: not at the same place, nor as long.
      place: null,
      minutes: null,
    },
    { kind: 'survey', status: 'done', minutes: 45, nextDay: '2999-01-02' },
  ]);
  expect(first[0].salesUserId).toBe(first[1].salesUserId);

  const [followed] = first;
  const id = ok(await plan(w.admin, customer, { minutes: 60 }), 201);
  ok(
    await call(
      w.admin,
      `${PATH}/${id}/done`,
      send({
        result: 'Đã khảo sát',
        day: TODAY,
        time: '10:00',
        nextStep: 'Khảo sát lần hai',
        nextDay: '2999-02-01',
        next: { kind: 'survey', day: '2999-02-01', time: '10:00' },
      }),
    ),
    200,
  );
  const all = await seen(w.admin, `customerId=${customer}`);
  expect(all).toHaveLength(4);
  expect(all[0]).toMatchObject({ kind: 'survey', minutes: 60 });
  const codes = all.map((row) => String(row.code));
  expect(new Set(codes).size).toBe(4);
  expect(codes.every((code) => /^LH-\d{4}$/u.test(code))).toBe(true);
  expect(codes).toContain(followed.code);
});

test('người chỉ phụ trách một lịch ghi được kết quả nhưng không tự hẹn thêm với khách', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const reader = await personWith(app, testApp, w, { customer: ['view'] });
  const id = ok(
    await plan(w.admin, customer, { salesUserId: reader.userId }),
    201,
  );
  const said = {
    result: 'Đã gặp',
    day: TODAY,
    time: '10:00',
    nextStep: 'Gặp lại',
    nextDay: '2999-01-02',
  };
  const next = { kind: 'meeting', day: '2999-01-02', time: '10:00' };
  expect(
    (await call(reader, `${PATH}/${id}/done`, send({ ...said, next }))).status,
  ).toBe(403);
  expect(await seen(reader, `customerId=${customer}`)).toMatchObject([
    { id, status: 'planned', canEdit: true, canPlan: false },
  ]);
  ok(await call(reader, `${PATH}/${id}/done`, send(said)), 200);
});

test('giấy tờ và tệp chỉ của đúng khách; người không xem được đơn thì không thấy số đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const other = await newCustomer(w);
  const item = await newItem(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 1, rate: 1000 },
  ]);
  expect((await plan(w.admin, other, { salesOrderId: order.id })).status).toBe(
    400,
  );
  const id = ok(await plan(w.admin, customer, { salesOrderId: order.id }), 201);
  const choices = await call(
    w.admin,
    `${PATH}/papers?paper=salesOrder&customerId=${customer}`,
  );
  expect(choices.body.data).toMatchObject([{ id: order.id }]);
  expect(
    (await call(w.admin, `${PATH}/papers?paper=salesOrder&customerId=${other}`))
      .body.data,
  ).toEqual([]);

  const reader = await personWith(app, testApp, w, { customer: ['view'] });
  const [own] = await seen(w.admin, `customerId=${customer}`);
  const [read] = await seen(reader, `customerId=${customer}`);
  expect(own.papers).toMatchObject({
    quotation: null,
    salesOrder: { id: order.id, number: expect.any(String) as string },
  });
  expect(read.papers).toMatchObject({
    salesOrder: { id: order.id, number: null },
  });

  const sent = async (owner: string): Promise<string> => {
    const base = `/documents/customer/records/${owner}`;
    const form = new FormData();
    form.append(
      'file',
      new File(['biên bản'], 'bien-ban.txt', { type: 'text/plain' }),
    );
    const { headers } = send({});
    const file = ok(
      await call(w.admin, `${base}/commentFiles`, {
        method: 'POST',
        headers: {
          origin: headers.origin,
          'Idempotency-Key': headers['Idempotency-Key'],
        },
        body: form,
      }),
      201,
    );
    ok(
      await call(
        w.admin,
        `${base}/comments`,
        send({ body: 'Tệp', mentions: [], fileIds: [file] }),
      ),
      201,
    );
    return file;
  };
  const theirs = await sent(other);
  const keep = (session: Session, fileIds: readonly string[]): Promise<Reply> =>
    call(session, `${PATH}/${id}/files`, send({ fileIds }));
  expect((await keep(w.admin, [theirs])).status).toBe(400);
  const file = await sent(customer);
  expect((await keep(reader, [file])).status).toBe(403);
  ok(await keep(w.admin, [file]), 200);
  // Once more changes nothing.
  ok(await keep(w.admin, [file]), 200);
  const [held] = await seen(reader, `customerId=${customer}`);
  expect(held.files).toMatchObject([{ id: file, name: 'bien-ban.txt' }]);
});
