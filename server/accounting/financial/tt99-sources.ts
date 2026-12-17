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
import {
  cycleMonths,
  limitOf,
  loadTerms,
  numberStarts,
  scheduleSplit,
  termOf,
  type Shares,
} from './account-terms.js';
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

/**
 * One line of the payment ledger per party, voucher and due date up to a day (a debit positive): the claims that are still open by due date.
 * Cách lấy số: kỳ hạn còn lại tính theo từng kỳ trả (từng dòng sổ mang ngày đến hạn của chứng từ), không gom `MIN(due_date)` theo chứng từ;
 * phiếu ứng trước mang ngày dự kiến giao nhận. A payment that names the voucher it settles takes the earliest claim first.
 */
interface PartyTerm {
  readonly balance: number;
  /** What falls due after the limit. */
  readonly long: number;
  /** The claims with no due date (an advance without an expected delivery day, a ledger line without one), by account. */
  readonly undated: ReadonlyMap<string, number>;
}
async function partySplit(
  env: RunEnv,
  accounts: readonly string[],
  asAt: string,
  wanted: 1 | -1,
  limit: string,
): Promise<ReadonlyMap<string, PartyTerm>> {
  return env.once(
    `partySplit:${accounts.join(',')}:${asAt}:${wanted}:${limit}`,
    async () => {
      env.statements += 1;
      const rows = await rowsOf(
        env.ctx
          .knex(PLE)
          .select(
            'party_type',
            'party',
            'account',
            'against_voucher_type',
            'against_voucher_no',
            'due_date',
          )
          .sum({ net: env.ctx.knex.raw(DEBIT_POSITIVE) })
          .where('delinked', false)
          .whereIn('account', [...accounts])
          .where('posting_date', '<=', asAt)
          .groupBy(
            'party_type',
            'party',
            'account',
            'against_voucher_type',
            'against_voucher_no',
            'due_date',
          ),
      );
      const cutoff = 0.5 / 10 ** env.precision;
      interface Item {
        account: string;
        due: string | null;
        net: number;
      }
      const parties = new Map<string, Map<string, Item[]>>();
      for (const row of rows) {
        const party = `${str(row.party_type)}\u0000${str(row.party)}`;
        const voucher = `${str(row.against_voucher_type)}\u0000${str(row.against_voucher_no)}`;
        let vouchers = parties.get(party);
        if (!vouchers)
          parties.set(party, (vouchers = new Map<string, Item[]>()));
        let items = vouchers.get(voucher);
        if (!items) vouchers.set(voucher, (items = []));
        items.push({
          account: str(row.account),
          due: dateText(row.due_date),
          net: sumOf(row.net),
        });
      }
      const out = new Map<string, PartyTerm>();
      for (const [party, vouchers] of parties) {
        let total = 0;
        for (const items of vouchers.values())
          for (const item of items) total += item.net;
        total = env.round(total);
        if (Math.abs(total) < cutoff || sign(total) !== wanted) continue;
        let long = 0;
        const undated = new Map<string, number>();
        for (const items of vouchers.values()) {
          // The claims on the wanted side, earliest first (an undated one first: it is short and is told as missing), reduced by what
          // the same voucher received on the other side.
          const claims = items
            .filter((item) => wanted * item.net > 0)
            .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
          let settled = items
            .filter((item) => wanted * item.net < 0)
            .reduce((sum, item) => sum + Math.abs(item.net), 0);
          for (const claim of claims) {
            let open = Math.abs(claim.net);
            const used = Math.min(settled, open);
            settled -= used;
            open -= used;
            if (open <= 0) continue;
            if (!claim.due)
              undated.set(
                claim.account,
                (undated.get(claim.account) ?? 0) + open,
              );
            else if (claim.due > limit) long += open;
          }
        }
        out.set(party, {
          balance: Math.abs(total),
          long: Math.min(long, Math.abs(total)),
          undated,
        });
      }
      return out;
    },
  );
}

/** The customers and suppliers marked "Bên liên quan", as the `party_type\0party` keys of the payment ledger. */
export async function relatedParties(
  env: RunEnv,
): Promise<ReadonlySet<string>> {
  return env.once('relatedParties', async () => {
    env.statements += 1;
    const keys = new Set<string>();
    for (const [table, type] of [
      ['customers', 'customer'],
      ['suppliers', 'supplier'],
    ] as const) {
      const rows = await rowsOf(
        env.ctx.knex(table).select('id').where('related_party', true),
      );
      for (const row of rows) keys.add(`${type}\u0000${str(row.id)}`);
    }
    return keys;
  });
}

/** 6.5.1 `tt99.partyBalance`. */
const partyBalanceSchema = z.object({
  categories: categoryList,
  side: z.enum(['debit', 'credit']),
  term: z.enum(['short', 'long', 'all']).default('all'),
  /** "hoặc trong một chu kỳ kinh doanh thông thường": the limit is the longer of a year and the company's normal operating cycle. */
  cycle: z.boolean().default(false),
  /** Only the parties marked (true) or not marked (false) "Bên liên quan" on their customer or supplier record; absent = all. */
  related: z.boolean().optional(),
});
export const partyBalance: CustomSource<z.infer<typeof partyBalanceSchema>> = {
  name: 'tt99.partyBalance',
  schema: partyBalanceSchema,
  async compute(env, params) {
    const accounts = env.leavesOf(params.categories).map((a) => a.id);
    const out: Record<string, SourceValue> = {};
    if (!accounts.length) return none(env);
    const wanted = params.side === 'debit' ? 1 : -1;
    for (const column of env.columns) {
      const asAt = column.to;
      const limit = await limitOf(env, asAt, params.cycle);
      const parties = await partySplit(env, accounts, asAt, wanted, limit);
      const related =
        params.related === undefined ? null : await relatedParties(env);
      let total = 0;
      const details: SourceDetail[] = [];
      for (const [key, party] of parties) {
        if (related && related.has(key) !== params.related) continue;
        const part =
          params.term === 'all'
            ? party.balance
            : params.term === 'long'
              ? party.long
              : party.balance - party.long;
        if (part <= 0) continue;
        total += part;
        details.push({
          kind: 'party',
          id: key.split('\u0000')[1],
          label: key.split('\u0000')[1],
          amount: env.round(part),
        });
        // A short line asks for the delivery or due day the ledger does not have.
        if (params.term === 'short' && column === env.columns[0])
          for (const [account, amount] of party.undated)
            env.termWarnings.set(
              account,
              env.round((env.termWarnings.get(account) ?? 0) + amount),
            );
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

/**
 * Kỳ hạn của một dòng ngắn hạn / dài hạn (cach-lay-so.md mục 5). The row reads the pool of categories of the pair (`categories` of the row);
 * an account whose number is in `accounts` is split by its term data and the line asked for takes its share. An account with no data, or outside
 * `accounts`, stays on the line of its own category (`lineCategories` are the categories of this row), so the statement still balances; the
 * missing data is the warning of the screen.
 */
const termSchema = z.object({
  /** The line of the pair this row is: `equivalent` is cash equivalents (kỳ hạn gốc không quá `equivalentMonths`), `all` short and long together. */
  part: z.enum(['short', 'long', 'equivalent', 'all']),
  /** The categories whose accounts are this row's own line when the data does not place them. */
  lineCategories: categoryList.default([]),
  /** Number prefixes of the accounts the guidance splits by term. */
  accounts: numberList,
  /** `remaining`: the schedule at the report date; `original`: the term from the day of the investment or the expense. */
  basis: z.enum(['remaining', 'original']).default('remaining'),
  /** Prefixes of the accounts of `accounts` the guidance splits by the original term though the rest are by the remaining one (TT133 B01b 152: 242). */
  originalAccounts: numberList.optional(),
  cycle: z.boolean().default(false),
  equivalentMonths: z.number().int().min(0).optional(),
  /** A provision line: only the provisions linked (`provisionFor`) to an asset whose number starts with one of these, taking its term shares. */
  provisionOf: z.array(z.string()).optional(),
  /** A provision linked to an asset outside `provisionOf` is another family's (strict: leave it out) or has no data (not strict: it stays on its own category line). */
  provisionStrict: z.boolean().default(true),
  /** The provisions (`2294`) linked to an asset of these numbers are taken off this row (B01-DN 251 and 273 show the net value). */
  netProvisions: z
    .object({ accounts: numberList, linkedTo: numberList })
    .optional(),
  /** Tell the screen when an account in `accounts` has a balance and no data (default: yes). */
  warn: z.boolean().default(true),
});
type TermParams = z.infer<typeof termSchema>;

/** The shares of the asset accounts whose number starts with `linked` by the term data, for a provision to inherit. */
async function assetShares(
  env: RunEnv,
  linked: string,
  net: (id: string) => number,
  asAt: string,
  term: TermParams,
): Promise<{ short: number; long: number; total: number }> {
  const terms = await loadTerms(env);
  const limit = await limitOf(env, asAt, term.cycle);
  const leaves = env.accounts.filter(
    (a) => !a.isGroup && !!a.number && a.number.startsWith(linked),
  );
  let short = 0;
  let long = 0;
  let total = 0;
  const partyIds = leaves
    .filter(
      (a) => a.accountType === 'receivable' || a.accountType === 'payable',
    )
    .map((a) => a.id);
  if (partyIds.length) {
    const parties = await partySplit(env, partyIds, asAt, 1, limit);
    for (const party of parties.values()) {
      total += party.balance;
      long += party.long;
      short += party.balance - party.long;
    }
  }
  const months = term.cycle ? await cycleMonths(env) : 12;
  for (const leaf of leaves) {
    if (partyIds.includes(leaf.id)) continue;
    const balance = Math.max(net(leaf.id), 0);
    if (!balance) continue;
    total += balance;
    const t = termOf(terms, leaf.id);
    if (t.schedule.length) {
      const shares = scheduleSplit(t.schedule, balance, limit);
      short += shares.short;
      long += shares.long;
    } else if (t.originalMonths !== null) {
      if (t.originalMonths <= months) short += balance;
      else long += balance;
    }
  }
  return { short, long, total };
}

/** A provision takes the shares of the asset it covers (`provisionFor`): the same part of the balance is short and long as of the asset. */
async function provisionShares(
  env: RunEnv,
  term: TermParams,
  linked: string,
  balance: number,
  asAt: string,
  net: (id: string) => number,
): Promise<Shares | null> {
  const assets = await assetShares(env, linked, net, asAt, term);
  if (assets.total <= 0) return null;
  const short = (balance * assets.short) / assets.total;
  const long = (balance * assets.long) / assets.total;
  return { short, long, rest: Math.max(balance - short - long, 0) };
}

/** What a term row takes from one account: the share of its part, or null when the data does not place the account. */
async function termShares(
  env: RunEnv,
  term: TermParams,
  account: AccountNode,
  balance: number,
  asAt: string,
  net: (id: string) => number,
): Promise<Shares | 'equivalent' | 'skip' | null> {
  const terms = await loadTerms(env);
  const data = termOf(terms, account.id);
  const limit = await limitOf(env, asAt, term.cycle);
  if (
    term.equivalentMonths !== undefined &&
    data.originalMonths !== null &&
    data.originalMonths <= term.equivalentMonths
  )
    return 'equivalent';
  if (term.provisionOf) {
    const linked = data.provisionFor;
    if (!linked) return null;
    const family = term.provisionOf.some(
      (n) => linked.startsWith(n) || n.startsWith(linked),
    );
    if (!family) return term.provisionStrict ? 'skip' : null;
    return provisionShares(env, term, linked, balance, asAt, net);
  }
  const original =
    term.basis === 'original' ||
    (term.originalAccounts && numberStarts(account, term.originalAccounts));
  if (original) {
    if (data.originalMonths === null) return null;
    const months = term.cycle ? await cycleMonths(env) : 12;
    return data.originalMonths <= months
      ? { short: balance, long: 0, rest: 0 }
      : { short: 0, long: balance, rest: 0 };
  }
  if (!data.schedule.length) return null;
  return scheduleSplit(data.schedule, balance, limit);
}

/** 6.5.2 `tt99.balanceBySide`. */
const balanceBySideSchema = z.object({
  categories: categoryList,
  /** `net`: the signed balance (debit positive), for a line that takes an account whatever side it is on (cash). */
  side: z.enum(['debit', 'credit', 'net']),
  /** Accounts (by number prefix) a line leaves out though their category is listed: the guidance of a line names some accounts of a shared category only. */
  excludeAccounts: numberList.optional(),
  /** Accounts (by number prefix) a line takes though their category is not listed: "số dư Có chi tiết TK 138" of B01-DN code 320. */
  includeAccounts: numberList.optional(),
  /** Leave out the accounts marked "bị hạn chế sử dụng" (the guidance of "Tiền" and "Các khoản tương đương tiền": not restricted). */
  excludeRestricted: z.boolean().default(false),
  /** Take the accounts marked "bị hạn chế sử dụng" of these categories (B01-DN code 165). */
  restrictedFrom: z.array(z.string()).optional(),
  /** Take the accounts marked "phân loại là nợ phải trả" of these categories (preferred shares: B01-DN 341, TT133 B01 316, 425). */
  liabilityFrom: z.array(z.string()).optional(),
  /** Leave out the accounts marked "phân loại là nợ phải trả" (the equity line of the same shares). */
  excludeLiabilityClass: z.boolean().default(false),
  /**
   * Categories whose accounts keep a balance on the other side too, signed (a debit balance of a credit line is negative), so the line is the net of
   * the account as the plain category sum was; a line whose pair has a row for the other side leaves this out.
   */
  netCategories: categoryList.optional(),
  /** The term of the pair this row is a line of. */
  term: termSchema.optional(),
  /** `opening`: the balance at the day before the period starts (B03 code 60 is code 110 of B01 at that day). */
  at: z.enum(['closing', 'opening']).default('closing'),
});
export const balanceBySide: CustomSource<z.infer<typeof balanceBySideSchema>> =
  {
    name: 'tt99.balanceBySide',
    schema: balanceBySideSchema,
    start(env) {
      env.balances('closing', 'dropExceptHeads').catch(() => undefined);
    },
    async compute(env, params) {
      const read = await env.balances(params.at, 'dropExceptHeads');
      const skipped = new Set(
        params.excludeAccounts
          ? byNumber(env, params.excludeAccounts).map((a) => a.id)
          : [],
      );
      const terms = await loadTerms(env);
      const flagged = (
        names: readonly string[] | undefined,
        key: 'restrictedUse' | 'liabilityClass',
      ) =>
        names
          ? env.leavesOf(names).filter((a) => termOf(terms, a.id)[key])
          : [];
      const listed = env.leavesOf(params.categories);
      const seen = new Set(listed.map((a) => a.id));
      const taken = (accounts: readonly AccountNode[]): AccountNode[] =>
        accounts.filter((a) => {
          if (seen.has(a.id)) return false;
          seen.add(a.id);
          return true;
        });
      const added = [
        ...taken(flagged(params.restrictedFrom, 'restrictedUse')),
        ...taken(flagged(params.liabilityFrom, 'liabilityClass')),
      ];
      const included = params.includeAccounts
        ? taken(byNumber(env, params.includeAccounts))
        : [];
      const includedIds = new Set(included.map((a) => a.id));
      const leaves = [...listed, ...added, ...included].filter((account) => {
        if (skipped.has(account.id)) return false;
        const t = termOf(terms, account.id);
        if (params.excludeRestricted && t.restrictedUse) return false;
        if (params.excludeLiabilityClass && t.liabilityClass) return false;
        return true;
      });
      const out: Record<string, SourceValue> = {};
      for (const column of env.columns) {
        const asAt =
          params.at === 'opening' ? dayBefore(column.from) : column.to;
        let total = 0;
        const sideOf = (
          id: string,
          side: 'debit' | 'credit' | 'net',
        ): number =>
          side === 'net'
            ? (read.sums.get(id)?.[column.key] ?? 0)
            : side === 'debit'
              ? Math.max(read.sums.get(id)?.[column.key] ?? 0, 0)
              : Math.max(-(read.sums.get(id)?.[column.key] ?? 0), 0);
        const netOf = (id: string): number => sideOf(id, 'debit');
        for (const account of leaves) {
          const balance = sideOf(account.id, params.side);
          const term = params.term;
          const category = env.categories.get(account.id) ?? '';
          if (!balance && params.netCategories?.includes(category)) {
            const other = -sideOf(
              account.id,
              params.side === 'debit' ? 'credit' : 'debit',
            );
            if (other && (!term || term.lineCategories.includes(category)))
              total += other;
            continue;
          }
          if (!term) {
            total += balance;
            continue;
          }
          if (!balance) continue;
          // The account is this row's own line when its category is one of the row's, or when the row takes it by number (it is short).
          const ownLine =
            term.lineCategories.includes(category) ||
            (includedIds.has(account.id) && term.part === 'short');
          if (term.part === 'all') {
            if (!numberStarts(account, term.accounts)) {
              if (ownLine) total += balance;
              continue;
            }
            const found = await termShares(
              env,
              term,
              account,
              balance,
              asAt,
              netOf,
            );
            if (found !== 'equivalent') total += balance;
            continue;
          }
          if (!numberStarts(account, term.accounts)) {
            if (ownLine) total += balance;
            continue;
          }
          const shares = await termShares(
            env,
            term,
            account,
            balance,
            asAt,
            netOf,
          );
          if (shares === 'skip') continue;
          if (shares === 'equivalent') {
            if (term.part === 'equivalent') total += balance;
            continue;
          }
          if (!shares) {
            if (ownLine) total += balance;
            if (term.warn && !term.provisionOf && column === env.columns[0])
              env.termWarnings.set(
                account.id,
                Math.max(
                  env.termWarnings.get(account.id) ?? 0,
                  env.round(balance),
                ),
              );
            continue;
          }
          if (term.part === 'equivalent') continue;
          total += term.part === 'short' ? shares.short : shares.long;
          if (ownLine) total += shares.rest;
        }
        // B01-DN 251 and 273 are the net value: the provisions of the long-term inventory are taken off its line (and are not in 142).
        if (params.term?.netProvisions) {
          const net = params.term.netProvisions;
          const long = params.term.part === 'long';
          for (const account of env.accounts) {
            if (account.isGroup || !numberStarts(account, net.accounts))
              continue;
            const data = termOf(terms, account.id);
            if (
              !data.provisionFor ||
              !net.linkedTo.some((n) => data.provisionFor!.startsWith(n))
            )
              continue;
            const balance = sideOf(account.id, 'credit');
            if (!balance) continue;
            const shares = await provisionShares(
              env,
              params.term,
              data.provisionFor,
              balance,
              asAt,
              netOf,
            );
            if (shares) total -= long ? shares.long : shares.short;
          }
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
  return env.once(
    `investingInvoices:${profile.key}:${kind}:${upTo}`,
    async () => {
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
    },
  );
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
  const sold = await investingInvoices(
    env,
    column.to,
    profile,
    'financialSale',
  );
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
  return env.once(
    `advanceBalance:${receivable.join(',')}|${payable.join(',')}:${asAt}`,
    async () => {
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
    },
  );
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
  const start = await advanceBalance(
    env,
    receivable,
    payable,
    dayBefore(column.from),
  );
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
    const terms = await loadTerms(env);
    const accounts = env.leavesOf(params.categories).filter(
      (account) =>
        !excluded.has(env.categories.get(account.id) ?? '') &&
        // An account marked with a cash flow role (interest, investing, financing) is no operating receivable or payable.
        !termOf(terms, account.id).cashFlowRole &&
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

/**
 * Vay hoặc thu nợ chuyển trả ngay, không qua tiền (hướng dẫn mã 21 của hai thông tư: "sổ kế toán TK 3411 (chi tiết số tiền vay nhận được chuyển
 * trả ngay cho người bán)" và "sổ kế toán các tài khoản phải thu (chi tiết tiền thu nợ chuyển trả ngay cho hoạt động mua sắm, XDCB)"; mã 33 TT133:
 * "các tài khoản phải trả (chi tiết tiền vay nhận được chuyển trả ngay các khoản nợ phải trả)"; mã 34: "tài khoản phải thu (phần tiền trả nợ vay từ tiền
 * thu các khoản phải thu)"). A voucher with no cash line that credits a loan (or a customer's receivable) and debits a supplier's payable (or a loan)
 * is both the money in (33, or 01) and the money out (21 when the payable bought an investing asset, else 02; 34 for a loan repaid).
 */
async function offsetFlows(
  env: RunEnv,
  profile: FlowProfile,
  column: EngineColumn,
  cashIds: ReadonlySet<string>,
  investing: ReadonlySet<string>,
  financial: ReadonlySet<string>,
  totals: Map<string, number>,
): Promise<void> {
  const categoryOf = (a: AccountNode): string | null =>
    codeOf(env.categories.get(a.id) ?? null);
  const loans = new Set(
    env.accounts
      .filter((a) => !a.isGroup && numberStarts(a, profile.loanAccounts))
      .map((a) => a.id),
  );
  const payables = new Set(
    env.accounts
      .filter((a) => !a.isGroup && categoryOf(a) === profile.supplierPayable)
      .map((a) => a.id),
  );
  const receivables = new Set(
    env.accounts
      .filter((a) => !a.isGroup && categoryOf(a) === profile.customerReceivable)
      .map((a) => a.id),
  );
  if (!loans.size && !receivables.size) return;
  const touched = [...loans, ...payables, ...receivables];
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
    .whereIn('g.account', touched);
  if (cashIds.size)
    query.whereNotExists(function (this: import('knex').Knex.QueryBuilder) {
      this.select(env.ctx.knex.raw('1'))
        .from(`${GL} as k`)
        .whereRaw(
          'k.voucher_type = g.voucher_type AND k.voucher_no = g.voucher_no',
        )
        .where('k.is_cancelled', false)
        .whereIn('k.account', [...cashIds]);
    });
  const vouchers = new Map<
    string,
    {
      loanIn: number;
      loanOut: number;
      receivedIn: number;
      payable: { indicator: string; amount: number }[];
    }
  >();
  for (const line of await rowsOf(query)) {
    const id = voucherKey(line.voucher_type, line.voucher_no);
    let one = vouchers.get(id);
    if (!one)
      vouchers.set(
        id,
        (one = { loanIn: 0, loanOut: 0, receivedIn: 0, payable: [] }),
      );
    const credit = sumOf(line.credit) - sumOf(line.debit);
    const account = str(line.account);
    if (loans.has(account)) {
      if (credit > 0) one.loanIn += credit;
      else one.loanOut += -credit;
    } else if (receivables.has(account)) {
      if (credit > 0) one.receivedIn += credit;
    } else if (payables.has(account) && credit < 0) {
      const key = voucherKey(line.against_voucher_type, line.against_voucher);
      one.payable.push({
        indicator: investing.has(key)
          ? '21'
          : financial.has(key)
            ? profile.financialOut
            : '02',
        amount: -credit,
      });
    }
  }
  const add = (indicator: string, amount: number): void => {
    totals.set(indicator, (totals.get(indicator) ?? 0) + amount);
  };
  for (const one of vouchers.values()) {
    let loan = one.loanIn;
    let received = one.receivedIn;
    for (const use of one.payable) {
      let left = use.amount;
      const fromLoan = Math.min(loan, left);
      if (fromLoan > 0) {
        loan -= fromLoan;
        left -= fromLoan;
        add('33', fromLoan);
        add(use.indicator, fromLoan);
      }
      const fromReceivable = Math.min(received, left);
      if (fromReceivable > 0) {
        received -= fromReceivable;
        add('01', fromReceivable);
        add(use.indicator, fromReceivable);
      }
    }
    const repaid = Math.min(received, one.loanOut);
    if (repaid > 0) {
      add('01', repaid);
      add('34', repaid);
    }
  }
}

const cashDirectSchema = z.object({
  indicator: z.string().regex(/^(\d{2}|unclassified)$/),
  framework: frameworkParam,
  /** The indirect method's "other" receipts and payments: only the money no earlier line of that method already counts. */
  indirect: z.boolean().optional(),
});
export const cashDirect: CustomSource<z.infer<typeof cashDirectSchema>> = {
  name: 'tt99.cashDirect',
  schema: cashDirectSchema,
  async compute(env, params) {
    const profile = FLOW_PROFILES[params.framework];
    const result = await env.once(`cashDirect:${profile.key}`, async () => {
      const terms = await loadTerms(env);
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
        const financial = await investingInvoices(
          env,
          column.to,
          profile,
          'financial',
        );
        const financialSale = await investingInvoices(
          env,
          column.to,
          profile,
          'financialSale',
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
                  const key = voucherKey(
                    line.against_voucher_type,
                    line.against_voucher,
                  );
                  const category = codeOf(
                    env.categories.get(account.id) ?? null,
                  );
                  if (category === profile.supplierPayable) {
                    if (investing.has(key)) return '21';
                    if (financial.has(key)) return profile.financialOut;
                  }
                  if (
                    category === profile.customerReceivable &&
                    financialSale.has(key)
                  )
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
            // Income (515) on the voucher of a sale of trading securities is part of what the sale brought in: code 01. Interest and dividends
            // alone (no trading securities on the voucher) stay on their own line.
            if (
              direction === 'in' &&
              profile.financialIncome.includes(catCode(a) ?? '') &&
              counter.some((c) =>
                profile.tradingSecurities.includes(catCode(c.account) ?? ''),
              )
            )
              return '01';
            // Money paid to a supplier for an investing invoice: indicator 21 (Công báo 1581 + 1582 tr. 26, "trả nợ người bán ... mua sắm, đầu tư XDCB").
            if (
              investing &&
              direction === (investing === profile.financialIn ? 'in' : 'out')
            )
              return investing;
            // 171 (government bond repurchase) is named by the guidance of 23, 24 (the buyer) and of 33, 34 (the seller): the detail account says which
            // by its cash flow role, investing (23, 24) or financing (33, 34). With no role it stays where the rule table puts it (33, 34).
            if (a.number?.startsWith('171')) {
              const repo = termOf(terms, a.id).cashFlowRole;
              if (repo === 'investing') return direction === 'in' ? '24' : '23';
              if (repo === 'financing') return direction === 'in' ? '33' : '34';
            }
            // A preferred share classed as a debt (41112 of Circular 99, 4111 of Circular 133, marked on the account): its money is borrowing, 33 and 34.
            if (termOf(terms, a.id).liabilityClass)
              return direction === 'in' ? '33' : '34';
            // An account marked with a cash flow role (cashFlowRole: interest, investing, financing): its payments are that line, before any rule
            // that names the account by number (335 is code 02, a 335 detail account marked "interest" is code 04).
            const role = termOf(terms, a.id).cashFlowRole;
            if (role && direction === 'out') return profile.roleIndicator[role];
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
          const own: {
            indicator: string | null;
            amount: number;
            covered: boolean;
          }[] = [];
          const covered = (a: AccountNode): boolean =>
            a.rootType === 'income' ||
            a.rootType === 'expense' ||
            (profile.indirectCovered.categories.includes(catCode(a) ?? '') &&
              !profile.indirectCovered.except.some((n) =>
                a.number?.startsWith(n),
              ));
          const add = (indicator: string, amount: number, over: boolean) => {
            totals.set(indicator, (totals.get(indicator) ?? 0) + amount);
            if (!over)
              totals.set(
                `${indicator}:beyond`,
                (totals.get(`${indicator}:beyond`) ?? 0) + amount,
              );
          };
          const follow: number[] = [];
          for (const c of counter) {
            const amount = s * c.net;
            if (
              c.account.number?.startsWith('171') &&
              !termOf(terms, c.account.id).cashFlowRole &&
              column === env.columns[0]
            )
              env.classWarnings.set(c.account.id, {
                reason: 'cashFlowRole',
                amount: env.round(
                  (env.classWarnings.get(c.account.id)?.amount ?? 0) +
                    Math.abs(amount),
                ),
              });
            if (!disposal && isFollower(c.account)) follow.push(amount);
            else
              own.push({
                indicator: indicatorOf(c.account, c.investing),
                amount,
                covered: covered(c.account),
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
                  covered: covered(c.account),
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
            } else add(o.indicator, o.amount, o.covered);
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
                add(o.indicator!, part, o.covered);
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
        await offsetFlows(
          env,
          profile,
          column,
          cashIds,
          investing,
          financial,
          totals,
        );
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
          value: env.round(
            one.totals.get(
              params.indirect ? `${params.indicator}:beyond` : params.indicator,
            ) ?? 0,
          ),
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
          'exchange_gain_account',
          'exchange_loss_account',
          'exchange_gain_loss_account',
        );
      // Every account the two journals book their result to: 515, 635, the company's own, and 413 of earlier periods.
      const results = Object.values(company ?? {}).filter(
        (value): value is string => typeof value === 'string' && value !== '',
      );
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
              if (results.length) this.orWhereIn('id', results);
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
        counter: [...byNumber(env, ['911']).map((a) => a.id), ...counterIds],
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
          if (!line.disposal && ids.has(line.account))
            base -= sign * line.nets[at];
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
      const part =
        params.kind === 'income' ? Math.max(net, 0) : Math.max(-net, 0);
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

/**
 * B02-DN codes 70 and 71 (lãi cơ bản, lãi suy giảm trên cổ phiếu): the figures of the formula the ledger does not hold, entered on the fiscal year
 * (weighted ordinary shares, shares to be issued, the welfare fund provision, the profit adjustments). Three helper rows read it:
 * `divisor` (the weighted shares, plus the potential ones for the diluted line; 1 when the year has no shares, so the division never fails),
 * `on` (1 when the year has shares, 0 otherwise: the line stays empty and is hidden) and `adjustment` (added to the profit after tax of code 60).
 */
const perShareSchema = z.object({
  kind: z.enum(['basic', 'diluted']),
  part: z.enum(['divisor', 'on', 'adjustment']),
});
export const perShareInput: CustomSource<z.infer<typeof perShareSchema>> = {
  name: 'tt99.perShareInput',
  schema: perShareSchema,
  async compute(env, params) {
    const out: Record<string, SourceValue> = {};
    for (const column of env.columns) {
      env.statements += 1;
      const found = (await env.ctx
        .knex('fiscal_years')
        .select(
          'weighted_ordinary_shares',
          'potential_ordinary_shares',
          'welfare_fund_provision',
          'profit_adjustment',
          'dilutive_adjustment',
        )
        .where('active', true)
        .where('year_start_date', '<=', column.to)
        .where('year_end_date', '>=', column.to)
        .orderBy('year_start_date', 'desc')
        .first()) as Record<string, unknown> | undefined;
      const n = (name: string): number => Number(found?.[name] ?? 0) || 0;
      const diluted = params.kind === 'diluted';
      const shares =
        n('weighted_ordinary_shares') +
        (diluted ? n('potential_ordinary_shares') : 0);
      const on = n('weighted_ordinary_shares') > 0 ? 1 : 0;
      const value =
        params.part === 'on'
          ? on
          : params.part === 'divisor'
            ? on
              ? shares
              : 1
            : on
              ? n('profit_adjustment') -
                n('welfare_fund_provision') +
                (diluted ? n('dilutive_adjustment') : 0)
              : 0;
      out[column.key] = { value };
    }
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
  perShareInput,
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
