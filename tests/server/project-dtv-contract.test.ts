// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { dongInEnglish } from '../../server/project/dtvina/contract/words.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  lineVat,
  newCustomer,
  newItem,
  ok,
  personWith,
  salesVat,
  type DtvWorld,
} from './project-dtv-world.js';

/** Hợp đồng: the figures of its quotation, those of lines written by hand, and who sees the money. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const CONTRACT = 'dtvContract';
let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

const read = async (
  session: Session,
  type: string,
  id: string,
): Promise<Row & { lines: { items: Row[] } }> => {
  const reply = await call(session, `/documents/${type}/records/${id}`);
  ok(reply, 200);
  return reply.body.data as unknown as Row & { lines: { items: Row[] } };
};

/** An approved quotation. */
async function quoted(
  w: DtvWorld,
  customer: string,
  rows: readonly Row[],
  values: Row = {},
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/quotation/records',
      send({
        values: { customer, transactionDate: TODAY, ...values },
        lines: { items: rows.map((row) => ({ values: row })) },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'quotation', id, 'submit'), 200);
  return id;
}

const contract = (session: Session, values: Row, extra: Row = {}) =>
  call(
    session,
    `/documents/${CONTRACT}/records`,
    send({
      values: { title: 'Hợp đồng thử', signDate: TODAY, ...values },
      ...extra,
    }),
  );
const fromQuotation = (session: Session, quotation: string) =>
  contract(
    session,
    { quotation },
    { sources: [{ type: 'quotation', id: quotation }] },
  );

const figures = (record: Row) =>
  Object.fromEntries(
    [
      'goodsAmount',
      'discountAmount',
      'chargesAmount',
      'vatAmount',
      'totalAmount',
    ].map((name) => [name, Number(record[name])]),
  );
const lines = (record: { lines: { items: Row[] } }) =>
  record.lines.items.map((row) => [
    row.itemId,
    ...['qty', 'rate', 'vatPercent', 'amount'].map((name) => Number(row[name])),
  ]);

test('từ báo giá: khách, dòng, VAT từng dòng và tổng khớp báo giá', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [first, second] = [await newItem(w), await newItem(w)];
  const customer = await newCustomer(w);
  const quotation = await quoted(w, customer, [
    {
      itemCode: first,
      qty: 3,
      rate: 100_000,
      itemTaxTemplate: await lineVat(app, 8),
    },
    {
      itemCode: second,
      qty: 2,
      rate: 50_000,
      itemTaxTemplate: await lineVat(app, 10),
    },
  ]);
  const id = ok(await fromQuotation(w.admin, quotation), 201);
  const made = await read(w.admin, CONTRACT, id);
  expect(String(made.number)).toMatch(/^HD-\d{4}-\d{5}$/u);
  expect(made.customerId).toBe(customer);
  expect(lines(made)).toEqual([
    [first, 3, 100_000, 8, 300_000],
    [second, 2, 50_000, 10, 100_000],
  ]);
  // 300.000 × 8% + 100.000 × 10%.
  expect(figures(made)).toEqual({
    goodsAmount: 400_000,
    discountAmount: 0,
    chargesAmount: 0,
    vatAmount: 34_000,
    totalAmount: 434_000,
  });
  expect(Number((await read(w.admin, 'quotation', quotation)).grandTotal)).toBe(
    434_000,
  );

  // What is typed over the quotation is replaced by it; a figure is never taken from a client.
  ok(
    await call(
      w.admin,
      `/documents/${CONTRACT}/records/${id}`,
      send(
        {
          values: { totalAmount: 1 },
          lines: { items: [{ values: { itemId: first, qty: 1, rate: 1 } }] },
        },
        'PATCH',
      ),
    ),
    200,
  );
  expect(figures(await read(w.admin, CONTRACT, id)).totalAmount).toBe(434_000);

  ok(await step(w.admin, CONTRACT, id, 'submit'), 200);
  const signed = await call(
    w.admin,
    `/documents/${CONTRACT}/records/${id}`,
    send({ values: { title: 'Đổi tên' } }, 'PATCH'),
  );
  expect(signed.body.error?.reason).toBe('NOT_EDITABLE');
});

test('báo giá có chiết khấu và VAT cả đơn: tổng vẫn là tổng của báo giá', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const quotation = await quoted(
    w,
    await newCustomer(w),
    [{ itemCode: await newItem(w), qty: 7, rate: 123_457 }],
    {
      taxesAndCharges: await salesVat(app, 8),
      applyDiscountOn: 'netTotal',
      additionalDiscountPercentage: 5,
    },
  );
  const source = await read(w.admin, 'quotation', quotation);
  const made = figures(
    await read(
      w.admin,
      CONTRACT,
      ok(await fromQuotation(w.admin, quotation), 201),
    ),
  );
  expect(made.goodsAmount).toBe(7 * 123_457);
  expect(made.discountAmount).toBe(
    Number(source.total) - Number(source.netTotal),
  );
  expect(made.vatAmount).toBe(Number(source.totalTaxesAndCharges));
  expect(made.totalAmount).toBe(Number(source.grandTotal));
  expect(made.goodsAmount - made.discountAmount + made.vatAmount).toBe(
    made.totalAmount,
  );
});

test('lập tay: VAT theo từng mức; bản in có tiền cọc và số tiền bằng chữ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [first, second] = [await newItem(w), await newItem(w)];
  const id = ok(
    await contract(
      w.admin,
      { customerId: await newCustomer(w), depositPercent: 30 },
      {
        lines: {
          items: [
            {
              values: { itemId: first, qty: 2, rate: 500_000, vatPercent: 10 },
            },
            {
              values: { itemId: second, qty: 1, rate: 250_000, vatPercent: 8 },
            },
          ],
        },
      },
    ),
    201,
  );
  const made = await read(w.admin, CONTRACT, id);
  // 1.000.000 × 10% + 250.000 × 8%.
  expect(figures(made)).toMatchObject({
    goodsAmount: 1_250_000,
    vatAmount: 120_000,
    totalAmount: 1_370_000,
  });
  expect(made.lines.items[0].uom).toBe(w.uom);
  const paper = await call(w.admin, `/dtv/contracts/${id}/print`);
  expect(paper.body.data).toMatchObject({
    money: {
      totalAmount: 1_370_000,
      deposit: 411_000,
      rest: 959_000,
      words: {
        vi: 'Một triệu ba trăm bảy mươi nghìn đồng chẵn',
        en: 'One million three hundred seventy thousand Vietnamese dong',
      },
    },
  });
});

test('không có quyền giá thì không thấy số tiền; không có quyền hợp đồng thì không đọc được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const quotation = await quoted(w, await newCustomer(w), [
    { itemCode: await newItem(w), qty: 1, rate: 777_000 },
  ]);
  const id = ok(await fromQuotation(w.admin, quotation), 201);
  const priceless = await personWith(app, testApp, w, {
    [CONTRACT]: ['view', 'create'],
    quotation: ['view'],
  });
  for (const path of [
    `/documents/${CONTRACT}/records/${id}`,
    `/dtv/contracts/${id}/print`,
    `/dtv/contracts/start?quotation=${quotation}`,
  ]) {
    const reply = await call(priceless, path);
    ok(reply, 200);
    expect(JSON.stringify(reply.body)).not.toContain('777000');
  }
  const stranger = await personWith(app, testApp, w, { quotation: ['view'] });
  expect((await call(stranger, `/dtv/contracts/${id}/print`)).status).toBe(404);
  expect((await call(stranger, '/dtv/contracts/start')).status).toBe(403);
  // A contract may be made only from a quotation the person may open.
  const blind = await personWith(app, testApp, w, {
    [CONTRACT]: ['view', 'create'],
  });
  expect((await fromQuotation(blind, quotation)).status).not.toBe(201);
  expect(
    (await call(blind, `/dtv/contracts/start?quotation=${quotation}`)).status,
  ).toBe(404);
});

test('báo giá đã báo mất sau khi lập hợp đồng: không ký được nữa', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const quotation = await quoted(w, await newCustomer(w), [
    { itemCode: await newItem(w), qty: 1, rate: 100_000 },
  ]);
  const id = ok(await fromQuotation(w.admin, quotation), 201);
  // Set in the table: how the core marks a quotation lost or replaced is its own.
  const knex = await connectionOf(app).client<Knex>();
  for (const change of [{ is_lost: true }, { is_superseded: true }]) {
    await knex('quotations').where({ id: quotation }).update(change);
    const refused = await step(w.admin, CONTRACT, id, 'submit');
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'ACCOUNTING_DTV_CONTRACT_QUOTATION',
    ]);
    await knex('quotations')
      .where({ id: quotation })
      .update({ is_lost: false, is_superseded: false });
  }
  ok(await step(w.admin, CONTRACT, id, 'submit'), 200);
});

test('số tiền bằng chữ tiếng Anh', () => {
  expect(dongInEnglish(0)).toBe('Zero Vietnamese dong');
  expect(dongInEnglish(1_000_015)).toBe('One million fifteen Vietnamese dong');
  expect(dongInEnglish(2_345_678_901)).toBe(
    'Two billion three hundred forty-five million six hundred seventy-eight thousand nine hundred one Vietnamese dong',
  );
});
