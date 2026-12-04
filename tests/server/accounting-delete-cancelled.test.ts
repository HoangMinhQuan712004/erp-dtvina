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

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Deleting a cancelled document (Frappe `delete_doc` and `AccountsController.on_trash`, `.agents/rules/accounting.md`, "Xoá chứng từ đã
 * huỷ"): with `deleteLinkedLedgerEntries` off the cancelled ledger rows stay and the document goes; on, they go with it; an immutable
 * ledger, an approved document, a document another living document names, and a person without the delete action all refuse.
 * The tests run in order on one database.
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
const reasonOf = (reply: Reply) => reply.body.error?.reason;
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
      values: { postingDate: date },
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
const transition = (w: World, id: string, name: string, body: unknown = {}) =>
  call(
    w.admin,
    `/documents/journalEntry/records/${id}/transitions/${name}`,
    send(body),
  );
const setSettings = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));
const remove = (session: Pick<Session, 'fetch'>, id: string) =>
  call(
    session,
    `/documents/journalEntry/records/${id}`,
    send(undefined, 'DELETE'),
  );

/** An approved, then cancelled journal entry of 1000 on the day. */
async function cancelledJournal(w: World, date: string): Promise<string> {
  const made = await journal(w, date, [
    ['111', 1000, 0],
    ['31', 0, 1000],
  ]);
  expect(made.status).toBe(201);
  const id: string = made.body.data.id;
  expect((await transition(w, id, 'submit')).status).toBe(200);
  expect((await transition(w, id, 'cancel', { reason: 'x' })).status).toBe(200);
  return id;
}
const rowsOf = async (app: Application, table: string, id: string) =>
  Number(
    (
      await (await knexOf(app))(table)
        .where(table === 'journal_entries' ? 'id' : 'voucher_no', id)
        .count({ n: '*' })
        .first()
    )!.n,
  );
async function ledgerDifference(app: Application): Promise<number> {
  const row = (await (await knexOf(app))('gl_entries')
    .sum({ debit: 'debit', credit: 'credit' })
    .first()) as { debit: unknown; credit: unknown };
  return Math.abs(Number(row.debit ?? 0) - Number(row.credit ?? 0));
}

test('deleting a cancelled document keeps its cancelled ledger rows while deleteLinkedLedgerEntries is off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect((await setSettings(w, { deleteLinkedLedgerEntries: false })).status).toBe(200);
  const id = await cancelledJournal(w, '2026-03-10');
  expect(await rowsOf(app, 'gl_entries', id)).toBe(4);
  // The page offers Xoá on a cancelled document (`permissions.delete` of the bundle the record page reads).
  const page = await call(w.admin, `/documents/journalEntry/records/${id}/page`);
  expect(page.body.data.permissions.delete).toBe(true);
  const removed = await remove(w.admin, id);
  expect(removed.status).toBeLessThan(300);
  expect(await rowsOf(app, 'journal_entries', id)).toBe(0);
  // ERPNext: with the setting off the cancelled entries stay.
  expect(await rowsOf(app, 'gl_entries', id)).toBe(4);
  expect(await ledgerDifference(app)).toBe(0);
});

test('deleting a cancelled document deletes its ledger rows when deleteLinkedLedgerEntries is on, and the ledger still balances', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const live = await journal(w, '2026-03-12', [
    ['111', 500, 0],
    ['31', 0, 500],
  ]);
  expect((await transition(w, live.body.data.id, 'submit')).status).toBe(200);
  expect((await setSettings(w, { deleteLinkedLedgerEntries: true })).status).toBe(200);
  const id = await cancelledJournal(w, '2026-03-11');
  expect((await remove(w.admin, id)).status).toBeLessThan(300);
  expect(await rowsOf(app, 'journal_entries', id)).toBe(0);
  expect(await rowsOf(app, 'gl_entries', id)).toBe(0);
  expect(await rowsOf(app, 'payment_ledger_entries', id)).toBe(0);
  // The other voucher's entries are untouched and the books balance.
  expect(await rowsOf(app, 'gl_entries', live.body.data.id)).toBe(2);
  expect(await ledgerDifference(app)).toBe(0);
});

test('an approved document is not deleted, and the immutable ledger refuses a cancelled one', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const approved = await journal(w, '2026-03-13', [
    ['111', 100, 0],
    ['31', 0, 100],
  ]);
  const approvedId: string = approved.body.data.id;
  expect((await transition(w, approvedId, 'submit')).status).toBe(200);
  const approvedPage = await call(
    w.admin,
    `/documents/journalEntry/records/${approvedId}/page`,
  );
  expect(approvedPage.body.data.permissions.delete).toBe(false);
  const refused = await remove(w.admin, approvedId);
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(reasonOf(refused)).toBe('NOT_EDITABLE');
  expect(await rowsOf(app, 'journal_entries', approvedId)).toBe(1);
  const id = await cancelledJournal(w, '2026-03-14');
  expect((await setSettings(w, { enableImmutableLedger: true })).status).toBe(200);
  const immutable = await remove(w.admin, id);
  expect(immutable.status).toBeGreaterThanOrEqual(400);
  expect(reasonOf(immutable)).toBe('ACCOUNTING_IMMUTABLE_DELETE');
  expect(await rowsOf(app, 'journal_entries', id)).toBe(1);
  expect((await setSettings(w, { enableImmutableLedger: false })).status).toBe(200);
  expect((await remove(w.admin, id)).status).toBeLessThan(300);
  expect(await ledgerDifference(app)).toBe(0);
});

test('a cancelled document that a living document names stays, and one that only cancelled documents name goes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await knexOf(app);
  const id = await cancelledJournal(w, '2026-03-15');
  const other = await journal(w, '2026-03-16', [
    ['111', 10, 0],
    ['31', 0, 10],
  ]);
  const otherId: string = other.body.data.id;
  // The draft's line names the cancelled voucher (a draft is not cancelled: Frappe's link check refuses).
  await knex('journal_entry_accounts')
    .where('document_id', otherId)
    .whereNotNull('id')
    .limit(1)
    .update({ reference_type: 'journalEntry', reference_name: id });
  const refused = await remove(w.admin, id);
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_VOUCHER_LINKED');
  expect(await rowsOf(app, 'journal_entries', id)).toBe(1);
  // Cancelled documents that name it do not count.
  await knex('journal_entries').where('id', otherId).update({ status: 'cancelled' });
  expect((await remove(w.admin, id)).status).toBeLessThan(300);
  expect(await rowsOf(app, 'journal_entries', id)).toBe(0);
});

test('a person without the delete action is refused and nothing is deleted', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await cancelledJournal(w, '2026-03-17');
  const refused = await remove(w.stranger, id);
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(['ACTION_DENIED', 'DOC_NOT_FOUND']).toContain(reasonOf(refused));
  expect(await rowsOf(app, 'journal_entries', id)).toBe(1);
  expect((await remove(w.admin, id)).status).toBeLessThan(300);
});
