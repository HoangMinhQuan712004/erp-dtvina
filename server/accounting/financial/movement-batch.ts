import { applyFinanceBook } from '../reports/finance-book.js';
import { applyDimensionFilters } from '../reports/dimension-filter.js';
import { GL, rowsOf, str, sumOf } from '../reports/shared.js';
import type { RunEnv } from './sources.js';

/**
 * One statement for every `tt99.plMovement` and `tt99.accountMovement` row of a run (B16 part 2, step 0.2).
 *
 * Part 1 read the whole ledger of the range once for each distinct parameter set of those two sources (four of each in B01 and B02):
 * 60 to 110 ms a read on a ledger of 66.000 lines, so B01 and B02 took 570 to 750 ms. The sources now name the variant they need
 * ({@link RunEnv.plan}, called for every row before the first one is computed) and ask for it here: the ledger is read once, with a
 * `SUM(CASE ...)` column for every variant, column of the run and side. A voucher that has a line on a counter account is found by one
 * join to the (small) set of such vouchers per distinct set of counter accounts, not by a correlated `EXISTS` for each ledger line.
 * The number of statements is one however many rows, variants or years there are; the number of columns grows with the variants only.
 */
export interface MovementVariant {
  /** `pl`: income and expense accounts; `mv`: asset, liability and equity accounts, opening lines left out. */
  readonly family: 'pl' | 'mv';
  /** Account ids of the counter accounts: a voucher with a line on one of them is left out. */
  readonly counter: readonly string[];
  /** `mv` only: keep the vouchers that have a line on an account of this root type. */
  readonly counterRoot?: 'expense' | 'income';
  /** `pl` only: leave out the exchange rate revaluation vouchers. */
  readonly excludeRevaluation: boolean;
  /** Keep only the vouchers that have a line on one of these accounts (B02-DNN code 02: Nợ 511 against Có 111, 112, 131). */
  readonly requireCounter?: readonly string[];
}

export const REVALUATION_VOUCHER_TYPES = ['exchangeRateRevaluation'];

export const variantKey = (variant: MovementVariant): string =>
  JSON.stringify([
    variant.family,
    [...variant.counter].sort(),
    variant.counterRoot ?? null,
    variant.excludeRevaluation,
    [...(variant.requireCounter ?? [])].sort(),
  ]);

/** Net of each account for each column: `d_<column>` and `c_<column>`. */
export type MovementRead = Map<string, Record<string, number>>;

const MEMO = 'movementBatch:';

/** The variants registered before the batch is read; one read serves all of them. */
function registered(env: RunEnv): Map<string, MovementVariant> {
  return env.planned<MovementVariant>('movement');
}

/**
 * The movement of one variant. The first call reads every registered variant in one statement; a variant registered later (a source
 * called without the engine's planning pass) makes one more read that has all of them.
 */
export async function movementOf(
  env: RunEnv,
  variant: MovementVariant,
): Promise<MovementRead> {
  const plan = registered(env);
  const key = variantKey(variant);
  if (!plan.has(key)) plan.set(key, variant);
  const signature = [...plan.keys()].sort().join('|');
  const all = await env.once(`${MEMO}${signature}`, () => readAll(env, plan));
  return all.get(key) ?? new Map();
}

async function readAll(
  env: RunEnv,
  plan: ReadonlyMap<string, MovementVariant>,
): Promise<Map<string, MovementRead>> {
  const ctx = env.ctx;
  const knex = ctx.knex;
  const variants = [...plan.entries()];
  const columns = env.columns;
  let lower = columns[0].from;
  let upper = columns[0].to;
  for (const column of columns) {
    if (column.from < lower) lower = column.from;
    if (column.to > upper) upper = column.to;
  }

  // One join to the vouchers that have a line on any counter account (`cn`, an indicator column for each account) and one to the
  // vouchers that have a line on an expense or an income account (`cr`): a hash probe each, whatever the number of variants.
  const counterIds: string[] = [];
  const counterOf = (id: string): number => {
    let at = counterIds.indexOf(id);
    if (at < 0) at = counterIds.push(id) - 1;
    return at;
  };
  const roots: ('expense' | 'income')[] = [];
  const rootIndex = (root: 'expense' | 'income'): number => {
    let at = roots.indexOf(root);
    if (at < 0) at = roots.push(root) - 1;
    return at;
  };

  // The statement groups by the facts a variant looks at (the line is an opening line, the voucher is a revaluation, the voucher has a
  // line on a set of counter accounts or on an account of a root type) and sums each column twice: it adds up four numbers a row, not
  // four for every variant. The variants are told apart in memory.
  const query = knex(`${GL} as g`)
    .join('accounts as a', 'a.id', 'g.account')
    .select('g.account')
    .where('g.is_cancelled', false)
    .where('a.is_group', false)
    .whereIn('a.root_type', [
      'income',
      'expense',
      'asset',
      'liability',
      'equity',
    ])
    .whereNot('g.voucher_type', 'periodClosingVoucher')
    .where('g.posting_date', '>=', lower)
    .where('g.posting_date', '<=', upper);
  const flags: string[] = [];
  const flagSql: string[] = [];
  const flagOf = (name: string, sql: string): string => {
    if (!flags.includes(name)) {
      flags.push(name);
      flagSql.push(sql);
    }
    return name;
  };
  const planned = variants.map(([, variant]) => {
    const members = variant.counter.map(counterOf);
    const counter = members.length
      ? flagOf(
          `f_cn_${members.join('_')}`,
          `CASE WHEN ${members.map((at) => `COALESCE(cn.m${at}, 0)`).join(' + ')} > 0 THEN 1 ELSE 0 END`,
        )
      : null;
    const required = (variant.requireCounter ?? []).map(counterOf);
    const require = required.length
      ? flagOf(
          `f_rq_${required.join('_')}`,
          `CASE WHEN ${required.map((at) => `COALESCE(cn.m${at}, 0)`).join(' + ')} > 0 THEN 1 ELSE 0 END`,
        )
      : null;
    const root = variant.counterRoot
      ? flagOf(
          `f_cr_${variant.counterRoot}`,
          `COALESCE(cr.r${rootIndex(variant.counterRoot)}, 0)`,
        )
      : null;
    return { variant, counter, require, root };
  });
  if (counterIds.length)
    query.joinRaw(
      `LEFT JOIN (SELECT voucher_type, voucher_no, ${counterIds.map((_, at) => `MAX(CASE WHEN account = ? THEN 1 ELSE 0 END) AS m${at}`).join(', ')} FROM ${GL} WHERE is_cancelled = ? AND account IN (${counterIds.map(() => '?').join(', ')}) GROUP BY voucher_type, voucher_no) cn ON cn.voucher_type = g.voucher_type AND cn.voucher_no = g.voucher_no`,
      [...counterIds, false, ...counterIds],
    );
  if (roots.length)
    query.joinRaw(
      `LEFT JOIN (SELECT k.voucher_type, k.voucher_no, ${roots.map((_, at) => `MAX(CASE WHEN ka.root_type = ? THEN 1 ELSE 0 END) AS r${at}`).join(', ')} FROM ${GL} k JOIN accounts ka ON ka.id = k.account WHERE k.is_cancelled = ? AND ka.root_type IN (${roots.map(() => '?').join(', ')}) GROUP BY k.voucher_type, k.voucher_no) cr ON cr.voucher_type = g.voucher_type AND cr.voucher_no = g.voucher_no`,
      [...roots, false, ...roots],
    );
  const groupBy = ['g.account', 'op', 'rv'];
  query.select(knex.raw('CASE WHEN g.is_opening THEN 1 ELSE 0 END AS op'));
  query.select(
    knex.raw(
      `CASE WHEN g.voucher_type IN (${REVALUATION_VOUCHER_TYPES.map(() => '?').join(', ')}) THEN 1 ELSE 0 END AS rv`,
      REVALUATION_VOUCHER_TYPES,
    ),
  );
  flags.forEach((name, at) => {
    query.select(knex.raw(`${flagSql[at]} AS "${name}"`));
    groupBy.push(`"${name}"`);
  });
  columns.forEach((column, columnAt) => {
    for (const side of ['debit', 'credit'] as const)
      query.select(
        knex.raw(
          `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.${side} ELSE 0 END), 0) AS "${side[0]}_${columnAt}"`,
          [column.from, column.to],
        ),
      );
  });
  query.groupByRaw(groupBy.join(', '));
  if (env.scope.costCenters?.length)
    query.whereIn('g.cost_center', [...env.scope.costCenters]);
  applyDimensionFilters(query, env.scope.dimensions, 'g');
  applyFinanceBook(query, env.scope.book, 'g');

  env.statements += 1;
  const rows = await rowsOf(query);
  const rootTypeOf = new Map(
    env.accounts.map((account) => [account.id, account.rootType]),
  );
  const out = new Map<string, MovementRead>();
  const reads = variants.map(([key]) => {
    const read: MovementRead = new Map();
    out.set(key, read);
    return read;
  });
  for (const row of rows) {
    const account = str(row.account);
    const root = rootTypeOf.get(account);
    const opening = Number(row.op) === 1;
    const revaluation = Number(row.rv) === 1;
    planned.forEach(({ variant, counter, require, root: viaRoot }, at) => {
      if (variant.family === 'pl') {
        if (root !== 'income' && root !== 'expense') return;
        if (variant.excludeRevaluation && revaluation) return;
      } else {
        if (root !== 'asset' && root !== 'liability' && root !== 'equity')
          return;
        if (opening) return;
      }
      if (counter && Number(row[counter]) === 1) return;
      if (require && Number(row[require]) !== 1) return;
      if (viaRoot && Number(row[viaRoot]) !== 1) return;
      const read = reads[at];
      let values = read.get(account);
      if (!values) {
        values = {};
        for (const column of columns) {
          values[`d_${column.key}`] = 0;
          values[`c_${column.key}`] = 0;
        }
        read.set(account, values);
      }
      columns.forEach((column, columnAt) => {
        values[`d_${column.key}`] += sumOf(row[`d_${columnAt}`]);
        values[`c_${column.key}`] += sumOf(row[`c_${columnAt}`]);
      });
    });
  }
  return out;
}
