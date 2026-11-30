// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentServiceToken } from '../../server/documents/service.js';
import { YEAR, connectionOf, test, world } from './accounting-b13-world.js';

/**
 * Khung chứng từ 2: a document made, approved or cancelled inside the open transaction of another document commits or rolls back
 * with it (ERPNext does the same: the child document is made in the parent's database transaction).
 */
async function caller(app: Parameters<typeof connectionOf>[0]) {
  const owner = String(
    (
      await connectionOf(app)
        .query.selectFrom('user')
        .select(['id'])
        .orderBy('createdAt')
        .executeTakeFirstOrThrow<{ id: string }>()
    ).id,
  );
  return {
    authz: app.container
      .resolve(authorizationToken)
      .for({ principal: { type: 'user' as const, id: owner } }),
    userId: owner,
  };
}

const count = async (app: Parameters<typeof connectionOf>[0], name: string) =>
  (
    await connectionOf(app)
      .query.selectFrom('uoms')
      .select(['id'])
      .where('name', '=', name)
      .execute()
  ).length;

test('a document made inside another transaction does not wait for a second connection', async ({
  app,
  testApp,
}) => {
  await world(app, testApp);
  const documents = app.container.resolve(documentServiceToken);
  const who = await caller(app);
  const name = `nested-${Date.now()}`;
  const made = await connectionOf(app).transaction(async (tx) => {
    return documents.join(tx, () =>
      documents.create(who, 'uom', { values: { name } }),
    );
  });
  expect(made.id).toBeTruthy();
  expect(await count(app, name)).toBe(1);
}, 120_000);

const journal = (w: Awaited<ReturnType<typeof world>>, costCenter: string, remark: string) => ({
  values: {
    voucherType: 'journalEntry',
    postingDate: `${YEAR}-03-01`,
    multiCurrency: false,
    customRemark: true,
    remark,
  },
  lines: {
    accounts: [
      { values: { account: w.acc['111'], debit: 1000, debitInAccountCurrency: 1000, exchangeRate: 1 } },
      { values: { account: w.income, credit: 1000, creditInAccountCurrency: 1000, exchangeRate: 1, costCenter } },
    ],
  },
});
const journalsWith = async (app: Parameters<typeof connectionOf>[0], remark: string) =>
  connectionOf(app)
    .query.selectFrom('journalEntries')
    .select(['id', 'status'])
    .where('remark', '=', remark)
    .execute<{ id: string; status: string }>();
const centreOf = async (app: Parameters<typeof connectionOf>[0]): Promise<string> =>
  String(
    (
      await connectionOf(app)
        .query.selectFrom('companies')
        .select(['costCenter'])
        .executeTakeFirstOrThrow<{ costCenter: string }>()
    ).costCenter,
  );
const entries = async (app: Parameters<typeof connectionOf>[0], id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .select(['id', 'isCancelled'])
    .where('voucherNo', '=', id)
    .execute<{ id: string; isCancelled: boolean }>();

test('a child made and approved inside the parent goes back with it when the parent fails, and stays when it commits', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const documents = app.container.resolve(documentServiceToken);
  const who = await caller(app);
  const remark = `nested-journal-${Date.now()}`;
  const makeAndApprove = (tx: Parameters<typeof documents.join>[0]) =>
    documents.join(tx, async () => {
      const made = await documents.create(who, 'journalEntry', journal(w, await centreOf(app), remark));
      await documents.transition(who, 'journalEntry', String(made.id), 'submit');
      return String(made.id);
    });
  // The parent fails after its child was approved: nothing of the child is left, not the document, not its ledger lines.
  await expect(
    connectionOf(app).transaction(async (tx) => {
      await makeAndApprove(tx);
      throw new Error('the parent fails');
    }),
  ).rejects.toThrow('the parent fails');
  expect(await journalsWith(app, remark)).toHaveLength(0);

  // The parent commits: the child is approved with its ledger lines.
  const id = await connectionOf(app).transaction(makeAndApprove);
  expect((await journalsWith(app, remark)).map((row) => row.status)).toEqual(['approved']);
  expect((await entries(app, id)).length).toBeGreaterThan(0);

  // Cancelling the child inside another transaction reverses its lines with that transaction.
  await expect(
    connectionOf(app).transaction(async (tx) => {
      await documents.join(tx, () => documents.transition(who, 'journalEntry', id, 'cancel', { reason: 'test' }));
      throw new Error('the parent fails again');
    }),
  ).rejects.toThrow('the parent fails again');
  expect((await journalsWith(app, remark)).map((row) => row.status)).toEqual(['approved']);
  await connectionOf(app).transaction((tx) =>
    documents.join(tx, () => documents.transition(who, 'journalEntry', id, 'cancel', { reason: 'test' })),
  );
  expect((await journalsWith(app, remark)).map((row) => row.status)).toEqual(['cancelled']);
  expect((await entries(app, id)).every((row) => row.isCancelled)).toBe(true);
}, 120_000);

test('a child that is refused inside the parent leaves the parent able to go on', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const documents = app.container.resolve(documentServiceToken);
  const who = await caller(app);
  const name = `nested-kept-${Date.now()}`;
  const kept = await connectionOf(app).transaction(async (tx) => {
    const first = await documents.join(tx, () => documents.create(who, 'uom', { values: { name } }));
    // An unbalanced entry is refused at its approval: the savepoint of the child goes back and the parent's own work stays.
    await documents
      .join(tx, async () => {
        const bad = journal(w, await centreOf(app), 'nested-refused');
        bad.lines.accounts[1]!.values.credit = 1;
        bad.lines.accounts[1]!.values.creditInAccountCurrency = 1;
        const made = await documents.create(who, 'journalEntry', bad);
        await documents.transition(who, 'journalEntry', String(made.id), 'submit');
      })
      .catch(() => undefined);
    return first.id;
  });
  expect(kept).toBeTruthy();
  expect(await count(app, name)).toBe(1);
}, 120_000);
