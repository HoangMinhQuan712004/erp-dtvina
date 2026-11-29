import { precisionOf } from '../posting-math.js';
import type { Knex } from 'knex';
import {
  GL,
  PLE,
  ReportError,
  decodeCursor,
  encodeCursor,
  loadAccounts,
  money,
  dateOf,
  rowsOf,
  snake,
  str,
  sumOf,
  text,
  type ReportContext,
  type Row,
} from './shared.js';
import { REVERSAL_REMARKS } from './general-ledger.js';
import { applyFinanceBook, financeBookCondition } from './finance-book.js';

/**
 * R9 the Day Book and R10 the two audit reports of the ledger (docs/design/accounting-fields/gd2-bao-cao.md, 8.2 and 8.3; B16 part 2).
 * ERPNext `day_book.py`, `voucher_wise_balance.py` and `invalid_ledger_entries.py`.
 *
 * The Day Book lists the ledger lines by voucher in the order of the day, with a page of whole vouchers (never a voucher cut in
 * the middle). Three statements a page: the keys of the vouchers of the page, their lines, and one `SUM` for the footer.
 */
export interface DayBookFilters {
  readonly from: string;
  readonly to: string;
  readonly voucherType?: string | undefined;
  readonly voucherNo?: string | undefined;
  readonly accounts?: readonly string[] | undefined;
  readonly partyType?: string | undefined;
  readonly party?: string | undefined;
  readonly costCenters?: readonly string[] | undefined;
  /** An immutable ledger only: false leaves out the reversal lines. Default: shown when the ledger is immutable. */
  readonly withReversal?: boolean | undefined;
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
  /** The page by number, from 1. With `cursor` (the `nextCursor` of the page before) the page is one keyset statement; without, an OFFSET on the voucher keys. */
  readonly page?: number | undefined;
}

export interface DayBookLine {
  readonly id: string;
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly remarks: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly against: string | null;
  readonly costCenter: string | null;
  readonly reversal: boolean;
}

export interface DayBookVoucher {
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly debit: number;
  readonly credit: number;
  /** The account the voucher belongs to (the party's line, else the largest debit line; ERPNext's main leg). */
  readonly mainAccount: string | null;
  readonly lines: readonly DayBookLine[];
}

export interface DayBook {
  readonly from: string;
  readonly to: string;
  readonly vouchers: readonly DayBookVoucher[];
  readonly nextCursor: string | null;
  /** The page this is, from 1. */
  readonly page: number;
  readonly total: {
    readonly debit: number;
    readonly credit: number;
    readonly lines: number;
    /** How many vouchers the whole filter holds, for the page numbers. */
    readonly vouchers: number;
  };
  readonly immutable: boolean;
}

type DayBookMutable = {
  -readonly [K in keyof DayBookVoucher]: DayBookVoucher[K];
} & { lines: DayBookLine[] };

interface Cursor {
  readonly d: string;
  readonly t: string;
  readonly n: string;
}

const DAY_LIMIT_DEFAULT = 100;
const DAY_LIMIT_MAX = 500;
/** The deepest a page may start without a cursor: a page past it is `ACCOUNTING_REPORT_PAGE_TOO_DEEP`. */
const DAY_SKIP_MAX = 20_000;

async function immutableOf(ctx: ReportContext): Promise<boolean> {
  const settings = (
    await rowsOf(
      ctx.knex('account_settings').select('enable_immutable_ledger').limit(1),
    )
  )[0];
  return (
    settings?.enable_immutable_ledger === true ||
    settings?.enable_immutable_ledger === 1
  );
}

export async function dayBook(
  ctx: ReportContext,
  filters: DayBookFilters,
): Promise<DayBook> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const { knex } = ctx;
  const immutable = await immutableOf(ctx);
  const withReversal = filters.withReversal ?? immutable;
  const limit = Math.min(
    Math.max(Math.trunc(filters.limit ?? DAY_LIMIT_DEFAULT), 1),
    DAY_LIMIT_MAX,
  );
  const cost = filters.costCenters?.length ? [...filters.costCenters] : null;
  const base = (query: Knex.QueryBuilder): void => {
    query
      .where('is_cancelled', false)
      .where('posting_date', '>=', filters.from)
      .where('posting_date', '<=', filters.to);
    if (filters.voucherType) query.where('voucher_type', filters.voucherType);
    if (filters.voucherNo) query.where('voucher_no', filters.voucherNo);
    if (filters.accounts?.length)
  // B17, day_book.py:86: the lines of no finance book and of the company's default book.
  const book = await financeBookCondition(ctx, {}, 'dayBook');
      query.whereIn('account', [...filters.accounts]);
    applyFinanceBook(query, book);
    if (filters.partyType) query.where('party_type', filters.partyType);
    if (filters.party) query.where('party', filters.party);
    if (cost) query.whereIn('cost_center', cost);
    if (immutable && !withReversal)
      query.where(function () {
        this.whereNull('remarks').orWhere(
          'remarks',
          'not like',
          `${REVERSAL_REMARKS}%`,
        );
      });
  };

  const after = decodeCursor<Cursor>(filters.cursor);
  const pageNumber = Math.max(1, Math.trunc(filters.page ?? 1));
  const skip = after ? 0 : (pageNumber - 1) * limit;
  if (skip > DAY_SKIP_MAX)
    throw new ReportError(
      'ACCOUNTING_REPORT_PAGE_TOO_DEEP',
      'The page is too deep. Narrow the period or export the report.',
      400,
      'page',
      { max: DAY_SKIP_MAX },
    );
  const keys = knex(GL)
    .select(
      knex.raw(`${dateOf(ctx, 'posting_date')} as posting_date`),
      'voucher_type',
      'voucher_no',
    )
    .groupBy('posting_date', 'voucher_type', 'voucher_no')
    .orderBy([
      { column: 'posting_date' },
      { column: 'voucher_type' },
      { column: 'voucher_no' },
    ])
    .limit(limit + 1);
  if (skip) keys.offset(skip);
  base(keys);
  if (after)
    keys.where(function () {
      this.where('posting_date', '>', after.d)
        .orWhere(function () {
          this.where('posting_date', after.d).where(
            'voucher_type',
            '>',
            after.t,
          );
        })
        .orWhere(function () {
          this.where('posting_date', after.d)
            .where('voucher_type', after.t)
            .where('voucher_no', '>', after.n);
        });
    });
  const keyRows = await rowsOf(keys);
  const more = keyRows.length > limit;
  const page = keyRows.slice(0, limit);

  const totalQuery = knex(GL)
    .sum({ debit: 'debit', credit: 'credit' })
    .count({ lines: 'id' });
  base(totalQuery);
  const [total] = await rowsOf(totalQuery);
  const voucherKeys = knex(GL)
    .select('posting_date', 'voucher_type', 'voucher_no')
    .groupBy('posting_date', 'voucher_type', 'voucher_no');
  base(voucherKeys);
  const voucherCount = knex
    .count({ vouchers: '*' })
    .from(voucherKeys.as('keys'));
  const [counted] = await rowsOf(voucherCount);

  const vouchers: DayBookMutable[] = [];
  if (page.length) {
    const lower = str(page[0].posting_date);
    const upper = str(page[page.length - 1].posting_date);
    const lines = knex(GL)
      .select(
        'id',
        knex.raw(`${dateOf(ctx, 'posting_date')} as posting_date`),
        'voucher_type',
        'voucher_no',
        'voucher_number',
        'account',
        'party_type',
        'party',
        'remarks',
        'debit',
        'credit',
        'against',
        'cost_center',
      )
      .whereIn(
        'voucher_no',
        page.map((row) => str(row.voucher_no)),
      )
      .where('posting_date', '>=', lower)
      .where('posting_date', '<=', upper)
      .orderBy([
        { column: 'posting_date' },
        { column: 'voucher_type' },
        { column: 'voucher_no' },
        { column: 'sort' },
        { column: 'id' },
      ]);
    base(lines);
    const accounts = new Map(
      (await loadAccounts(ctx)).map((node) => [node.id, node]),
    );
    const byKey = new Map<string, DayBookMutable>();
    for (const row of page) {
      const voucher: DayBookMutable = {
        postingDate: str(row.posting_date),
        voucherType: str(row.voucher_type),
        voucherNo: str(row.voucher_no),
        voucherNumber: null as string | null,
        debit: 0,
        credit: 0,
        mainAccount: null as string | null,
        lines: [] as DayBookLine[],
      };
      byKey.set(
        `${voucher.postingDate}|${voucher.voucherType}|${voucher.voucherNo}`,
        voucher,
      );
      vouchers.push(voucher);
    }
    for (const row of await rowsOf(lines)) {
      const key = `${str(row.posting_date)}|${str(row.voucher_type)}|${str(row.voucher_no)}`;
      const voucher = byKey.get(key);
      if (!voucher) continue;
      const node = accounts.get(str(row.account));
      const debit = sumOf(row.debit);
      const credit = sumOf(row.credit);
      voucher.lines.push({
        id: str(row.id),
        account: str(row.account),
        accountNumber: node?.number ?? null,
        accountName: node?.name ?? null,
        partyType: text(row.party_type),
        party: text(row.party),
        remarks: text(row.remarks),
        debit,
        credit,
        against: text(row.against),
        costCenter: text(row.cost_center),
        reversal: str(row.remarks).startsWith(REVERSAL_REMARKS),
      });
      voucher.voucherNumber = voucher.voucherNumber ?? text(row.voucher_number);
      voucher.debit = money(voucher.debit + debit);
      voucher.credit = money(voucher.credit + credit);
    }
    // ERPNext's main leg: the line of the party, else the line with the largest amount.
    for (const voucher of vouchers) {
      const main =
        voucher.lines.find((line) => line.party) ??
        [...voucher.lines].sort(
          (a, b) => Math.abs(b.debit - b.credit) - Math.abs(a.debit - a.credit),
        )[0];
      voucher.mainAccount = main?.account ?? null;
    }
  }
  const last = page[page.length - 1];
  return {
    from: filters.from,
    to: filters.to,
    vouchers,
    page: pageNumber,
    nextCursor:
      more && last
        ? encodeCursor({
            d: str(last.posting_date),
            t: str(last.voucher_type),
            n: str(last.voucher_no),
          } satisfies Cursor)
        : null,
    total: {
      debit: sumOf(total?.debit),
      credit: sumOf(total?.credit),
      lines: Number(total?.lines ?? 0),
      vouchers: Number(counted?.vouchers ?? 0),
    },
    immutable,
  };
}

export interface VoucherBalanceFilters {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly voucherType?: string | undefined;
}

export interface VoucherImbalance {
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly debit: number;
  readonly credit: number;
  readonly difference: number;
}
  /** The number the voucher shows (null for a voucher with none). */
  readonly voucherNumber: string | null;

export const AUDIT_ROWS_MAX = 10_000;

export async function companyCutoff(ctx: ReportContext): Promise<number> {
  const company = (
    await rowsOf(ctx.knex('companies').select('default_currency').limit(1))
  )[0];
  return 0.5 / 10 ** precisionOf(str(company?.default_currency ?? 'VND'));
}

/** `voucher_wise_balance`: a voucher whose lines do not balance, by the cutoff of half the smallest money unit. */
export async function voucherBalance(
  ctx: ReportContext,
  filters: VoucherBalanceFilters,
): Promise<{ rows: readonly VoucherImbalance[]; count: number }> {
  const cutoff = await companyCutoff(ctx);
  const query = ctx
    .knex(GL)
    .select('voucher_type', 'voucher_no')
    .sum({ debit: 'debit', credit: 'credit' })
    .where('is_cancelled', false)
    .groupBy('voucher_type', 'voucher_no')
    .havingRaw('ABS(SUM(debit) - SUM(credit)) > ?', [cutoff])
    .max({ voucher_number: 'voucher_number' })
    .orderBy([{ column: 'voucher_type' }, { column: 'voucher_no' }])
    .limit(AUDIT_ROWS_MAX + 1);
  if (filters.from) query.where('posting_date', '>=', filters.from);
  if (filters.to) query.where('posting_date', '<=', filters.to);
  if (filters.voucherType) query.where('voucher_type', filters.voucherType);
  const rows = await rowsOf(query);
  if (rows.length > AUDIT_ROWS_MAX)
    throw new ReportError(
      'ACCOUNTING_REPORT_TOO_LARGE',
      'The report has too many rows to show. Narrow the filters.',
      413,
      undefined,
      { rows: rows.length, max: AUDIT_ROWS_MAX },
    );
  const out = rows.map((row) => {
    const debit = sumOf(row.debit);
    const credit = sumOf(row.credit);
    return {
      voucherType: str(row.voucher_type),
      voucherNo: str(row.voucher_no),
      debit,
      credit,
      difference: money(debit - credit),
    };
      voucherNumber: text(row.voucher_number),
  });
  return { rows: out, count: out.length };
}

export interface InvalidEntriesFilters {
  readonly from: string;
  readonly to: string;
  readonly accounts?: readonly string[] | undefined;
  readonly voucherNo?: string | undefined;
  readonly voucherType?: string | undefined;
}

export interface InvalidEntry {
  readonly ledger: 'general' | 'payment';
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly account: string;
  readonly debit: number;
  readonly credit: number;
  readonly reason: 'cancelled' | 'missing';
  /** The number the voucher shows, when the voucher still exists. */
  readonly voucherNumber: string | null;
}

/** The types that write a ledger: their key is the `voucher_type` of the lines and `collection` holds the voucher. */
export interface LedgerVoucherType {
  readonly key: string;
  readonly collection: string;
}

/**
 * `invalid_ledger_entries`: ledger lines in force whose voucher is cancelled or gone. ERPNext asks the voucher table one voucher at
 * a time; here one statement for each voucher type and ledger, with the voucher joined: the number of statements follows the number
 * of types. An immutable ledger: a cancelled voucher whose lines net to zero on every account (the original and its reversal) is
 * not reported.
 */
export async function invalidEntries(
  ctx: ReportContext,
  types: readonly LedgerVoucherType[],
  filters: InvalidEntriesFilters,
): Promise<{ rows: readonly InvalidEntry[]; count: number }> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const { knex } = ctx;
  const immutable = await immutableOf(ctx);
  const rows: InvalidEntry[] = [];
  const chosen = filters.voucherType
    ? types.filter((type) => type.key === filters.voucherType)
    : types;
  for (const type of chosen) {
    for (const ledger of ['general', 'payment'] as const) {
      const table = ledger === 'general' ? GL : PLE;
      const query = knex(`${table} as g`)
        .leftJoin(`${snake(type.collection)} as d`, 'd.id', 'g.voucher_no')
        .select(
          knex.raw(`${dateOf(ctx, 'g.posting_date')} as posting_date`),
          'g.voucher_type',
          'g.voucher_no',
          'g.account',
          'd.id as doc_id',
          'd.status as doc_status',
          ...(ledger === 'general'
            ? ['g.debit', 'g.credit']
            : [knex.raw('g.amount as debit'), knex.raw('0 as credit')]),
        )
          'd.number as doc_number',
        .where('g.voucher_type', type.key)
        .where('g.posting_date', '>=', filters.from)
        .where('g.posting_date', '<=', filters.to)
        .where(function () {
          this.whereNull('d.id').orWhereNot('d.status', 'approved');
        })
        .orderBy([{ column: 'g.posting_date' }, { column: 'g.voucher_no' }])
        .limit(AUDIT_ROWS_MAX + 1);
      if (ledger === 'general') query.where('g.is_cancelled', false);
      else query.where('g.delinked', false);
      if (filters.accounts?.length)
        query.whereIn('g.account', [...filters.accounts]);
      if (filters.voucherNo) query.where('g.voucher_no', filters.voucherNo);
      for (const row of await rowsOf(query)) {
        rows.push({
          ledger,
          postingDate: str(row.posting_date),
          voucherType: str(row.voucher_type),
          voucherNo: str(row.voucher_no),
          account: str(row.account),
          debit: sumOf(row.debit),
          credit: sumOf(row.credit),
          reason: row.doc_id ? 'cancelled' : 'missing',
          voucherNumber: text(row.doc_number),
        });
      }
      if (rows.length > AUDIT_ROWS_MAX)
        throw new ReportError(
          'ACCOUNTING_REPORT_TOO_LARGE',
          'The report has too many rows to show. Narrow the filters.',
          413,
          undefined,
          { rows: rows.length, max: AUDIT_ROWS_MAX },
        );
    }
  }
  let out: InvalidEntry[] = rows;
  if (immutable) {
    // A cancelled voucher whose lines (original and reversal) net to zero on every account is a clean cancellation.
    const cancelled = [
      ...new Set(
        rows
          .filter(
            (row) => row.ledger === 'general' && row.reason === 'cancelled',
          )
          .map((row) => row.voucherNo),
      ),
    ];
    const dirty = new Set<string>();
    for (let at = 0; at < cancelled.length; at += 500) {
      const sums = await rowsOf(
        knex(GL)
          .select('voucher_no', 'account')
          .sum({ debit: 'debit', credit: 'credit' })
          .where('is_cancelled', false)
          .whereIn('voucher_no', cancelled.slice(at, at + 500))
          .groupBy('voucher_no', 'account'),
      );
      for (const row of sums)
        if (Math.abs(sumOf(row.debit) - sumOf(row.credit)) > 0.000001)
          dirty.add(str(row.voucher_no));
    }
    out = rows.filter(
      (row) =>
        !(
          row.ledger === 'general' &&
          row.reason === 'cancelled' &&
          !dirty.has(row.voucherNo)
        ),
    );
    // The payment ledger lines of a clean cancellation are left out too.
    const clean = new Set(cancelled.filter((no) => !dirty.has(no)));
    out = out.filter(
      (row) =>
        !(
          row.ledger === 'payment' &&
          row.reason === 'cancelled' &&
          clean.has(row.voucherNo)
        ),
    );
  }
  return { rows: out, count: out.length };
}

export type { Row };
