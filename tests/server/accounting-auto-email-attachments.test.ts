// @vitest-environment node
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterAll, afterEach, expect, vi } from 'vitest';

import {
  AUTO_EMAIL_FILE_KEEP_DAYS,
  AUTO_EMAIL_FILE_PREFIX,
  AutoEmailReportService,
  autoEmailReportServiceToken,
} from '../../server/accounting/auto-email-report.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, send, world } from './accounting-b13-world.js';
import { startFakeSmtp } from './fake-smtp.js';

/**
 * The files of an Auto Email Report (auto_email_report.py:279-307: `attachments = [{"fname": self.get_file_name(), "fcontent":
 * data}]`) through the real mail path: the patched notification providers and `@nocobase/mailer` carry them. A mail server of
 * this test process (`fake-smtp.ts`) receives what the SMTP transport sends; nothing leaves the machine.
 */
const smtp = await startFakeSmtp();
afterAll(() => smtp.close());

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    mailers: {
      default: 'synthetic',
      synthetic: {
        provider: 'smtp',
        host: '127.0.0.1',
        port: smtp.port,
        from: 'erp@example.test',
      },
    },
    notification: {
      retry: { maxAttempts: 3, intervalMs: 300 },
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

const URL = '/accounting/autoEmailReports';

async function arrived(count: number): Promise<void> {
  await vi.waitFor(() => expect(smtp.mails.length).toBeGreaterThanOrEqual(count), {
    timeout: 60_000,
    interval: 200,
  });
}

const FORMATS = [
  ['xlsx', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['csv', 'csv', 'text/csv'],
  ['pdf', 'pdf', 'application/pdf'],
] as const;

for (const [format, extension, contentType] of FORMATS) {
  test(`the ${format} format sends the report as an attached file (get_file_name, attachments)`, async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const before = smtp.mails.length;
    const made = await call(
      w.admin,
      URL,
      send({
        report: 'trialBalance',
        emailTo: `${format}@example.test`,
        format,
        sendIfData: false,
        description: 'Every day',
        reportTitle: `[e2e] Attached ${format}`,
      }),
    );
    expect(made.status).toBe(200);
    const id = made.body.data.id as string;
    const now = await call(w.admin, `${URL}/${id}/sendNow`, send({}));
    expect(now.body.data.sent).toBe(true);
    await arrived(before + 1);
    const mail = smtp.mails[before]!;
    expect(mail.subject).toBe(`[e2e] Attached ${format}`);
    // The message carries the title, the description and the date, not the table (`get_html_table()` without data).
    expect(String(mail.html)).toContain('Every day');
    expect(String(mail.html)).not.toContain('<table');
    expect(mail.attachments).toHaveLength(1);
    const file = mail.attachments[0]!;
    // `get_file_name`: the report's name, spaces to hyphens, the format as the extension.
    expect(file.filename).toMatch(new RegExp(`^[^ /]+\\.${extension}$`, 'u'));
    expect(file.contentType).toBe(contentType);
    expect(file.content.byteLength).toBeGreaterThan(100);
    if (format === 'xlsx') expect(file.content.subarray(0, 2).toString()).toBe('PK');
    if (format === 'pdf') expect(file.content.subarray(0, 4).toString()).toBe('%PDF');
    if (format === 'csv') expect(file.content.toString('utf8')).toContain('﻿');
    await call(w.admin, `${URL}/${id}`, send(undefined, 'DELETE'));
  }, 180_000);
}

test('the html format carries the table and no file (auto_email_report.py:287-294)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const before = smtp.mails.length;
  const made = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'html@example.test',
      format: 'html',
      sendIfData: false,
      reportTitle: '[e2e] Attached html',
    }),
  );
  await call(w.admin, `${URL}/${made.body.data.id}/sendNow`, send({}));
  await arrived(before + 1);
  const mail = smtp.mails[before]!;
  expect(String(mail.html)).toContain('<table');
  expect(mail.attachments).toHaveLength(0);
  await call(w.admin, `${URL}/${made.body.data.id}`, send(undefined, 'DELETE'));
});

test('the queue holds a reference to the file, never its bytes, and a retry sends that same file', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const service = app.container.resolve(notificationServiceToken);
  const real = service.send.bind(service);
  const queued: any[] = [];
  vi.spyOn(service, 'send').mockImplementation(async (input: any) => {
    queued.push(input);
    return real(input);
  });
  const made = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'retry@example.test',
      format: 'xlsx',
      sendIfData: false,
      reportTitle: '[e2e] Attached retry',
    }),
  );
  const before = smtp.mails.length;
  // The mail server refuses the first submission for now (451): the Delivery is tried again.
  const offeredBefore = smtp.offered();
  smtp.refuseNext(1);
  await call(w.admin, `${URL}/${made.body.data.id}/sendNow`, send({}));
  await arrived(before + 1);
  expect(smtp.offered()).toBe(offeredBefore + 2);

  const message = queued[0].messages.mail;
  expect(message.attachments).toHaveLength(1);
  const [ref] = message.attachments;
  expect(Object.keys(ref).sort()).toEqual(['contentType', 'file', 'filename', 'size']);
  expect(ref.file.key.startsWith(AUTO_EMAIL_FILE_PREFIX)).toBe(true);
  // A few hundred bytes in the queue, the report on the drive.
  expect(JSON.stringify(message).length).toBeLessThan(3000);
  const disk = app.container.resolve(driveManagerToken).use();
  const stored = await disk.getBytes(ref.file.key);
  expect(stored.byteLength).toBe(ref.size);
  // The retried attempt sent the very file that was stored.
  const sent = smtp.mails[before]!.attachments[0]!;
  expect(sent.content.equals(Buffer.from(stored))).toBe(true);

  // The sweep keeps the file a week, then deletes it.
  const aWeekLater = new Date(Date.now() + (AUTO_EMAIL_FILE_KEEP_DAYS + 1) * 86_400_000);
  const fresh = app.container.resolve(autoEmailReportServiceToken);
  expect(await fresh.pruneFiles()).toBe(0);
  expect(await disk.exists(ref.file.key)).toBe(true);
  const later = new AutoEmailReportService({
    files: () => disk,
    now: () => aWeekLater,
  } as never);
  expect(await later.pruneFiles()).toBeGreaterThanOrEqual(1);
  expect(await disk.exists(ref.file.key)).toBe(false);
  await call(w.admin, `${URL}/${made.body.data.id}`, send(undefined, 'DELETE'));
});

test('the mail path refuses attachments that are malformed or larger than a mailbox takes', async ({
  app,
  testApp,
}) => {
  await world(app, testApp);
  const service = app.container.resolve(notificationServiceToken);
  const file = { key: 'auto-email-report/x/y' };
  const body = (attachments: unknown) =>
    service.send({
      idempotencyKey: `attach-test-${Math.random()}`,
      source: { type: 'test' },
      messages: {
        mail: { to: 'a@example.test', subject: 's', text: 't', attachments },
      },
    } as never);
  await expect(body([])).rejects.toThrow(/1 to 10 files/u);
  await expect(
    body(Array.from({ length: 11 }, () => ({ filename: 'a.csv', size: 1, file }))),
  ).rejects.toThrow(/1 to 10 files/u);
  await expect(body([{ filename: 'a.csv', size: 0, file }])).rejects.toThrow(/size/u);
  await expect(
    body([{ filename: '../a.csv', size: 1, file }]),
  ).rejects.toThrow(/filename/u);
  await expect(
    body([{ filename: 'a.csv', size: 1, file, content: 'AAAA' }]),
  ).rejects.toThrow(/Unsupported Email attachment field/u);
  await expect(
    body([{ filename: 'a.csv', size: 19 * 1024 * 1024, file }]),
  ).rejects.toThrow(/larger than/u);
});
