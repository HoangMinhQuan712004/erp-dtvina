import {
  applyFinanceBook,
  financeBookCondition,
  type FinanceBookFilters,
} from './finance-book.js';
import { applyDimensionFilters } from './dimension-filter.js';
import type { Knex } from 'knex';

import { numberOf, precisionOf } from '../posting-math.js';
import { parseAgeingRange } from '../settings.js';
import { chargeVoucherNumbers, holdsCharges } from '../charge-debts.js';
import { cachedResult } from './result-cache.js';
import {
  GL,
  PLE,
  addDays,
  costCentersWithChildren,
  dateOf,
  diffDays,
  money,
  namesOf,
  partyNames,
  sumOf,
  text,
  treeIds,
  type ReportContext,
  str,
  rowsOf,
  type Row,
  pageByGroups,
} from './shared.js';
import { companyToday } from '../company-today.js';

/**
 * Accounts receivable and payable, in detail and as a summary by party (`accounts_receivable.py`, `accounts_receivable_summary.py`,
 * `accounts_payable*`): built on the payment ledger, as ERPNext's, so a row is a voucher with what it invoiced, what was paid
 * against it, what credit notes took off it, and what is left, aged by its due date, its posting date or the supplier's invoice
 * date.
 *
 * Scale: the vouchers that still have something outstanding are found by one grouped statement on the ledger (`HAVING` the net
 * is not zero), and only the lines of those vouchers are read, grouped by voucher and by the voucher they are against. A ledger
 * with millions of settled lines costs the grouped read of the index, not a pass over every voucher in memory. What the API
 * returns is cut into pages from the sorted result; there is no cap on the rows (ERPNext shows them all).
 */
export type AccountType = 'receivable' | 'payable';
export type AgeingBasis = 'dueDate' | 'postingDate' | 'supplierInvoiceDate';

export interface AgingFilters extends FinanceBookFilters {
  readonly accountType: AccountType;
  readonly reportDate: string;
  readonly ageingBasedOn?: AgeingBasis | undefined;
  /** Age from the report date (default) or from today. */
  readonly ageAsOn?: 'reportDate' | 'today' | undefined;
  /** Upper bounds of the ageing columns in days; the setting's when absent. */
  readonly ranges?: readonly number[] | undefined;
  readonly parties?: readonly string[] | undefined;
  readonly partyAccount?: string | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly projects?: readonly string[] | undefined;
  /** The dimension filters, by `fieldname` of the dimension. */
  readonly dimensions?:
    Readonly<Record<string, readonly string[] | undefined>> | undefined;
  readonly customerGroup?: string | undefined;
  readonly territory?: string | undefined;
  readonly supplierGroup?: string | undefined;
  readonly paymentTermsTemplate?: string | undefined;
  /** Only for the export: the age range the screen had chosen. */
  readonly slice?: AgingSlice | undefined;
  /** "Group By Voucher" (`ignore_accounts`): a voucher is one row whatever party account its lines are on. */
  readonly ignoreAccounts?: boolean | undefined;
  /** "Show Future Payments": the payments dated after the report day, set against each row (`show_future_payments`). */
  readonly showFuturePayments?: boolean | undefined;
  /** "Show Exchange Rate Revaluation Journals" (`for_revaluation_journals`): rows whose only balance is in the account's currency. */
  readonly forRevaluationJournals?: boolean | undefined;
  /**
   * "In Party Currency" (`in_party_currency`, accounts_receivable.py:303): the amounts are those of the party account's currency
   * (`amount_in_account_currency`), the row says which currency. A party account picked does the same (:303, :524).
   */
  readonly inPartyCurrency?: boolean | undefined;
}

export type AgingSlice = 'notDue' | number;

export interface AgingPage {
  /** The page by number, from 1 (docs/design/accounting-ui.md, "Phân trang báo cáo bằng số trang"). */
  readonly page?: number | undefined;
  readonly limit?: number | undefined;
  /** Only the rows that hold something in this age range (`notDue`, or the index of the range), cut before the paging. */
  readonly slice?: AgingSlice | undefined;
  /** The detail grouped by party: the rows come in the order of the parties and no page cuts a party across. */
  readonly groupBy?: 'party' | undefined;
  /** Without a cap (the export). */
  readonly unlimited?: boolean | undefined;
}

/** An amount in a currency that is not the company's. */
export interface OriginalAmount {
  readonly currency: string;
  readonly amount: number;
}

/** Adds a voucher's own currency to what the party owes in it; currencies are never added to each other. */
function addOriginal(
  party: { originals?: readonly OriginalAmount[] },
  { currency, amount }: OriginalAmount,
): void {
  const have = party.originals ?? [];
  const at = have.findIndex((item) => item.currency === currency);
  party.originals =
    at < 0
      ? [...have, { currency, amount }].sort((a, b) =>
          a.currency.localeCompare(b.currency),
        )
      : have.map((item, index) =>
          index === at
            ? { currency, amount: money(item.amount + amount) }
            : item,
        );
}

/** `original` of a row: none in the company's currency, none when the report is read in the accounts' own. */
function originalOf(
  plan: Settled,
  voucher: Voucher,
): { original?: OriginalAmount } {
  const currency = voucher.currency;
  if (plan.inAccountCurrency || !currency || currency === plan.currency)
    return {};
  const amount = money(voucher.original);
  return amount ? { original: { currency, amount } } : {};
}

export interface AgingRow {
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly account: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly costCenter: string | null;
  readonly remarks: string | null;
  /** The currency the amounts are in: the party account's with "In Party Currency", else the company's (`set_party_details`). */
  readonly currency: string;
  /** What is outstanding in the voucher's own currency, when that is not the company's and the amounts are. */
  readonly original?: OriginalAmount;
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  /** Days from the date the ageing is based on to the date it is aged at (negative: not yet). */
  readonly age: number;
  /** Not yet due or dated after the day the ageing is at. */
  readonly notDue: number;
  /** Goods received and not billed yet: the part of `notDue` that has no invoice and so no due date. */
  readonly unbilled: number;
  /** One amount for each range, then the last open one: `ranges.length + 1` of them. */
  readonly buckets: readonly number[];
  /** With "Show Future Payments": the references and days of the payments dated after the report day, and what they settle. */
  readonly futureRef?: string | null | undefined;
  readonly futureAmount?: number | undefined;
  readonly remainingBalance?: number | undefined;
}

export interface AgingTotals {
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  readonly notDue: number;
  /** Of `notDue`, goods received and not billed yet. */
  readonly unbilled: number;
  readonly buckets: readonly number[];
}

/** One range of the ageing as the tabs show it: the amount and how many rows hold something in it. */
export interface AgingSliceTotal {
  readonly slice: AgingSlice;
  readonly amount: number;
  readonly rows: number;
}

/** A group of the page: its head carries the totals of the whole group, whatever part of it stands on the page. */
export interface AgingPageGroup {
  readonly key: string;
  readonly label: string;
  /** How many rows the whole group has. */
  readonly rows: number;
  readonly outstanding: number;
  /** The page opens with the middle of this group: its head is drawn again with "(tiếp)". */
  readonly continued: boolean;
  /** The page holds the group's last row. */
  readonly complete: boolean;
}

export interface AgingDetail {
  readonly reportDate: string;
  readonly ageAt: string;
  readonly ageingBasedOn: AgeingBasis;
  readonly ranges: readonly number[];
  /** How many rows the report has in the chosen range (all of them with no range). */
  readonly total: number;
  /** Of the whole result, before the range cuts it, so the tabs keep their figures when one is chosen. */
  readonly totals: AgingTotals;
  /** Of the rows the chosen age range keeps (the whole result when none is chosen): the total row under the table. */
  readonly shownTotals: AgingTotals;
  /** How many rows the whole result has, whatever range is chosen. */
  readonly allRows: number;
  readonly sliceTotals: readonly AgingSliceTotal[];
  readonly page: number;
  readonly pageCount: number;
  readonly groups: readonly AgingPageGroup[];
  readonly rows: readonly AgingRow[];
}

export interface AgingSummaryRow {
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly group: string | null;
  readonly groupName: string | null;
  readonly territory: string | null;
  readonly territoryName: string | null;
  readonly creditLimit: number | null;
  /** The unallocated credit on payments and journal entries (paid is shown without it). */
  readonly advance: number;
  /** The currency of the amounts (see `AgingRow.currency`). */
  readonly currency: string;
  /** What the party owes in each foreign currency, beside the total in the company's; absent with none. */
  readonly originals?: readonly OriginalAmount[];
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  readonly notDue: number;
  /** Of `notDue`, goods received and not billed yet. */
  readonly unbilled: number;
  readonly buckets: readonly number[];
  /** What the general ledger says the party owes, and the difference. */
  readonly glBalance: number;
  readonly difference: number;
  /** With "Show Future Payments": what payments dated after the report day settle, and what is left of the outstanding. */
  readonly futureAmount?: number | undefined;
  readonly remainingBalance?: number | undefined;
}

export interface AgingSummary {
  readonly reportDate: string;
  readonly ageAt: string;
  readonly ageingBasedOn: AgeingBasis;
  readonly ranges: readonly number[];
  readonly total: number;
  readonly totals: AgingTotals;
  /** Of the rows the chosen age range keeps (the whole result when none is chosen): the total row under the table. */
  readonly shownTotals: AgingTotals;
  /** How many rows the whole result has, whatever range is chosen. */
  readonly allRows: number;
  readonly sliceTotals: readonly AgingSliceTotal[];
  readonly page: number;
  readonly pageCount: number;
  readonly groups: readonly AgingPageGroup[];
  readonly rows: readonly AgingSummaryRow[];
}

const INVOICE_TYPES = ['salesInvoice', 'purchaseInvoice'] as const;
const INVOICE_TABLES: Readonly<Record<string, string>> = {
  salesInvoice: 'sales_invoices',
  purchaseInvoice: 'purchase_invoices',
};

interface Settled {
  readonly ctx: ReportContext;
  readonly filters: AgingFilters;
  readonly basis: AgeingBasis;
  readonly ranges: readonly number[];
  readonly ageAt: string;
  readonly cutoff: number;
  readonly accounts: readonly string[];
  readonly partyType: 'customer' | 'supplier';
  /** The company's currency. */
  readonly currency: string;
  /** The amounts are read in the party account's currency (`in_party_currency` or a party account picked). */
  readonly inAccountCurrency: boolean;
}

async function settle(
  ctx: ReportContext,
  filters: AgingFilters,
): Promise<Settled> {
  const row: Row | undefined = (
    await rowsOf(
      ctx.knex('account_settings').select('default_ageing_range').limit(1),
    )
  )[0];
  const company: Row | undefined = (
    await rowsOf(ctx.knex('companies').select('default_currency').limit(1))
  )[0];
  const ranges =
    filters.ranges && filters.ranges.length
      ? [...filters.ranges]
      : parseAgeingRange(str(row?.default_ageing_range ?? ''));
  const accounts = await rowsOf(
    ctx
      .knex('accounts')
      .select('id')
      .where('account_type', filters.accountType)
      .where('is_group', false),
  );
  const today = companyToday();
  return {
    ctx,
    filters,
    basis: filters.ageingBasedOn ?? 'dueDate',
    ranges,
    ageAt: filters.ageAsOn === 'today' ? today : filters.reportDate,
    cutoff: 0.5 / 10 ** precisionOf(str(company?.default_currency ?? 'VND')),
    accounts: filters.partyAccount
      ? [filters.partyAccount]
      : accounts.map((account) => str(account.id)),
    partyType: filters.accountType === 'receivable' ? 'customer' : 'supplier',
    currency: str(company?.default_currency ?? 'VND'),
    inAccountCurrency:
      filters.inPartyCurrency === true || Boolean(filters.partyAccount),
  };
}

/** The conditions every payment ledger read of one report shares. */
async function conditions(
  plan: Settled,
): Promise<(query: Knex.QueryBuilder) => Knex.QueryBuilder> {
  const { ctx, filters } = plan;
  const costIds = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : null;
  const groupTable =
    plan.partyType === 'customer' ? 'customer_groups' : 'supplier_groups';
  const groupId = filters.customerGroup ?? filters.supplierGroup;
  const groups = groupId ? await treeIds(ctx, groupTable, [groupId]) : null;
  const territories =
    plan.partyType === 'customer' && filters.territory
      ? await treeIds(ctx, 'territories', [filters.territory])
      : null;
  // accounts_receivable.py:1019: a book picked reads that book's lines only; none picked reads every line.
  const book = await financeBookCondition(ctx, filters, 'partyLedger');
  const partyTable = plan.partyType === 'customer' ? 'customers' : 'suppliers';
  const groupColumn =
    plan.partyType === 'customer' ? 'customer_group' : 'supplier_group';
  return (query) => {
    query
      .where('delinked', false)
      .where('party_type', plan.partyType)
      .whereIn('account', [...plan.accounts])
      .where('posting_date', '<=', filters.reportDate);
    if (filters.parties?.length) query.whereIn('party', [...filters.parties]);
    if (costIds) query.whereIn('cost_center', costIds);
    applyDimensionFilters(query, filters);
    applyFinanceBook(query, book);
    if (groups)
      query.whereIn(
        'party',
        ctx.knex(partyTable).select('id').whereIn(groupColumn, groups),
      );
    if (territories)
      query.whereIn(
        'party',
        ctx.knex('customers').select('id').whereIn('territory', territories),
      );
    if (filters.paymentTermsTemplate) {
      const template = filters.paymentTermsTemplate;
      const invoices =
        INVOICE_TABLES[
          plan.partyType === 'customer' ? 'salesInvoice' : 'purchaseInvoice'
        ];
      query.where(function () {
        this.whereIn(
          'party',
          ctx.knex(partyTable).select('id').where('payment_terms', template),
        ).orWhereIn(
          'against_voucher_no',
          ctx
            .knex(invoices)
            .select('id')
            .where('payment_terms_template', template),
        );
      });
    }
    return query;
  };
}

interface Entry {
  account: string;
  party: string;
  voucherType: string;
  voucherNo: string;
  againstType: string;
  againstNo: string;
  positive: number;
  negative: number;
  /** The sum in the account's own currency, for a report read in the company's. */
  original: number;
  postingDate: string | null;
  dueDate: string | null;
  costCenter: string | null;
  remarks: string | null;
  currency: string | null;
}

interface Voucher {
  account: string;
  party: string;
  voucherType: string;
  voucherNo: string;
  postingDate: string | null;
  dueDate: string | null;
  costCenter: string | null;
  remarks: string | null;
  currency: string | null;
  invoiced: number;
  paid: number;
  creditNote: number;
  original: number;
}

/**
 * The vouchers of the party ledger with their amounts as `update_voucher_balance` classifies them. Returns all of them (settled
 * ones are dropped by the grouped statement), unordered.
 */
async function openVouchers(plan: Settled): Promise<Voucher[]> {
  const { knex } = plan.ctx;
  const apply = await conditions(plan);
  // "Group By Voucher" drops the account from every key, so a voucher on two party accounts is one row.
  const ignore = plan.filters.ignoreAccounts === true;
  const accountKeys = ignore ? [] : ['account'];
  const revaluation = plan.filters.forRevaluationJournals === true;
  const amountColumn = plan.inAccountCurrency
    ? 'amount_in_account_currency'
    : 'amount';
  // The vouchers with something outstanding: the net of the lines against each is not zero. With `for_revaluation_journals` off the
  // amount in the account's currency must be open as well, unless the voucher is a revaluation journal (`accounts_receivable.py:364`).
  const open = apply(knex(PLE))
    .select(
      ...accountKeys,
      'against_voucher_type',
      'against_voucher_no',
      'party',
    )
    .groupBy(
      ...accountKeys,
      'against_voucher_type',
      'against_voucher_no',
      'party',
    );
  // In the account's currency the outstanding and the outstanding in the account's currency are one number (:353-371).
  if (plan.inAccountCurrency)
    open.havingRaw('ABS(SUM(amount_in_account_currency)) >= ?', [plan.cutoff]);
  else if (revaluation)
    open.havingRaw(
      '(ABS(SUM(amount)) >= ? OR ABS(SUM(amount_in_account_currency)) >= ?)',
      [plan.cutoff, plan.cutoff],
    );
  else
    open.havingRaw(
      `ABS(SUM(amount)) >= ? AND (ABS(SUM(amount_in_account_currency)) >= ? OR against_voucher_no IN (
        SELECT id FROM journal_entries WHERE voucher_type IN ('exchangeRateRevaluation', 'exchangeGainOrLoss') AND posting_date <= ?))`,
      [plan.cutoff, plan.cutoff, plan.filters.reportDate],
    );
  const query = apply(knex(PLE))
    .select(
      ...accountKeys,
      'party',
      'voucher_type',
      'voucher_no',
      'against_voucher_type',
      'against_voucher_no',
    )
    .select(
      knex.raw(`${dateOf(plan.ctx, 'MIN(posting_date)')} as posting_date`),
      knex.raw(`${dateOf(plan.ctx, 'MIN(due_date)')} as due_date`),
    )
    .min({ cost_center: 'cost_center' })
    .min({ remarks: 'remarks' })
    .min({ currency: 'account_currency' })
    .modify((builder) => {
      if (ignore) builder.min({ account: 'account' });
    })
    .select(
      // `update_voucher_balance` (:303): the sign is that of `amount`, the value that of the currency the report is in.
      knex.raw(
        `SUM(CASE WHEN amount > 0 THEN ${amountColumn} ELSE 0 END) as positive`,
      ),
      knex.raw(
        `SUM(CASE WHEN amount > 0 THEN 0 ELSE ${amountColumn} END) as negative`,
      ),
      knex.raw('SUM(amount_in_account_currency) as original'),
    )
    .groupBy(
      ...accountKeys,
      'party',
      'voucher_type',
      'voucher_no',
      'against_voucher_type',
      'against_voucher_no',
    );
  query.whereRaw(
    ignore
      ? '(against_voucher_type, against_voucher_no, party) IN ?'
      : '(account, against_voucher_type, against_voucher_no, party) IN ?',
    [open],
  );
  const entries: Entry[] = ((await query) as Record<string, unknown>[]).map(
    (row) => ({
      account: str(row.account),
      party: str(row.party),
      voucherType: str(row.voucher_type),
      voucherNo: str(row.voucher_no),
      againstType: str(row.against_voucher_type),
      againstNo: str(row.against_voucher_no),
      positive: sumOf(row.positive),
      negative: sumOf(row.negative),
      original: sumOf(row.original),
      postingDate: text(row.posting_date),
      dueDate: text(row.due_date),
      costCenter: text(row.cost_center),
      remarks: text(row.remarks),
      currency: text(row.currency),
    }),
  );
  // A negative self line of an invoice is a return unless it is the invoice cancelling itself: `is_return`.
  const maybeReturn = entries.filter(
    (entry) =>
      INVOICE_TYPES.includes(entry.voucherType as never) &&
      entry.voucherNo === entry.againstNo &&
      entry.negative !== 0,
  );
  const returns = new Set<string>();
  for (const type of INVOICE_TYPES) {
    const ids = [
      ...new Set(
        maybeReturn
          .filter((entry) => entry.voucherType === type)
          .map((entry) => entry.voucherNo),
      ),
    ];
    for (let at = 0; at < ids.length; at += 500) {
      const found = await rowsOf(
        knex(INVOICE_TABLES[type])
          .select('id')
          .whereIn('id', ids.slice(at, at + 500))
          .where('is_return', true),
      );
      for (const row of found) returns.add(str(row.id));
    }
  }
  // A receipt books the debt of its typed buying costs under `buyingCharge`: that line is the debt's own.
  const selfOf = (entry: Entry) =>
    (entry.voucherType === entry.againstType ||
      (entry.voucherType === 'purchaseReceipt' &&
        entry.againstType === 'buyingCharge')) &&
    entry.voucherNo === entry.againstNo;
  const byTarget = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = [
      ignore ? '' : entry.account,
      entry.party,
      entry.againstType,
      entry.againstNo,
    ].join('\u0001');
    const list = byTarget.get(key);
    if (list) list.push(entry);
    else byTarget.set(key, [entry]);
  }
  const vouchers: Voucher[] = [];
  for (const group of byTarget.values()) {
    const hasSelf = group.some(selfOf);
    // The voucher a line settles is its row; with no row of its own (a filter cut it), the line is a row of its own voucher.
    const parts = hasSelf ? [group] : splitByVoucher(group);
    for (const part of parts) {
      const head = hasSelf ? part.find(selfOf)! : part[0];
      const voucher: Voucher = {
        account: head.account,
        party: head.party,
        voucherType: hasSelf ? head.againstType : head.voucherType,
        voucherNo: hasSelf ? head.againstNo : head.voucherNo,
        postingDate: minOf(
          part.filter((e) => !hasSelf || selfOf(e)).map((e) => e.postingDate),
        ),
        dueDate: minOf(
          part.filter((e) => !hasSelf || selfOf(e)).map((e) => e.dueDate),
        ),
        costCenter: head.costCenter,
        remarks: head.remarks,
        currency: head.currency,
        invoiced: 0,
        paid: 0,
        creditNote: 0,
        original: 0,
      };
      for (const entry of part) {
        voucher.original += entry.original;
        const invoice = INVOICE_TYPES.includes(entry.voucherType as never);
        const payment =
          (entry.voucherType === 'journalEntry' ||
            entry.voucherType === 'paymentEntry') &&
          entry.voucherNo !== entry.againstNo;
        if (entry.positive !== 0) {
          if (payment) voucher.paid -= entry.positive;
          else voucher.invoiced += entry.positive;
        }
        if (entry.negative !== 0) {
          if (invoice) {
            if (
              voucher.voucherNo === entry.voucherNo &&
              entry.voucherNo === entry.againstNo &&
              !returns.has(entry.voucherNo)
            )
              voucher.paid -= entry.negative;
            else voucher.creditNote -= entry.negative;
          } else voucher.paid -= entry.negative;
        }
      }
      vouchers.push(voucher);
    }
  }
  return vouchers;
}

function splitByVoucher(group: readonly Entry[]): Entry[][] {
  const parts = new Map<string, Entry[]>();
  for (const entry of group) {
    const key = `${entry.voucherType}\u0001${entry.voucherNo}`;
    const list = parts.get(key);
    if (list) list.push(entry);
    else parts.set(key, [entry]);
  }
  return [...parts.values()];
}

function minOf(values: readonly (string | null)[]): string | null {
  let best: string | null = null;
  for (const value of values)
    if (value && (!best || value < best)) best = value;
  return best;
}

/** `set_ageing` and `get_ageing_data`: the amount goes in the first range whose days it does not pass. */
function age(
  plan: Settled,
  outstanding: number,
  entryDate: string,
): { age: number; notDue: number; buckets: number[] } {
  const buckets = plan.ranges.map(() => 0).concat(0);
  const days = diffDays(plan.ageAt, entryDate);
  if (entryDate > plan.ageAt)
    return { age: days, notDue: outstanding, buckets };
  const index = plan.ranges.findIndex((upper) => days <= upper);
  buckets[index < 0 ? plan.ranges.length : index] = outstanding;
  return { age: days, notDue: 0, buckets };
}

export async function agingDetail(
  ctx: ReportContext,
  filters: AgingFilters,
  page: AgingPage = {},
): Promise<AgingDetail> {
  const plan = await settle(ctx, filters);
  const rows = await detailRows(plan, true, page.unlimited === true);
  const ordered =
    page.groupBy === 'party'
      ? [...rows].sort(
          (a, b) =>
            str(a.partyName ?? a.party).localeCompare(
              str(b.partyName ?? b.party),
              'vi',
            ) ||
            str(a.party).localeCompare(str(b.party)) ||
            str(a.postingDate).localeCompare(str(b.postingDate)),
        )
      : rows;
  const cut = paged(
    plan,
    ordered,
    page,
    page.groupBy === 'party'
      ? {
          keyOf: (row) => `${row.partyType}:${row.party}`,
          labelOf: (row) => row.partyName ?? row.party,
        }
      : undefined,
  );
  return {
    reportDate: filters.reportDate,
    ageAt: plan.ageAt,
    ageingBasedOn: plan.basis,
    ranges: plan.ranges,
    ...cut,
  };
}

/**
 * The totals of the whole report, the figures above its table, without cutting a page or reading the parties' details: what the
 * home page shows as receivable and payable. The rows come from the same 60 second memory as the report's own.
 */
export async function agingTotals(
  ctx: ReportContext,
  filters: AgingFilters,
): Promise<AgingTotals> {
  const plan = await settle(ctx, filters);
  return totalsOf(plan, await detailRows(plan, false));
}

/** The party that is most overdue at the day the ageing is at, for the home page's "quá hạn nhiều nhất". */
export interface AgingTopOverdue {
  readonly partyType: string;
  readonly party: string;
  readonly name: string;
  /** What is past due (outstanding less what is not yet due), in the report's currency. */
  readonly amount: number;
}

/**
 * The totals of the report and the party with the most past due, from the same rows (and so the same 60 second memory) as
 * `agingTotals`: the home page asks for both and the rows are built once.
 */
export async function agingTotalsWithTop(
  ctx: ReportContext,
  filters: AgingFilters,
): Promise<{ totals: AgingTotals; top: AgingTopOverdue | null }> {
  const plan = await settle(ctx, filters);
  const rows = await detailRows(plan, false);
  const byParty = new Map<string, AgingTopOverdue>();
  for (const row of rows) {
    const overdue = money(row.outstanding - row.notDue);
    if (overdue <= 0) continue;
    const key = `${row.partyType}:${row.party}`;
    const found = byParty.get(key);
    byParty.set(key, {
      partyType: row.partyType,
      party: row.party,
      name: found?.name ?? row.partyName ?? row.party,
      amount: money((found?.amount ?? 0) + overdue),
    });
  }
  let top: AgingTopOverdue | null = null;
  for (const item of byParty.values())
    if (!top || item.amount > top.amount) top = item;
  return { totals: totalsOf(plan, rows), top };
}

/** Whether a row holds something in an age range. */
export function inSlice(
  row: { readonly notDue: number; readonly buckets: readonly number[] },
  slice: AgingSlice,
): boolean {
  return slice === 'notDue'
    ? Math.abs(row.notDue) >= 0.005
    : Math.abs(row.buckets[slice] ?? 0) >= 0.005;
}

/**
 * The part of an answer that follows the paging, shared by the detail and the summary: the range cuts the rows first, then the
 * page is taken (never across a group), while `totals` and `sliceTotals` stay those of the whole result so the tabs above the
 * table do not move when one is chosen. The rows are worked out once for the filters; each page is a cut of that result.
 */
function paged<
  R extends {
    readonly outstanding: number;
    readonly notDue: number;
    readonly buckets: readonly number[];
    readonly invoiced: number;
    readonly paid: number;
    readonly creditNote: number;
  },
>(
  plan: Settled,
  rows: readonly R[],
  page: AgingPage,
  groups?: {
    readonly keyOf: (row: R) => string;
    readonly labelOf: (row: R) => string;
  },
): {
  total: number;
  totals: AgingTotals;
  shownTotals: AgingTotals;
  allRows: number;
  sliceTotals: AgingSliceTotal[];
  page: number;
  pageCount: number;
  groups: AgingPageGroup[];
  rows: R[];
} {
  const totals = totalsOf(plan, rows);
  const sliceTotals: AgingSliceTotal[] = [
    {
      slice: 'notDue',
      amount: totals.notDue,
      rows: rows.filter((row) => inSlice(row, 'notDue')).length,
    },
    ...totals.buckets.map((amount, index) => ({
      slice: index,
      amount,
      rows: rows.filter((row) => inSlice(row, index)).length,
    })),
  ];
  const shown =
    page.slice === undefined
      ? rows
      : rows.filter((row) => inSlice(row, page.slice!));
  const shownTotals = shown === rows ? totals : totalsOf(plan, shown);
  const allRows = rows.length;
  if (page.unlimited)
    return {
      total: shown.length,
      totals,
      shownTotals,
      allRows,
      sliceTotals,
      page: 1,
      pageCount: 1,
      groups: [],
      rows: [...shown],
    };
  const limit = Math.min(Math.max(Math.trunc(page.limit ?? 100), 1), 1000);
  const cut = pageByGroups(
    shown,
    groups ? groups.keyOf : () => '',
    page.page ?? 1,
    limit,
  );
  const window = shown.slice(cut.start, cut.end);
  const heads: AgingPageGroup[] = groups
    ? cut.segments.map((segment) => {
        const whole = shown.filter((row) => groups.keyOf(row) === segment.key);
        return {
          key: segment.key,
          label: groups.labelOf(whole[0]),
          rows: segment.size,
          outstanding: money(
            whole.reduce((sum, row) => sum + row.outstanding, 0),
          ),
          continued: segment.continued,
          complete: segment.complete,
        };
      })
    : [];
  return {
    total: shown.length,
    totals,
    shownTotals,
    allRows,
    sliceTotals,
    page: cut.page,
    pageCount: cut.pageCount,
    groups: heads,
    rows: window,
  };
}

function totalsOf(
  plan: Settled,
  rows: readonly {
    invoiced: number;
    paid: number;
    creditNote: number;
    outstanding: number;
    notDue: number;
    unbilled?: number;
    buckets: readonly number[];
  }[],
): AgingTotals {
  const buckets = plan.ranges.map(() => 0).concat(0);
  let invoiced = 0;
  let paid = 0;
  let creditNote = 0;
  let outstanding = 0;
  let notDue = 0;
  let unbilled = 0;
  for (const row of rows) {
    invoiced += row.invoiced;
    paid += row.paid;
    creditNote += row.creditNote;
    outstanding += row.outstanding;
    notDue += row.notDue;
    unbilled += row.unbilled ?? 0;
    row.buckets.forEach((value, index) => (buckets[index] += value));
  }
  return {
    invoiced: money(invoiced),
    paid: money(paid),
    creditNote: money(creditNote),
    outstanding: money(outstanding),
    notDue: money(notDue),
    unbilled: money(unbilled),
    buckets: buckets.map(money),
  };
}

/** The open vouchers, named, dated and aged, in the order of the report: by posting date then party. */
/** `withNumbers` false leaves the voucher numbers out (the summary shows none), saving a statement for each 500 vouchers. */
/**
 * The built rows of the filters, from the 60 second memory when it has them (`result-cache.ts`). The page, the age tab
 * and the grouping are not part of the key: they only cut what is built. The export (`fresh`) always builds.
 */
async function detailRows(
  plan: Settled,
  withNumbers = true,
  fresh = false,
): Promise<AgingRow[]> {
  if (fresh) return buildDetailRows(plan, withNumbers);
  const { slice: _slice, ...filters } = plan.filters;
  const key = JSON.stringify([
    filters,
    plan.ageAt,
    plan.ranges,
    plan.basis,
    plan.cutoff,
    plan.accounts,
    withNumbers,
  ]);
  return cachedResult(plan.ctx.knex, key, () =>
    buildDetailRows(plan, withNumbers),
  );
}

async function buildDetailRows(
  plan: Settled,
  withNumbers = true,
): Promise<AgingRow[]> {
  const { ctx } = plan;
  const vouchers = (await openVouchers(plan))
    .map((voucher) => ({
      ...voucher,
      outstanding: money(voucher.invoiced - voucher.paid - voucher.creditNote),
    }))
    // A revaluation row can hold nothing in the company's currency and still be open in the account's.
    .filter(
      (voucher) =>
        plan.filters.forRevaluationJournals === true ||
        Math.abs(voucher.outstanding) >= plan.cutoff,
    );
  const names = await partyNames(
    ctx,
    vouchers.map((voucher) => ({
      partyType: plan.partyType,
      party: voucher.party,
    })),
  );
  const numbers = new Map<string, string>();
  const ids = [...new Set(vouchers.map((voucher) => voucher.voucherNo))];
  for (let at = 0; withNumbers && at < ids.length; at += 500) {
    const found = await rowsOf(
      ctx
        .knex(GL)
        .select('voucher_no')
        .min({ number: 'voucher_number' })
        .whereIn('voucher_no', ids.slice(at, at + 500))
        .groupBy('voucher_no'),
    );
    for (const row of found)
      if (row.number) numbers.set(str(row.voucher_no), str(row.number));
  }
  if (withNumbers && plan.partyType === 'supplier')
    for (const [id, number] of await chargeVoucherNumbers(
      ctx.knex,
      vouchers
        .filter((voucher) => holdsCharges(voucher.voucherType))
        .map((voucher) => voucher.voucherNo),
    ))
      numbers.set(id, number);
  const bills = new Map<
    string,
    { billNo: string | null; billDate: string | null }
  >();
  if (plan.partyType === 'supplier') {
    const purchase = vouchers
      .filter((voucher) => voucher.voucherType === 'purchaseInvoice')
      .map((voucher) => voucher.voucherNo);
    for (let at = 0; at < purchase.length; at += 500) {
      const found = await rowsOf(
        ctx
          .knex('purchase_invoices')
          .select(
            'id',
            'bill_no',
            ctx.knex.raw(`${dateOf(ctx, 'bill_date')} as bill_date`),
          )
          .whereIn('id', purchase.slice(at, at + 500)),
      );
      for (const row of found)
        bills.set(str(row.id), {
          billNo: text(row.bill_no),
          billDate: text(row.bill_date),
        });
    }
  }
  const rows: AgingRow[] = vouchers.map((voucher) => {
    const bill = bills.get(voucher.voucherNo);
    const posting = voucher.postingDate;
    const entryDate =
      plan.basis === 'dueDate'
        ? (voucher.dueDate ?? posting)
        : plan.basis === 'supplierInvoiceDate'
          ? (bill?.billDate ?? posting)
          : posting;
    // Goods received and not billed yet have no due date: owed, and in no age range.
    const aged =
      voucher.voucherType === 'purchaseReceipt'
        ? {
            age: diffDays(plan.ageAt, entryDate ?? plan.ageAt),
            notDue: voucher.outstanding,
            buckets: plan.ranges.map(() => 0).concat(0),
          }
        : age(plan, voucher.outstanding, entryDate ?? plan.ageAt);
    return {
      partyType: plan.partyType,
      party: voucher.party,
      partyName: names.get(`${plan.partyType}:${voucher.party}`) ?? null,
      account: voucher.account,
      voucherType: voucher.voucherType,
      voucherNo: voucher.voucherNo,
      voucherNumber: numbers.get(voucher.voucherNo) ?? null,
      postingDate: posting,
      dueDate: voucher.dueDate,
      billNo: bill?.billNo ?? null,
      billDate: bill?.billDate ?? null,
      costCenter: voucher.costCenter,
      remarks: voucher.remarks ? voucher.remarks.slice(0, 500) : null,
      currency: plan.inAccountCurrency
        ? (voucher.currency ?? plan.currency)
        : plan.currency,
      invoiced: money(voucher.invoiced),
      paid: money(voucher.paid),
      creditNote: money(voucher.creditNote),
      outstanding: voucher.outstanding,
      ...originalOf(plan, voucher),
      age: aged.age,
      notDue: money(aged.notDue),
      unbilled:
        voucher.voucherType === 'purchaseReceipt' ? voucher.outstanding : 0,
      buckets: aged.buckets.map(money),
    };
  });
  const sorted = rows.sort(
    (a, b) =>
      str(a.postingDate).localeCompare(str(b.postingDate)) ||
      str(a.partyName ?? a.party).localeCompare(
        str(b.partyName ?? b.party),
        'vi',
      ) ||
      str(a.voucherNumber ?? a.voucherNo).localeCompare(
        str(b.voucherNumber ?? b.voucherNo),
      ),
  );
  return plan.filters.showFuturePayments
    ? withFuturePayments(plan, sorted)
    : sorted;
}

interface Future {
  readonly ref: string;
  readonly date: string;
  amount: number;
}

/**
 * `get_future_payments` (accounts_receivable.py:673): the payments approved after the report day, from the references of the payment
 * entries and from the journal lines that name an invoice (kept when their net is positive), each a list under (invoice, party).
 */
async function futurePayments(plan: Settled): Promise<Map<string, Future[]>> {
  const { knex } = plan.ctx;
  const { filters } = plan;
  const payable = plan.partyType === 'supplier';
  const found = new Map<string, Future[]>();
  const add = (invoice: unknown, party: unknown, future: Future) => {
    if (!invoice || !future.amount) return;
    const key = `${str(invoice)}\u0001${str(party)}`;
    const list = found.get(key);
    if (list) list.push(future);
    else found.set(key, [future]);
  };
  const payments = await rowsOf(
    knex('payment_entry_references as r')
      .join('payment_entries as p', 'p.id', 'r.document_id')
      .select(
        'r.reference_name',
        'p.party',
        'p.cheque_no',
        knex.raw(`${dateOf(plan.ctx, 'p.posting_date')} as posting_date`),
        'r.allocated_amount',
        'p.payment_type',
        'p.source_exchange_rate',
        'p.target_exchange_rate',
      )
      .where('p.status', 'approved')
      .where('p.posting_date', '>', filters.reportDate)
      .where('p.party_type', plan.partyType)
      .orderBy('p.posting_date')
      .orderBy('p.id'),
  );
  for (const row of payments) {
    const rate = numberOf(
      row.payment_type === 'receive'
        ? row.source_exchange_rate
        : row.target_exchange_rate,
    );
    add(row.reference_name, row.party, {
      ref: str(row.cheque_no ?? ''),
      date: str(row.posting_date),
      // In the account's currency the allocation is taken as it stands (`future_amount`), else in the company's.
      amount: money(
        numberOf(row.allocated_amount) *
          (plan.inAccountCurrency ? 1 : rate || 1),
      ),
    });
  }
  // With a party picked the journal lines net against each other, as `get_future_payments_from_journal_entry` does.
  const net = Boolean(filters.parties?.length);
  const suffix = plan.inAccountCurrency ? '_in_account_currency' : '';
  const side = `${payable ? 'debit' : 'credit'}${suffix}`;
  const other = `${payable ? 'credit' : 'debit'}${suffix}`;
  const sum = net ? `SUM(a.${side} - a.${other})` : `SUM(a.${side})`;
  const journals = await rowsOf(
    knex('journal_entry_accounts as a')
      .join('journal_entries as j', 'j.id', 'a.document_id')
      .select(
        'a.reference_name',
        'a.party',
        'j.cheque_no',
        knex.raw(`${dateOf(plan.ctx, 'j.posting_date')} as posting_date`),
        knex.raw(`${sum} as amount`),
      )
      .where('j.status', 'approved')
      .where('j.posting_date', '>', filters.reportDate)
      .where('a.party_type', plan.partyType)
      .whereNotNull('a.reference_name')
      .where('a.reference_name', '!=', '')
      .groupBy(
        'j.id',
        'a.reference_name',
        'a.party',
        'a.party_type',
        'j.posting_date',
        'j.cheque_no',
      )
      .havingRaw(`${sum} > 0`)
      .orderBy('j.posting_date')
      .orderBy('j.id'),
  );
  for (const row of journals)
    add(row.reference_name, row.party, {
      ref: str(row.cheque_no ?? ''),
      date: str(row.posting_date),
      amount: money(numberOf(row.amount)),
    });
  return found;
}

/** `allocate_future_payments` (:768): each row takes what it still owes from the payments of its invoice, the oldest first. */
async function withFuturePayments(
  plan: Settled,
  rows: AgingRow[],
): Promise<AgingRow[]> {
  const future = await futurePayments(plan);
  return rows.map((row) => {
    let remaining = row.outstanding;
    let taken = 0;
    const refs: string[] = [];
    for (const payment of future.get(`${row.voucherNo}\u0001${row.party}`) ??
      []) {
      if (remaining === 0 || !payment.amount) continue;
      const amount = Math.min(payment.amount, remaining);
      taken = money(taken + amount);
      payment.amount = money(payment.amount - amount);
      remaining = money(row.outstanding - taken);
      refs.push(`${payment.ref}/${payment.date}`);
    }
    return {
      ...row,
      futureRef: refs.length ? refs.join(', ') : null,
      futureAmount: taken,
      remainingBalance: remaining,
    };
  });
}

/** The summary by party: the detail added up for each party, without the parties that owe nothing. */
export async function agingSummary(
  ctx: ReportContext,
  filters: AgingFilters,
  page: AgingPage = {},
): Promise<AgingSummary> {
  const plan = await settle(ctx, filters);
  const detail = await detailRows(plan, false, page.unlimited === true);
  const parties = new Map<string, AgingSummaryRow & { buckets: number[] }>();
  const advance = new Map<string, number>();
  // In the party's currency a party with debts in two currencies has two rows: the amounts do not add up.
  const keyOf = (party: string, currency: string): string =>
    plan.inAccountCurrency ? `${party}\u0001${currency}` : party;
  for (const row of detail) {
    const key = keyOf(row.party, row.currency);
    let party = parties.get(key);
    if (!party) {
      party = {
        partyType: row.partyType,
        party: row.party,
        partyName: row.partyName,
        group: null,
        groupName: null,
        territory: null,
        territoryName: null,
        creditLimit: null,
        advance: 0,
        currency: row.currency,
        invoiced: 0,
        paid: 0,
        creditNote: 0,
        outstanding: 0,
        notDue: 0,
        unbilled: 0,
        buckets: plan.ranges.map(() => 0).concat(0),
        glBalance: 0,
        difference: 0,
        ...(filters.showFuturePayments
          ? { futureAmount: 0, remainingBalance: 0 }
          : {}),
      };
      parties.set(key, party);
    }
    const target = party as unknown as Record<string, number>;
    target.invoiced = money(target.invoiced + row.invoiced);
    target.paid = money(target.paid + row.paid);
    target.creditNote = money(target.creditNote + row.creditNote);
    target.outstanding = money(target.outstanding + row.outstanding);
    target.notDue = money(target.notDue + row.notDue);
    target.unbilled = money(target.unbilled + row.unbilled);
    if (filters.showFuturePayments)
      target.futureAmount = money(
        (target.futureAmount ?? 0) + (row.futureAmount ?? 0),
      );
    if (row.original) addOriginal(party, row.original);
    row.buckets.forEach(
      (value, index) =>
        (party.buckets[index] = money(party.buckets[index] + value)),
    );
    // An advance is what a payment or journal entry holds that settled nothing (`get_unallocated_credit`).
    if (!INVOICE_TYPES.includes(row.voucherType as never))
      advance.set(
        key,
        money((advance.get(key) ?? 0) + Math.max(row.paid - row.invoiced, 0)),
      );
  }
  const live = [...parties.values()].filter(
    (party) => Math.abs(party.outstanding) >= plan.cutoff,
  );
  const { knex } = ctx;
  const table = plan.partyType === 'customer' ? 'customers' : 'suppliers';
  const groupColumn =
    plan.partyType === 'customer' ? 'customer_group' : 'supplier_group';
  const groupTable =
    plan.partyType === 'customer' ? 'customer_groups' : 'supplier_groups';
  const detailsOf = await namesOf(
    ctx,
    table,
    live.map((party) => party.party),
    plan.partyType === 'customer' ? [groupColumn, 'territory'] : [groupColumn],
  );
  const groups = await namesOf(
    ctx,
    groupTable,
    [...detailsOf.values()].map((row) => text(row[groupColumn])),
  );
  const territories = await namesOf(
    ctx,
    'territories',
    [...detailsOf.values()].map((row) => text(row.territory)),
  );
  const limits = new Map<string, number>();
  if (plan.partyType === 'customer') {
    const ids = live.map((party) => party.party);
    for (let at = 0; at < ids.length; at += 500) {
      const found = await rowsOf(
        knex('customer_credit_limits')
          .select('document_id', 'credit_limit')
          .whereIn('document_id', ids.slice(at, at + 500)),
      );
      for (const row of found)
        limits.set(str(row.document_id), sumOf(row.credit_limit));
    }
    const missing = live.filter((party) => !limits.has(party.party));
    const groupIds = [
      ...new Set(
        missing.flatMap((party) => {
          const id = text(detailsOf.get(party.party)?.[groupColumn]);
          return id ? [id] : [];
        }),
      ),
    ];
    const byGroup = new Map<string, number>();
    for (let at = 0; at < groupIds.length; at += 500) {
      const found = await rowsOf(
        knex('customer_group_credit_limits')
          .select('document_id', 'credit_limit')
          .whereIn('document_id', groupIds.slice(at, at + 500)),
      );
      for (const row of found)
        byGroup.set(str(row.document_id), sumOf(row.credit_limit));
    }
    for (const party of missing) {
      const id = text(detailsOf.get(party.party)?.[groupColumn]);
      if (id && byGroup.has(id)) limits.set(party.party, byGroup.get(id)!);
    }
  }
  // What the general ledger holds for each party on the party accounts, to show a difference (`show_gl_balance`).
  const glBalances = new Map<string, number>();
  const ids = live.map((party) => party.party);
  const sign = plan.partyType === 'customer' ? 1 : -1;
  for (let at = 0; at < ids.length; at += 500) {
    const found = await rowsOf(
      knex(GL)
        .select('party', 'account_currency')
        .sum(
          plan.inAccountCurrency
            ? {
                debit: 'debit_in_account_currency',
                credit: 'credit_in_account_currency',
              }
            : { debit: 'debit', credit: 'credit' },
        )
        .where('is_cancelled', false)
        .where('party_type', plan.partyType)
        .whereIn('account', [...plan.accounts])
        .where('posting_date', '<=', filters.reportDate)
        .whereIn('party', ids.slice(at, at + 500))
        .groupBy('party', 'account_currency'),
    );
    for (const row of found) {
      const key = keyOf(str(row.party), str(row.account_currency));
      glBalances.set(
        key,
        money(
          (glBalances.get(key) ?? 0) +
            sign * (numberOf(row.debit) - numberOf(row.credit)),
        ),
      );
    }
  }
  const rows = live
    .map((party): AgingSummaryRow => {
      const details = detailsOf.get(party.party);
      const groupId = text(details?.[groupColumn]);
      const territoryId = text(details?.territory);
      const given = advance.get(keyOf(party.party, party.currency)) ?? 0;
      const glBalance = glBalances.get(keyOf(party.party, party.currency)) ?? 0;
      return {
        ...party,
        group: groupId,
        groupName: groupId
          ? str(groups.get(groupId)?.name ?? '') || null
          : null,
        territory: territoryId,
        territoryName: territoryId
          ? str(territories.get(territoryId)?.name ?? '') || null
          : null,
        creditLimit: limits.get(party.party) ?? null,
        advance: given,
        paid: money(party.paid - given),
        glBalance,
        difference: money(party.outstanding - glBalance),
        ...(filters.showFuturePayments
          ? {
              remainingBalance: money(
                party.outstanding - (party.futureAmount ?? 0),
              ),
            }
          : {}),
      };
    })
    .sort((a, b) =>
      str(a.partyName ?? a.party).localeCompare(
        str(b.partyName ?? b.party),
        'vi',
      ),
    );
  return {
    reportDate: filters.reportDate,
    ageAt: plan.ageAt,
    ageingBasedOn: plan.basis,
    ranges: plan.ranges,
    ...paged(plan, rows, { ...page, groupBy: undefined }),
  };
}

export { addDays };
