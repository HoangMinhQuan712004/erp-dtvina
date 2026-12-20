// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, today, type World } from './purchasing-cases.js';

/**
 * Bán hàng dot 0: what a switch closes, who may reach the selling routes, and the electronic invoice number that may be used once.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function memberOf(
  w: World,
  testApp: Parameters<typeof signIn>[0],
): Promise<Awaited<ReturnType<typeof signIn>>> {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  const made = await call(
    w.admin,
    '/users',
    send({
      name: `u${tag}`,
      username: `u${tag}`,
      email: `u${tag}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  return signIn(testApp, { username: `u${tag}`, password });
}

test('turning a switch off closes its paths, its types and its settings; turning it on opens them again', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const toggle = async (disabled: string[]) => {
    const state = (await call(w.admin, '/features/settings')).body
      .data as unknown as { version: number };
    const saved = await call(
      w.admin,
      '/features/settings',
      send({ version: state.version, disabled }, 'PUT'),
    );
    expect(saved.status).toBe(200);
  };
  const reason = async (url: string) => {
    const reply = await call(w.admin, url);
    return [reply.status, reply.body.error?.reason];
  };
  try {
    await toggle(['salesOrdering']);
    expect(await reason('/sales/orders')).toEqual([404, 'FEATURE_OFF']);
    expect(await reason('/documents/salesOrder/records')).toEqual([
      404,
      'FEATURE_OFF',
    ]);
    // The quotation is still there and so is the rest of Bán hàng.
    expect((await reason('/sales/quotations'))[1]).not.toBe('FEATURE_OFF');
    expect((await call(w.admin, '/documents/quotation/records')).status).toBe(
      200,
    );
    // A setting that only means something with the switch is refused, and not read.
    const refused = await call(
      w.admin,
      '/settings/selling',
      send({ soRequired: true }, 'PUT'),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);
    const read = (await call(w.admin, '/settings/selling')).body
      .data as unknown as Row;
    expect(read).not.toHaveProperty('soRequired');

    await toggle(['salesQuotes']);
    expect(await reason('/sales/quotations')).toEqual([404, 'FEATURE_OFF']);
    expect(await reason('/documents/quotation/records')).toEqual([
      404,
      'FEATURE_OFF',
    ]);
    expect((await reason('/sales/orders'))[1]).not.toBe('FEATURE_OFF');
    const quote = await call(
      w.admin,
      '/settings/selling',
      send({ allowOrderFromExpiredQuotation: true }, 'PUT'),
    );
    expect(quote.body.error?.reason).toBe('FIELD_NOT_ALLOWED');

    // Without Bán hàng neither switch has anything to hang on.
    await toggle(['sales']);
    expect((await reason('/sales/orders'))[1]).toBe('FEATURE_OFF');
    expect((await reason('/sales/quotations'))[1]).toBe('FEATURE_OFF');
  } finally {
    await toggle([]);
  }
  expect((await call(w.admin, '/documents/salesOrder/records')).status).toBe(
    200,
  );
});

test('the selling routes ask for a session (401) and for the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const member = await memberOf(w, testApp);
  // The settings are read by anyone signed in (the forms follow them); saving them needs `sales.settings`.
  expect((await anonymous(testApp, '/settings/selling')).status).toBe(401);
  expect((await call(member, '/settings/selling')).status).toBe(200);
  // The form helpers answer anyone signed in; the receivable reports need `sales.reports`.
  for (const path of ['/sales/formSettings']) {
    expect([path, (await anonymous(testApp, path)).status]).toEqual([
      path,
      401,
    ]);
    expect([path, (await call(member, path)).status]).toEqual([path, 200]);
  }
  const paths = [
    '/sales/paymentSources',
    `/sales/reports/aging?mode=summary&accountType=receivable&reportDate=${today}`,
  ];
  for (const path of paths) {
    expect([path, (await anonymous(testApp, path)).status]).toEqual([
      path,
      401,
    ]);
    const denied = await call(member, path);
    expect([path, denied.status]).toEqual([path, 403]);
  }
  for (const [path, method, body] of [
    ['/settings/selling', 'PUT', { hideTaxId: true }],
  ] as const) {
    const denied = await call(member, path, send(body, method));
    expect([path, denied.status]).toEqual([path, 403]);
  }
  // The POST routes check the session before they read the body.
  for (const path of ['/sales/reports/export', '/sales/reports/partySummary']) {
    const signedOut = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${path}`, {
        ...send({}),
      }),
    );
    expect([path, signedOut.status]).toEqual([path, 401]);
  }
});

test('the same template, series and number twice is 409 ALREADY_EXISTS; another number is fine', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await create(w.admin, 'customer', {
    name: `Khách ${randomUUID().slice(0, 6)}`,
  });
  const item = await create(w.admin, 'item', {
    name: `Dịch vụ ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const number = String(Math.floor(Math.random() * 90_000_000) + 1);
  const invoice = (einvoiceNumber: string) =>
    call(
      w.admin,
      '/documents/salesInvoice/records',
      send({
        values: {
          customer,
          postingDate: today,
          dueDate: today,
          einvoiceTemplateCode: '2',
          einvoiceSeries: 'K26TBB',
          einvoiceNumber,
        },
        lines: {
          items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }],
          taxes: [],
        },
      }),
    );
  expect((await invoice(number)).status).toBe(201);
  const twice = await invoice(number);
  expect([
    twice.status,
    (twice.body.error as { status?: string } | undefined)?.status,
    twice.body.error?.reason,
  ]).toEqual([409, 'ALREADY_EXISTS', 'EINVOICE_NUMBER_TAKEN']);
  expect((await invoice(String(Number(number) + 1))).status).toBe(201);
});
