import { accountingFramework, type AccountingFramework } from '../framework.js';
import { precisionOf, roundTo } from '../posting-math.js';
import {
  GL,
  dateOf,
  day,
  loadAccounts,
  money,
  rowsOf,
  str,
  text,
  type ReportContext,
} from './shared.js';

/**
 * Sổ nhật ký mua hàng: S03a3-DN (Thông tư 99) and S03a3-DNN (Thông tư 133). One line for each purchase voucher booked on credit
 * (a debt to the seller): the goods and materials it brings in, the other accounts it debits (tax, costs), and the payable
 * it credits. A voucher paid in the same breath (`is_paid`) is not in this book (it is in the cash book): luat-mua-hang.md 9.
 *
 * Columns: A booking day, B voucher number, C voucher day, D description; Nợ 1 goods (156), 2 materials (152); other accounts
 * E number and 3 amount; 4 payable to sellers (Có 331). Each page ends with "Cộng chuyển sang trang sau" and the next one
 * opens with "Số trang trước chuyển sang".
 */

export interface BuyingJournalFilters {
  readonly from: string;
  readonly to: string;
  readonly supplier?: string | undefined;
}

export interface JournalOther {
  readonly account: string;
  readonly amount: number;
}

export interface JournalLine {
  readonly id: string;
  readonly postingDate: string;
  readonly voucherNumber: string;
  readonly voucherDate: string | null;
  readonly remarks: string;
  readonly goods: number;
  readonly materials: number;
  readonly others: readonly JournalOther[];
  readonly otherTotal: number;
  readonly payable: number;
}

export interface JournalTotals {
  readonly goods: number;
  readonly materials: number;
  readonly other: number;
  readonly payable: number;
}

export interface JournalPage {
  readonly number: number;
  /** "Số trang trước chuyển sang": null on the first page. */
  readonly carriedIn: JournalTotals | null;
  readonly lines: readonly JournalLine[];
  /** "Cộng chuyển sang trang sau": the running total through this page. */
  readonly carriedOut: JournalTotals;
}

export interface BuyingJournal {
  readonly form: { readonly code: string; readonly signer: string };
  readonly companyCurrency: string;
  readonly total: JournalTotals & { readonly lines: number };
  readonly pageCount: number;
  readonly page: JournalPage | null;
}

export const JOURNAL_PAGE_LINES = 25;

/** The form each regime keeps (docs/design/mua-hang/luat-mua-hang.md 9). */
export const journalForm = (
  framework: AccountingFramework,
): { code: string; signer: string } =>
  framework === 'tt133'
    ? { code: 'S03a3-DNN', signer: 'preparer' }
    : { code: 'S03a3-DN', signer: 'bookkeeper' };

const startsWith = (number: string | null, prefix: string): boolean =>
  !!number && number.startsWith(prefix);

/**
 * Reads the journal and cuts it into pages of `JOURNAL_PAGE_LINES` lines. One statement finds the vouchers (a credit on a
 * payable account, paid-in-full invoices left out), one reads their ledger lines in parts.
 */
export async function buyingJournal(
  ctx: ReportContext,
  filters: BuyingJournalFilters,
  pageNumber = 1,
  options: { readonly allPages?: boolean } = {},
): Promise<BuyingJournal & { readonly pages?: readonly JournalPage[] }> {
  const [company] = await rowsOf(
    ctx
      .knex('companies')
      .select('default_currency', 'chart_of_accounts')
      .limit(1),
  );
  const framework = accountingFramework(text(company?.chart_of_accounts));
  const currency = str(company?.default_currency ?? 'VND') || 'VND';
  const places = precisionOf(currency);
  const accounts = await loadAccounts(ctx);
  const numberOf = new Map(accounts.map((a) => [a.id, a.number]));
  const payable = new Set(
    accounts.filter((a) => startsWith(a.number, '331')).map((a) => a.id),
  );

  const vouchers = await rowsOf(
    ctx
      .knex(`${GL} as g`)
      .join('purchase_invoices as h', 'h.id', 'g.voucher_no')
      .where('g.voucher_type', 'purchaseInvoice')
      .where('g.is_cancelled', false)
      .where('h.is_paid', false)
      .whereIn('g.account', [...payable])
      .where('g.credit', '>', 0)
      .where('g.posting_date', '>=', filters.from)
      .where('g.posting_date', '<=', filters.to)
      .modify((query) => {
        if (filters.supplier) void query.where('h.supplier', filters.supplier);
      })
      .groupBy(
        'g.voucher_no',
        'g.posting_date',
        'h.number',
        'h.bill_date',
        'h.remarks',
      )
      .orderBy('g.posting_date')
      .orderBy('h.number')
      .orderBy('g.voucher_no')
      .select(
        'g.voucher_no as id',
        ctx.knex.raw(`${dateOf(ctx, 'g.posting_date')} as posting_date`),
        'h.number',
        ctx.knex.raw(`${dateOf(ctx, 'h.bill_date')} as bill_date`),
        'h.remarks',
      ),
  );

  const lines: JournalLine[] = [];
  const parts = new Map<string, Awaited<ReturnType<typeof rowsOf>>>();
  for (let at = 0; at < vouchers.length; at += 500) {
    const ids = vouchers.slice(at, at + 500).map((row) => String(row.id));
    const found = await rowsOf(
      ctx
        .knex(GL)
        .where('voucher_type', 'purchaseInvoice')
        .where('is_cancelled', false)
        .whereIn('voucher_no', ids)
        .select('voucher_no', 'account', 'debit', 'credit'),
    );
    for (const row of found) {
      const list = parts.get(String(row.voucher_no)) ?? [];
      list.push(row);
      parts.set(String(row.voucher_no), list);
    }
  }
  for (const row of vouchers) {
    let goods = 0;
    let materials = 0;
    let owed = 0;
    const others = new Map<string, number>();
    for (const entry of parts.get(String(row.id)) ?? []) {
      const account = String(entry.account);
      const number = numberOf.get(account) ?? null;
      const debit = Number(entry.debit ?? 0);
      const credit = Number(entry.credit ?? 0);
      if (payable.has(account)) owed += credit - debit;
      else if (debit - credit !== 0) {
        const net = debit - credit;
        if (startsWith(number, '156')) goods += net;
        else if (startsWith(number, '152')) materials += net;
        else
          others.set(
            number ?? account,
            (others.get(number ?? account) ?? 0) + net,
          );
      }
    }
    const list = [...others.entries()]
      .filter(([, amount]) => Math.abs(amount) > 1e-9)
      .map(([account, amount]) => ({
        account,
        amount: roundTo(amount, places),
      }))
      .sort((a, b) => a.account.localeCompare(b.account));
    lines.push({
      id: String(row.id),
      postingDate: day(row.posting_date) ?? '',
      voucherNumber: str(row.number),
      voucherDate: day(row.bill_date),
      remarks: str(row.remarks),
      goods: roundTo(goods, places),
      materials: roundTo(materials, places),
      others: list,
      otherTotal: roundTo(
        list.reduce((sum, one) => sum + one.amount, 0),
        places,
      ),
      payable: roundTo(owed, places),
    });
  }

  const add = (total: JournalTotals, line: JournalLine): JournalTotals => ({
    goods: money(total.goods + line.goods),
    materials: money(total.materials + line.materials),
    other: money(total.other + line.otherTotal),
    payable: money(total.payable + line.payable),
  });
  const zero: JournalTotals = { goods: 0, materials: 0, other: 0, payable: 0 };
  const total = lines.reduce(add, zero);
  const pageCount = Math.max(1, Math.ceil(lines.length / JOURNAL_PAGE_LINES));
  const build = (n: number): JournalPage => {
    const before = lines
      .slice(0, (n - 1) * JOURNAL_PAGE_LINES)
      .reduce(add, zero);
    const mine = lines.slice(
      (n - 1) * JOURNAL_PAGE_LINES,
      n * JOURNAL_PAGE_LINES,
    );
    return {
      number: n,
      carriedIn: n === 1 ? null : before,
      lines: mine,
      carriedOut: mine.reduce(add, before),
    };
  };
  const at = Math.min(Math.max(1, pageNumber), pageCount);
  return {
    form: journalForm(framework),
    companyCurrency: currency,
    total: { ...total, lines: lines.length },
    pageCount,
    page: lines.length ? build(at) : null,
    ...(options.allPages
      ? { pages: Array.from({ length: pageCount }, (_, i) => build(i + 1)) }
      : {}),
  };
}
