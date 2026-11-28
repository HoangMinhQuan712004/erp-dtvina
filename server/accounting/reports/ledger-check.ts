import { numberOf, precisionOf } from '../posting-math.js';
import {
  GL,
  PLE,
  ReportError,
  money,
  partyNames,
  sumOf,
  text,
  type ReportContext,
  str,
  rowsOf,
  type Row,
} from './shared.js';

/**
 * The check of the general ledger against the payment ledger (`general_and_payment_ledger_comparison.py`): for every receivable
 * and payable account the party's balance in `gl_entries` must be the party's balance in `payment_ledger_entries`, voucher by
 * voucher. ERPNext compares every voucher of the period in memory. Here the first look is by party (two grouped statements on the
 * party indexes, whatever the number of vouchers), and only for the parties that differ the vouchers are compared as ERPNext
 * does, so a ledger without a fault costs two statements and a ledger with one costs what the faulty parties hold.
 */
export interface LedgerCheckFilters {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly partyType?: string | undefined;
  readonly parties?: readonly string[] | undefined;
  readonly accounts?: readonly string[] | undefined;
  readonly voucher?: string | undefined;
}

export interface PartyDifference {
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountType: 'receivable' | 'payable';
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly glBalance: number;
  readonly paymentLedgerBalance: number;
  /** General ledger minus payment ledger. */
  readonly difference: number;
}

export interface VoucherDifference {
  readonly account: string;
  readonly accountNumber: string | null;
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly againstVoucherType: string;
  readonly againstVoucherNo: string;
  readonly glBalance: number;
  readonly paymentLedgerBalance: number;
}

export interface LedgerCheck {
  readonly checked: { readonly parties: number };
  readonly consistent: boolean;
  readonly parties: readonly PartyDifference[];
  readonly vouchers: readonly VoucherDifference[];
  readonly voucherCount: number;
}

const PARTIES_MAX = 5000;
const PARTY_CHUNK = 200;

export async function ledgerCheck(
  ctx: ReportContext,
  filters: LedgerCheckFilters,
  page: { offset?: number; limit?: number; unlimited?: boolean } = {},
): Promise<LedgerCheck> {
  const { knex } = ctx;
  if (filters.from && filters.to && filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const company: Row | undefined = (
    await rowsOf(knex('companies').select('default_currency').limit(1))
  )[0];
  const cutoff =
    0.5 / 10 ** precisionOf(str(company?.default_currency ?? 'VND'));
  const accountRows = await rowsOf(
    knex('accounts')
      .select('id', 'account_number', 'account_type')
      .whereIn('account_type', ['receivable', 'payable'])
      .modify((query) => {
        if (filters.accounts?.length)
          query.whereIn('id', [...filters.accounts]);
      }),
  );
  const type = new Map(
    accountRows.map((row) => [str(row.id), str(row.account_type)]),
  );
  const number = new Map(
    accountRows.map((row) => [str(row.id), text(row.account_number)]),
  );
  const accounts = [...type.keys()];
  const receivable = accounts.filter((id) => type.get(id) === 'receivable');

  const common = <T extends import('knex').Knex.QueryBuilder>(
    query: T,
    cancelled: 'is_cancelled' | 'delinked',
  ): T => {
    query.where(cancelled, false).whereIn('account', accounts);
    if (filters.from) query.where('posting_date', '>=', filters.from);
    if (filters.to) query.where('posting_date', '<=', filters.to);
    if (filters.partyType) query.where('party_type', filters.partyType);
    if (filters.parties?.length) query.whereIn('party', [...filters.parties]);
    if (filters.voucher) query.where('voucher_no', filters.voucher);
    return query;
  };

  // 1. By party and account: what each ledger says. A receivable account is debit minus credit, a payable one credit minus debit.
  const glByParty = new Map<string, { debit: number; credit: number }>();
  for (const row of (await common(
    knex(GL)
      .select('account', 'party_type', 'party')
      .sum({ debit: 'debit', credit: 'credit' })
      .whereNotNull('party')
      .groupBy('account', 'party_type', 'party'),
    'is_cancelled',
  )) as Record<string, unknown>[])
    glByParty.set([row.account, row.party_type, row.party].join('\u0001'), {
      debit: sumOf(row.debit),
      credit: sumOf(row.credit),
    });
  const pleByParty = new Map<string, number>();
  for (const row of (await common(
    knex(PLE)
      .select('account', 'party_type', 'party')
      .sum({ amount: 'amount' })
      .whereNotNull('party')
      .groupBy('account', 'party_type', 'party'),
    'delinked',
  )) as Record<string, unknown>[])
    pleByParty.set(
      [row.account, row.party_type, row.party].join('\u0001'),
      sumOf(row.amount),
    );
  const keys = new Set([...glByParty.keys(), ...pleByParty.keys()]);
  const differing: { key: string; gl: number; ple: number }[] = [];
  for (const key of keys) {
    const [account] = key.split('\u0001');
    const g = glByParty.get(key) ?? { debit: 0, credit: 0 };
    const gl = money(
      receivable.includes(account) ? g.debit - g.credit : g.credit - g.debit,
    );
    const ple = pleByParty.get(key) ?? 0;
    if (Math.abs(gl - ple) >= cutoff) differing.push({ key, gl, ple });
  }
  if (differing.length > PARTIES_MAX && !page.unlimited)
    throw new ReportError(
      'ACCOUNTING_REPORT_TOO_LARGE',
      'The report has too many rows to show. Narrow the filters or export it.',
      413,
      undefined,
      { rows: differing.length, max: PARTIES_MAX },
    );
  const names = await partyNames(
    ctx,
    differing.map((item) => {
      const [, partyType, party] = item.key.split('\u0001');
      return { partyType, party };
    }),
  );
  const parties: PartyDifference[] = differing
    .map((item) => {
      const [account, partyType, party] = item.key.split('\u0001');
      return {
        account,
        accountNumber: number.get(account) ?? null,
        accountType: type.get(account) as 'receivable' | 'payable',
        partyType,
        party,
        partyName: names.get(`${partyType}:${party}`) ?? null,
        glBalance: item.gl,
        paymentLedgerBalance: item.ple,
        difference: money(item.gl - item.ple),
      };
    })
    .sort(
      (a, b) =>
        Math.abs(b.difference) - Math.abs(a.difference) ||
        str(a.partyName ?? a.party).localeCompare(
          str(b.partyName ?? b.party),
          'vi',
        ),
    );

  // 2. Voucher by voucher for those parties only (`compare`): a voucher on one side only, or with another amount on each.
  const vouchers: VoucherDifference[] = [];
  const key7 = (row: Record<string, unknown>, against: boolean): string =>
    [
      row.account,
      row.voucher_type,
      row.voucher_no,
      row.party_type,
      row.party,
      against ? row.against_type : row.against_voucher_type,
      against ? row.against_no : row.against_voucher_no,
    ].join('\u0001');
  for (let at = 0; at < parties.length; at += PARTY_CHUNK) {
    const chunk = parties.slice(at, at + PARTY_CHUNK);
    const ids = [...new Set(chunk.map((party) => party.party))];
    const wanted = new Set(
      chunk.map((p) => `${p.account}\u0001${p.partyType}\u0001${p.party}`),
    );
    const glRows = await rowsOf(
      common(
        knex(GL)
          .select(
            'account',
            'voucher_type',
            'voucher_no',
            'party_type',
            'party',
            knex.raw(
              "COALESCE(NULLIF(against_voucher_type, ''), voucher_type) as against_type",
            ),
            knex.raw(
              "COALESCE(NULLIF(against_voucher, ''), voucher_no) as against_no",
            ),
          )
          .sum({ debit: 'debit', credit: 'credit' })
          .whereIn('party', ids)
          .groupBy(
            'account',
            'voucher_type',
            'voucher_no',
            'party_type',
            'party',
            knex.raw(
              "COALESCE(NULLIF(against_voucher_type, ''), voucher_type)",
            ),
            knex.raw("COALESCE(NULLIF(against_voucher, ''), voucher_no)"),
          ),
        'is_cancelled',
      ),
    );
    const pleRows = await rowsOf(
      common(
        knex(PLE)
          .select(
            'account',
            'voucher_type',
            'voucher_no',
            'party_type',
            'party',
            'against_voucher_type',
            'against_voucher_no',
          )
          .sum({ amount: 'amount' })
          .whereIn('party', ids)
          .groupBy(
            'account',
            'voucher_type',
            'voucher_no',
            'party_type',
            'party',
            'against_voucher_type',
            'against_voucher_no',
          ),
        'delinked',
      ),
    );
    const gl = new Map<string, number>();
    for (const row of glRows) {
      if (!wanted.has([row.account, row.party_type, row.party].join('\u0001')))
        continue;
      const sign = receivable.includes(str(row.account)) ? 1 : -1;
      gl.set(
        key7(row, true),
        money(sign * (numberOf(row.debit) - numberOf(row.credit))),
      );
    }
    // A payment ledger line re-pointed by a reconciliation leaves the general ledger line unallocated: fold it under the
    // voucher's own row when the general ledger has no row for the new target (`fold_reconciled_allocations`).
    const ple = new Map<string, number>();
    for (const row of pleRows) {
      if (!wanted.has([row.account, row.party_type, row.party].join('\u0001')))
        continue;
      let key = key7(row, false);
      if (!gl.has(key)) {
        const own = [
          row.account,
          row.voucher_type,
          row.voucher_no,
          row.party_type,
          row.party,
          row.voucher_type,
          row.voucher_no,
        ].join('\u0001');
        if (gl.has(own)) key = own;
      }
      ple.set(key, money((ple.get(key) ?? 0) + sumOf(row.amount)));
    }
    for (const key of new Set([...gl.keys(), ...ple.keys()])) {
      const g = gl.get(key) ?? 0;
      const p = ple.get(key) ?? 0;
      if (Math.abs(g - p) < cutoff) continue;
      const [
        account,
        voucherType,
        voucherNo,
        partyType,
        party,
        againstType,
        againstNo,
      ] = key.split('\u0001');
      vouchers.push({
        account,
        accountNumber: number.get(account) ?? null,
        partyType,
        party,
        partyName: names.get(`${partyType}:${party}`) ?? null,
        voucherType,
        voucherNo,
        againstVoucherType: againstType,
        againstVoucherNo: againstNo,
        glBalance: g,
        paymentLedgerBalance: p,
      });
    }
  }
  const offset = Math.max(0, page.offset ?? 0);
  const limit = page.unlimited
    ? vouchers.length
    : Math.min(Math.max(page.limit ?? 200, 1), 1000);
  return {
    checked: { parties: keys.size },
    consistent: !parties.length && !vouchers.length,
    parties,
    vouchers: vouchers.slice(offset, offset + limit),
    voucherCount: vouchers.length,
  };
}
