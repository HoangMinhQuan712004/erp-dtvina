import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../../../accounting/company.js';
import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { flag } from '../../../accounting/records.js';
import {
  dateOf,
  day,
  reportContext,
  rowsOf,
  text,
  type Row,
} from '../../../accounting/reports/shared.js';
import { paySources } from '../../../purchasing/pay.js';

/**
 * Sổ quỹ: the cash and each bank account of the company, read from the lines the core's ledger holds on its accounts of money.
 * No figure is kept or worked out again here: a cancelled paper leaves the book because its lines leave the ledger.
 */
export interface Fund {
  /** `cash`, a bank account, or `bank` for money in the bank that names no account of the company. */
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly opening: number;
  readonly in: number;
  readonly out: number;
  readonly closing: number;
}

export interface BookLine {
  readonly key: string;
  readonly date: string;
  readonly fund: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  /** Of a receipt or a payment: whose list the paper is in. */
  readonly partyType: string | null;
  readonly party: string | null;
  /** The slips and orders the money was for. */
  readonly papers: readonly string[];
  readonly remarks: string | null;
  readonly in: number;
  readonly out: number;
  /** What the funds shown hold after this line. */
  readonly balance: number;
}

export interface CashBook {
  readonly from: string;
  readonly to: string;
  readonly currency: string;
  readonly funds: readonly Fund[];
  /** In the order the money moved. */
  readonly lines: readonly BookLine[];
  /** There are earlier lines in the period than the ones sent; every total counts them. */
  readonly more: boolean;
}

const BANK = 'bank';
const CASH = 'cash';
/** The most lines sent at once: the newest ones. */
export const LINES = 1000;

/** The numbers a person knows of what each payment was for: a hidden invoice carries that of its slip. */
async function papersOf(
  knex: Knex,
  payments: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const found = new Map<string, string[]>();
  for (const [type, table] of [
    ['salesInvoice', 'sales_invoices'],
    ['purchaseInvoice', 'purchase_invoices'],
    ['salesOrder', 'sales_orders'],
    ['purchaseOrder', 'purchase_orders'],
  ])
    for (let at = 0; at < payments.length; at += 200)
      for (const row of await rowsOf(
        knex('payment_entry_references as r')
          .join(`${table} as p`, 'p.id', 'r.reference_name')
          .where('r.reference_doctype', type)
          .whereIn('r.document_id', payments.slice(at, at + 200))
          .orderBy('r.sort')
          .select('r.document_id as payment', 'p.number as number'),
      )) {
        const number = text(row.number);
        const held = found.get(String(row.payment)) ?? [];
        if (number && !held.includes(number))
          found.set(String(row.payment), [...held, number]);
      }
  return found;
}

export async function cashBook(
  connection: DatabaseConnection,
  asked: {
    readonly from: string;
    readonly to: string;
    readonly fund?: string | undefined;
  },
): Promise<CashBook> {
  const ctx = await reportContext(connection);
  const { knex } = ctx;
  const { from, to } = asked;
  const { defaultCurrency: currency } = await readCompany(connection);
  const accounts = new Map(
    (
      await rowsOf(
        knex('accounts')
          .whereIn('account_type', [CASH, BANK])
          .select('id', 'account_type'),
      )
    ).map((row) => [String(row.id), String(row.account_type)]),
  );
  const fundOf = (row: Row): string =>
    accounts.get(String(row.account)) === CASH
      ? CASH
      : (text(row.bank_account) ?? BANK);
  const ledger = () =>
    knex('gl_entries as g')
      .whereIn('g.account', [...accounts.keys()])
      .where('g.is_cancelled', false);

  const sums = new Map<string, { opening: number; in: number; out: number }>();
  const sumOf = (fund: string) => {
    const held = sums.get(fund) ?? { opening: 0, in: 0, out: 0 };
    sums.set(fund, held);
    return held;
  };
  for (const row of await rowsOf(
    ledger()
      .where('g.posting_date', '<', from)
      .groupBy('g.account', 'g.bank_account')
      .select('g.account', 'g.bank_account')
      .sum({ debit: 'g.debit', credit: 'g.credit' }),
  ))
    sumOf(fundOf(row)).opening += numberOf(row.debit) - numberOf(row.credit);

  // One line to a paper and a fund, as the paper reads. The id of a paper is of one table only, so the join needs no type.
  const moves = new Map<string, Row & { fund: string; net: number }>();
  for (const row of await rowsOf(
    ledger()
      .leftJoin('payment_entries as p', 'p.id', 'g.voucher_no')
      .whereBetween('g.posting_date', [from, to])
      .orderBy([
        { column: 'g.posting_date' },
        { column: 'g.created_at' },
        { column: 'g.voucher_no' },
        { column: 'g.sort' },
      ])
      .select(
        'g.account',
        'g.bank_account',
        'g.voucher_type',
        'g.voucher_no',
        'g.voucher_number',
        'g.debit',
        'g.credit',
        'p.party_type',
        'p.party_name',
        'p.remarks',
        'p.custom_remarks',
        knex.raw(`${dateOf(ctx, 'g.posting_date')} as posted_on`),
      ),
  )) {
    const fund = fundOf(row);
    const key = `${String(row.voucher_type)}:${String(row.voucher_no)}:${fund}`;
    const net = numberOf(row.debit) - numberOf(row.credit);
    const held = moves.get(key);
    if (held) held.net += net;
    else moves.set(key, { ...row, fund, net });
  }
  for (const { fund, net } of moves.values())
    if (net > 0) sumOf(fund).in += net;
    else sumOf(fund).out -= net;

  const round = (value: number): number => roundTo(value, 2);
  const known = await paySources(connection, currency);
  const others = [...sums.keys()].filter(
    (id) => !known.some((one) => one.id === id),
  );
  // An account no longer in use still has the money it moved.
  const names = new Map(
    others.length
      ? (
          await rowsOf(
            knex('bank_accounts')
              .whereIn('id', others)
              .select('id', 'name', 'bank_account_no'),
          )
        ).map((row) => [String(row.id), row])
      : [],
  );
  const funds = [
    ...known,
    ...others.map((id) => ({
      id,
      name: text(names.get(id)?.name),
      accountNo: text(names.get(id)?.bank_account_no),
    })),
  ].map(({ id, name, accountNo }): Fund => {
    const sum = sumOf(id);
    return {
      id,
      name,
      accountNo,
      opening: round(sum.opening),
      in: round(sum.in),
      out: round(sum.out),
      closing: round(sum.opening + sum.in - sum.out),
    };
  });

  const wanted = (fund: string): boolean => !asked.fund || fund === asked.fund;
  let balance = funds
    .filter(({ id }) => wanted(id))
    .reduce((sum, fund) => sum + fund.opening, 0);
  const all = [...moves].flatMap(([key, move]) => {
    if (!wanted(move.fund) || round(move.net) === 0) return [];
    balance = round(balance + move.net);
    return [{ key, move, balance }];
  });
  const sent = all.slice(-LINES);
  const papers = await papersOf(knex, [
    ...new Set(
      sent.flatMap(({ move }) =>
        move.voucher_type === 'paymentEntry' ? [String(move.voucher_no)] : [],
      ),
    ),
  ]);
  return {
    from,
    to,
    currency,
    funds,
    lines: sent.map(({ key, move, balance: left }) => ({
      key,
      date: day(move.posted_on) ?? '',
      fund: move.fund,
      voucherType: String(move.voucher_type),
      voucherId: String(move.voucher_no),
      number: text(move.voucher_number),
      partyType: text(move.party_type),
      party: text(move.party_name),
      papers: papers.get(String(move.voucher_no)) ?? [],
      // Left unsaid, the core writes a sentence that repeats the columns.
      remarks: flag(move.custom_remarks) ? text(move.remarks) : null,
      in: move.net > 0 ? round(move.net) : 0,
      out: move.net < 0 ? round(-move.net) : 0,
      balance: left,
    })),
    more: all.length > sent.length,
  };
}
