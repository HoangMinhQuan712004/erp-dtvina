import { accountingFramework, type AccountingFramework } from '../framework.js';
import { precisionOf, roundTo } from '../posting-math.js';
import {
  GL,
  ReportError,
  addDays,
  dateOf,
  day,
  loadAccounts,
  money,
  partyNames,
  rowsOf,
  str,
  sumOf,
  text,
  type AccountNode,
  type ReportContext,
} from './shared.js';

/**
 * The books of settlements in a foreign currency (docs/design/ngoai-te-dac-ta.md 4): S32-DN and S33-DN of Thông tư 99,
 * S13-DNN and S14-DNN of Thông tư 133. One book for each account, each party and each currency, read from the general
 * ledger: the lines whose currency is not the company's, with the revaluations and exchange differences that write the
 * same currency and no foreign amount.
 */
export type FxBookKind = 'party' | 'payment';

/**
 * The accounts each book is kept for, by the number the form prints under its title: S32/S13 "Dùng cho TK: 131, 331";
 * S33 "136, 138, 141, 244, 334, 336, 338, 344" (bản ký số TT99, trang 51 of Phụ lục III); S14 "136, 138, 141, 334, 336,
 * 338" (tt133full.txt dòng 13131).
 */
const PREFIXES: Readonly<
  Record<AccountingFramework, Record<FxBookKind, readonly string[]>>
> = {
  tt99: {
    party: ['131', '331'],
    payment: ['136', '138', '141', '244', '334', '336', '338', '344'],
  },
  tt133: {
    party: ['131', '331'],
    payment: ['136', '138', '141', '334', '336', '338'],
  },
};

export const fxBookAccounts = (
  framework: AccountingFramework,
  kind: FxBookKind,
): readonly string[] => PREFIXES[framework][kind];

export interface FxBookFilters {
  readonly from: string;
  readonly to: string;
  readonly account?: string | undefined;
  readonly partyType?: 'customer' | 'supplier' | undefined;
  readonly party?: string | undefined;
  readonly currency?: string | undefined;
}

export interface FxBookKey {
  readonly account: string;
  readonly accountNumber: string;
  readonly accountName: string;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly currency: string;
}

/** A balance in the two currencies, debit positive. */
export interface FxBalance {
  readonly fx: number;
  readonly base: number;
}

export interface FxBookLine {
  readonly id: string;
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string;
  readonly voucherDate: string;
  readonly remarks: string;
  /** The numbers of the accounts on the other side of the voucher (column E). */
  readonly counter: string;
  /** Column 1: the company's currency over the foreign amount; null on a line with one of the two only. */
  readonly rate: number | null;
  /** The last day of the payment discount on the invoice (S32, S13). */
  readonly discountDate: string | null;
  readonly debitFx: number;
  readonly debit: number;
  readonly creditFx: number;
  readonly credit: number;
  /** The balance after this line. */
  readonly balance: FxBalance;
}

export interface FxBook extends FxBookKey {
  readonly opening: FxBalance;
  readonly lines: readonly FxBookLine[];
  readonly total: {
    readonly debitFx: number;
    readonly debit: number;
    readonly creditFx: number;
    readonly credit: number;
  };
  readonly closing: FxBalance;
}

export interface FxBookContext {
  readonly framework: AccountingFramework;
  readonly companyCurrency: string;
}

export async function fxBookContext(
  ctx: ReportContext,
): Promise<FxBookContext> {
  const [company] = await rowsOf(
    ctx
      .knex('companies')
      .select('default_currency', 'chart_of_accounts')
      .limit(1),
  );
  return {
    framework: accountingFramework(text(company?.chart_of_accounts)),
    companyCurrency: str(company?.default_currency ?? 'VND') || 'VND',
  };
}

const CHUNK = 500;
const chunks = <T>(values: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(values.length / CHUNK) }, (_, at) =>
    values.slice(at * CHUNK, (at + 1) * CHUNK),
  );

/** The accounts of the chart this book is kept for: a number that starts with one the form names. */
function accountsOf(
  chart: readonly AccountNode[],
  prefixes: readonly string[],
  account: string | undefined,
): AccountNode[] {
  return chart.filter(
    (node) =>
      !node.isGroup &&
      prefixes.some((prefix) => node.number?.startsWith(prefix)) &&
      (!account || node.id === account),
  );
}

/**
 * The books of the period: every account, party and currency that has a line in it or a balance before it. In the order
 * of account number, party name, currency.
 */
export async function fxBookKeys(
  ctx: ReportContext,
  kind: FxBookKind,
  filters: FxBookFilters,
): Promise<FxBookKey[]> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const { framework, companyCurrency } = await fxBookContext(ctx);
  const accounts = accountsOf(
    await loadAccounts(ctx),
    fxBookAccounts(framework, kind),
    filters.account,
  );
  if (!accounts.length) return [];
  const query = ctx
    .knex(GL)
    .select('account', 'party_type', 'party', 'account_currency')
    .sum({ fx_debit: 'debit_in_account_currency' })
    .sum({ fx_credit: 'credit_in_account_currency' })
    .sum({ debit: 'debit' })
    .sum({ credit: 'credit' })
    .select(
      ctx.knex.raw(
        'sum(case when posting_date >= ? and is_opening = ? then 1 else 0 end) as moved',
        [filters.from, false],
      ),
    )
    .whereIn(
      'account',
      accounts.map((node) => node.id),
    )
    .where('is_cancelled', false)
    .where('posting_date', '<=', filters.to)
    .whereNot('account_currency', companyCurrency)
    .groupBy('account', 'party_type', 'party', 'account_currency');
  if (filters.partyType) query.where('party_type', filters.partyType);
  if (filters.party) query.where('party', filters.party);
  if (filters.currency) query.where('account_currency', filters.currency);
  const rows = (await rowsOf(query)).filter(
    (row) =>
      Number(row.moved) > 0 ||
      money(sumOf(row.fx_debit) - sumOf(row.fx_credit)) !== 0 ||
      money(sumOf(row.debit) - sumOf(row.credit)) !== 0,
  );
  const names = await partyNames(
    ctx,
    rows.map((row) => ({
      partyType: text(row.party_type),
      party: text(row.party),
    })),
  );
  const byId = new Map(accounts.map((node) => [node.id, node]));
  return rows
    .map((row): FxBookKey => {
      const node = byId.get(str(row.account))!;
      const partyType = text(row.party_type);
      const party = text(row.party);
      return {
        account: node.id,
        accountNumber: node.number ?? '',
        accountName: node.name,
        partyType,
        party,
        partyName:
          partyType && party
            ? (names.get(`${partyType}:${party}`) ?? null)
            : null,
        currency: str(row.account_currency),
      };
    })
    .sort(
      (a, b) =>
        a.accountNumber.localeCompare(b.accountNumber) ||
        (a.partyName ?? '').localeCompare(b.partyName ?? '', 'vi') ||
        (a.party ?? '').localeCompare(b.party ?? '') ||
        a.currency.localeCompare(b.currency),
    );
}

/** One book: the balance brought forward, the lines of the period with their running balance, the totals. */
export async function readFxBook(
  ctx: ReportContext,
  key: FxBookKey,
  filters: Pick<FxBookFilters, 'from' | 'to'>,
): Promise<FxBook> {
  const { companyCurrency } = await fxBookContext(ctx);
  const precision = precisionOf(key.currency);
  const basePrecision = precisionOf(companyCurrency);
  const fxRound = (value: number) => roundTo(value, precision);
  const baseRound = (value: number) => roundTo(value, basePrecision);
  const own = () => {
    const query = ctx
      .knex(GL)
      .where('account', key.account)
      .where('account_currency', key.currency)
      .where('is_cancelled', false);
    if (key.party) query.where('party', key.party);
    else query.whereNull('party');
    if (key.partyType) query.where('party_type', key.partyType);
    return query;
  };
  const [before] = await rowsOf(
    own()
      .sum({ fx_debit: 'debit_in_account_currency' })
      .sum({ fx_credit: 'credit_in_account_currency' })
      .sum({ debit: 'debit' })
      .sum({ credit: 'credit' })
      .where('posting_date', '<=', filters.to)
      // Opening entries dated in the period are part of what is brought forward, as in the general ledger.
      .where(function () {
        this.where('posting_date', '<=', addDays(filters.from, -1)).orWhere(
          'is_opening',
          true,
        );
      }),
  );
  const opening: FxBalance = {
    fx: fxRound(sumOf(before?.fx_debit) - sumOf(before?.fx_credit)),
    base: baseRound(sumOf(before?.debit) - sumOf(before?.credit)),
  };
  const rows = await rowsOf(
    own()
      .select(
        'id',
        'voucher_type',
        'voucher_no',
        'voucher_number',
        'remarks',
        'debit',
        'credit',
        'debit_in_account_currency',
        'credit_in_account_currency',
      )
      .select(ctx.knex.raw(`${dateOf(ctx, 'posting_date')} as posting_date`))
      .where('posting_date', '>=', filters.from)
      .where('posting_date', '<=', filters.to)
      .where('is_opening', false)
      .orderBy('posting_date')
      .orderBy('created_at')
      .orderBy('sort')
      .orderBy('id'),
  );
  const counters = await counterAccounts(ctx, rows, key.account);
  const discounts = await discountDates(ctx, rows);

  let balance = opening;
  const total = { debitFx: 0, debit: 0, creditFx: 0, credit: 0 };
  const lines = rows.map((row): FxBookLine => {
    const debitFx = fxRound(sumOf(row.debit_in_account_currency));
    const creditFx = fxRound(sumOf(row.credit_in_account_currency));
    const debit = baseRound(sumOf(row.debit));
    const credit = baseRound(sumOf(row.credit));
    total.debitFx = fxRound(total.debitFx + debitFx);
    total.creditFx = fxRound(total.creditFx + creditFx);
    total.debit = baseRound(total.debit + debit);
    total.credit = baseRound(total.credit + credit);
    balance = {
      fx: fxRound(balance.fx + debitFx - creditFx),
      base: baseRound(balance.base + debit - credit),
    };
    const foreign = debitFx - creditFx;
    const own = debit - credit;
    const postingDate = day(row.posting_date) ?? '';
    const voucherNo = str(row.voucher_no);
    return {
      id: str(row.id),
      postingDate,
      voucherType: str(row.voucher_type),
      voucherNo,
      voucherNumber: str(row.voucher_number ?? '') || voucherNo,
      // The vouchers are dated by the day they are booked.
      voucherDate: postingDate,
      remarks: str(row.remarks ?? ''),
      counter: counters(row),
      rate: foreign && own ? roundTo(Math.abs(own / foreign), 6) : null,
      discountDate: discounts.get(voucherNo) ?? null,
      debitFx,
      debit,
      creditFx,
      credit,
      balance,
    };
  });
  return { ...key, opening, lines, total, closing: balance };
}

/** The accounts of the lines of the voucher that stand on the other side (column E), in the order of their numbers. */
async function counterAccounts(
  ctx: ReportContext,
  rows: readonly Record<string, unknown>[],
  account: string,
): Promise<(row: Record<string, unknown>) => string> {
  const numbers = new Map(
    (await loadAccounts(ctx)).map((node) => [
      node.id,
      node.number ?? node.name,
    ]),
  );
  const debited = new Map<string, Set<string>>();
  const credited = new Map<string, Set<string>>();
  const sideOf = (row: Record<string, unknown>): 'debit' | 'credit' =>
    sumOf(row.debit) - sumOf(row.credit) ||
    sumOf(row.debit_in_account_currency) - sumOf(row.credit_in_account_currency)
      ? sumOf(row.debit) > sumOf(row.credit) ||
        sumOf(row.debit_in_account_currency) >
          sumOf(row.credit_in_account_currency)
        ? 'debit'
        : 'credit'
      : 'debit';
  const ids = [...new Set(rows.map((row) => str(row.voucher_no)))];
  for (const chunk of chunks(ids)) {
    const lines = await rowsOf(
      ctx
        .knex(GL)
        .select(
          'voucher_no',
          'account',
          'debit',
          'credit',
          'debit_in_account_currency',
          'credit_in_account_currency',
        )
        .whereIn('voucher_no', chunk)
        .where('is_cancelled', false),
    );
    for (const line of lines) {
      const into = sideOf(line) === 'debit' ? debited : credited;
      const voucher = str(line.voucher_no);
      const set = into.get(voucher) ?? new Set<string>();
      set.add(str(line.account));
      into.set(voucher, set);
    }
  }
  return (row) => {
    const other = sideOf(row) === 'debit' ? credited : debited;
    return [...(other.get(str(row.voucher_no)) ?? [])]
      .filter((id) => id !== account)
      .map((id) => numbers.get(id) ?? id)
      .sort((a, b) => a.localeCompare(b))
      .join(', ');
  };
}

/** The first day a payment discount of an invoice ends, by voucher id (column 2 of S32 and S13). */
async function discountDates(
  ctx: ReportContext,
  rows: readonly Record<string, unknown>[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const [type, table] of [
    ['purchaseInvoice', 'purchase_invoice_payment_schedule'],
    ['salesInvoice', 'sales_invoice_payment_schedule'],
  ] as const) {
    const ids = [
      ...new Set(
        rows
          .filter((row) => row.voucher_type === type)
          .map((row) => str(row.voucher_no)),
      ),
    ];
    for (const chunk of chunks(ids)) {
      const schedule = await rowsOf(
        ctx
          .knex(table)
          .select('document_id')
          .select(ctx.knex.raw(`${dateOf(ctx, 'min(discount_date)')} as ends`))
          .whereIn('document_id', chunk)
          .whereNotNull('discount_date')
          .groupBy('document_id'),
      );
      for (const row of schedule) {
        const ends = day(row.ends);
        if (ends) found.set(str(row.document_id), ends);
      }
    }
  }
  return found;
}
