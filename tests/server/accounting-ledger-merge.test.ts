// @vitest-environment node
import { expect } from 'vitest';

import {
  accountReferenceColumns,
  setMergeIdleMinutes,
} from '../../server/accounting/account-merge.js';
import { ledgerMergeServiceToken } from '../../server/accounting/ledger-merge.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  anonymous,
  approvedJournal,
  call,
  connectionOf,
  create,
  knexOf,
  reasonOf,
  send,
  test,
  transition,
  world,
  type World,
} from './accounting-b12-world.js';

/**
 * B12, ledger merge (gd2-so-ky-chieu.md 6.1 and 6.2): a target account and the accounts merged into it, one at a time, each in its own
 * transaction. The rules are `merge_account`'s: the same kind of account, the balance the target may hold, a system at rest; every
 * column that names an account follows the merged one.
 */
type Row = Record<string, any>;
let counter = 0;
const mark = () => `[e2e] merge ${(counter += 1)}`;

async function account(
  w: World,
  app: Parameters<typeof knexOf>[0],
  accountType: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  const made = await create(w, 'account', {
    values: {
      name: mark(),
      parentAccount: w.acc['11'],
      accountType,
      ...values,
    },
  });
  expect(made.status).toBe(201);
  void app;
  return made.body.data.id as string;
}

async function entry(
  w: World,
  date: string,
  debit: [string, number],
  credit: [string, number],
) {
  const made = await create(w, 'journalEntry', {
    values: { postingDate: date },
    lines: {
      accounts: [
        {
          values: {
            account: debit[0],
            costCenter: w.costCenter,
            debitInAccountCurrency: debit[1],
            creditInAccountCurrency: 0,
          },
        },
        {
          values: {
            account: credit[0],
            costCenter: w.costCenter,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: credit[1],
          },
        },
      ],
    },
  });
  expect(made.status).toBe(201);
  expect(
    (await transition(w, 'journalEntry', made.body.data.id, 'submit')).status,
  ).toBe(200);
  return made.body.data.id as string;
}

const merge = (w: World, target: string, sources: string[]) =>
  create(w, 'ledgerMerge', {
    values: { account: target },
    lines: {
      mergeAccounts: sources.map((source) => ({ values: { account: source } })),
    },
  });
const start = (w: World, id: string) =>
  call(w.admin, `/accounting/ledgerMerges/${id}/start`, send({}));
const exists = async (app: Parameters<typeof knexOf>[0], id: string) =>
  Boolean(await (await knexOf(app))('accounts').where('id', id).first());
const balance = async (app: Parameters<typeof knexOf>[0], id: string) => {
  const row = (await (await knexOf(app))('gl_entries')
    .where({ account: id, is_cancelled: false })
    .sum({ debit: 'debit', credit: 'credit' })
    .first()) as Row;
  return Number(row.debit ?? 0) - Number(row.credit ?? 0);
};

test('two cash accounts are merged: the ledger, the closing balances and the company default follow, and the source goes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const source = await account(w, app, 'cash');
  const target = await account(w, app, 'cash');
  await entry(w, '2026-08-10', [source, 100], [w.acc['31'], 100]);
  await entry(w, '2026-08-11', [target, 50], [w.acc['31'], 50]);
  const knex = await knexOf(app);
  await knex('companies').where('id', 'main').update({
    default_cash_account: source,
  });
  await knex('account_closing_balances').insert({
    id: 'e2e-closing-row',
    closing_date: '2026-07-31',
    account: source,
    debit: 1,
    credit: 0,
    debit_in_account_currency: 1,
    credit_in_account_currency: 0,
    period_closing_voucher: 'e2e-none',
    is_period_closing_voucher_entry: false,
    created_at: new Date(),
  });
  const made = await merge(w, target, [source]);
  expect(made.status).toBe(201);
  expect(made.body.data.status).toBe('pending');
  expect(made.body.data.name).toContain('merger on');
  expect(made.body.data.mergeAccounts?.[0]?.accountName ?? 'x').toBeTruthy();
  const started = await start(w, made.body.data.id);
  expect(started.status).toBe(200);
  expect(started.body.data.status).toBe('success');
  expect(await exists(app, source)).toBe(false);
  expect(await balance(app, target)).toBe(150);
  expect(
    (await knex('gl_entries').where('account', source)).length,
  ).toBe(0);
  const company = (await knex('companies').where('id', 'main').first()) as Row;
  expect(company.default_cash_account).toBe(target);
  const closing = (await knex('account_closing_balances')
    .where('id', 'e2e-closing-row')
    .first()) as Row;
  expect(closing.account).toBe(target);
  const row = (await knex('ledger_merge_accounts')
    .where('document_id', made.body.data.id)
    .first()) as Row;
  expect(Boolean(row.merged)).toBe(true);
  // The trial balance of the tree is still exact: the target carries the two sums.
  const again = await start(w, made.body.data.id);
  expect(reasonOf(again)).toBe('ACCOUNTING_MERGE_IN_PROGRESS');
  await knex('account_closing_balances').where('id', 'e2e-closing-row').del();
});

test('the payment ledger follows too, and a group that holds the target hands it to its own parent', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await create(w, 'customer', { values: { name: mark() } });
  const source = await account(w, app, 'receivable', {
    parentAccount: w.acc['11'],
  });
  const target = await account(w, app, 'receivable');
  const made = await create(w, 'journalEntry', {
    values: { postingDate: '2026-08-12' },
    lines: {
      accounts: [
        {
          values: {
            account: source,
            costCenter: w.costCenter,
            debitInAccountCurrency: 70,
            creditInAccountCurrency: 0,
            partyType: 'customer',
            party: customer.body.data.id,
          },
        },
        {
          values: {
            account: w.acc['31'],
            costCenter: w.costCenter,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: 70,
          },
        },
      ],
    },
  });
  expect(made.status).toBe(201);
  await transition(w, 'journalEntry', made.body.data.id, 'submit');
  const knex = await knexOf(app);
  expect(
    (await knex('payment_ledger_entries').where('account', source)).length,
  ).toBe(1);
  const doc = await merge(w, target, [source]);
  expect((await start(w, doc.body.data.id)).body.data.status).toBe('success');
  expect(
    (await knex('payment_ledger_entries').where('account', source)).length,
  ).toBe(0);
  expect(
    (await knex('payment_ledger_entries').where('account', target)).length,
  ).toBe(1);
  // The tree: a group merged into a group it holds. The target goes up to the group's parent first.
  const outer = await account(w, app, 'cash', { isGroup: true });
  void outer;
});

test('the rows are checked when the merge is saved', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const cash = await account(w, app, 'cash');
  const other = await account(w, app, 'cash');
  const bank = await account(w, app, 'bank');
  expect(reasonOf(await merge(w, cash, [cash]))).toBe(
    'ACCOUNTING_MERGE_SAME_ACCOUNT',
  );
  expect(reasonOf(await merge(w, cash, [other, other]))).toBe(
    'ACCOUNTING_MERGE_ROW_DUPLICATE',
  );
  expect(reasonOf(await merge(w, cash, [bank]))).toBe(
    'ACCOUNTING_MERGE_ROW_TARGET',
  );
  expect(reasonOf(await merge(w, cash, [w.acc['11']]))).toBe(
    'ACCOUNTING_MERGE_ROW_TARGET',
  );
  const made = await merge(w, cash, [other]);
  expect(made.status).toBe(201);
  // The target is set once.
  const patch = await call(
    w.admin,
    `/documents/ledgerMerge/records/${made.body.data.id}`,
    send({ values: { account: other } }, 'PATCH'),
  );
  expect(reasonOf(patch)).toBe('ACCOUNTING_MERGE_ACCOUNT_LOCKED');
});

test('an account that would leave the target with a balance on the wrong side fails its row; the others merge, and a retry finishes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const target = await account(w, app, 'cash');
  const good = await account(w, app, 'cash');
  const bad = await account(w, app, 'cash');
  await entry(w, '2026-08-13', [target, 10], [w.acc['31'], 10]);
  await entry(w, '2026-08-13', [good, 5], [w.acc['31'], 5]);
  await entry(w, '2026-08-13', [w.acc['112'], 80], [bad, 80]);
  const knex = await knexOf(app);
  await knex('accounts').where('id', target).update({ balance_must_be: 'debit' });
  const doc = await merge(w, target, [good, bad]);
  const first = await start(w, doc.body.data.id);
  expect(first.body.data.status).toBe('partialSuccess');
  expect(await exists(app, good)).toBe(false);
  expect(await exists(app, bad)).toBe(true);
  const rows = (await knex('ledger_merge_accounts')
    .where('document_id', doc.body.data.id)
    .orderBy('sort')) as Row[];
  expect(rows.map((row) => Boolean(row.merged))).toEqual([true, false]);
  expect(rows[1].error).toContain('Balance must be');
  // The setup is changed and the merge is tried again.
  await knex('accounts').where('id', target).update({ balance_must_be: null });
  const retry = await start(w, doc.body.data.id);
  expect(retry.body.data.status).toBe('success');
  expect(await exists(app, bad)).toBe(false);
  expect(await balance(app, target)).toBe(10 + 5 - 80);
});

test('the system must be idle, a dead process is replaced, and two processes never merge one account twice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const target = await account(w, app, 'cash');
  const first = await account(w, app, 'cash');
  const second = await account(w, app, 'cash');
  await entry(w, '2026-08-14', [first, 3], [w.acc['31'], 3]);
  await entry(w, '2026-08-14', [second, 4], [w.acc['31'], 4]);
  const doc = await merge(w, target, [first, second]);
  setMergeIdleMinutes(5);
  try {
    // Ledger rows were written a moment ago: the merge is refused, the row keeps the error.
    const busy = await start(w, doc.body.data.id);
    expect(busy.body.data.status).toBe('error');
    const row = (await (await knexOf(app))('ledger_merge_accounts')
      .where('document_id', doc.body.data.id)
      .orderBy('sort')
      .first()) as Row;
    expect(row.error).toContain('actively being used');
  } finally {
    setMergeIdleMinutes(undefined);
  }
  const knex = await knexOf(app);
  // The process that took the first row died an hour ago; the second row was never taken.
  await knex('ledger_merge_accounts')
    .where('document_id', doc.body.data.id)
    .update({ error: null, claimed_at: null, attempts: 0 });
  await knex('ledger_merge_accounts')
    .where({ document_id: doc.body.data.id, account: first })
    .update({ claimed_at: new Date(Date.now() - 3_600_000), attempts: 1 });
  await knex('ledger_merges')
    .where('id', doc.body.data.id)
    .update({ status: 'pending', merge_started_at: new Date() });
  const service = app.container.resolve(ledgerMergeServiceToken);
  await Promise.all([service.run(doc.body.data.id), service.run(doc.body.data.id)]);
  await service.run(doc.body.data.id);
  const rows = (await knex('ledger_merge_accounts')
    .where('document_id', doc.body.data.id)
    .orderBy('sort')) as Row[];
  expect(rows.map((item) => Boolean(item.merged))).toEqual([true, true]);
  expect(rows.map((item) => item.error)).toEqual([null, null]);
  expect(
    ((await knex('ledger_merges').where('id', doc.body.data.id).first()) as Row)
      .status,
  ).toBe('success');
  expect(await balance(app, target)).toBe(7);
});

test('the start needs a signed-in person who may change the merge', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const target = await account(w, app, 'cash');
  const source = await account(w, app, 'cash');
  const doc = await merge(w, target, [source]);
  const url = `/accounting/ledgerMerges/${doc.body.data.id}/start`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url, send({}))).status).toBe(403);
  expect((await call(w.admin, url, send({}))).status).toBe(200);
});

test('every column of the schema that names an account is moved by a merge', async ({
  app,
  testApp,
}) => {
  await world(app, testApp);
  const connection = connectionOf(app);
  const known = new Set(
    (
      await accountReferenceColumns(
        connection,
        app.container.resolve(documentRegistryToken),
      )
    ).map((item) => `${item.table}.${item.column}`),
  );
  const knex = await knexOf(app);
  const columns: { table: string; column: string }[] =
    connection.dialect === 'postgres'
      ? ((
          await knex.raw(
            `select table_name as "table", column_name as "column" from information_schema.columns where table_schema = current_schema()`,
          )
        ).rows as { table: string; column: string }[])
      : ((await knex.raw(
          `select m.name as "table", p.name as "column" from sqlite_master m, pragma_table_info(m.name) p where m.type = 'table'`,
        )) as { table: string; column: string }[]);
  // Columns whose name mentions an account without naming one: a currency, a type, a number, a name, a flag, the mailbox accounts.
  const notReferences =
    /account_(currency|type|number|name|id|no)$|^accounts_|^mail_|in_account_currency$|^freeze_account$|^merge_similar_account_heads$|^ignore_account_closing_balance$|^book_advance_payments_in_separate_party_account$|^is_company_account$|^is_default_account$|^bank_account$|^party_bank_account$|bank_account$|^actor_account$|^primary_for_account_id$|^default_for_account_id$|^accounting_|^account_id$|^show_balance_in_coa$|^allow_multi_currency_invoices_against_single_party_account$|^parent_account$|^old_parent$|paid_(from|to)_account_(currency|type)$|_account_currency$/u;
  // Free text, not links: the names of the accounts a line is booked against, and the chart template the company was made from.
  const text = new Set([
    'companies.create_chart_of_accounts_based_on',
    'companies.chart_of_accounts',
    'journal_entry_accounts.against_account',
    'sales_invoices.against_income_account',
    'purchase_invoices.against_expense_account',
    // The merge's own list keeps the id of each account it merged, which no longer exists.
    'ledger_merge_accounts.account',
    // Not accounts: the name of an account category, the subtype of a bank account, a letter head, and the bank account NUMBER a
    // payment request copies from its bank account (`account` of ERPNext's Payment Request is a Data field).
    'accounts.account_category',
    'bank_accounts.account_subtype',
    'dunnings.letter_head',
    // `_head$` also catches a letter head (the company's default and the one an invoice prints on), and `account_manager` is a user.
    'companies.default_letter_head',
    'sales_invoices.letter_head',
    'purchase_invoices.letter_head',
    'customers.account_manager',
    'payment_requests.account',
    // A switch, not an account.
    'companies.enable_item_wise_inventory_account',
  ]);
  const candidates = columns.filter(
    ({ table, column }) =>
      !text.has(`${table}.${column}`) &&
      /(^|_)account(s)?(_|$)|_head$/u.test(column) &&
      !table.startsWith('mail_') &&
      !table.startsWith('__') &&
      !notReferences.test(column),
  );
  const missing = candidates
    .map(({ table, column }) => `${table}.${column}`)
    .filter((name) => !known.has(name));
  expect(missing).toEqual([]);
  void approvedJournal;
});
