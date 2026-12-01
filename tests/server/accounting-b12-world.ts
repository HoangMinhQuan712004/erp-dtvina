// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The world the B12 tests share (a copy of the one B11's tests build): the mini chart loaded, a fiscal year 2026, an
 * administrator and a user with no role. One database per test file, built once.
 */
export const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
export const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
export const PASSWORD = 'Member-test-123!';
export type Session = Awaited<ReturnType<typeof signIn>>;
export interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string; message?: string } };
}

export const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
export async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
export const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
export const knexOf = (app: Application) => connectionOf(app).client<Knex>();
export const reasonOf = (reply: Reply) => reply.body.error?.reason;

export interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  year: string;
  costCenter: string;
}
let built: Promise<World> | undefined;
export function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    const year = await call(
      admin,
      '/documents/fiscalYear/records',
      send({
        values: {
          name: '2026',
          yearStartDate: '2026-01-01',
          yearEndDate: '2026-12-31',
        },
      }),
    );
    expect(year.status).toBe(201);
    const rows = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const company = await connectionOf(app)
      .query.selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          }),
        )
      ).status,
    ).toBe(201);
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
      acc,
      year: year.body.data.id,
      costCenter: String(company.costCenter),
    };
  })();
  return built;
}

export interface Cells {
  [dimension: string]: string | undefined;
  project?: string;
  costCenter?: string;
}
export type DLine = [string, number, number, Cells?];
export const journal = (w: World, date: string, lines: DLine[]) =>
  call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: date },
      lines: {
        accounts: lines.map(([account, debit, credit, cells]) => ({
          values: {
            account: w.acc[account],
            costCenter: w.costCenter,
            debitInAccountCurrency: debit,
            creditInAccountCurrency: credit,
            ...cells,
          },
        })),
      },
    }),
  );
export const transition = (
  w: World,
  type: string,
  id: string,
  name: string,
  body: unknown = {},
) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
export async function approvedJournal(
  w: World,
  date: string,
  lines: DLine[],
): Promise<string> {
  const made = await journal(w, date, lines);
  expect(made.status).toBe(201);
  const done = await transition(w, 'journalEntry', made.body.data.id, 'submit');
  expect(done.status).toBe(200);
  return made.body.data.id;
}
export const submitJournal = async (w: World, id: string) =>
  transition(w, 'journalEntry', id, 'submit');
export const ledgerOf = async (app: Application, voucher: string) =>
  (await (
    await knexOf(app)
  )('gl_entries')
    .where({ voucher_no: voucher, is_cancelled: false })
    .orderBy('sort')) as Record<string, any>[];
export const create = (w: World, type: string, body: unknown) =>
  call(w.admin, `/documents/${type}/records`, send(body));

export const anonymous = (testApp: Parameters<typeof signIn>[0], url: string) =>
  testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${url}`),
  );
export const unit = async (w: World, name: string): Promise<string> => {
  const made = await create(w, 'uom', { values: { name } });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
};
