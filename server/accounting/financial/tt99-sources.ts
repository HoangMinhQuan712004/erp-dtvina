import { z } from 'zod';

import { applyFinanceBook } from '../reports/finance-book.js';
import { applyDimensionFilters } from '../reports/dimension-filter.js';
import { dateText } from '../records.js';
import {
  GL,
  PLE,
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
import {
  FLOW_PROFILES,
  frameworkParam,
  type FlowProfile,
} from './flow-profiles.js';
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
              .groupBy('party_type', 'party'),
          );
        },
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
                ]),
            );
          },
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
        details: details,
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
  /** Accounts (by number prefix) a line leaves out though their category is listed: the guidance of a line names some accounts of a shared category only. */
  excludeAccounts: numberList.optional(),
  /** Accounts (by number prefix) a line takes though their category is not listed: "số dư Có chi tiết TK 138" of B01-DN code 320. */
  includeAccounts: numberList.optional(),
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
      const skipped = new Set(
        params.excludeAccounts
          ? byNumber(env, params.excludeAccounts).map((a) => a.id)
          : [],
      );
      const listed = env.leavesOf(params.categories);
      const seen = new Set(listed.map((a) => a.id));
      const leaves = [
        ...listed,
        ...(params.includeAccounts
          ? byNumber(env, params.includeAccounts).filter((a) => !seen.has(a.id))
          : []),
      ].filter((account) => !skipped.has(account.id));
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
  /** Keep only the vouchers that have a line on one of these accounts (by number): B02-DNN code 02, "Nợ 511 đối ứng Có 111, 112, 131". */
  requireCounter: numberList.optional(),
});
const plVariant = (
  env: RunEnv,
  params: z.infer<typeof plMovementSchema>,
): MovementVariant => ({
  family: 'pl',
  counter: byNumber(env, params.excludeCounter).map((a) => a.id),
  excludeRevaluation: params.excludeRevaluation,
  requireCounter: params.requireCounter
    ? byNumber(env, params.requireCounter).map((a) => a.id)
    : undefined,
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
            ? // With requireCounter the kept vouchers are the ones that debit the account against a cash/receivable account
              // (B02-DNN code 02): only the debit is the reduction, the credit of a sale that touches 131 is not netted off.
              params.requireCounter
              ? debit
              : debit - credit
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

/**
 * Supplier payables of the investing activity (B03 guidance, Công báo 1581 + 1582 tr. 25 đến 26, indicator 21 "Tiền chi để mua sắm, xây dựng
 * TSCĐ và các tài sản dài hạn khác"): the indicator "phản ánh ... số tiền đã trả để trả nợ người bán trong kỳ liên quan trực tiếp tới việc mua sắm,
 * đầu tư XDCB" and "không bao gồm ... giá trị TSCĐ, BĐSĐT, XDCB tăng trong kỳ nhưng chưa được trả bằng tiền"; its data is "sổ kế toán Tài khoản
 * 331 (chi tiết khoản ứng trước hoặc trả nợ cho nhà thầu XDCB, trả nợ cho người bán TSCĐ, BĐSĐT), sau khi đối chiếu với sổ kế toán các Tài khoản
 * 211, 213, 217, 241". So a payable that buys one of those accounts is not an operating payable (indicator "Tăng, giảm các khoản phải trả", code 11
 * of the indirect form): it is the voucher that credits a supplier payable and debits one of the four, and the payments and notes that settle
 * it (`against_voucher` of the ledger line is that voucher). The company that keeps a detail account group for it (category TT99-B03DT) keeps
 * working as before, through `excludeCategories`. Not decided here: an advance to a supplier that names no voucher (it stays operating), and 242.
 */

const voucherKey = (type: unknown, no: unknown): string =>
  `${str(type)}\u0000${str(no)}`;

/** The vouchers (type and number, as keys) up to a day that bought an investing asset on a supplier's account. */
async function investingInvoices(
  env: RunEnv,
  upTo: string,
  profile: FlowProfile,
  kind: 'fixed' | 'financial' | 'financialSale' = 'fixed',
): Promise<Set<string>> {
  if (kind === 'financialSale') return financialSales(env, upTo, profile);
  return env.once(`investingInvoices:${profile.key}:${kind}:${upTo}`, async () => {
    const categoryOf = (a: AccountNode): string | null =>
      (env.categories.get(a.id) ?? '').split(' ')[0] || null;
    const assets = env.accounts
      .filter(
        (a) =>
          !a.isGroup &&
          (kind === 'fixed'
            ? profile.investingAssets
            : profile.financialInvestments
          ).includes(categoryOf(a) ?? ''),
      )
      .map((a) => a.id);
    const payables = env.accounts
      .filter((a) => !a.isGroup && categoryOf(a) === profile.supplierPayable)
      .map((a) => a.id);
    if (!assets.length || !payables.length) return new Set<string>();
    env.statements += 1;
    const rows = await rowsOf(
      env.ctx
        .knex(`${GL} as g`)
        .distinct('g.voucher_type', 'g.voucher_no')
        .where('g.is_cancelled', false)
        .where('g.is_opening', false)
        .where('g.posting_date', '<=', upTo)
        .whereIn('g.account', payables)
        .where('g.credit', '>', 0)
        .whereExists(function (this: import('knex').Knex.QueryBuilder) {
          this.select(env.ctx.knex.raw('1'))
            .from(`${GL} as k`)
            .whereRaw(
              'k.voucher_type = g.voucher_type AND k.voucher_no = g.voucher_no',
            )
            .where('k.is_cancelled', false)
            .where('k.debit', '>', 0)
            .whereIn('k.account', assets);
        }),
    );
    return new Set(rows.map((r) => voucherKey(r.voucher_type, r.voucher_no)));
  });
}

/** The vouchers up to a day that sold a financial investment on a customer's account (Nợ 131, Có 121, 128, 221, 222, 228...). */
async function financialSales(
  env: RunEnv,
  upTo: string,
  profile: FlowProfile,
): Promise<Set<string>> {
  return env.once(`financialSales:${profile.key}:${upTo}`, async () => {
    const categoryOf = (a: AccountNode): string | null =>
      (env.categories.get(a.id) ?? '').split(' ')[0] || null;
    const assets = env.accounts
      .filter(
        (a) =>
          !a.isGroup &&
          profile.financialInvestments.includes(categoryOf(a) ?? ''),
      )
      .map((a) => a.id);
    const receivables = env.accounts
      .filter((a) => !a.isGroup && categoryOf(a) === profile.customerReceivable)
      .map((a) => a.id);
    if (!assets.length || !receivables.length) return new Set<string>();
    env.statements += 1;
    const rows = await rowsOf(
      env.ctx
        .knex(`${GL} as g`)
        .distinct('g.voucher_type', 'g.voucher_no')
        .where('g.is_cancelled', false)
        .where('g.is_opening', false)
        .where('g.posting_date', '<=', upTo)
        .whereIn('g.account', receivables)
        .where('g.debit', '>', 0)
        .whereExists(function (this: import('knex').Knex.QueryBuilder) {
          this.select(env.ctx.knex.raw('1'))
            .from(`${GL} as k`)
            .whereRaw(
              'k.voucher_type = g.voucher_type AND k.voucher_no = g.voucher_no',
            )
            .where('k.is_cancelled', false)
            .where('k.credit', '>', 0)
            .whereIn('k.account', assets);
        }),
    );
    return new Set(rows.map((r) => voucherKey(r.voucher_type, r.voucher_no)));
  });
}

/**
 * Debit and credit of the lines of the accounts given that belong to an investing voucher, in a column's days: the supplier-payable lines of
 * an invoice that bought a fixed asset or a financial investment, and the customer-receivable lines of a sale of a financial investment.
 */
async function investingPayableMovement(
  env: RunEnv,
  accounts: readonly AccountNode[],
  column: EngineColumn,
  profile: FlowProfile,
): Promise<{ debit: number; credit: number }> {
  const categoryOf = (a: AccountNode): string | null =>
    (env.categories.get(a.id) ?? '').split(' ')[0] || null;
  const payables = accounts
    .filter((a) => categoryOf(a) === profile.supplierPayable)
    .map((a) => a.id);
  const receivables = accounts
    .filter((a) => categoryOf(a) === profile.customerReceivable)
    .map((a) => a.id);
  const bought = new Set([
    ...(await investingInvoices(env, column.to, profile, 'fixed')),
    ...(await investingInvoices(env, column.to, profile, 'financial')),
  ]);
  const sold = await investingInvoices(env, column.to, profile, 'financialSale');
  let debit = 0;
  let credit = 0;
  for (const [ids, invoices] of [
    [payables, bought],
    [receivables, sold],
  ] as const) {
    if (!ids.length || !invoices.size) continue;
    env.statements += 1;
    const rows = await rowsOf(
      env.ctx
        .knex(GL)
        .select(
          'voucher_type',
          'voucher_no',
          'against_voucher_type',
          'against_voucher',
        )
        .sum({ d: 'debit', c: 'credit' })
        .where('is_cancelled', false)
        .where('is_opening', false)
        .whereNot('voucher_type', 'periodClosingVoucher')
        .where('posting_date', '>=', column.from)
        .where('posting_date', '<=', column.to)
        .whereIn('account', ids)
        .groupBy(
          'voucher_type',
          'voucher_no',
          'against_voucher_type',
          'against_voucher',
        ),
    );
    for (const row of rows)
      if (
        invoices.has(voucherKey(row.voucher_type, row.voucher_no)) ||
        invoices.has(voucherKey(row.against_voucher_type, row.against_voucher))
      ) {
        debit += sumOf(row.d);
        credit += sumOf(row.c);
      }
  }
  return { debit, credit };
}

/** The party-level debit part of a payable account and credit part of a receivable account to a day (payment ledger sign: debit positive). */
async function advanceBalance(
  env: RunEnv,
  receivable: readonly string[],
  payable: readonly string[],
  asAt: string,
): Promise<number> {
  return env.once(`advanceBalance:${receivable.join(',')}|${payable.join(',')}:${asAt}`, async () => {
    let total = 0;
    for (const [ids, wanted] of [
      [receivable, -1],
      [payable, 1],
    ] as const) {
      if (!ids.length) continue;
      env.statements += 1;
      const rows = await rowsOf(
        env.ctx
          .knex(PLE)
          .select('party_type', 'party')
          .sum({ net: env.ctx.knex.raw(DEBIT_POSITIVE) })
          .where('delinked', false)
          .whereIn('account', [...ids])
          .where('posting_date', '<=', asAt)
          .groupBy('party_type', 'party'),
      );
      for (const row of rows) {
        const net = env.round(sumOf(row.net));
        if (sign(net) === wanted) total += Math.abs(net);
      }
    }
    return total;
  });
}
const dayBefore = (day: string): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};
async function advanceChange(
  env: RunEnv,
  advances: { receivable: readonly string[]; payable: readonly string[] },
  column: { from: string; to: string },
): Promise<number> {
  const receivable = env.leavesOf(advances.receivable).map((a) => a.id);
  const payable = env.leavesOf(advances.payable).map((a) => a.id);
  const end = await advanceBalance(env, receivable, payable, column.to);
  const start = await advanceBalance(env, receivable, payable, dayBefore(column.from));
  return end - start;
}

/** 6.5.5 `tt99.accountMovement`. */
const accountMovementSchema = z.object({
  categories: categoryList,
  excludeCategories: z.array(z.string()).default([]),
  excludeAccounts: numberList.default([]),
  excludeCounterAccounts: numberList.default([]),
  side: z.enum(['debit_minus_credit', 'credit_minus_debit', 'debit', 'credit']),
  counterRoot: z.enum(['expense', 'income']).optional(),
  /** Leave out the supplier-payable lines of investing invoices (see {@link investingInvoices}). */
  excludeInvestingPayables: z.boolean().default(false),
  /** Which regime's category codes name the investing assets and the supplier payables. */
  framework: frameworkParam,
  /**
   * The change of the "wrong side" balances: B03 code 09 (10 of Circular 133) takes the supplier accounts with a debit balance (advances
   * paid) and code 11 (12) the customer accounts with a credit balance (advances received). Both lines get the same addend, the change
   * of those balances by party over the period, so each guidance line reads what it names (Công báo 1581 + 1582, B03 mã 09 and 11).
   */
  advances: z
    .object({ receivable: categoryList, payable: categoryList })
    .optional(),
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
      if (params.excludeInvestingPayables) {
        const investing = await investingPayableMovement(
          env,
          accounts,
          column,
          FLOW_PROFILES[params.framework],
        );
        debit -= investing.debit;
        credit -= investing.credit;
      }
      let value =
        params.side === 'debit'
          ? debit
          : params.side === 'credit'
            ? credit
            : params.side === 'debit_minus_credit'
              ? debit - credit
              : credit - debit;
      if (params.advances)
        value += await advanceChange(env, params.advances, column);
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

const codeOf = (category: string | null): string | null =>
  category ? category.split(' ')[0] : null;

const cashDirectSchema = z.object({
  indicator: z.string().regex(/^(\d{2}|unclassified)$/),
  framework: frameworkParam,
});
export const cashDirect: CustomSource<z.infer<typeof cashDirectSchema>> = {
  name: 'tt99.cashDirect',
  schema: cashDirectSchema,
  async compute(env, params) {
    const profile = FLOW_PROFILES[params.framework];
    const result = await env.once(`cashDirect:${profile.key}`, async () => {
      const cash = env.accounts.filter(
        (a) =>
          !a.isGroup &&
          profile.cash.includes(codeOf(env.categories.get(a.id) ?? null) ?? ''),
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
            'g.against_voucher_type',
            'g.against_voucher',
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
          .orderBy(['g.voucher_type', 'g.voucher_no']);
        const lines = await rowsOf(query);
        const investing = await investingInvoices(env, column.to, profile);
        const financial = await investingInvoices(env, column.to, profile, 'financial');
        const financialSale = await investingInvoices(env, column.to, profile, 'financialSale');
        const byVoucher = new Map<string, typeof lines>();
        for (const line of lines) {
          const id = `${str(line.voucher_type)}\u0000${str(line.voucher_no)}`;
          let list = byVoucher.get(id);
          if (!list) byVoucher.set(id, (list = []));
          list.push(line);
        }
        for (const [id, voucher] of byVoucher) {
          let cashNet = 0;
          const counter: {
            account: AccountNode;
            net: number;
            investing: string | null;
          }[] = [];
          for (const line of voucher) {
            const net = sumOf(line.credit) - sumOf(line.debit);
            const account = env.accounts.find(
              (a) => a.id === str(line.account),
            );
            if (cashIds.has(str(line.account))) cashNet -= net;
            else if (account)
              counter.push({
                account,
                net,
                // A line on a supplier's account that settles an invoice which bought an investing asset (indicator 21's guidance), or a
                // financial investment (25 of Circular 99, 23 of Circular 133); a line on a customer's account that collects the sale of a
                // financial investment (26, 24). Công báo 1581 + 1582, B03 guidance of those indicators.
                investing: (() => {
                  const key = voucherKey(line.against_voucher_type, line.against_voucher);
                  const category = codeOf(env.categories.get(account.id) ?? null);
                  if (category === profile.supplierPayable) {
                    if (investing.has(key)) return '21';
                    if (financial.has(key)) return profile.financialOut;
                  }
                  if (category === profile.customerReceivable && financialSale.has(key))
                    return profile.financialIn;
                  return null;
                })(),
              });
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
              profile.disposalCategories.includes(catCode(c.account) ?? ''),
            );
          const isFollower = (a: AccountNode): boolean =>
            profile.followerCategories.includes(catCode(a) ?? '') ||
            profile.isTaxFollower(catCode(a), a);
          const indicatorOf = (
            a: AccountNode,
            investing: string | null = null,
          ): string | null => {
            if (disposal) return '22';
            // Money paid to a supplier for an investing invoice: indicator 21 (Công báo 1581 + 1582 tr. 26, "trả nợ người bán ... mua sắm, đầu tư XDCB").
            if (investing && direction === (investing === profile.financialIn ? 'in' : 'out'))
              return investing;
            for (const rule of profile.rules)
              if (
                rule.direction === direction &&
                rule.accounts?.some((n) => a.number?.startsWith(n))
              )
                return rule.indicator;
            const code = catCode(a);
            if (code)
              for (const rule of profile.rules)
                if (
                  rule.direction === direction &&
                  rule.categories?.includes(code)
                )
                  return rule.indicator;
            // What no rule names is the rest of the operating cash: guidance 4.1 for code 06 ("tiền đã thu từ các khoản khác từ hoạt động
            // kinh doanh, ngoài khoản tiền thu được phản ánh ở Mã số 01 ... và sổ kế toán các tài khoản khác có liên quan") and for code 07
            // ("tiền đã chi cho các khoản khác, ngoài các khoản ... ở Mã số 02, 03, 04, 05 ... và các Tài khoản liên quan khác"). The form
            // has no "Chưa phân loại" line, so nothing is left outside it and code 70 stays equal to the cash on the balance sheet.
            return direction === 'in' ? '06' : '07';
          };
          const own: { indicator: string | null; amount: number }[] = [];
          const follow: number[] = [];
          for (const c of counter) {
            const amount = s * c.net;
            if (!disposal && isFollower(c.account)) follow.push(amount);
            else
              own.push({
                indicator: indicatorOf(c.account, c.investing),
                amount,
              });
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
          details: one.unclassified,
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
        .first<Record<string, unknown> | undefined>(
          'unrealized_exchange_gain_loss_account',
        );
      const unrealized =
        (company?.unrealized_exchange_gain_loss_account as string | null) ??
        null;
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
        .whereIn('je.voucher_type', [
          'exchangeRateRevaluation',
          'exchangeGainOrLoss',
        ])
        .whereIn(
          'g.account',
          env.ctx
            .knex('accounts')
            .select('id')
            .where('is_group', false)
            .where(function () {
              this.where('account_number', 'like', '515%').orWhere(
                'account_number',
                'like',
                '635%',
              );
              if (unrealized) this.orWhere('id', unrealized);
            }),
        )
        .select(
          env.ctx.knex.raw(
            'CASE WHEN g.voucher_no IN (?) THEN 1 ELSE 0 END AS is_cash',
            [cashJournals],
          ),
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
      const value =
        params.kind === 'gain'
          ? gain
          : params.kind === 'loss'
            ? loss
            : gain - loss;
      out[column.key] = { value: env.round(value) };
    }
    return out;
  },
  drill: () => null,
};

/** 6.5.7 `tt99.disposalGainLoss`. */
const disposalSchema = z.object({ framework: frameworkParam });
export const disposalGainLoss: CustomSource<z.infer<typeof disposalSchema>> = {
  name: 'tt99.disposalGainLoss',
  schema: disposalSchema,
  async compute(env, params) {
    const counterIds = env.accounts
      .filter(
        (a) =>
          !a.isGroup &&
          FLOW_PROFILES[params.framework].disposalCounter.includes(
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

/**
 * `tt99.disposalSplit`: B02 code "Thu nhập khác" (kind income) and "Chi phí khác" (kind expense). The guidance of both frameworks: a
 * disposal of fixed assets shows only the difference, in the income line when the proceeds exceed the remaining value and the costs,
 * in the expense line when they fall short. The circular books the sale gross (Có 711 the price, Nợ 811 the remaining value: Phụ lục II,
 * TK 711 and 811, "Hạch toán nghiệp vụ nhượng bán, thanh lý TSCĐ"), so the line is the ordinary movement of the vouchers that are not
 * disposals plus, voucher by voucher, the net of the 711 and 811 lines of a disposal voucher on the side it falls. A disposal voucher
 * is one with a line on an asset account of the regime (`disposalCounter` of the flow profile).
 */
interface DisposalLine {
  readonly key: string;
  readonly disposal: boolean;
  readonly account: string;
  readonly nets: number[];
}
const disposalSplitSchema = z.object({
  kind: z.enum(['income', 'expense']),
  categories: categoryList,
  framework: frameworkParam,
});
export const disposalSplit: CustomSource<z.infer<typeof disposalSplitSchema>> =
  {
    name: 'tt99.disposalSplit',
    schema: disposalSplitSchema,
    async compute(env, params) {
      const counterIds = env.accounts
        .filter(
          (a) =>
            !a.isGroup &&
            FLOW_PROFILES[params.framework].disposalCounter.includes(
              codeOf(env.categories.get(a.id) ?? null) ?? '',
            ),
        )
        .map((a) => a.id);
      const read = await movementOf(env, {
        family: 'pl',
        counter: [
          ...byNumber(env, ['911']).map((a) => a.id),
          ...counterIds,
        ],
        excludeRevaluation: false,
      });
      const accounts = env.leavesOf(params.categories);
      const ids = new Set(accounts.map((a) => a.id));
      // The 711 and 811 lines of the disposals, grouped by asset: a line belongs to an asset when it names it (`against_voucher_type`
      // = 'asset') or when it is the line of a sold card of a sales invoice (`voucher_detail_no` is the invoice row that names the asset);
      // the rest of a disposal voucher is one group of its own. The price in one voucher and the cost of disposal in another voucher
      // that names the same asset meet in one group, and the group gives the difference.
      const lines: DisposalLine[] = await env.once(
        `disposalGroups:${params.framework}`,
        async () => {
          const query = env.ctx
            .knex(`${GL} as g`)
            .leftJoin('sales_invoice_items as si', function () {
              this.on('si.id', 'g.voucher_detail_no').andOnVal(
                'g.voucher_type',
                'salesInvoice',
              );
            })
            .select(
              'g.voucher_type',
              'g.voucher_no',
              'g.against_voucher_type',
              'g.against_voucher',
              'g.account',
              'si.asset as invoice_asset',
            )
            .where('g.is_cancelled', false)
            .where('g.is_opening', false)
            .whereNot('g.voucher_type', 'periodClosingVoucher')
            .whereIn(
              'g.account',
              env.ctx
                .knex('accounts')
                .select('id')
                .where('is_group', false)
                .where(function () {
                  this.where('account_number', 'like', '711%').orWhere(
                    'account_number',
                    'like',
                    '811%',
                  );
                }),
            );
          if (counterIds.length)
            query.select(
              env.ctx.knex.raw(
                `CASE WHEN EXISTS (SELECT 1 FROM ${GL} k WHERE k.voucher_type = g.voucher_type AND k.voucher_no = g.voucher_no AND k.is_cancelled = ? AND k.account IN (${counterIds.map(() => '?').join(', ')})) THEN 1 ELSE 0 END AS disposal`,
                [false, ...counterIds],
              ),
            );
          else query.select(env.ctx.knex.raw('0 AS disposal'));
          let lower = env.columns[0].from;
          let upper = env.columns[0].to;
          for (const column of env.columns) {
            if (column.from < lower) lower = column.from;
            if (column.to > upper) upper = column.to;
            query.select(
              env.ctx.knex.raw(
                `CASE WHEN g.posting_date >= ? AND g.posting_date <= ? THEN g.credit - g.debit ELSE 0 END AS "${column.key}"`,
                [column.from, column.to],
              ),
            );
          }
          query
            .where('g.posting_date', '>=', lower)
            .where('g.posting_date', '<=', upper);
          if (env.scope.costCenters?.length)
            query.whereIn('g.cost_center', [...env.scope.costCenters]);
          applyDimensionFilters(query, env.scope.dimensions, 'g');
          applyFinanceBook(query, env.scope.book, 'g');
          env.statements += 1;
          const out: DisposalLine[] = [];
          for (const row of await rowsOf(query)) {
            const asset =
              str(row.invoice_asset) ||
              (str(row.against_voucher_type) === 'asset'
                ? str(row.against_voucher)
                : '');
            if (Number(row.disposal) !== 1 && !asset) continue;
            const key = asset
              ? `asset:${asset}`
              : `voucher:${str(row.voucher_type)}:${str(row.voucher_no)}`;
            out.push({
              key,
              disposal: Number(row.disposal) === 1,
              account: str(row.account),
              nets: env.columns.map((column) => sumOf(row[column.key])),
            });
          }
          return out;
        },
      );
      const out: Record<string, SourceValue> = {};
      for (const column of env.columns) {
        let base = 0;
        for (const account of accounts) {
          const row = read.get(account.id);
          const credit = row?.[`c_${column.key}`] ?? 0;
          const debit = row?.[`d_${column.key}`] ?? 0;
          base += params.kind === 'income' ? credit - debit : debit - credit;
        }
        let part = 0;
        const at = env.columns.indexOf(column);
        const sign = params.kind === 'income' ? 1 : -1;
        const groups = new Map<string, number>();
        for (const line of lines) {
          groups.set(line.key, (groups.get(line.key) ?? 0) + line.nets[at]);
          // A line of an asset that is not in a disposal voucher is in `base` as an ordinary movement: it moves to its group.
          if (!line.disposal && ids.has(line.account)) base -= sign * line.nets[at];
        }
        for (const net of groups.values()) part += Math.max(sign * net, 0);
        out[column.key] = { value: env.round(base + part) };
      }
      return out;
    },
    drill: () => null,
  };

/**
 * `tt99.fxSplit`: B02-DN codes 22 and 23. The guidance: when the gains on revaluing the foreign-currency monetary items at period end
 * exceed the losses, only the net gain is shown, on the financial income line; when the losses exceed the gains only the net loss, on
 * the financial expense line. The line is the ordinary movement without the revaluation vouchers plus the net of the revaluation
 * vouchers on the side it falls.
 */
const fxSplitSchema = z.object({
  kind: z.enum(['income', 'expense']),
  incomeCategories: categoryList,
  expenseCategories: categoryList,
});
export const fxSplit: CustomSource<z.infer<typeof fxSplitSchema>> = {
  name: 'tt99.fxSplit',
  schema: fxSplitSchema,
  async compute(env, params) {
    const counter = byNumber(env, ['911']).map((a) => a.id);
    const all = await movementOf(env, {
      family: 'pl',
      counter,
      excludeRevaluation: false,
    });
    const non = await movementOf(env, {
      family: 'pl',
      counter,
      excludeRevaluation: true,
    });
    const income = env.leavesOf(params.incomeCategories);
    const expense = env.leavesOf(params.expenseCategories);
    const sum = (
      read: Map<string, Record<string, number>>,
      accounts: AccountNode[],
      column: string,
      sign: 1 | -1,
    ): number =>
      accounts.reduce(
        (total, a) =>
          total +
          sign *
            ((read.get(a.id)?.[`c_${column}`] ?? 0) -
              (read.get(a.id)?.[`d_${column}`] ?? 0)),
        0,
      );
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      const net =
        sum(all, income, column.key, 1) -
        sum(non, income, column.key, 1) +
        (sum(all, expense, column.key, 1) - sum(non, expense, column.key, 1));
      const base =
        params.kind === 'income'
          ? sum(non, income, column.key, 1)
          : sum(non, expense, column.key, -1);
      const part = params.kind === 'income' ? Math.max(net, 0) : Math.max(-net, 0);
      out[column.key] = { value: env.round(base + part) };
    }
    return out;
  },
  drill: () => null,
};

/** 6.5.7 `tt99.profitBeforeTax`: `ms_50` of B02 for the same columns. */
const pbtSchema = z.object({ framework: frameworkParam });
export const profitBeforeTax: CustomSource<z.infer<typeof pbtSchema>> = {
  name: 'tt99.profitBeforeTax',
  schema: pbtSchema,
  async compute(env, params) {
    const values = await env.otherTemplate(
      FLOW_PROFILES[params.framework].b02Template,
    );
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
  disposalSplit,
  fxSplit,
] as unknown as readonly CustomSource<never>[];

/**
 * The names the nine sources are registered under: `tt99.*` (what the templates of Circular 99 and every template already saved say) and the
 * neutral `fs.*` (docs/design/accounting-fields/tt133.md 6.1), the same code under both names. The sources that depend on the regime take a
 * `framework` parameter whose default is `tt99`, so a `tt99.X` call reads exactly as it did before the second regime.
 */
export const FS_SOURCES: readonly CustomSource<never>[] = (
  TT99_SOURCES as readonly CustomSource<unknown>[]
).map((source) => ({
  ...source,
  name: source.name.replace(/^tt99\./u, 'fs.'),
})) as unknown as readonly CustomSource<never>[];

/** The accounts a statutory statement may leave without a category (the engine's check), by regime. */
export const unassignedExempt = (
  framework: 'tt99' | 'tt133',
  number: string | null,
): boolean => FLOW_PROFILES[framework].unassignedExempt(number);
