// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { companyToday } from '../../server/accounting/company-today.js';
import { periodClosingServiceToken } from '../../server/accounting/period-closing-type.js';
import { clearResultCache } from '../../server/accounting/reports/result-cache.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B10 (accounting-plan.md, docs/design/accounting-fields/gd2-so-ky-chieu.md): the accounting period, the period closing voucher
 * with its background job by day, the account closing balance, the trial balance that reads it, and the rest of the immutable
 * ledger. The tests run in order on one database: the voucher test is last and cancels what it closed, because a closed book
 * refuses every later entry of the year.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string; message?: string } };
}
type Line = [string, number, number];

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
const knexOf = (app: Application) => connectionOf(app).client<Knex>();
/** A date column as `YYYY-MM-DD`: a Date (PostgreSQL, local midnight) or text (SQLite). */
const ymd = (value: string | Date): string => {
  if (typeof value === 'string') return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
};
const reasonOf = (reply: Reply) => reply.body.error?.reason;
async function eventually<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = 20_000,
): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > until) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  year: string;
  costCenter: string;
}
let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    const year = await call(
      admin,
      '/documents/fiscalYear/records',
      send({
        values: {
          name: '2026',
          yearStartDate: '2026-01-01',
          yearEndDate: '2026-12-31',
        },
      }),
    );
    expect(year.status).toBe(201);
    const rows = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const company = await connectionOf(app)
      .query.selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          }),
        )
      ).status,
    ).toBe(201);
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
      acc,
      year: year.body.data.id,
      costCenter: String(company.costCenter),
    };
  })();
  return built;
}

const journal = (w: World, date: string, lines: Line[]) =>
  call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      // A line on a Depreciation account needs the voucher type Depreciation Entry (B20-2, the ERPNext rule).
      values: {
        postingDate: date,
        ...(lines.some(([account]) => account === '42')
          ? { voucherType: 'depreciationEntry' }
          : {}),
      },
      lines: {
        accounts: lines.map(([account, debit, credit]) => ({
          values: {
            account: w.acc[account],
            costCenter: w.costCenter,
            debitInAccountCurrency: debit,
            creditInAccountCurrency: credit,
          },
        })),
      },
    }),
  );
const transition = (
  w: World,
  type: string,
  id: string,
  name: string,
  body: unknown = {},
) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
async function approvedJournal(
  w: World,
  date: string,
  lines: Line[],
): Promise<string> {
  const made = await journal(w, date, lines);
  expect(made.status).toBe(201);
  expect(
    (await transition(w, 'journalEntry', made.body.data.id, 'submit')).status,
  ).toBe(200);
  return made.body.data.id;
}
const period = (
  w: World,
  name: string,
  startDate: string,
  endDate: string,
  extra: Record<string, unknown> = {},
) =>
  call(
    w.admin,
    '/documents/accountingPeriod/records',
    send({ values: { name, startDate, endDate, ...extra } }),
  );
const setCompany = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/company', send(body, 'PUT'));
const setSettings = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));

test('a period needs ordered, past, non-overlapping dates and starts with every type closed', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(
    reasonOf(await period(w, '[e2e] bad order', '2026-03-31', '2026-03-01')),
  ).toBe('ACCOUNTING_PERIOD_DATES');
  expect(
    reasonOf(await period(w, '[e2e] future', '2026-11-01', '2099-01-01')),
  ).toBe('ACCOUNTING_PERIOD_FUTURE');
  const first = await period(w, '[e2e] Q1', '2026-01-01', '2026-03-31');
  expect(first.status).toBe(201);
  const rows = (await (
    await knexOf(app)
  )('accounting_period_closed_documents').where(
    'document_id',
    first.body.data.id,
  )) as { closed: unknown; document_type: string }[];
  // `before_insert`: every type the period can close, closed.
  expect(rows.length).toBeGreaterThan(3);
  expect(rows.every((row) => row.closed === true || row.closed === 1)).toBe(
    true,
  );
  expect(rows.map((row) => row.document_type)).toContain('journalEntry');
  expect(rows.map((row) => row.document_type)).toContain(
    'periodClosingVoucher',
  );
  expect(
    reasonOf(await period(w, '[e2e] clash', '2026-03-15', '2026-04-15')),
  ).toBe('ACCOUNTING_PERIOD_OVERLAP');
  const bad = await call(
    w.admin,
    '/documents/accountingPeriod/records',
    send({
      values: {
        name: '[e2e] other type',
        startDate: '2026-05-01',
        endDate: '2026-05-31',
      },
      lines: {
        closedDocuments: [
          { values: { documentType: 'notAType', closed: true } },
        ],
      },
    }),
  );
  expect(reasonOf(bad)).toBe('ACCOUNTING_PERIOD_DOCUMENT_TYPE');
});

test('a closed period blocks saving a draft, approving and cancelling; switching the type off lets them through', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const lines: Line[] = [
    ['111', 1000, 0],
    ['31', 0, 1000],
  ];
  // Q1 of the previous test is closed for journal entries.
  expect(reasonOf(await journal(w, '2026-02-10', lines))).toBe(
    'ACCOUNTING_PERIOD_CLOSED_DOCUMENT',
  );
  const before = await approvedJournal(w, '2026-05-10', lines);
  const open = await journal(w, '2026-05-12', lines);
  expect(open.status).toBe(201);
  const may = await period(w, '[e2e] May', '2026-05-01', '2026-05-31');
  expect(may.status).toBe(201);
  // A draft made before the period closed cannot be approved after.
  const approve = await transition(
    w,
    'journalEntry',
    open.body.data.id,
    'submit',
  );
  expect(reasonOf(approve)).toBe('ACCOUNTING_PERIOD_CLOSED');
  // Nor can an approved one be cancelled: the entries it would reverse are dated in the closed period.
  expect(
    reasonOf(
      await transition(w, 'journalEntry', before, 'cancel', { reason: 'x' }),
    ),
  ).toBe('ACCOUNTING_PERIOD_CLOSED');
  // Saving the period is what opens or closes the books: with the type off the same calls pass.
  const changed = await (
    await knexOf(app)
  )('accounting_period_closed_documents')
    .where({ document_id: may.body.data.id, document_type: 'journalEntry' })
    .update({ closed: false });
  expect(changed).toBe(1);
  expect(
    (await transition(w, 'journalEntry', open.body.data.id, 'submit')).status,
  ).toBe(200);
  expect(
    (await transition(w, 'journalEntry', before, 'cancel', { reason: 'x' }))
      .status,
  ).toBe(200);
});

test('a period of an exempted role the person does not hold still refuses; a disabled period closes nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const lines: Line[] = [
    ['111', 500, 0],
    ['31', 0, 500],
  ];
  const june = await period(w, '[e2e] June', '2026-06-01', '2026-06-30', {
    exemptedRole: 'noOneHoldsThis',
  });
  expect(june.status).toBe(201);
  expect(reasonOf(await journal(w, '2026-06-10', lines))).toBe(
    'ACCOUNTING_PERIOD_CLOSED_DOCUMENT',
  );
  const knex = await knexOf(app);
  await knex('accounting_periods')
    .where('id', june.body.data.id)
    .update({ active: false });
  expect((await journal(w, '2026-06-10', lines)).status).toBe(201);
  // A disabled period still counts for the overlap (`validate_overlap`).
  expect(
    reasonOf(await period(w, '[e2e] June again', '2026-06-15', '2026-06-20')),
  ).toBe('ACCOUNTING_PERIOD_OVERLAP');
});

test('the immutable ledger reverses on the cancel date, which the periods guard, can hide reversal lines and never deletes a cancelled entry', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await knexOf(app);
  expect((await setSettings(w, { enableImmutableLedger: true })).status).toBe(
    200,
  );
  const id = await approvedJournal(w, '2026-07-10', [
    ['111', 2000, 0],
    ['31', 0, 2000],
  ]);
  const second = await approvedJournal(w, '2026-07-11', [
    ['111', 300, 0],
    ['31', 0, 300],
  ]);
  const today = companyToday();
  // The freezing date is checked on the cancel date (`when = today`): the entries are July, the books are frozen to July 31,
  // and the reversal is written today, so it passes. With the ledger mutable the same cancel is refused.
  expect(
    (await setCompany(w, { accountsFrozenTillDate: '2026-07-31' })).status,
  ).toBe(200);
  expect(
    (await transition(w, 'journalEntry', id, 'cancel', { reason: 'x' })).status,
  ).toBe(200);
  const lines = (await knex('gl_entries')
    .where('voucher_no', id)
    .orderBy('created_at')
    .orderBy('sort')) as { posting_date: string | Date }[];
  expect(lines).toHaveLength(4);
  const dates = lines.map((line) => ymd(line.posting_date));
  expect(dates.slice(0, 2)).toEqual(['2026-07-10', '2026-07-10']);
  expect(dates.slice(2)).toEqual([today, today]);
  // The ledger report: the reversal lines are in the data but hidden unless asked for.
  clearResultCache();
  const query = (extra = '') =>
    `/accounting/reports/generalLedger?from=2026-01-01&to=${today}&voucher=${id}&showCancelled=true${extra}`;
  const shown = await call(w.admin, query());
  expect(shown.status).toBe(200);
  const hidden = await call(w.admin, query('&showReversals=false'));
  expect(hidden.status).toBe(200);
  expect(shown.body.data.rows.length).toBeGreaterThan(
    hidden.body.data.rows.length,
  );
  // A cancelled document is never deleted.
  const removed = await call(
    w.admin,
    `/documents/journalEntry/records/${id}`,
    send(undefined, 'DELETE'),
  );
  expect(removed.status).toBeGreaterThanOrEqual(400);
  expect(
    Number(
      (await knex('journal_entries').where('id', id).count({ n: '*' }).first())!
        .n,
    ),
  ).toBe(1);
  // With the ledger mutable the same cancel is refused, the freezing date being checked on the date of the entries.
  expect((await setSettings(w, { enableImmutableLedger: false })).status).toBe(
    200,
  );
  expect(
    reasonOf(
      await transition(w, 'journalEntry', second, 'cancel', { reason: 'x' }),
    ),
  ).toBe('ACCOUNTING_FROZEN_CANCEL');
  expect((await setCompany(w, { accountsFrozenTillDate: null })).status).toBe(
    200,
  );
});

test('the period and closing routes answer an accountant, refuse a stranger and a signed-out caller', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const urls = [
    '/accounting/periods/closableTypes',
    `/accounting/periodClosing/defaults?fiscalYear=${w.year}`,
    '/accounting/periodClosing/none/progress',
  ];
  for (const url of urls) expect((await request(url)).status).toBe(401);
  for (const url of urls)
    expect((await call(w.stranger, url)).status).toBe(403);
  const types = await call(w.admin, urls[0]!);
  expect(types.status).toBe(200);
  expect(types.body.data).toContain('journalEntry');
  const defaults = await call(w.admin, urls[1]!);
  expect(defaults.body.data).toEqual({
    periodStartDate: '2026-01-01',
    periodEndDate: '2026-12-31',
  });
  expect((await call(w.admin, urls[2]!)).status).toBe(404);
  expect(
    (await call(w.admin, '/accounting/periodClosing/none/resume', send({})))
      .status,
  ).toBe(200);
  expect(
    (await call(w.stranger, '/accounting/periodClosing/none/resume', send({})))
      .status,
  ).toBe(403);
});

const closing = (w: World, values: Record<string, unknown>) =>
  call(
    w.admin,
    '/documents/periodClosingVoucher/records',
    send({
      values: {
        fiscalYear: w.year,
        closingAccountHead: w.acc['21'],
        remarks: '[e2e] close',
        periodStartDate: '2026-01-01',
        periodEndDate: '2026-06-30',
        ...values,
      },
    }),
  );
interface GlRow {
  account: string;
  debit: unknown;
  credit: unknown;
  posting_date: Date;
}
const entriesOf = async (app: Application, id: string) =>
  (await (
    await knexOf(app)
  )('gl_entries')
    .where('voucher_no', id)
    .orderBy('account')) as GlRow[];
const net = (rows: GlRow[], account: string) =>
  rows
    .filter((row) => row.account === account)
    .reduce((total, row) => total + Number(row.debit) - Number(row.credit), 0);
const trial = (w: World, query: string) =>
  call(
    w.admin,
    `/accounting/reports/trialBalance?fiscalYear=${w.year}&from=2026-07-01&to=2026-12-31${query}`,
  );
const openingOf = (reply: Reply, account: string) => {
  const row = (
    reply.body.data.rows as {
      account: string;
      openingDebit: number;
      openingCredit: number;
    }[]
  ).find((item) => item.account === account);
  return row ? row.openingDebit - row.openingCredit : 0;
};

test('a closing voucher closes profit and loss by day, writes the closing balances, the trial balance reads them, a dead process is taken over, and it cancels', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await knexOf(app);
  // The periods of the tests before would close the dates of the entries below.
  await knex('accounting_period_closed_documents').delete();
  await knex('accounting_periods').delete();
  // ... and their entries would add to the figures of the example.
  await knex('gl_entries').delete();
  // The example of the spec (1.3): sales 1,000,000 credit, cost 600,000 and management 150,000 debit.
  await approvedJournal(w, '2026-02-10', [
    ['111', 1_000_000, 0],
    ['31', 0, 1_000_000],
  ]);
  await approvedJournal(w, '2026-03-05', [
    ['41', 600_000, 0],
    ['111', 0, 600_000],
  ]);
  await approvedJournal(w, '2026-05-20', [
    ['42', 150_000, 0],
    ['111', 0, 150_000],
  ]);
  // The period of the voucher starts where the books do.
  expect(reasonOf(await closing(w, { periodStartDate: '2026-02-01' }))).toBe(
    'ACCOUNTING_PCV_START_DATE',
  );
  const made = await closing(w, {});
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect(
    (await transition(w, 'periodClosingVoucher', id, 'submit')).status,
  ).toBe(200);
  // The job runs after the approval has committed.
  const done = await eventually(
    async () =>
      (await knex('period_closing_vouchers').where('id', id).first()) as Record<
        string,
        unknown
      >,
    (row) => row.gle_processing_status === 'completed',
  );
  expect(done.gle_processing_status).toBe('completed');
  const proc = (await knex('process_period_closing_vouchers')
    .where('parent_pcv', id)
    .first()) as Record<string, unknown>;
  expect(proc.status).toBe('completed');
  const days = (await knex('process_period_closing_voucher_details').where(
    'document_id',
    proc.id as string,
  )) as { parent_field: string; status: string }[];
  // A progress row for each of the 181 days and each report type of the period; a first voucher also does its opening days.
  // for each of the two report types
  expect(days.filter((day) => day.parent_field === 'normal').length).toBe(362);
  expect(days.every((day) => day.status === 'completed')).toBe(true);
  // The entries: each profit and loss account reversed, the difference on the closing account, all on the end date.
  const entries = await entriesOf(app, id);
  expect(entries).toHaveLength(4);
  // The voucher's "Bút toán" tab reads them through the ledger route (the voucher has no posting step list or `posting_status`).
  const shownEntries = await call(
    w.admin,
    `/accounting/ledger/entries/periodClosingVoucher/${id}`,
  );
  expect(shownEntries.status).toBe(200);
  expect(shownEntries.body.data.lines).toHaveLength(4);
  expect(shownEntries.body.data.postingStatus).toBeNull();
  expect(
    (await call(w.stranger, `/accounting/ledger/entries/periodClosingVoucher/${id}`))
      .status,
  ).toBe(403);
  expect(net(entries, w.acc['31']!)).toBe(1_000_000);
  expect(net(entries, w.acc['41']!)).toBe(-600_000);
  expect(net(entries, w.acc['42']!)).toBe(-150_000);
  expect(net(entries, w.acc['21']!)).toBe(-250_000);
  expect(new Set(entries.map((entry) => ymd(entry.posting_date)))).toEqual(
    new Set(['2026-06-30']),
  );
  // The closing balances: the cash account's balance, and the closing account's own entry.
  const balances = (await knex('account_closing_balances').where(
    'period_closing_voucher',
    id,
  )) as {
    account: string;
    debit: unknown;
    credit: unknown;
    is_period_closing_voucher_entry: unknown;
  }[];
  const cash = balances.filter((row) => row.account === w.acc['111']);
  expect(
    cash.reduce(
      (total, row) => total + Number(row.debit) - Number(row.credit),
      0,
    ),
  ).toBe(250_000);
  const entry = balances.filter(
    (row) =>
      row.account === w.acc['21'] &&
      Boolean(row.is_period_closing_voucher_entry),
  );
  expect(entry.reduce((total, row) => total + Number(row.credit), 0)).toBe(
    250_000,
  );
  // The books are closed to the end of the period, and open after it.
  // A draft may be saved (the check is on posting, `validate_against_pcv`), but not approved.
  const late = await journal(w, '2026-06-30', [
    ['111', 1, 0],
    ['31', 0, 1],
  ]);
  expect(late.status).toBe(201);
  expect(
    reasonOf(await transition(w, 'journalEntry', late.body.data.id, 'submit')),
  ).toBe('ACCOUNTING_PERIOD_CLOSING_BOOKS');
  expect(
    (
      await journal(w, '2026-07-01', [
        ['111', 1, 0],
        ['31', 0, 1],
      ])
    ).status,
  ).toBe(201);

  // The trial balance opens from the closing balances.
  clearResultCache();
  const viaBalances = await trial(w, '');
  expect(viaBalances.status).toBe(200);
  expect(openingOf(viaBalances, w.acc['111']!)).toBe(250_000);
  expect(openingOf(viaBalances, w.acc['21']!)).toBe(-250_000);
  // Proof that it is the closing balances that are read: change a row, and only the closing-balance read follows.
  await knex('account_closing_balances')
    .where({ period_closing_voucher: id, account: w.acc['111'] })
    .update({ debit: 999_999, credit: 0 });
  clearResultCache();
  expect(openingOf(await trial(w, ''), w.acc['111']!)).toBe(999_999);
  expect(
    (await setSettings(w, { ignoreAccountClosingBalance: true })).status,
  ).toBe(200);
  clearResultCache();
  expect(openingOf(await trial(w, ''), w.acc['111']!)).toBe(250_000);
  expect(
    (await setSettings(w, { ignoreAccountClosingBalance: false })).status,
  ).toBe(200);
  // "Without closing entries": the opening leaves out what the voucher wrote.
  await knex('account_closing_balances')
    .where({ period_closing_voucher: id, account: w.acc['111'] })
    .update({ debit: 250_000, credit: 0 });
  clearResultCache();
  const without = await trial(w, '&withPeriodClosingEntryForOpening=false');
  expect(openingOf(without, w.acc['21']!)).toBe(0);

  // A day claimed by a process that died is taken again once the timeout has passed, and the voucher finishes.
  await knex('gl_entries').where('voucher_no', id).delete();
  await knex('account_closing_balances')
    .where('period_closing_voucher', id)
    .delete();
  const lastDay = (await knex('process_period_closing_voucher_details')
    .where('document_id', proc.id as string)
    .orderBy('sort', 'desc')
    .first()) as { id: string };
  await knex('process_period_closing_voucher_details')
    .where('id', lastDay.id)
    .update({
      status: 'running',
      claimed_at: new Date(Date.now() - 2 * 3600 * 1000),
    });
  await knex('process_period_closing_vouchers')
    .where('id', proc.id as string)
    .update({ status: 'running' });
  await knex('period_closing_vouchers')
    .where('id', id)
    .update({ gle_processing_status: 'inProgress' });
  const closer = app.container.resolve(periodClosingServiceToken);
  expect(await closer.run(id)).toBe(true);
  expect(await entriesOf(app, id)).toHaveLength(4);
  // Two processes at once write the entries once.
  await knex('gl_entries').where('voucher_no', id).delete();
  await knex('account_closing_balances')
    .where('period_closing_voucher', id)
    .delete();
  await knex('process_period_closing_voucher_details')
    .where('document_id', proc.id as string)
    .update({ status: 'queued', claimed_at: null, attempts: 0 });
  await knex('process_period_closing_vouchers')
    .where('id', proc.id as string)
    .update({ status: 'running' });
  await knex('period_closing_vouchers')
    .where('id', id)
    .update({ gle_processing_status: 'inProgress' });
  await Promise.all([closer.run(id), closer.run(id)]);
  expect(await entriesOf(app, id)).toHaveLength(4);
  const progress = await call(
    w.admin,
    `/accounting/periodClosing/${id}/progress`,
  );
  expect(progress.status).toBe(200);
  expect(progress.body.data.done).toBe(progress.body.data.total);

  // Cancelled as in ERPNext: the entries are reversed on the end date, the closing balances go, the books open again.
  expect(
    (await transition(w, 'periodClosingVoucher', id, 'cancel', { reason: 'x' }))
      .status,
  ).toBe(200);
  await eventually(
    async () =>
      (await knex('account_closing_balances')
        .where('period_closing_voucher', id)
        .count({ n: '*' })
        .first()) as { n: unknown },
    (row) => Number(row.n) === 0,
  );
  const after = await entriesOf(app, id);
  expect(after).toHaveLength(8);
  expect(
    after.reduce(
      (total, row) => total + Number(row.debit) - Number(row.credit),
      0,
    ),
  ).toBe(0);
  expect(
    (await transition(w, 'journalEntry', late.body.data.id, 'submit')).status,
  ).toBe(200);
});
