import { z } from 'zod';

import { applyFinanceBook } from '../reports/finance-book.js';
import { applyDimensionFilters } from '../reports/dimension-filter.js';
import { dateText } from '../records.js';
import {
  GL,
  PLE,
  ReportError,
  rowsOf,
  str,
  sumOf,
  type AccountNode,
} from '../reports/shared.js';
import {
  movementOf,
  variantKey,
  type MovementVariant,
} from './movement-batch.js';
import { addMonthsText } from './periods.js';
import type {
  CustomSource,
  EngineColumn,
  RunEnv,
  SourceDetail,
  SourceValue,
} from './sources.js';

/**
 * The nine custom sources of the TT99 statements (docs/design/accounting-fields/gd2-bao-cao.md 6.5). Each reads through {@link RunEnv}
 * (the balances it memoizes) or one statement of its own for all the columns, and does the rest in memory.
 */
const categoryList = z.array(z.string().min(1)).min(1).max(40);
const numberList = z.array(z.string().min(1)).max(40);

const TERM_MONTHS = 12;
const PARTY_ROWS_MAX = 50_000;
const FLOW_ROWS_MAX = 500_000;
const DETAILS_MAX = 500;

const none = (env: RunEnv): Record<string, SourceValue> =>
  Object.fromEntries(env.columns.map((column) => [column.key, { value: 0 }]));

/** Leaf accounts whose number begins with one of the numbers. */
function byNumber(env: RunEnv, numbers: readonly string[]): AccountNode[] {
  return env.accounts.filter(
    (account) =>
      !account.isGroup &&
      !!account.number &&
      numbers.some((n) => account.number!.startsWith(n)),
  );
}

const sign = (value: number): number => (value > 0 ? 1 : value < 0 ? -1 : 0);

/**
 * The payment ledger writes an invoice as a positive amount on a receivable and on a payable account (credit minus debit for a payable),
 * so a payable's sign is turned over here: the balance of a party is debit minus credit, a debit positive, on both.
 */
const DEBIT_POSITIVE =
  "CASE WHEN account_type = 'payable' THEN -amount ELSE amount END";

/** 6.5.1 `tt99.partyBalance`. */
const partyBalanceSchema = z.object({
  categories: categoryList,
  side: z.enum(['debit', 'credit']),
  term: z.enum(['short', 'long', 'all']).default('all'),
});
export const partyBalance: CustomSource<z.infer<typeof partyBalanceSchema>> = {
  name: 'tt99.partyBalance',
  schema: partyBalanceSchema,
  async compute(env, params) {
    const accounts = env.leavesOf(params.categories).map((a) => a.id);
    const out: Record<string, SourceValue> = {};
    if (!accounts.length) return none(env);
    for (const column of env.columns) {
      const asAt = column.to;
      // The net of each party on these accounts to the day: a debit is positive (the payment ledger's own sign). Rows of the same
      // categories and day (short and long term, debit and credit side) share the statement.
      const rows = await env.once(
        `partyNet:${accounts.join(',')}:${asAt}`,
        async () => {
          env.statements += 1;
          return rowsOf(
            env.ctx
              .knex(PLE)
              .select('party_type', 'party')
              .sum({ net: env.ctx.knex.raw(DEBIT_POSITIVE) })
              .where('delinked', false)
              .whereIn('account', accounts)
              .where('posting_date', '<=', asAt)
              .groupBy('party_type', 'party')
              .limit(PARTY_ROWS_MAX + 1),
          );
        },
      );
      if (rows.length > PARTY_ROWS_MAX)
        throw new ReportError(
          'ACCOUNTING_REPORT_TOO_LARGE',
          'Too many parties for one answer.',
          413,
        );
      const wanted = params.side === 'debit' ? 1 : -1;
      const chosen = new Map<string, number>();
      for (const row of rows) {
        const net = env.round(sumOf(row.net));
        const cutoff = 0.5 / 10 ** env.precision;
        if (Math.abs(net) >= cutoff && sign(net) === wanted)
          chosen.set(
            `${str(row.party_type)}\u0000${str(row.party)}`,
            Math.abs(net),
          );
      }
      let longShare = new Map<string, number>();
      if (params.term !== 'all' && chosen.size) {
        const limit = addMonthsText(asAt, TERM_MONTHS);
        // The vouchers still owed, with their due date: what is due later than a year is the long part of the party.
        const open = await env.once(
          `partyOpen:${accounts.join(',')}:${asAt}`,
          async () => {
            env.statements += 1;
            return rowsOf(
              env.ctx
                .knex(PLE)
                .select(
                  'party_type',
                  'party',
                  'against_voucher_type',
                  'against_voucher_no',
                )
                .min({ due: 'due_date' })
                .sum({ net: env.ctx.knex.raw(DEBIT_POSITIVE) })
                .where('delinked', false)
                .whereIn('account', accounts)
                .where('posting_date', '<=', asAt)
                .groupBy(
                  'party_type',
                  'party',
                  'against_voucher_type',
                  'against_voucher_no',
                )
                .havingRaw(`ABS(SUM(${DEBIT_POSITIVE})) >= ?`, [
                  0.5 / 10 ** env.precision,
                ])
                .limit(PARTY_ROWS_MAX + 1),
            );
          },
        );
        if (open.length > PARTY_ROWS_MAX)
          throw new ReportError(
            'ACCOUNTING_REPORT_TOO_LARGE',
            'Too many open vouchers for one answer.',
            413,
          );
        longShare = new Map();
        for (const row of open) {
          const key = `${str(row.party_type)}\u0000${str(row.party)}`;
          const net = env.round(sumOf(row.net));
          if (!chosen.has(key) || sign(net) !== wanted) continue;
          const due = dateText(row.due);
          if (due && due > limit)
            longShare.set(key, (longShare.get(key) ?? 0) + Math.abs(net));
        }
      }
      let total = 0;
      const details: SourceDetail[] = [];
      for (const [key, balance] of chosen) {
        const long = Math.min(longShare.get(key) ?? 0, balance);
        const part =
          params.term === 'all'
            ? balance
            : params.term === 'long'
              ? long
              : balance - long;
        if (part <= 0) continue;
        total += part;
        details.push({
          kind: 'party',
          id: key.split('\u0000')[1],
          label: key.split('\u0000')[1],
          amount: env.round(part),
        });
      }
      details.sort((a, b) => b.amount - a.amount);
      out[column.key] = {
        value: env.round(total),
        details: details.slice(0, DETAILS_MAX),
      };
    }
    return out;
  },
  drill(params, column) {
    return {
      screen: 'aging',
      filters: {
        categories: params.categories,
        side: params.side,
        asAt: column.to,
      },
    };
  },
};

/** 6.5.2 `tt99.balanceBySide`. */
const balanceBySideSchema = z.object({
  categories: categoryList,
  side: z.enum(['debit', 'credit']),
});
export const balanceBySide: CustomSource<z.infer<typeof balanceBySideSchema>> =
  {
    name: 'tt99.balanceBySide',
    schema: balanceBySideSchema,
    start(env) {
      env.balances('closing', 'dropExceptHeads').catch(() => undefined);
    },
    async compute(env, params) {
      const read = await env.balances('closing', 'dropExceptHeads');
      const leaves = env.leavesOf(params.categories);
      const out: Record<string, SourceValue> = {};
      for (const column of env.columns) {
        let total = 0;
        for (const account of leaves) {
          const net = read.sums.get(account.id)?.[column.key] ?? 0;
          total +=
            params.side === 'debit' ? Math.max(net, 0) : Math.max(-net, 0);
        }
        out[column.key] = { value: env.round(total) };
      }
      return out;
    },
    drill(params, column) {
      return {
        screen: 'generalLedger',
        filters: { categories: params.categories, to: column.to },
      };
    },
  };

/** Statement over the gl lines of the range with a net (credit minus debit) for each column. */
async function glByColumns(
  env: RunEnv,
  build: (query: import('knex').Knex.QueryBuilder) => void,
  columns: readonly EngineColumn[],
  withDimensions: boolean,
  extra: { debitCredit?: boolean } = {},
): Promise<Map<string, Record<string, number>>> {
  const query = env.ctx
    .knex(`${GL} as g`)
    .select('g.account')
    .where('g.is_cancelled', false)
    .groupBy('g.account');
  let lower = columns[0].from;
  let upper = columns[0].to;
  for (const column of columns) {
    if (column.from < lower) lower = column.from;
    if (column.to > upper) upper = column.to;
    if (extra.debitCredit) {
      query.select(
        env.ctx.knex.raw(
          `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.debit ELSE 0 END), 0) AS "d_${column.key}"`,
          [column.from, column.to],
        ),
        env.ctx.knex.raw(
          `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.credit ELSE 0 END), 0) AS "c_${column.key}"`,
          [column.from, column.to],
        ),
      );
    } else {
      query.select(
        env.ctx.knex.raw(
          `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.credit - g.debit ELSE 0 END), 0) AS "${column.key}"`,
          [column.from, column.to],
        ),
      );
    }
  }
  query
    .where('g.posting_date', '>=', lower)
    .where('g.posting_date', '<=', upper);
  if (withDimensions) {
    if (env.scope.costCenters?.length)
      query.whereIn('g.cost_center', [...env.scope.costCenters]);
    applyDimensionFilters(query, env.scope.dimensions, 'g');
    applyFinanceBook(query, env.scope.book, 'g');
  }
  build(query);
  env.statements += 1;
  const out = new Map<string, Record<string, number>>();
  for (const row of await rowsOf(query)) {
    const values: Record<string, number> = {};
    for (const column of columns)
      if (extra.debitCredit) {
        values[`d_${column.key}`] = sumOf(row[`d_${column.key}`]);
        values[`c_${column.key}`] = sumOf(row[`c_${column.key}`]);
      } else values[column.key] = sumOf(row[column.key]);
    out.set(str(row.account), values);
  }
  return out;
}

/** The lines of a voucher that has a line on one of the accounts (the counter side of the voucher). */
function hasCounter(
  query: import('knex').Knex.QueryBuilder,
  env: RunEnv,
  accountIds: readonly string[],
  negate: boolean,
): void {
  if (!accountIds.length) return;
  const existence = function (this: import('knex').Knex.QueryBuilder): void {
    this.select(env.ctx.knex.raw('1'))
      .from(`${GL} as k`)
      .whereRaw(
        'k.voucher_type = g.voucher_type AND k.voucher_no = g.voucher_no',
      )
      .where('k.is_cancelled', false)
      .whereIn('k.account', [...accountIds]);
  };
  if (negate) query.whereNotExists(existence);
  else query.whereExists(existence);
}

/** 6.5.3 `tt99.plMovement`. */
const plMovementSchema = z.object({
  categories: categoryList.optional(),
  rootTypes: z.array(z.enum(['income', 'expense'])).optional(),
  side: z.enum(['credit', 'debit', 'net']),
  excludeCounter: numberList.default(['911']),
  excludeRevaluation: z.boolean().default(false),
});
const plVariant = (
  env: RunEnv,
  params: z.infer<typeof plMovementSchema>,
): MovementVariant => ({
  family: 'pl',
  counter: byNumber(env, params.excludeCounter).map((a) => a.id),
  excludeRevaluation: params.excludeRevaluation,
});
export const plMovement: CustomSource<z.infer<typeof plMovementSchema>> = {
  name: 'tt99.plMovement',
  schema: plMovementSchema,
  plan(env, params) {
    const variant = plVariant(env, params);
    env.planned<MovementVariant>('movement').set(variantKey(variant), variant);
  },
  start(env, params) {
    movementOf(env, plVariant(env, params)).catch(() => undefined);
  },
  async compute(env, params) {
    const read = await movementOf(env, plVariant(env, params));
    const accounts = params.categories
      ? env.leavesOf(params.categories)
      : env.accounts.filter(
          (a) =>
            !a.isGroup &&
            (a.rootType === 'income' || a.rootType === 'expense') &&
            (!params.rootTypes || params.rootTypes.includes(a.rootType)),
        );
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      let credit = 0;
      let debit = 0;
      for (const account of accounts) {
        const row = read.get(account.id);
        credit += row?.[`c_${column.key}`] ?? 0;
        debit += row?.[`d_${column.key}`] ?? 0;
      }
      const value =
        params.side === 'credit'
          ? credit - debit
          : params.side === 'debit'
            ? debit - credit
            : credit - debit;
      out[column.key] = { value: env.round(value) };
    }
    return out;
  },
  drill(params, column) {
    return {
      screen: 'generalLedger',
      filters: {
        categories: params.categories ?? [],
        from: column.from,
        to: column.to,
        excludeClosing: true,
      },
    };
  },
};

/** 6.5.4 `tt99.unclosedProfit`. */
const unclosedSchema = z.object({
  scope: z.enum(['priorYears', 'currentYear']),
});
const readUnclosed = (env: RunEnv): Promise<Record<string, unknown>> =>
  env.once('unclosed', async () => {
    env.statements += 1;
    const query = env.ctx
      .knex(GL)
      .where('is_cancelled', false)
      .whereIn(
        'account',
        env.ctx
          .knex('accounts')
          .select('id')
          .where('is_group', false)
          .where(function () {
            this.whereIn('root_type', ['income', 'expense']).orWhere(
              'account_number',
              '911',
            );
          }),
      );
    for (const column of env.columns) {
      query.select(
        env.ctx.knex.raw(
          `COALESCE(SUM(CASE WHEN posting_date < ? THEN credit - debit ELSE 0 END), 0) AS "p_${column.key}"`,
          [column.toYearStart],
        ),
        env.ctx.knex.raw(
          `COALESCE(SUM(CASE WHEN posting_date >= ? AND posting_date <= ? THEN credit - debit ELSE 0 END), 0) AS "y_${column.key}"`,
          [column.toYearStart, column.to],
        ),
      );
    }
    const upper = env.columns.reduce(
      (m, c) => (c.to > m ? c.to : m),
      env.columns[0].to,
    );
    query.where('posting_date', '<=', upper);
    return (await rowsOf(query))[0] ?? {};
  });
export const unclosedProfit: CustomSource<z.infer<typeof unclosedSchema>> = {
  name: 'tt99.unclosedProfit',
  schema: unclosedSchema,
  start(env) {
    readUnclosed(env).catch(() => undefined);
  },
  async compute(env, params) {
    const read = await readUnclosed(env);
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      const prefix = params.scope === 'priorYears' ? 'p_' : 'y_';
      out[column.key] = {
        value: env.round(sumOf(read[`${prefix}${column.key}`])),
      };
    }
    return out;
  },
  drill: () => null,
};

/** 6.5.5 `tt99.accountMovement`. */
const accountMovementSchema = z.object({
  categories: categoryList,
  excludeCategories: z.array(z.string()).default([]),
  excludeAccounts: numberList.default([]),
  excludeCounterAccounts: numberList.default([]),
  side: z.enum(['debit_minus_credit', 'credit_minus_debit', 'debit', 'credit']),
  counterRoot: z.enum(['expense', 'income']).optional(),
});
const moveVariant = (
  env: RunEnv,
  params: z.infer<typeof accountMovementSchema>,
): MovementVariant => ({
  family: 'mv',
  counter: byNumber(env, params.excludeCounterAccounts).map((a) => a.id),
  ...(params.counterRoot ? { counterRoot: params.counterRoot } : {}),
  excludeRevaluation: false,
});
export const accountMovement: CustomSource<
  z.infer<typeof accountMovementSchema>
> = {
  name: 'tt99.accountMovement',
  schema: accountMovementSchema,
  plan(env, params) {
    const variant = moveVariant(env, params);
    env.planned<MovementVariant>('movement').set(variantKey(variant), variant);
  },
  start(env, params) {
    movementOf(env, moveVariant(env, params)).catch(() => undefined);
  },
  async compute(env, params) {
    const read = await movementOf(env, moveVariant(env, params));
    const excluded = new Set(params.excludeCategories);
    const accounts = env
      .leavesOf(params.categories)
      .filter(
        (account) =>
          !excluded.has(env.categories.get(account.id) ?? '') &&
          !params.excludeAccounts.some((n) => account.number?.startsWith(n)),
      );
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      let debit = 0;
      let credit = 0;
      for (const account of accounts) {
        const row = read.get(account.id);
        debit += row?.[`d_${column.key}`] ?? 0;
        credit += row?.[`c_${column.key}`] ?? 0;
      }
      const value =
        params.side === 'debit'
          ? debit
          : params.side === 'credit'
            ? credit
            : params.side === 'debit_minus_credit'
              ? debit - credit
              : credit - debit;
      out[column.key] = { value: env.round(value) };
    }
    return out;
  },
  drill(params, column) {
    return {
      screen: 'generalLedger',
      filters: {
        categories: params.categories,
        from: column.from,
        to: column.to,
      },
    };
  },
};

/**
 * 6.4.3 and 6.5.6 `tt99.cashDirect`. The rule table by direction (`in`: money came in, `out`: money went out). A category is named by
 * its code (`TT99-131`); an account rule by its number and wins over the category of that account.
 */
interface FlowRule {
  readonly indicator: string;
  readonly direction: 'in' | 'out';
  readonly categories?: readonly string[];
  readonly accounts?: readonly string[];
}
const r = (
  indicator: string,
  direction: 'in' | 'out',
  categories: string[] = [],
  accounts: string[] = [],
): FlowRule => ({ indicator, direction, categories, accounts });
const FLOW_RULES: readonly FlowRule[] = [
  r('01', 'in', [
    'TT99-131',
    'TT99-B02-01',
    'TT99-121',
    'TT99-319',
    'TT99-318',
  ]),
  r('02', 'out', [
    'TT99-311',
    'TT99-141',
    'TT99-162',
    'TT99-B02-11',
    'TT99-B02-25',
    'TT99-B02-26',
    'TT99-121',
    'TT99-316',
    'TT99-322',
  ]),
  r('03', 'out', ['TT99-315']),
  r('04', 'out', ['TT99-B02-23', 'TT99-B02-24', 'TT99-B03LV']),
  r('05', 'out', [], ['3334']),
  r('06', 'in', [
    'TT99-B02-31',
    'TT99-162',
    'TT99-163',
    'TT99-135',
    'TT99-320',
    'TT99-323',
    'TT99-344',
  ]),
  r('07', 'out', [
    'TT99-B02-32',
    'TT99-314',
    'TT99-135',
    'TT99-323',
    'TT99-344',
  ]),
  r('21', 'out', [
    'TT99-222',
    'TT99-225',
    'TT99-228',
    'TT99-241',
    'TT99-252',
    'TT99-232',
    'TT99-234',
    'TT99-236',
    'TT99-237',
    'TT99-B03DT',
  ]),
  r('23', 'out', ['TT99-123', 'TT99-125', 'TT99-265', 'TT99-164']),
  r('24', 'in', ['TT99-123', 'TT99-125', 'TT99-265', 'TT99-164']),
  r('25', 'out', ['TT99-261', 'TT99-262', 'TT99-263']),
  r('26', 'in', ['TT99-261', 'TT99-262', 'TT99-263']),
  r('27', 'in', ['TT99-B02-22']),
  r('31', 'in', ['TT99-411a', 'TT99-411b', 'TT99-412', 'TT99-414']),
  r('32', 'out', ['TT99-411a', 'TT99-411b', 'TT99-415', 'TT99-412']),
  r('33', 'in', ['TT99-321', 'TT99-339', 'TT99-340', 'TT99-341']),
  r('34', 'out', [], ['3411', '3431']),
  r('35', 'out', [], ['3412']),
  r('36', 'out', ['TT99-420a', 'TT99-420b', 'TT99-313']),
];
/** A voucher that has one of these on the counter side, money in: the whole voucher is a disposal (indicator 22). */
const DISPOSAL_CATEGORIES = ['TT99-222', 'TT99-225', 'TT99-228', 'TT99-241'];
/** Tax and discount lines follow the goods line of their voucher (6.4.3, rule 1). */
const FOLLOWER_CATEGORIES = ['TT99-162', 'TT99-B02-02'];

const codeOf = (category: string | null): string | null =>
  category ? category.split(' ')[0] : null;

export const CASH_CATEGORIES = ['TT99-111', 'TT99-112'];

const cashDirectSchema = z.object({
  indicator: z.string().regex(/^(\d{2}|unclassified)$/),
});
export const cashDirect: CustomSource<z.infer<typeof cashDirectSchema>> = {
  name: 'tt99.cashDirect',
  schema: cashDirectSchema,
  async compute(env, params) {
    const result = await env.once('cashDirect', async () => {
      const cash = env.accounts.filter(
        (a) =>
          !a.isGroup &&
          CASH_CATEGORIES.includes(
            codeOf(env.categories.get(a.id) ?? null) ?? '',
          ),
      );
      const cashIds = new Set(cash.map((a) => a.id));
      const perColumn: Record<
        string,
        {
          totals: Map<string, number>;
          unclassified: SourceDetail[];
          unclassifiedTotal: number;
        }
      > = {};
      for (const column of env.columns) {
        const totals = new Map<string, number>();
        const unclassified: SourceDetail[] = [];
        const unclassifiedTotal = 0;
        perColumn[column.key] = { totals, unclassified, unclassifiedTotal };
        if (!cashIds.size) continue;
        env.statements += 1;
        const query = env.ctx
          .knex(`${GL} as g`)
          .select(
            'g.voucher_type',
            'g.voucher_no',
            'g.account',
            'g.debit',
            'g.credit',
          )
          .where('g.is_cancelled', false)
          .whereNot('g.voucher_type', 'periodClosingVoucher')
          .where('g.is_opening', false)
          .where('g.posting_date', '>=', column.from)
          .where('g.posting_date', '<=', column.to)
          .whereRaw(
            '(g.voucher_type, g.voucher_no) IN (SELECT k.voucher_type, k.voucher_no FROM gl_entries k WHERE k.is_cancelled = ? AND k.is_opening = ? AND k.posting_date >= ? AND k.posting_date <= ? AND k.account IN (' +
              [...cashIds].map(() => '?').join(',') +
              '))',
            [false, false, column.from, column.to, ...cashIds],
          )
          .orderBy(['g.voucher_type', 'g.voucher_no'])
          .limit(FLOW_ROWS_MAX + 1);
        const lines = await rowsOf(query);
        if (lines.length > FLOW_ROWS_MAX)
          throw new ReportError(
            'ACCOUNTING_REPORT_TOO_LARGE',
            'Too many cash lines for one answer.',
            413,
            undefined,
            { rows: lines.length, max: FLOW_ROWS_MAX, background: true },
          );
        const byVoucher = new Map<string, typeof lines>();
        for (const line of lines) {
          const id = `${str(line.voucher_type)}\u0000${str(line.voucher_no)}`;
          let list = byVoucher.get(id);
          if (!list) byVoucher.set(id, (list = []));
          list.push(line);
        }
        for (const [id, voucher] of byVoucher) {
          let cashNet = 0;
          const counter: { account: AccountNode; net: number }[] = [];
          for (const line of voucher) {
            const net = sumOf(line.credit) - sumOf(line.debit);
            const account = env.accounts.find(
              (a) => a.id === str(line.account),
            );
            if (cashIds.has(str(line.account))) cashNet -= net;
            else if (account) counter.push({ account, net });
          }
          if (!counter.length || Math.abs(cashNet) < 0.5 / 10 ** env.precision)
            continue;
          const direction: 'in' | 'out' = cashNet > 0 ? 'in' : 'out';
          const s = direction === 'in' ? 1 : -1;
          const catCode = (a: AccountNode): string | null =>
            codeOf(env.categories.get(a.id) ?? null);
          const disposal =
            direction === 'in' &&
            counter.some((c) =>
              DISPOSAL_CATEGORIES.includes(catCode(c.account) ?? ''),
            );
          const isFollower = (a: AccountNode): boolean =>
            FOLLOWER_CATEGORIES.includes(catCode(a) ?? '') ||
            (catCode(a) === 'TT99-314' && !!a.number?.startsWith('3331'));
          const indicatorOf = (a: AccountNode): string | null => {
            if (disposal) return '22';
            for (const rule of FLOW_RULES)
              if (
                rule.direction === direction &&
                rule.accounts?.some((n) => a.number?.startsWith(n))
              )
                return rule.indicator;
            const code = catCode(a);
            if (!code) return null;
            for (const rule of FLOW_RULES)
              if (
                rule.direction === direction &&
                rule.categories?.includes(code)
              )
                return rule.indicator;
            return null;
          };
          const own: { indicator: string | null; amount: number }[] = [];
          const follow: number[] = [];
          for (const c of counter) {
            const amount = s * c.net;
            if (!disposal && isFollower(c.account)) follow.push(amount);
            else own.push({ indicator: indicatorOf(c.account), amount });
          }
          let followTotal = follow.reduce((a, b) => a + b, 0);
          // A follower with no goods line to follow is classified by itself.
          if (!own.length) {
            for (const c of counter)
              if (isFollower(c.account))
                own.push({
                  indicator: indicatorOf(c.account),
                  amount: s * c.net,
                });
            followTotal = 0;
          }
          const classified = own.filter((o) => o.indicator !== null);
          const base = classified.reduce(
            (sum, o) => sum + Math.abs(o.amount),
            0,
          );
          for (const o of own) {
            if (o.indicator === null) {
              perColumn[column.key].unclassifiedTotal += s * o.amount;
              unclassified.push({
                kind: 'voucher',
                id: id.split('\u0000')[1],
                label: id.split('\u0000')[0],
                amount: env.round(s * o.amount),
              });
            } else
              totals.set(
                o.indicator,
                (totals.get(o.indicator) ?? 0) + o.amount,
              );
          }
          if (followTotal) {
            if (base > 0) {
              let left = followTotal;
              classified.forEach((o, index) => {
                const part =
                  index === classified.length - 1
                    ? left
                    : env.round((followTotal * Math.abs(o.amount)) / base);
                left -= part;
                totals.set(
                  o.indicator!,
                  (totals.get(o.indicator!) ?? 0) + part,
                );
              });
            } else {
              perColumn[column.key].unclassifiedTotal += s * followTotal;
              unclassified.push({
                kind: 'voucher',
                id: id.split('\u0000')[1],
                label: id.split('\u0000')[0],
                amount: env.round(s * followTotal),
              });
            }
          }
        }
      }
      return perColumn;
    });
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      const one = result[column.key];
      if (params.indicator === 'unclassified')
        out[column.key] = {
          value: env.round(one.unclassifiedTotal),
          details: one.unclassified.slice(0, DETAILS_MAX),
        };
      else
        out[column.key] = {
          value: env.round(one.totals.get(params.indicator) ?? 0),
        };
    }
    return out;
  },
  drill(params, column) {
    return {
      screen: 'journalList',
      filters: {
        indicator: params.indicator,
        from: column.from,
        to: column.to,
      },
    };
  },
};

/**
 * 6.5.7 `tt99.fxRevaluation` (B17, gd3-ngoai-te.md 3.1): the exchange gain or loss the period-end revaluation and the exchange gain or loss
 * journals of payments put on the books. It reads the ledger rows on the exchange accounts (515, 635 and the company's unrealized
 * account) of the journal entries of the two voucher types `exchangeRateRevaluation` and `exchangeGainOrLoss`; `gain` is what they
 * credit, `loss` what they debit, `net` the first less the second. `scope = cash` takes the journals that touch a cash or bank account
 * (the effect of the rate on the cash, code 61), `nonCash` all the others (code 04). Deviation: ERPNext has no such source; this is
 * erp2's own reading of the statement, and the unrealized account is counted though TT99 shows it in equity.
 */
const fxSchema = z.object({
  scope: z.enum(['cash', 'nonCash']),
  kind: z.enum(['gain', 'loss', 'net']),
});
export const fxRevaluation: CustomSource<z.infer<typeof fxSchema>> = {
  name: 'tt99.fxRevaluation',
  schema: fxSchema,
  async compute(env, params) {
    const read = await env.once('fxRevaluation', async () => {
      const company = await env.ctx
        .knex('companies')
        .first<Record<string, unknown> | undefined>('unrealized_exchange_gain_loss_account');
      const unrealized = (company?.unrealized_exchange_gain_loss_account as string | null) ?? null;
      const cashJournals = env.ctx
        .knex('journal_entry_accounts as jea')
        .join('accounts as ca', 'ca.id', 'jea.account')
        .whereIn('ca.account_type', ['cash', 'bank'])
        .select('jea.document_id');
      const query = env.ctx
        .knex(`${GL} as g`)
        .join('journal_entries as je', 'je.id', 'g.voucher_no')
        .where('g.voucher_type', 'journalEntry')
        .where('g.is_cancelled', false)
        .whereIn('je.voucher_type', ['exchangeRateRevaluation', 'exchangeGainOrLoss'])
        .whereIn(
          'g.account',
          env.ctx
            .knex('accounts')
            .select('id')
            .where('is_group', false)
            .where(function () {
              this.where('account_number', 'like', '515%').orWhere('account_number', 'like', '635%');
              if (unrealized) this.orWhere('id', unrealized);
            }),
        )
        .select(
          env.ctx.knex.raw('CASE WHEN g.voucher_no IN (?) THEN 1 ELSE 0 END AS is_cash', [cashJournals]),
        );
      for (const column of env.columns)
        query.select(
          env.ctx.knex.raw(
            `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.credit ELSE 0 END), 0) AS "g_${column.key}"`,
            [column.from, column.to],
          ),
          env.ctx.knex.raw(
            `COALESCE(SUM(CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.debit ELSE 0 END), 0) AS "l_${column.key}"`,
            [column.from, column.to],
          ),
        );
      // By voucher: the cash flag is a function of it, and PostgreSQL wants the column the flag reads in the GROUP BY.
      query.groupBy('g.voucher_no');
      return (await query) as Record<string, unknown>[];
    });
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      let gain = 0;
      let loss = 0;
      for (const row of read) {
        if ((Number(row.is_cash) === 1) !== (params.scope === 'cash')) continue;
        gain += Number(row[`g_${column.key}`] ?? 0);
        loss += Number(row[`l_${column.key}`] ?? 0);
      }
      const value = params.kind === 'gain' ? gain : params.kind === 'loss' ? loss : gain - loss;
      out[column.key] = { value: env.round(value) };
    }
    return out;
  },
  drill: () => null,
};

/** 6.5.7 `tt99.disposalGainLoss`. */
const disposalSchema = z.object({});
const DISPOSAL_COUNTER = [
  'TT99-222',
  'TT99-225',
  'TT99-228',
  'TT99-241',
  'TT99-261',
  'TT99-262',
  'TT99-263',
  'TT99-123',
  'TT99-265',
];
export const disposalGainLoss: CustomSource<z.infer<typeof disposalSchema>> = {
  name: 'tt99.disposalGainLoss',
  schema: disposalSchema,
  async compute(env) {
    const counterIds = env.accounts
      .filter(
        (a) =>
          !a.isGroup &&
          DISPOSAL_COUNTER.includes(
            codeOf(env.categories.get(a.id) ?? null) ?? '',
          ),
      )
      .map((a) => a.id);
    const read = await env.once('disposal', () =>
      glByColumns(
        env,
        (query) => {
          query
            .whereNot('g.voucher_type', 'periodClosingVoucher')
            .where('g.is_opening', false)
            .whereIn(
              'g.account',
              env.ctx
                .knex('accounts')
                .select('id')
                .where('is_group', false)
                .where(function () {
                  this.where('account_number', 'like', '711%')
                    .orWhere('account_number', 'like', '811%')
                    .orWhere('account_number', 'like', '632%');
                }),
            );
          if (counterIds.length) hasCounter(query, env, counterIds, false);
          else query.whereRaw('1 = 0');
        },
        env.columns,
        true,
      ),
    );
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      let total = 0;
      for (const row of read.values()) total += row[column.key] ?? 0;
      out[column.key] = { value: env.round(total) };
    }
    return out;
  },
  drill: () => null,
};

/** 6.5.7 `tt99.profitBeforeTax`: `ms_50` of B02 for the same columns. */
const pbtSchema = z.object({});
export const B02_TEMPLATE = 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh';
export const profitBeforeTax: CustomSource<z.infer<typeof pbtSchema>> = {
  name: 'tt99.profitBeforeTax',
  schema: pbtSchema,
  async compute(env) {
    const values = await env.otherTemplate(B02_TEMPLATE);
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns)
      out[column.key] = { value: env.round(values[column.key] ?? 0) };
    return out;
  },
  drill: () => null,
};

export const TT99_SOURCES: readonly CustomSource<never>[] = [
  partyBalance,
  balanceBySide,
  plMovement,
  unclosedProfit,
  accountMovement,
  cashDirect,
  fxRevaluation,
  disposalGainLoss,
  profitBeforeTax,
] as unknown as readonly CustomSource<never>[];

/** Kept for the engine's check of accounts without a category: the numbers a statement may leave unassigned. */
export const UNASSIGNED_EXEMPT = (number: string | null): boolean =>
  !!number &&
  (number === '911' || number === '33882' || /^62[1-7]/.test(number));
