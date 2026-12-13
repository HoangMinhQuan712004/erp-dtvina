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
 * A dimension made in one server process is usable in another one that was not restarted (.agents/rules/database.md, "Builder and
 * metadata changes are safe because they change the metadata version that every transaction reads"). The second process is a second
 * application over the same databases: its own connection, its own caches and its own document registry, started before the
 * dimension exists. It is not a second operating-system process: the module-level set of dimension names is shared with the first.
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
const headers = (cookie: string) => ({
  'content-type': 'application/json',
  origin: 'http://localhost',
  cookie,
  'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
});
async function reply(response: Response): Promise<Reply> {
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();

test('a second server process that was not restarted writes and reads the column of a dimension the first one made', async ({
  app,
  testApp,
}) => {
  const admin: Session = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const call = async (url: string, init?: Parameters<Session['fetch']>[1]) =>
    reply(await admin.fetch(url, init));
  const post = (url: string, body: unknown) =>
    call(url, {
      method: 'POST',
      headers: headers(admin.cookie),
      body: JSON.stringify(body),
    });
  app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
  expect(
    (await post('/accounting/charts/load', { template: 'mini' })).status,
  ).toBe(200);
  expect(
    (
      await post('/documents/fiscalYear/records', {
        values: {
          name: '2026',
          yearStartDate: '2026-01-01',
          yearEndDate: '2026-12-31',
        },
      })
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

  // Process B starts now, before any dimension exists, and serves a request that resolves the voucher tables.
  const peer = await createStandaloneServer({
    viteDevUrl: false,
    configPath: testApp.config.path,
    env: {
      APP_STORAGE_DIR: path.join(testApp.config.directory, 'storage-peer'),
      // Two processes need two snowflake workers (architecture.md, "Snowflake ids"): with the same one, the audit rows of both
      // get the same id within a millisecond and the second insert fails on the unique key (answered as 409 NUMBER_TAKEN).
      SNOWFLAKE_WORKER_ID: '1',
    },
  });
  try {
    const base = `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api`;
    const onB = async (url: string, body?: unknown) =>
      reply(
        await peer.fetch(
          new Request(`${base}${url}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: headers(admin.cookie),
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        ),
      );
    expect((await onB('/accounting/dimensions')).status).toBe(200);
    expect((await onB('/documents/journalEntry/records')).status).toBe(200);

    // Process A makes the dimension and one value of its catalog.
    const made = await post('/documents/accountingDimension/records', {
      values: { name: '[e2e] Peer', documentType: 'uom' },
    });
    expect(made.status).toBe(201);
    const fieldname = String(made.body.data.fieldname);
    expect(fieldname).toBe('e2epeer');
    const value = await post('/documents/uom/records', {
      values: { name: '[e2e] peer value' },
    });
    expect(value.status).toBe(201);

    // The dimension raised the stamp every process compares (migration 202612141100_dimension_stamp); B syncs because the number moved.
    const stamp = await connectionOf(app)
      .query.selectFrom('erpCacheStamps')
      .select('version')
      .where('key', '=', 'dimensions')
      .executeTakeFirstOrThrow<{ version: unknown }>();
    expect(Number(stamp.version)).toBeGreaterThan(0);

    // Process B, not restarted, saves a voucher with the new cell and the ledger it posts carries it.
    const entry = await onB('/documents/journalEntry/records', {
      values: { postingDate: '2026-05-12' },
      lines: {
        accounts: [
          ['111', 25, 0],
          ['31', 0, 25],
        ].map(([account, debit, credit]) => ({
          values: {
            account: acc[account as string],
            costCenter: String(company.costCenter),
            debitInAccountCurrency: debit,
            creditInAccountCurrency: credit,
            [fieldname]: value.body.data.id,
          },
        })),
      },
    });
    expect(entry.status).toBe(201);
    const submitted = await onB(
      `/documents/journalEntry/records/${entry.body.data.id}/transitions/submit`,
      {},
    );
    expect(submitted.status).toBe(200);
    const knex = await connectionOf(app).client<Knex>();
    const ledger = (await knex('gl_entries').where({
      voucher_no: entry.body.data.id,
      is_cancelled: false,
    })) as Record<string, unknown>[];
    expect(ledger).toHaveLength(2);
    for (const row of ledger) expect(row[fieldname]).toBe(value.body.data.id);

    // And B reads it back through a report filtered by the dimension.
    const report = await onB(
      `/accounting/reports/generalLedger?from=2026-05-01&to=2026-05-31&groupBy=none&${fieldname}=${value.body.data.id}`,
    );
    expect(report.status).toBe(200);
    expect(report.body.data.rows.length).toBeGreaterThanOrEqual(2);
  } finally {
    await peer.close();
  }
});
