// @vitest-environment node
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  autoEmailReportServiceToken,
  dueToday,
  dynamicRange,
  filtersFor,
  reportHtml,
} from '../../server/accounting/auto-email-report.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  reasonOf,
  send,
  world,
} from './accounting-b13-world.js';

/**
 * F112: Auto Email Report (frappe/email/doctype/auto_email_report). The notification service is spied: nothing leaves the machine.
 */
describe('the dates of an Auto Email Report (auto_email_report.py prepare_dynamic_filters)', () => {
  it('goes back one period without "first day of period"', () => {
    expect(dynamicRange('daily', false, '2026-12-01')).toEqual({
      from: '2026-11-30',
      to: '2026-12-01',
    });
    expect(dynamicRange('weekly', false, '2026-12-01')).toEqual({
      from: '2026-11-24',
      to: '2026-12-01',
    });
    expect(dynamicRange('monthly', false, '2026-12-01')).toEqual({
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(dynamicRange('quarterly', false, '2026-12-01')).toEqual({
      from: '2026-09-01',
      to: '2026-12-01',
    });
    expect(dynamicRange('halfYearly', false, '2026-12-01')).toEqual({
      from: '2026-06-01',
      to: '2026-12-01',
    });
    expect(dynamicRange('yearly', false, '2026-12-01')).toEqual({
      from: '2025-12-01',
      to: '2026-12-01',
    });
  });
  it('starts at the first day of the period with it', () => {
    expect(dynamicRange('monthly', true, '2026-12-15').from).toBe('2026-12-01');
    expect(dynamicRange('quarterly', true, '2026-12-15').from).toBe(
      '2026-10-01',
    );
    expect(dynamicRange('halfYearly', true, '2026-12-15').from).toBe(
      '2026-07-01',
    );
    expect(dynamicRange('halfYearly', true, '2026-03-15').from).toBe(
      '2026-01-01',
    );
    expect(dynamicRange('yearly', true, '2026-12-15').from).toBe('2026-01-01');
    // Monday 2026-12-07 is a Monday; Wednesday 2026-12-09 goes back to it.
    expect(dynamicRange('weekly', true, '2026-12-09').from).toBe('2026-12-07');
  });
  it('sets the two named filters only with a period', () => {
    const row = {
      filters: { from: '2020-01-01', to: '2020-02-01', costCenters: ['x'] },
      fromDateField: 'from',
      toDateField: 'to',
      dynamicDatePeriod: 'monthly',
      useFirstDayOfPeriod: true,
    };
    expect(filtersFor(row, '2026-12-15')).toEqual({
      from: '2026-12-01',
      to: '2026-12-15',
      costCenters: ['x'],
    });
    expect(
      filtersFor({ ...row, dynamicDatePeriod: null }, '2026-12-15').from,
    ).toBe('2020-01-01');
  });
  it('is due by frequency', () => {
    // 2026-12-01 is a Tuesday; 2026-12-05 a Saturday.
    expect(
      dueToday({ frequency: 'daily', dayOfWeek: 'monday' }, '2026-12-05'),
    ).toBe(true);
    expect(
      dueToday({ frequency: 'weekdays', dayOfWeek: 'monday' }, '2026-12-05'),
    ).toBe(false);
    expect(
      dueToday({ frequency: 'weekdays', dayOfWeek: 'monday' }, '2026-12-01'),
    ).toBe(true);
    expect(
      dueToday({ frequency: 'weekly', dayOfWeek: 'tuesday' }, '2026-12-01'),
    ).toBe(true);
    expect(
      dueToday({ frequency: 'weekly', dayOfWeek: 'monday' }, '2026-12-01'),
    ).toBe(false);
    expect(
      dueToday({ frequency: 'monthly', dayOfWeek: 'monday' }, '2026-12-01'),
    ).toBe(true);
    expect(
      dueToday({ frequency: 'monthly', dayOfWeek: 'monday' }, '2026-12-02'),
    ).toBe(false);
  });
  it('writes the table of the report as HTML and escapes it', () => {
    const html = reportHtml({
      title: 'A <b>',
      description: null,
      when: '01/12/2026',
      source: {
        title: 'T',
        tree: false,
        columns: [{ key: 'a', label: 'Name', type: 'text' }],
        rows: async function* () {},
      },
      rows: [{ cells: { a: '<script>' } }],
    });
    expect(html).toContain('A &lt;b&gt;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
});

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

const URL = '/accounting/autoEmailReports';

test('an Auto Email Report is made, listed, sent now, changed and deleted', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = vi
    .spyOn(app.container.resolve(notificationServiceToken), 'send')
    .mockImplementation(async () => ({}) as never);
  expect((await anonymous(testApp, URL)).status).toBe(401);

  const bad = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'nope',
      filters: {},
      reportTitle: '[e2e] Trial balance',
    }),
  );
  expect(bad.status).toBe(400);
  expect(reasonOf(bad)).toBe('ACCOUNTING_AER_EMAIL_INVALID');

  const wrongDate = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'a@example.test',
      fromDateField: 'periodStartDate',
      toDateField: 'periodEndDate',
      dynamicDatePeriod: 'monthly',
      reportTitle: '[e2e] Trial balance',
    }),
  );
  expect(reasonOf(wrongDate)).toBe('ACCOUNTING_AER_DATE_FIELD');

  const made = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'a@example.test; b@example.test',
      fromDateField: 'from',
      toDateField: 'to',
      dynamicDatePeriod: 'monthly',
      useFirstDayOfPeriod: true,
      frequency: 'daily',
      format: 'html',
      sendIfData: false,
      description: 'Every day',
      reportTitle: '[e2e] Trial balance',
    }),
  );
  expect(made.status).toBe(200);
  const id = made.body.data.id as string;
  expect(made.body.data.name).toBe('[e2e] Trial balance');
  expect(made.body.data.emailTo).toBe('a@example.test\nb@example.test');
  // The same title makes the next name with a number (autoname).
  const second = await call(
    w.admin,
    URL,
    send({
      report: 'trialBalance',
      emailTo: 'a@example.test',
      reportTitle: '[e2e] Trial balance',
    }),
  );
  expect(second.body.data.name).toBe('[e2e] Trial balance-1');

  const listed = await call(w.admin, `${URL}?report=trialBalance`);
  expect(listed.body.data).toHaveLength(2);

  const now = await call(w.admin, `${URL}/${id}/sendNow`, send({}));
  expect(now.status).toBe(200);
  expect(now.body.data.sent).toBe(true);
  expect(now.body.data.queued).toEqual(['a@example.test', 'b@example.test']);
  expect(sent).toHaveBeenCalledTimes(2);
  const message = sent.mock.calls[0]![0] as any;
  expect(message.messages.mail.to).toBe('a@example.test');
  expect(message.messages.mail.subject).toBe('[e2e] Trial balance');
  expect(message.messages.mail.html).toContain('<table');

  const file = await w.admin.fetch(`${URL}/${id}/download`);
  expect(file.status).toBe(200);

  // The sweep sends a due report once a day, however many processes run it.
  sent.mockClear();
  const service = app.container.resolve(autoEmailReportServiceToken);
  const first = await service.sweep();
  expect(first.sent).toBe(2);
  expect(sent).toHaveBeenCalledTimes(3);
  expect((await service.sweep()).sent).toBe(0);

  const off = await call(
    w.admin,
    `${URL}/${id}`,
    send({ enabled: false }, 'PUT'),
  );
  expect(off.body.data.enabled).toBe(false);

  expect(
    (await call(w.admin, `${URL}/${id}`, send(undefined, 'DELETE'))).status,
  ).toBe(200);
  expect((await call(w.admin, `${URL}/${id}`)).status).toBe(404);
  await call(
    w.admin,
    `${URL}/${second.body.data.id}`,
    send(undefined, 'DELETE'),
  );
  sent.mockRestore();
});

test('a report with no rows is not sent when "send only if there is data" is on', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sent = vi
    .spyOn(app.container.resolve(notificationServiceToken), 'send')
    .mockImplementation(async () => ({}) as never);
  // A day long before the books: no invalid entries.
  const made = await call(
    w.admin,
    URL,
    send({
      report: 'invalidEntries',
      emailTo: 'a@example.test',
      filters: { from: '1990-01-01', to: '1990-01-02' },
      sendIfData: true,
      reportTitle: '[e2e] Ledger',
    }),
  );
  expect(made.status).toBe(200);
  const now = await call(
    w.admin,
    `${URL}/${made.body.data.id}/sendNow`,
    send({}),
  );
  expect(now.body.data).toEqual({ sent: false, reason: 'noData' });
  expect(sent).not.toHaveBeenCalled();
  await call(w.admin, `${URL}/${made.body.data.id}`, send(undefined, 'DELETE'));
  sent.mockRestore();
});
