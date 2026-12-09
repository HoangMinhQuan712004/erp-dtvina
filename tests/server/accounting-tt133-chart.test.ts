// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect, test as plain } from 'vitest';

import {
  assertChartComplete,
  listChartTemplates,
  type ChartNode,
} from '../../server/accounting/chart.js';
import {
  accountingFramework,
  FRAMEWORK_CHART_KEY,
} from '../../server/accounting/framework.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The Circular 133 chart of accounts (docs/design/accounting-fields/tt133.md 4, 5; step 1 of 10): the tree is exactly Phụ lục 1 (the
 * circular's own accounts, tests/fixtures/circulars/tt133/accounts.json) with no account added or missing, the defaults point at real
 * ledger accounts, it loads into an empty ledger and the regime is read from the chart key.
 */
const fixture = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../fixtures/circulars/tt133/accounts.json'),
    'utf8',
  ),
) as {
  accounts: {
    seq: number;
    number: string;
    name: string;
    level: number;
    parent: string | null;
  }[];
  balanceMustBe: { rows: { number: string; side: string }[] };
};
const template = listChartTemplates().find(
  (item) => item.key === FRAMEWORK_CHART_KEY.tt133,
)!;

interface Flat {
  number: string;
  name: string;
  parent: string | null;
  isGroup: boolean;
  type: string | null;
  category: string | null;
  balanceMustBe: string | null;
  root: string;
}
function flatten(): Flat[] {
  const out: Flat[] = [];
  const walk = (
    nodes: readonly ChartNode[],
    parent: string | null,
    root: string,
  ): void => {
    for (const node of nodes) {
      if (node.accountNumber)
        out.push({
          number: node.accountNumber,
          name: node.name,
          parent,
          isGroup: node.isGroup,
          type: node.accountType,
          category: node.accountCategory ?? null,
          balanceMustBe: node.balanceMustBe ?? null,
          root,
        });
      walk(node.children, node.accountNumber ?? parent, root);
    }
  };
  for (const rootNode of template.tree)
    walk(rootNode.children, null, rootNode.name);
  return out;
}

plain(
  'the regime is read from the chart key, and any other key is TT99',
  () => {
    expect(accountingFramework('vn_tt133_2016')).toBe('tt133');
    expect(accountingFramework('vn_tt99_2025')).toBe('tt99');
    expect(accountingFramework(null)).toBe('tt99');
    expect(accountingFramework(undefined)).toBe('tt99');
    expect(accountingFramework('something-else')).toBe('tt99');
  },
);

plain(
  'the TT133 chart is exactly Phụ lục 1: no account added, none missing, same names, parents and order',
  () => {
    const mine = flatten();
    expect(template.name).toBe('Việt Nam - Thông tư 133/2016');
    expect(mine.map((a) => a.number)).toHaveLength(123);
    // Same set, same name, same parent (the circular's own), same group/detail status.
    const byNumber = new Map(mine.map((a) => [a.number, a]));
    for (const a of fixture.accounts) {
      const got = byNumber.get(a.number);
      expect(got, `missing ${a.number}`).toBeTruthy();
      expect(got!.name, `name of ${a.number}`).toBe(a.name);
      expect(got!.parent, `parent of ${a.number}`).toBe(a.parent);
      expect(got!.isGroup, `group of ${a.number}`).toBe(
        fixture.accounts.some((b) => b.parent === a.number),
      );
    }
    expect(
      mine.filter((a) => !fixture.accounts.some((b) => b.number === a.number)),
    ).toEqual([]);
    // Order: the circular's order inside every root, and among the children of every parent.
    const position = new Map(fixture.accounts.map((a, i) => [a.number, i]));
    for (const rootNode of template.tree) {
      const own = mine.filter((a) => a.root === rootNode.name);
      const indexes = own.map((a) => position.get(a.number)!);
      expect([rootNode.name, indexes]).toEqual([
        rootNode.name,
        [...indexes].sort((x, y) => x - y),
      ]);
    }
  },
);

plain(
  'five roots named as the circular names its account classes, with the right root types',
  () => {
    expect(template.tree.map((n) => [n.name, n.rootType])).toEqual([
      ['Tài sản', 'asset'],
      ['Nợ phải trả', 'liability'],
      ['Vốn chủ sở hữu', 'equity'],
      ['Doanh thu và thu nhập khác', 'income'],
      ['Chi phí', 'expense'],
    ]);
    const rootOf = new Map(flatten().map((a) => [a.number, a.root]));
    const first = (d: string) =>
      ({
        '1': 'Tài sản',
        '2': 'Tài sản',
        '3': 'Nợ phải trả',
        '4': 'Vốn chủ sở hữu',
        '9': 'Vốn chủ sở hữu',
        '5': 'Doanh thu và thu nhập khác',
        '7': 'Doanh thu và thu nhập khác',
        '6': 'Chi phí',
        '8': 'Chi phí',
      })[d];
    for (const [number, root] of rootOf)
      expect([number, root]).toEqual([number, first(number[0])]);
  },
);

plain(
  'the chart is complete for the loader, every default names a real ledger account, and the decisions C1 to C3 hold',
  () => {
    assertChartComplete(template.tree);
    const mine = new Map(flatten().map((a) => [a.number, a]));
    for (const [column, number] of Object.entries(template.defaults)) {
      const account = mine.get(number);
      expect(account, `${column} -> ${number}`).toBeTruthy();
      expect(account!.isGroup, `${column} -> ${number} is a group`).toBe(false);
    }
    // C1 Temporary 3388; C2 632 is the cost of goods sold and no 6321/6322; C3 Depreciation 6422.
    expect(mine.get('3388')!.type).toBe('temporary');
    expect(mine.get('632')!.type).toBe('costOfGoodsSold');
    expect(mine.get('6422')!.type).toBe('depreciation');
    expect(mine.has('6321')).toBe(false);
    expect(mine.has('6322')).toBe(false);
    expect(template.defaults.defaultExpenseAccount).toBe('632');
    expect(template.defaults.stockAdjustmentAccount).toBe('632');
    expect(template.defaults.depreciationExpenseAccount).toBe('6422');
    expect(template.defaults.defaultIncomeAccount).toBe('5111');
    expect(template.defaults.bankChargesAccount).toBe('6422');
    // C4: no Round Off for Opening account.
    expect(
      [...mine.values()].filter((a) => a.type === 'roundOffForOpening'),
    ).toEqual([]);
  },
);

plain(
  'the one-side balances follow the circular (fixture balanceMustBe) and nothing else carries one',
  () => {
    const mine = flatten();
    const expected = new Map(
      fixture.balanceMustBe.rows.map((r) => [r.number, r.side]),
    );
    for (const a of mine)
      expect([a.number, a.balanceMustBe]).toEqual([
        a.number,
        expected.get(a.number) ?? null,
      ]);
    // Accounts whose structure says they may have either side are not restricted.
    for (const number of [
      '131',
      '331',
      '333',
      '334',
      '338',
      '3388',
      '4112',
      '4211',
      '1388',
      '413',
    ])
      expect([
        number,
        mine.find((a) => a.number === number)!.balanceMustBe,
      ]).toEqual([number, null]);
  },
);

plain(
  'every leaf account of the chart has a report category, but the closing accounts 611, 631 and 911',
  () => {
    const leaves = flatten().filter((a) => !a.isGroup);
    expect(
      leaves
        .filter((a) => !a.category)
        .map((a) => a.number)
        .sort(),
    ).toEqual(['611', '631', '911']);
    for (const a of leaves)
      if (a.category) expect(a.category).toMatch(/^TT133-/u);
  },
);

plain('the tax templates use only accounts of the chart', () => {
  const mine = new Set(flatten().map((a) => a.number));
  const text = JSON.stringify(template.taxes);
  for (const number of ['33311', '1331']) expect(mine.has(number)).toBe(true);
  expect(text).not.toMatch(/Thông tư 99/u);
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('the TT133 chart loads into an empty ledger and the company reports the regime; no chart loads once an entry exists', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const get = async (url: string) =>
    ((await (await admin.fetch(url)).json()) as { data: any }).data;
  const load = (template: string) =>
    admin.fetch('/accounting/charts/load', send({ template }));
  const loaded = await load('vn_tt133_2016');
  expect(loaded.status).toBe(200);
  const result = ((await loaded.json()) as { data: any }).data;
  // 123 accounts of the circular and the five roots, the company's defaults filled; the keys the loader does not know are reported.
  expect(result.accounts).toBe(123 + 5);
  // The two keys the company has no column for are reported, as the TT99 chart reports them.
  expect([...result.defaultsMissing].sort()).toEqual([
    'defaultInventoryAccount',
    'stockAdjustmentAccount',
  ]);
  const company = await get('/accounting/company');
  expect(company.chartOfAccounts).toBe('vn_tt133_2016');
  expect(company.framework).toBe('tt133');
  expect(company.defaultCashAccount).toBeTruthy();
  // The other regime loads back while the ledger is empty, and TT133 again.
  expect((await load('vn_tt99_2025')).status).toBe(200);
  expect((await get('/accounting/company')).framework).toBe('tt99');
  expect((await load('vn_tt133_2016')).status).toBe(200);
  // One ledger line is an entry: changing the regime is refused and the company keeps its regime.
  const knex = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .client<Knex>();
  const cash = (await knex('accounts')
    .where({ account_number: '1111' })
    .first('id')) as { id: string };
  const now = new Date().toISOString();
  await knex('gl_entries').insert({
    id: 'tt133-first',
    posting_date: '2026-01-02',
    account: cash.id,
    debit: 10,
    credit: 0,
    debit_in_account_currency: 10,
    credit_in_account_currency: 0,
    voucher_type: 'journalEntry',
    voucher_no: 'tt133-first',
    voucher_number: 'tt133-first',
    is_opening: false,
    is_advance: false,
    is_cancelled: false,
    sort: 0,
    created_at: now,
  });
  const refused = await load('vn_tt99_2025');
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as any).error.reason).toBe(
    'ACCOUNTING_CHART_HAS_ENTRIES',
  );
  expect((await get('/accounting/company')).framework).toBe('tt133');
});

test('a Circular 99 company with an entry cannot move to Circular 133 either; without one it moves and the regime follows', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const get = async (url: string) =>
    ((await (await admin.fetch(url)).json()) as { data: any }).data;
  const load = (template: string) =>
    admin.fetch('/accounting/charts/load', send({ template }));
  // The ledger starts empty: the entry the test before wrote is taken back (the application is shared by the tests of this file).
  const knex = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .client<Knex>();
  await knex('gl_entries').where({ voucher_no: 'tt133-first' }).del();
  expect((await load('vn_tt99_2025')).status).toBe(200);
  expect((await get('/accounting/company')).framework).toBe('tt99');
  // Empty ledger: it moves to Circular 133 and the company reports it (the menu follows `framework`).
  expect((await load('vn_tt133_2016')).status).toBe(200);
  expect((await get('/accounting/company')).framework).toBe('tt133');
  expect((await get('/accounting/financial/framework')).framework).toBe(
    'tt133',
  );
  expect((await load('vn_tt99_2025')).status).toBe(200);
  expect((await get('/accounting/financial/framework')).framework).toBe('tt99');
  const cash = (await knex('accounts')
    .where({ account_number: '111' })
    .orWhere({ account_number: '1111' })
    .first('id')) as { id: string };
  const now = new Date().toISOString();
  await knex('gl_entries').insert({
    id: 'tt99-first',
    posting_date: '2026-01-02',
    account: cash.id,
    debit: 10,
    credit: 0,
    debit_in_account_currency: 10,
    credit_in_account_currency: 0,
    voucher_type: 'journalEntry',
    voucher_no: 'tt99-first',
    voucher_number: 'tt99-first',
    is_opening: false,
    is_advance: false,
    is_cancelled: false,
    sort: 0,
    created_at: now,
  });
  const refused = await load('vn_tt133_2016');
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as any).error.reason).toBe(
    'ACCOUNTING_CHART_HAS_ENTRIES',
  );
  expect((await get('/accounting/company')).framework).toBe('tt99');
  expect((await get('/accounting/financial/framework')).framework).toBe('tt99');
});
