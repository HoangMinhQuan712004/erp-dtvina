/**
 * The four books of settlements in a foreign currency (S32-DN, S33-DN of Thông tư 99; S13-DNN, S14-DNN of Thông tư 133)
 * against the general ledger, in both currencies. Run at the end of the debt matrix, so the ledger holds advances, part
 * payments, revaluations and write-offs.
 */
import { expect } from 'vitest';

import {
  YEAR,
  amount,
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';

interface Ledger {
  readonly regime: 'TT99' | 'TT133';
  readonly app: Parameters<typeof connectionOf>[0];
  readonly admin: Session;
  readonly vnd: string;
}

interface Book {
  readonly account: string;
  readonly accountNumber: string;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly currency: string;
}

interface Answer {
  readonly form: { readonly code: string };
  readonly books: readonly Book[];
  readonly book:
    | (Book & {
        readonly opening: { fx: number; base: number };
        readonly lines: readonly { balance: { fx: number; base: number } }[];
        readonly total: {
          debitFx: number;
          debit: number;
          creditFx: number;
          credit: number;
        };
        readonly closing: { fx: number; base: number };
      })
    | null;
}

const day = (month: number, date: number): string =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

const round = (value: number): number => Math.round(value * 100) / 100 + 0;

/** The accounts each form names under its title. */
const PREFIXES = {
  TT99: {
    party: ['131', '331'],
    payment: ['136', '138', '141', '244', '334', '336', '338', '344'],
  },
  TT133: {
    party: ['131', '331'],
    payment: ['136', '138', '141', '334', '336', '338'],
  },
} as const;

const FORMS = {
  TT99: { party: 'S32-DN', payment: 'S33-DN' },
  TT133: { party: 'S13-DNN', payment: 'S14-DNN' },
} as const;

async function done(reply: ReturnType<typeof call>): Promise<Row> {
  const answer = await reply;
  expect({ error: answer.body.error, ok: answer.status < 300 }).toEqual({
    error: undefined,
    ok: true,
  });
  return answer.body.data as Row;
}

/** A dollar loan on an other-receivable account: lent, part repaid, revalued twice, part written off. 400 dollars stay. */
async function otherReceivable(ledger: Ledger): Promise<string> {
  const { admin, app } = ledger;
  const db = connectionOf(app);
  const leaf = async (prefix: string) =>
    String(
      (
        await db.query
          .selectFrom('accounts')
          .select(['id'])
          .where('accountNumber', 'like', `${prefix}%`)
          .where('isGroup', '=', false)
          .orderBy('accountNumber')
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  const lent = await leaf('138');
  await db.query
    .updateTable('accounts')
    .set({ accountCurrency: 'USD' })
    .where('id', '=', lent)
    .execute();
  const income = await leaf('515');
  const expense = await leaf('635');
  const costCenter = (
    await db.query
      .selectFrom('companies')
      .select(['costCenter'])
      .executeTakeFirstOrThrow<Row>()
  ).costCenter;
  const bank = (
    await db.query
      .selectFrom('bankAccounts')
      .select(['companyAccount'])
      .where('id', '=', ledger.vnd)
      .executeTakeFirstOrThrow<Row>()
  ).companyAccount;
  const journal = async (date: string, accounts: Row[]) => {
    const id = await create(
      admin,
      'journalEntry',
      {
        voucherType: 'bankEntry',
        postingDate: date,
        chequeNo: 'CV',
        chequeDate: date,
      },
      { lines: { accounts: accounts.map((values) => ({ values })) } },
    );
    await done(step(admin, 'journalEntry', id, 'submit'));
  };
  const dollars = (rate: number) => ({
    account: lent,
    accountCurrency: 'USD',
    exchangeRate: rate,
  });
  const dong = { account: bank, bankAccount: ledger.vnd };

  await journal(day(1, 20), [
    { ...dollars(25_000), debitInAccountCurrency: 1000 },
    { ...dong, creditInAccountCurrency: 25_000_000 },
  ]);
  await journal(day(1, 25), [
    { ...dollars(25_000), creditInAccountCurrency: 400 },
    { ...dong, debitInAccountCurrency: 10_400_000 },
    { account: income, costCenter, creditInAccountCurrency: 400_000 },
  ]);
  for (const date of [day(1, 31), day(2, 28)]) {
    const offered = (await done(
      call(
        admin,
        `/accounting/exchangeRateRevaluation/entries?postingDate=${date}`,
      ),
    )) as unknown as Row[];
    const rows = offered.filter((row) => row.account === lent);
    expect(rows).toHaveLength(1);
    const doc = await done(
      call(
        admin,
        '/documents/exchangeRateRevaluation/records',
        send({
          values: { postingDate: date },
          lines: { accounts: rows.map((values) => ({ values })) },
        }),
      ),
    );
    await done(
      step(admin, 'exchangeRateRevaluation', String(doc.id), 'submit'),
    );
    const made = (await done(
      call(
        admin,
        `/accounting/exchangeRateRevaluation/${String(doc.id)}/journals`,
        send({}),
      ),
    )) as unknown as Record<string, string | null>;
    for (const id of Object.values(made))
      if (id) await done(step(admin, 'journalEntry', id, 'submit'));
  }
  await journal(day(3, 2), [
    { ...dollars(25_600), creditInAccountCurrency: 200 },
    { account: expense, costCenter, debitInAccountCurrency: 5_120_000 },
  ]);
  return lent;
}

export async function checkForeignBooks(ledger: Ledger): Promise<void> {
  const lent = await otherReceivable(ledger);
  const db = connectionOf(ledger.app);
  const numbers = new Map(
    (
      await db.query
        .selectFrom('accounts')
        .select(['id', 'accountNumber'])
        .execute<Row>()
    ).map((row) => [String(row.id), String(row.accountNumber ?? '')]),
  );
  const gl = (
    await db.query
      .selectFrom('glEntries')
      .selectAll()
      .where('isCancelled', '=', false)
      .execute<Row>()
  ).filter((row) => row.accountCurrency !== 'VND');
  const subledger = await db.query
    .selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('delinked', '=', false)
    .execute<Row>();
  const dateOf = (value: unknown): string =>
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value).slice(0, 10);
  const keyOf = (row: {
    account?: unknown;
    party?: unknown;
    accountCurrency?: unknown;
  }) => [row.account, row.party ?? '', row.accountCurrency].join(' ');
  const sum = (rows: readonly Row[], debit: string, credit: string) =>
    round(
      rows.reduce(
        (total, row) => total + amount(row[debit]) - amount(row[credit]),
        0,
      ),
    );

  // The dates after each revaluation, the year's end, and a period that starts with a balance brought forward.
  const periods = [
    [day(1, 1), day(1, 31)],
    [day(1, 1), day(2, 28)],
    [day(2, 1), day(12, 31)],
    [day(1, 1), day(12, 31)],
  ] as const;
  for (const kind of ['party', 'payment'] as const)
    for (const [from, to] of periods) {
      const read = async (page: number) =>
        (await done(
          call(
            ledger.admin,
            `/accounting/reports/foreignBooks?kind=${kind}&from=${from}&to=${to}&page=${page}`,
          ),
        )) as unknown as Answer;
      const first = await read(1);
      expect(first.form.code).toBe(FORMS[ledger.regime][kind]);
      const upTo = gl.filter(
        (row) =>
          dateOf(row.postingDate) <= to &&
          PREFIXES[ledger.regime][kind].some((prefix) =>
            numbers.get(String(row.account))!.startsWith(prefix),
          ),
      );
      // Nothing with a balance is left out: every account, party and currency of the ledger has its book.
      const listed = new Set(
        first.books.map((book) =>
          keyOf({ ...book, accountCurrency: book.currency }),
        ),
      );
      const owing = [...new Set(upTo.map(keyOf))].filter((key) => {
        const own = upTo.filter((row) => keyOf(row) === key);
        return (
          sum(own, 'debitInAccountCurrency', 'creditInAccountCurrency') !== 0 ||
          sum(own, 'debit', 'credit') !== 0
        );
      });
      expect(owing.filter((key) => !listed.has(key))).toEqual([]);
      expect(first.books.length).toBeGreaterThan(0);

      for (let page = 1; page <= first.books.length; page += 1) {
        const book = (await read(page)).book!;
        const key = keyOf({ ...book, accountCurrency: book.currency });
        const own = upTo.filter((row) => keyOf(row) === key);
        const closing = {
          fx: sum(own, 'debitInAccountCurrency', 'creditInAccountCurrency'),
          base: sum(own, 'debit', 'credit'),
        };
        expect({ key, from, to, ...book.closing }).toEqual({
          key,
          from,
          to,
          ...closing,
        });
        // Balance brought forward, the movements and the balance carried forward add up, line by line.
        expect([
          round(book.opening.fx + book.total.debitFx - book.total.creditFx),
          round(book.opening.base + book.total.debit - book.total.credit),
        ]).toEqual([book.closing.fx, book.closing.base]);
        expect(book.lines.at(-1)?.balance ?? book.opening).toEqual(
          book.closing,
        );
        if (kind === 'party') {
          const debts = subledger.filter(
            (row) => keyOf(row) === key && dateOf(row.postingDate) <= to,
          );
          // The payment ledger writes a payable as positive; the general ledger as a credit.
          const sign = book.partyType === 'supplier' ? -1 : 1;
          expect({
            key,
            fx: round(
              sign *
                debts.reduce(
                  (total, row) => total + amount(row.amountInAccountCurrency),
                  0,
                ),
            ),
            base: round(
              sign *
                debts.reduce((total, row) => total + amount(row.amount), 0),
            ),
          }).toEqual({ key, ...book.closing });
        }
        if (kind === 'payment' && book.account === lent && to === day(12, 31))
          expect(book.closing).toEqual({ fx: 400, base: 10_240_000 });
      }
    }
}
