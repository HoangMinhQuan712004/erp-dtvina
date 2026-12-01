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
import { DIMENSION_TABLES } from '../../server/accounting/dimension-schema.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The dimension columns are added and dropped while the application runs (ERPNext `accounting_dimension.py`
 * `make_dimension_in_accounting_doctypes` / `delete_accounting_dimension`; .agents/rules/accounting.md): there is no limit of five,
 * every table of `DIMENSION_TABLES` gets the column of each dimension, a voucher carries the value to the ledger, the reports filter
 * and group by it, and deleting a dimension takes the column away.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string } };
}
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function call(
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
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
const knexOf = (app: Application) => connectionOf(app).client<Knex>();
const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
const columnsOf = async (app: Application, table: string) =>
  Object.keys(await (await knexOf(app))(snake(table)).columnInfo());

/** The catalogs a dimension may be made of; as many as the test needs are taken from the front (one dimension per catalog). */
const CATALOGS = [
  'uom',
  'warehouse',
  'itemGroup',
  'brand',
  'territory',
  'customerGroup',
  'supplierGroup',
  'department',
  'designation',
  'industryType',
  'customer',
  'supplier',
  'item',
  'employeeGrade',
];

test('seven dimensions each add their column to every voucher table, post to the ledger, filter the reports, and deleting one drops its column', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
  expect(
    (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
      .status,
  ).toBe(200);
  expect(
    (
      await call(
        admin,
        '/documents/fiscalYear/records',
        send({
          values: {
            name: '2026',
            yearStartDate: '2026-01-01',
            yearEndDate: '2026-12-31',
          },
        }),
      )
    ).status,
  ).toBe(201);
  const accounts = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id', 'accountNumber'])
    .execute<{ id: string; accountNumber: string | null }>();
  const acc = Object.fromEntries(
    accounts.flatMap((row) =>
      row.accountNumber ? [[row.accountNumber, row.id]] : [],
    ),
  );
  const company = await connectionOf(app)
    .query.selectFrom('companies')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Record<string, unknown>>();

  // More than five dimensions: the fifth was the last the fixed columns could hold.
  const made: { id: string; fieldname: string; value: string; type: string }[] =
    [];
  for (const type of CATALOGS) {
    if (made.length === 7) break;
    const dimension = await call(
      admin,
      '/documents/accountingDimension/records',
      send({ values: { name: `[e2e] Chiều ${made.length + 1}`, documentType: type } }),
    );
    if (dimension.status !== 201) continue;
    const record = await call(
      admin,
      `/documents/${type}/records`,
      send({ values: { name: `[e2e] value ${made.length + 1}` } }),
    );
    expect(record.status).toBe(201);
    made.push({
      id: dimension.body.data.id,
      fieldname: dimension.body.data.fieldname,
      value: record.body.data.id,
      type,
    });
  }
  expect(made).toHaveLength(7);
  expect(new Set(made.map((item) => item.fieldname)).size).toBe(7);

  // Every table has the column of every dimension, and the old fixed columns are gone.
  for (const table of DIMENSION_TABLES) {
    const columns = await columnsOf(app, table);
    for (const item of made) expect(columns).toContain(snake(item.fieldname));
    expect(columns).not.toContain('dimension1');
    expect(columns).not.toContain('dimension5');
  }

  // A voucher carries all seven cells to the ledger.
  const cells = Object.fromEntries(made.map((item) => [item.fieldname, item.value]));
  const entry = await call(
    admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: '2026-05-10' },
      lines: {
        accounts: [
          ['111', 70, 0],
          ['31', 0, 70],
        ].map(([account, debit, credit]) => ({
          values: {
            account: acc[account as string],
            costCenter: String(company.costCenter),
            debitInAccountCurrency: debit,
            creditInAccountCurrency: credit,
            ...cells,
          },
        })),
      },
    }),
  );
  expect(entry.status).toBe(201);
  expect(
    (
      await call(
        admin,
        `/documents/journalEntry/records/${entry.body.data.id}/transitions/submit`,
        send({}),
      )
    ).status,
  ).toBe(200);
  const ledger = (await (await knexOf(app))('gl_entries')
    .where({ voucher_no: entry.body.data.id, is_cancelled: false })) as Record<
    string,
    unknown
  >[];
  expect(ledger).toHaveLength(2);
  for (const row of ledger)
    for (const item of made) expect(row[snake(item.fieldname)]).toBe(item.value);

  // The report filters on the seventh dimension and on a value that nothing carries.
  const last = made[6]!;
  const report = (extra: string) =>
    call(
      admin,
      `/accounting/reports/generalLedger?from=2026-05-01&to=2026-05-31&groupBy=none&${extra}`,
    );
  const hit = await report(`${last.fieldname}=${last.value}`);
  expect(hit.status).toBe(200);
  expect(hit.body.data.rows.length).toBeGreaterThanOrEqual(2);
  expect(
    hit.body.data.rows.every(
      (row: any) => row.dimensions[last.fieldname] === last.value,
    ),
  ).toBe(true);
  expect(
    (await report(`${last.fieldname}=nothing`)).body.data.rows,
  ).toHaveLength(0);

  // A dimension with entries cannot be deleted (it is disabled instead); one with none is deleted and its column goes everywhere.
  const used = made[0]!;
  const refused = await call(
    admin,
    `/documents/accountingDimension/records/${used.id}`,
    send(undefined, 'DELETE'),
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_DIMENSION_IN_USE');

  // An eighth dimension on a catalog the seven did not take, made and deleted at once.
  let spareId: string | undefined;
  let spareName: string | undefined;
  for (const type of CATALOGS.filter(
    (name) => !made.some((item) => item.type === name),
  )) {
    const again = await call(
      admin,
      '/documents/accountingDimension/records',
      send({ values: { name: '[e2e] Spare', documentType: type } }),
    );
    if (again.status === 201) {
      spareId = again.body.data.id;
      spareName = again.body.data.fieldname;
      break;
    }
  }
  expect(spareId).toBeDefined();
  if (spareId && spareName) {
    for (const table of DIMENSION_TABLES)
      expect(await columnsOf(app, table)).toContain(snake(spareName));
    expect(
      (
        await call(
          admin,
          `/documents/accountingDimension/records/${spareId}`,
          send(undefined, 'DELETE'),
        )
      ).status,
    ).toBe(204);
    for (const table of DIMENSION_TABLES)
      expect(await columnsOf(app, table)).not.toContain(snake(spareName));
  }
});
