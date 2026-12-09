import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-tt99-exact-chart-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();

/** The five accounts the circular does not have, and the ones that take their place. */
const REMOVED = ['6321', '6322', '33881', '33882', '4131'] as const;
const KEPT = ['632', '3388', '413'] as const;

interface Node {
  readonly number: string | null;
  readonly name: string;
  readonly parent: string | null;
  readonly lft: number;
  readonly rgt: number;
  readonly group: boolean;
  readonly type?: string;
}

// Three roots, each with one account that has the leaves the old chart made: Nợ phải trả > 3388 > 33881, 33882; Vốn chủ sở hữu > 413 >
// 4131; Chi phí > 632 > 6321, 6322. The ids are the account numbers (root: its name).
const TREE: readonly Node[] = [
  {
    number: null,
    name: 'Nợ phải trả',
    parent: null,
    lft: 1,
    rgt: 8,
    group: true,
  },
  {
    number: '3388',
    name: 'Phải trả, phải nộp khác',
    parent: 'Nợ phải trả',
    lft: 2,
    rgt: 7,
    group: true,
  },
  {
    number: '33881',
    name: 'Các khoản phải trả, phải nộp khác',
    parent: '3388',
    lft: 3,
    rgt: 4,
    group: false,
  },
  {
    number: '33882',
    name: 'Tài khoản tạm đầu kỳ',
    parent: '3388',
    lft: 5,
    rgt: 6,
    group: false,
    type: 'temporary',
  },
  {
    number: null,
    name: 'Vốn chủ sở hữu',
    parent: null,
    lft: 9,
    rgt: 14,
    group: true,
  },
  {
    number: '413',
    name: 'Chênh lệch tỷ giá hối đoái',
    parent: 'Vốn chủ sở hữu',
    lft: 10,
    rgt: 13,
    group: true,
  },
  {
    number: '4131',
    name: 'Chênh lệch tỷ giá do đánh giá lại cuối kỳ',
    parent: '413',
    lft: 11,
    rgt: 12,
    group: false,
    type: 'equity',
  },
  {
    number: null,
    name: 'Chi phí',
    parent: null,
    lft: 15,
    rgt: 22,
    group: true,
  },
  {
    number: '632',
    name: 'Giá vốn hàng bán',
    parent: 'Chi phí',
    lft: 16,
    rgt: 21,
    group: true,
  },
  {
    number: '6321',
    name: 'Giá vốn hàng bán (chi tiết)',
    parent: '632',
    lft: 17,
    rgt: 18,
    group: false,
    type: 'costOfGoodsSold',
  },
  {
    number: '6322',
    name: 'Chênh lệch giá trị kho',
    parent: '632',
    lft: 19,
    rgt: 20,
    group: false,
    type: 'stockAdjustment',
  },
];

const idOf = (node: { number: string | null; name: string }): string =>
  `tt99x-${node.number ?? node.name}`;
const idByNumber = (number: string): string => `tt99x-${number}`;

/** History tables keep what was true when it was written: an audit row that names a removed account is not rewritten (the owner's rule). */
const HISTORY =
  /^(audit|.*_audit|.*_history|.*_versions?|.*_activity|.*_comments?)/u;

/** Every text column of the schema, [table, column]. */
async function textColumns(
  knex: Knex,
  dialect: string,
): Promise<[string, string][]> {
  if (dialect === 'postgres') {
    const found = (await knex.raw(
      "SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND data_type IN ('character varying', 'text')",
    )) as { rows: { t: string; c: string }[] };
    return found.rows.map((row) => [row.t, row.c]);
  }
  const tables = (await knex.raw(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  )) as { name: string }[];
  const out: [string, string][] = [];
  for (const table of tables) {
    const columns = (await knex.raw(`PRAGMA table_info("${table.name}")`)) as {
      name: string;
      type: string;
    }[];
    for (const column of columns)
      if (/char|text/iu.test(column.type)) out.push([table.name, column.name]);
  }
  return out;
}

async function total(knex: Knex, account: string): Promise<[number, number]> {
  const row = (await knex('gl_entries')
    .where('account', idByNumber(account))
    .sum({ d: 'debit', c: 'credit' })
    .first()) as { d: number | null; c: number | null };
  return [Number(row.d ?? 0), Number(row.c ?? 0)];
}

// Thông tư 99 has no 6321, 6322, 33881, 33882 or 4131 (docs/design/accounting-fields/tt99-doi-chieu.md; the owner's order of 2026-12-09).
// The ledger rows of the five go to the account that stays, the totals do not change, the tree closes its gaps, and `down` brings the
// five back empty. A second `up` after `down` finds the five empty and merges nothing more.
describeMigration('202612090100_tt99_exact_chart', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await knex('companies').where('id', 'main').delete();
    await knex('companies').insert({
      id: 'main',
      company_name: 'Test',
      chart_of_accounts: 'vn_tt99_2025',
      default_expense_account: idByNumber('6321'),
      unrealized_exchange_gain_loss_account: idByNumber('4131'),
      updated_at: now,
    });
    for (const node of TREE)
      await knex('accounts').insert({
        id: idOf(node),
        code: node.number ? `${node.number} - ${node.name}` : node.name,
        active: true,
        created_at: now,
        updated_at: now,
        name: node.name,
        account_number: node.number,
        account_type: node.type ?? null,
        is_group: node.group,
        parent_account: node.parent
          ? idOf(
              TREE.find(
                (n) => n.number === node.parent || n.name === node.parent,
              )!,
            )
          : null,
        lft: node.lft,
        rgt: node.rgt,
      });
    const rows: [string, number, number, string | null][] = [
      ['6321', 100, 0, null],
      ['6322', 20, 0, null],
      ['33882', 0, 120, `${idByNumber('6321')},${idByNumber('6322')}`],
      ['33881', 0, 5, null],
      ['4131', 7, 0, null],
      ['632', 3, 0, null],
    ];
    let sort = 0;
    for (const [account, debit, credit, against] of rows)
      await knex('gl_entries').insert({
        id: `tt99x-gl-${sort}`,
        posting_date: '2026-01-01',
        account: idByNumber(account),
        debit,
        credit,
        voucher_type: 'journalEntry',
        voucher_no: `tt99x-v-${sort}`,
        against,
        sort: (sort += 1),
        created_at: now,
      });
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const left = (await knex('accounts').whereIn('account_number', [
      ...REMOVED,
    ])) as unknown[];
    expect(left).toHaveLength(0);
    const kept = (await knex('accounts').whereIn('account_number', [
      ...KEPT,
    ])) as {
      account_number: string;
      is_group: unknown;
      account_type: string | null;
    }[];
    expect(kept.map((row) => row.account_number).sort()).toEqual(
      [...KEPT].sort(),
    );
    for (const row of kept) expect([false, 0]).toContain(row.is_group);
    const byNumber = Object.fromEntries(
      kept.map((row) => [row.account_number, row]),
    );
    expect(byNumber['632']?.account_type).toBe('costOfGoodsSold');
    expect(byNumber['3388']?.account_type).toBe('temporary');

    // The debit and the credit are unchanged in total, and sit on the three that stay.
    expect(await total(knex, '632')).toEqual([123, 0]);
    expect(await total(knex, '3388')).toEqual([0, 125]);
    expect(await total(knex, '413')).toEqual([7, 0]);
    const all = (await knex('gl_entries')
      .where('id', 'like', 'tt99x-gl-%')
      .sum({ d: 'debit', c: 'credit' })
      .first()) as { d: number; c: number };
    expect([Number(all.d), Number(all.c)]).toEqual([130, 125]);
    // The list of the other side names the account that stays.
    const against = (await knex('gl_entries')
      .where('id', 'tt99x-gl-2')
      .first()) as { against: string };
    expect(against.against).toBe(`${idByNumber('632')},${idByNumber('632')}`);
    // The company's two defaults.
    const company = (await knex('companies')
      .where('id', 'main')
      .first()) as Record<string, unknown>;
    expect(company.default_expense_account).toBe(idByNumber('632'));
    expect(company.unrealized_exchange_gain_loss_account).toBe(
      idByNumber('413'),
    );
    // No column of the schema, but the history tables, still holds the id of a removed account.
    const stale: string[] = [];
    for (const [table, column] of await textColumns(knex, connection.dialect)) {
      if (HISTORY.test(table)) continue;
      for (const number of REMOVED) {
        const hit = await knex(table)
          .where(column, 'like', `%${idByNumber(number)}%`)
          .first();
        if (hit) stale.push(`${table}.${column} -> ${number}`);
      }
    }
    expect(stale).toEqual([]);
    // The tree: the ten numbers of five leaves are gone, the rest are still one nested set.
    const tree = (await knex('accounts')) as {
      lft: number;
      rgt: number;
      name: string;
    }[];
    const numbers = tree
      .flatMap((row) => [Number(row.lft), Number(row.rgt)])
      .sort((a, b) => a - b);
    expect(numbers).toEqual(
      Array.from({ length: numbers.length }, (_, at) => at + 1),
    );
    // The roots are named as the circular names the groups.
    const names = tree.map((row) => row.name);
    expect(names).toContain('Loại tài khoản nợ phải trả');
    expect(names).toContain(
      'Loại tài khoản chi phí sản xuất, kinh doanh, loại tài khoản chi phí khác',
    );
    expect(names).not.toContain('Chi phí');
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const back = (await knex('accounts').whereIn('account_number', [
      ...REMOVED,
    ])) as { account_number: string }[];
    expect(back.map((row) => row.account_number).sort()).toEqual(
      [...REMOVED].sort(),
    );
    const names = (
      (await knex('accounts').where('id', 'like', 'tt99x-%')) as {
        name: string;
      }[]
    ).map((row) => row.name);
    expect(names).toContain('Chi phí');
    expect(names).not.toContain('Loại tài khoản nợ phải trả');
    const numbers = ((await knex('accounts')) as { lft: number; rgt: number }[])
      .flatMap((row) => [Number(row.lft), Number(row.rgt)])
      .sort((a, b) => a - b);
    expect(numbers).toEqual(
      Array.from({ length: numbers.length }, (_, at) => at + 1),
    );
  },
});
