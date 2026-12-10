// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612101300_b03_indirect_other_flows.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The two methods of B03 give the same operating cash. Money that is already in the profit (TK 711) or in a working-capital line
 * (a deposit taken, TK 3388) is not counted again as "other receipts" of the indirect method; money to a fund (TK 353) is.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const YEAR = new Date().getFullYear();

type Session = Awaited<ReturnType<typeof signIn>>;
const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
async function call(
  session: Session,
  url: string,
  init?: Parameters<Session['fetch']>[1],
) {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as {
      data?: any;
      error?: { reason: string };
    },
  };
}
/** Posts the lines of one voucher straight to the ledger: [account number, debit, credit, party type, party]. */
async function post(
  knex: Knex,
  no: string,
  date: string,
  lines: readonly (readonly [string, number, number, string?, string?])[],
  opening = false,
): Promise<void> {
  const accounts = (await knex('accounts').select('id', 'account_number')) as {
    id: string;
    account_number: string | null;
  }[];
  const now = new Date().toISOString();
  for (const [index, [number, debit, credit, type, party]] of lines.entries()) {
    const account = accounts.find((a) => a.account_number === number)!.id;
    await knex('gl_entries').insert({
      id: `${no}-${index}`,
      posting_date: date,
      account,
      party_type: type ?? null,
      party: party ?? null,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      voucher_type: 'journalEntry',
      voucher_no: no,
      voucher_number: no,
      is_opening: opening,
      is_advance: false,
      is_cancelled: false,
      sort: index,
      created_at: now,
    });
    if (!type) continue;
    const amount = type === 'customer' ? debit - credit : credit - debit;
    await knex('payment_ledger_entries').insert({
      id: `${no}-p${index}`,
      posting_date: date,
      account_type: type === 'customer' ? 'receivable' : 'payable',
      account,
      party_type: type,
      party,
      voucher_type: 'journalEntry',
      voucher_no: no,
      against_voucher_type: 'journalEntry',
      against_voucher_no: no,
      amount,
      amount_in_account_currency: amount,
      delinked: false,
      due_date: date,
      created_at: now,
    });
  }
}
test('B03 of both circulars: the indirect method does not count other receipts twice', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const knex = await (app as Application).container
    .resolve(databaseManagerToken)
    .connection()
    .client<Knex>();
  let made = false;
  for (const circular of [
    {
      name: 'tt99',
      template: 'vn_tt99_2025',
      cash: '111',
      sales: '511',
      fund: '3531',
      other: 'ms_16',
    },
    {
      name: 'tt133',
      template: 'vn_tt133_2016',
      cash: '1111',
      sales: '5111',
      fund: '3531',
      other: 'ms_17',
    },
  ] as const) {
    // A chart can only be replaced while the books are empty.
    await knex('gl_entries').delete();
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: circular.template }),
        )
      ).status,
    ).toBe(200);
    if (!made) {
      const year = await call(
        admin,
        '/documents/fiscalYear/records',
        send({
          values: {
            name: String(YEAR),
            yearStartDate: `${YEAR}-01-01`,
            yearEndDate: `${YEAR}-12-31`,
          },
        }),
      );
      expect(year.status).toBe(201);
      made = true;
    }
    const cash = (no: string, account: string, amount: number) =>
      post(
        knex,
        no,
        `${YEAR}-03-10`,
        amount > 0
          ? [
              [circular.cash, amount, 0],
              [account, 0, amount],
            ]
          : [
              [account, -amount, 0],
              [circular.cash, 0, -amount],
            ],
      );
    // Posting to a group account would be left out of every statement.
    for (const number of [
      circular.cash,
      circular.sales,
      circular.fund,
      '711',
      '3388',
      '811',
    ])
      expect(
        await knex('accounts')
          .where({ account_number: number, is_group: false })
          .first(),
        `${circular.name} ${number}`,
      ).toBeTruthy();
    await cash('A', circular.sales, 1_000_000);
    await cash('B', '711', 40_000);
    await cash('C', '3388', 70_000);
    await cash('D', circular.fund, 9_000);
    await cash('E', '811', -5_000);
    const run = async (method: 'direct' | 'indirect') => {
      const reply = await call(
        admin,
        `/accounting/financial/${circular.name}/b03`,
        send({
          method,
          filters: {
            filterBasedOn: 'dateRange',
            periodStartDate: `${YEAR}-01-01`,
            periodEndDate: `${YEAR}-12-31`,
            compareWith: 'priorYear',
          },
        }),
      );
      expect(reply.status, JSON.stringify(reply.body)).toBe(200);
      const rows = reply.body.data.rows as {
        referenceCode: string;
        values: { current?: number };
      }[];
      return (code: string) =>
        rows.find((row) => row.referenceCode === code)?.values.current ?? 0;
    };
    const direct = await run('direct');
    const indirect = await run('indirect');
    expect(direct('ms_70'), circular.name).toBe(1_114_000);
    expect(indirect('ms_70')).toBe(1_114_000);
    expect(indirect('ms_20')).toBe(direct('ms_20'));
    expect(indirect(circular.other)).toBe(9_000);
    // The migration sets the parameter on the rows a company already has: `down` brings the double count back, `up` removes it.
    const connection = (app as Application).container
      .resolve(databaseManagerToken)
      .connection();
    await migration.down!({ connection } as never);
    expect((await run('indirect'))(circular.other)).toBeGreaterThan(9_000);
    await migration.up({ connection } as never);
    expect((await run('indirect'))(circular.other)).toBe(9_000);
  }
});
