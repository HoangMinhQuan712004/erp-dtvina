// @vitest-environment node
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterEach, expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  accountingNoticeId,
  accountingScenarios,
  renderAccountingNotice,
} from '../../server/accounting/accounting-mail.js';
import {
  anonymous,
  call,
  create,
  invoice,
  reasonOf,
  row,
  send,
  step,
  world,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B14 step 0: the dunning letter and the payment request email. ERPNext sends the dunning from the form's Email dialog and the
 * request with `resend_payment_email` (payment_request.py); erp2 queues one email for each address through the notification service.
 * The service is spied in every test: nothing leaves the machine.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // Not `system`: vitest.config.ts supplies a disabled `system` sender. The host is never reached: `send` is spied.
    mailers: {
      default: 'synthetic',
      synthetic: {
        provider: 'smtp',
        host: '127.0.0.1',
        port: 9,
        auth: { user: 'synthetic', pass: 'synthetic-private-password' },
      },
    },
    notification: {
      channels: {
        inbox: { type: 'in-app' },
        mail: { type: 'email', mailer: 'synthetic' },
      },
    },
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

const spy = (app: Parameters<typeof world>[0]) =>
  vi
    .spyOn(app.container.resolve(notificationServiceToken), 'send')
    .mockImplementation(async () => ({}) as never);

async function approvedDunning(w: World): Promise<string> {
  await create(
    w.admin,
    'dunningType',
    {
      name: `Nhắc nợ ${Math.random().toString(36).slice(2, 7)}`,
      dunningFee: 100_000,
      rateOfInterest: 12,
      isDefault: true,
      incomeAccount: w.income,
    },
    {
      lines: {
        dunningLetterText: [
          {
            values: {
              language: 'en',
              isDefaultLanguage: true,
              bodyText: 'Dear {{customerName}}, you owe {{totalOutstanding}}.',
              closingText: 'Regards',
            },
          },
        ],
      },
    },
  );
  const id = await invoice(w, 'salesInvoice', 100_000_000, {
    paymentTermsTemplate: w.half,
  });
  const made = await call(
    w.admin,
    `/accounting/dunnings/fromInvoice?salesInvoice=${id}`,
  );
  const saved = await call(
    w.admin,
    '/documents/dunning/records',
    send({
      values: made.body.data.values,
      lines: {
        overduePayments: made.body.data.lines.overduePayments.map(
          (values: Row) => ({ values }),
        ),
      },
    }),
  );
  expect(saved.status).toBe(201);
  return saved.body.data.id as string;
}

async function approvedRequest(w: World, extra: Row = {}): Promise<string> {
  const id = await invoice(w, 'salesInvoice', 10_000_000);
  const made = await call(
    w.admin,
    `/accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${id}`,
  );
  const saved = await call(
    w.admin,
    '/documents/paymentRequest/records',
    send({
      values: {
        ...made.body.data.values,
        subject: 'Pay {{invoiceNumber}}',
        message: 'Hello {{partyName}}, please pay {{grandTotal}}.',
        emailTo: 'buyer@example.test',
        ...extra,
      },
      lines: {
        paymentReference: made.body.data.lines.paymentReference.map(
          (line: Row) => ({ values: line }),
        ),
      },
    }),
  );
  expect(saved.status).toBe(201);
  expect((await step(w, 'paymentRequest', saved.body.data.id, 'submit')).status).toBe(200);
  return saved.body.data.id as string;
}

const post = (w: World, url: string, body: unknown = {}) =>
  call(w.admin, url, send(body));

test('a dunning is mailed to each address, once for a retry of the same request', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  const id = await approvedDunning(w);
  // A draft is not a letter yet.
  const draft = await post(w, `/accounting/dunnings/${id}/sendLetter`, {
    recipients: 'a@example.test',
  });
  expect(reasonOf(draft)).toBe('ACCOUNTING_DUNNING_MAIL_STATE');
  expect((await step(w, 'dunning', id, 'submit')).status).toBe(200);
  const request = send({ recipients: 'a@example.test; b@example.test' });
  const first = await call(
    w.admin,
    `/accounting/dunnings/${id}/sendLetter`,
    request,
  );
  expect(first.status).toBe(200);
  expect(first.body.data.queued).toEqual(['a@example.test', 'b@example.test']);
  expect(sent).toHaveBeenCalledTimes(2);
  const message = sent.mock.calls[0]![0] as any;
  expect(message.messages.mail.to).toBe('a@example.test');
  expect(message.messages.mail.text).toContain('Total outstanding');
  expect(message.source.referenceId).toBe(id);
  // The same request again sends the same keys.
  await call(w.admin, `/accounting/dunnings/${id}/sendLetter`, request);
  const keys = sent.mock.calls.map((item) => (item[0] as any).idempotencyKey);
  expect(keys[0]).toBe(keys[2]);
  expect(keys[0]).not.toBe(keys[1]);
  sent.mockRestore();
});

test('the dunning refuses no address, a bad address and a missing record', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  const id = await approvedDunning(w);
  expect((await step(w, 'dunning', id, 'submit')).status).toBe(200);
  const none = await post(w, `/accounting/dunnings/${id}/sendLetter`, {});
  expect(reasonOf(none)).toBe('ACCOUNTING_MAIL_RECIPIENT');
  const bad = await post(w, `/accounting/dunnings/${id}/sendLetter`, {
    recipients: 'not-an-address',
  });
  expect(reasonOf(bad)).toBe('ACCOUNTING_MAIL_RECIPIENT');
  const missing = await post(w, '/accounting/dunnings/nope/sendLetter', {
    recipients: 'a@example.test',
  });
  expect(missing.status).toBe(404);
  expect(sent).not.toHaveBeenCalled();
  sent.mockRestore();
});

test('a payment request mails its message with the variables filled, and only in the states of resend_payment_email', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  const id = await approvedRequest(w);
  const ok = await post(w, `/accounting/paymentRequests/${id}/sendEmail`);
  expect(ok.status).toBe(200);
  expect(ok.body.data.queued).toEqual(['buyer@example.test']);
  const mail = (sent.mock.calls[0]![0] as any).messages.mail;
  expect(mail.to).toBe('buyer@example.test');
  expect(mail.subject).toMatch(/^Pay \S+$/);
  expect(mail.subject).not.toContain('{{');
  expect(mail.text).toContain('please pay 10000000');
  expect(mail.text).not.toContain('{{');
  // Initiated or paid: "Payment Link couldn't be sent."
  await (await import('./accounting-b13-world.js')).knexOf(app).then((knex) =>
    knex('payment_requests').where({ id }).update({ payment_request_status: 'initiated' }),
  );
  const refused = await post(w, `/accounting/paymentRequests/${id}/sendEmail`);
  expect(reasonOf(refused)).toBe('ACCOUNTING_PAYREQ_MAIL_STATE');
  // A draft request is refused the same way.
  const invoiceId = await invoice(w, 'salesInvoice', 2_000_000);
  const made = await call(
    w.admin,
    `/accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${invoiceId}`,
  );
  const draft = await call(
    w.admin,
    '/documents/paymentRequest/records',
    send({
      values: made.body.data.values,
      lines: {
        paymentReference: made.body.data.lines.paymentReference.map(
          (line: Row) => ({ values: line }),
        ),
      },
    }),
  );
  expect(
    reasonOf(
      await post(w, `/accounting/paymentRequests/${draft.body.data.id}/sendEmail`, {
        recipients: 'x@example.test',
      }),
    ),
  ).toBe('ACCOUNTING_PAYREQ_MAIL_STATE');
  expect((await row(app, 'paymentRequests', id)).paymentRequestStatus).toBe('initiated');
  sent.mockRestore();
});

test('the preview shows what would be sent and sends nothing', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  // The dunning: refused as a draft, then the real letter once approved, with the default address of the customer's contact.
  const dunning = await approvedDunning(w);
  expect(reasonOf(await call(w.admin, `/accounting/dunnings/${dunning}/letterPreview`))).toBe(
    'ACCOUNTING_DUNNING_MAIL_STATE',
  );
  expect((await step(w, 'dunning', dunning, 'submit')).status).toBe(200);
  const letter = await call(w.admin, `/accounting/dunnings/${dunning}/letterPreview`);
  expect(letter.status).toBe(200);
  expect(Array.isArray(letter.body.data.recipients)).toBe(true);
  expect(letter.body.data.message).toContain('Total outstanding');
  expect(letter.body.data.subject).not.toBe('');
  expect(letter.body.data.message).not.toContain('{{');
  expect([null, 'notConfigured', 'switchedOff']).toContain(letter.body.data.refused);
  // The payment request: the saved subject and message with their variables filled, to `emailTo`.
  const request = await approvedRequest(w);
  const email = await call(w.admin, `/accounting/paymentRequests/${request}/emailPreview`);
  expect(email.status).toBe(200);
  expect(email.body.data.recipients).toEqual(['buyer@example.test']);
  expect(email.body.data.subject).toMatch(/^Pay \S+$/);
  expect(email.body.data.message).toContain('please pay 10000000');
  expect(email.body.data.message).not.toContain('{{');
  // Initiated: the same refusal as `sendEmail`.
  await (await import('./accounting-b13-world.js')).knexOf(app).then((knex) =>
    knex('payment_requests').where({ id: request }).update({ payment_request_status: 'initiated' }),
  );
  expect(reasonOf(await call(w.admin, `/accounting/paymentRequests/${request}/emailPreview`))).toBe(
    'ACCOUNTING_PAYREQ_MAIL_STATE',
  );
  // A missing record, a stranger and no session.
  expect((await call(w.admin, '/accounting/dunnings/nope/letterPreview')).status).toBe(404);
  expect((await call(w.stranger, `/accounting/dunnings/${dunning}/letterPreview`)).status).toBe(403);
  expect((await anonymous(testApp, `/accounting/dunnings/${dunning}/letterPreview`)).status).toBe(401);
  expect((await anonymous(testApp, `/accounting/paymentRequests/${request}/emailPreview`)).status).toBe(401);
  // Nothing was queued by any of it.
  expect(sent).not.toHaveBeenCalled();
  sent.mockRestore();
});

test('Notifications can switch the email off, and an app with no email channel says so', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  const id = await approvedRequest(w);
  const off = await call(
    w.admin,
    `/notificationSettings/scenarios/${accountingNoticeId('paymentRequest')}/channels/email`,
    send({ enabled: false }, 'PUT'),
  );
  expect(off.status).toBe(200);
  expect(
    reasonOf(await post(w, `/accounting/paymentRequests/${id}/sendEmail`)),
  ).toBe('ACCOUNTING_MAIL_SWITCHED_OFF');
  expect(sent).not.toHaveBeenCalled();
  const on = await call(
    w.admin,
    `/notificationSettings/scenarios/${accountingNoticeId('paymentRequest')}/channels/email`,
    send({ enabled: true }, 'PUT'),
  );
  expect(on.status).toBe(200);
  expect((await post(w, `/accounting/paymentRequests/${id}/sendEmail`)).status).toBe(200);
  sent.mockRestore();
});

test('the routes need a session and the right to update the type', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = spy(app);
  const dunning = await approvedDunning(w);
  expect((await step(w, 'dunning', dunning, 'submit')).status).toBe(200);
  const id = await approvedRequest(w);
  for (const url of [
    `/accounting/dunnings/${dunning}/sendLetter`,
    `/accounting/paymentRequests/${id}/sendEmail`,
  ]) {
    const none = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${url}`, {
        method: 'POST',
        headers: { ...send({}).headers },
        body: '{}',
      }),
    );
    expect(none.status).toBe(401);
    const stranger = await call(
      w.stranger,
      url,
      send({ recipients: 'a@example.test' }),
    );
    expect(stranger.status).toBe(403);
  }
  expect((await anonymous(testApp, '/accounting/settings')).status).toBe(401);
  expect(sent).not.toHaveBeenCalled();
  sent.mockRestore();
});

test('the scenarios are listed for Notifications and render with synthetic data only', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const list = await call(w.admin, '/notificationSettings/scenarios');
  const ids = (list.body.data as { id: string }[]).map((item) => item.id);
  for (const spec of accountingScenarios()) expect(ids).toContain(spec.id);
  const t = (key: string, vars?: Record<string, unknown>) =>
    `${key}|${JSON.stringify(vars ?? {})}`;
  const rendered = renderAccountingNotice(
    'dunningLetter',
    { customerName: 'Công ty Mẫu' },
    t,
  );
  expect(rendered.title).toContain('accounting.notices.dunningLetter.title');
});
