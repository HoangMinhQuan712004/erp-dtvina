// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect, vi } from 'vitest';

import { COMPANY_ACCOUNT_FIELDS } from '../../server/accounting/constants.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The first setup on the home page (server/accounting/setup.ts): who may read and declare it, a declaration under each
 * circular with the shipped charts, a retry after it broke half way, what is refused, and the steps after it: counted,
 * skipped, put off, finished for good.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;

const send = (body: unknown, key = `${Date.now()}.${randomUUID()}`) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': key,
  },
  body: JSON.stringify(body),
});

interface Status {
  declared: boolean;
  company: { name: string; taxId: string | null };
  chart: { loaded: boolean; key: string | null };
  fiscalYear: { start: string } | null;
  guide: {
    state: string;
    steps:
      | {
          key: string;
          done: boolean;
          skipped: boolean;
          count: number;
          capped: boolean;
        }[]
      | null;
  } | null;
}
const STEPS = ['bank', 'customers', 'suppliers', 'stock', 'opening', 'users'];
const step = (status: Status | undefined, key: string) =>
  status?.guide?.steps?.find((item) => item.key === key);
async function call(
  session: Session,
  path: string,
  init?: Parameters<Session['fetch']>[1],
) {
  const response = await session.fetch(path, init);
  const body = (await response.json()) as {
    data?: Status;
    error?: { reason: string; fieldViolations?: { field: string }[] };
  };
  return { status: response.status, headers: response.headers, ...body };
}

type App = Application;
const connectionOf = (app: App) =>
  app.container.resolve(databaseManagerToken).connection();
const rows = (app: App, table: string) =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .execute<Record<string, unknown>>();
const accountIds = async (app: App) =>
  (await rows(app, 'accounts')).map((row) => String(row.id)).sort();

/** Back to an installation nobody has set up. */
async function blank(app: App) {
  const query = connectionOf(app).query;
  for (const table of ['fiscalYears', 'costCenters', 'accounts'])
    await query.deleteFrom(table).allowAllRows().execute();
  await query
    .updateTable('companies')
    .set({
      companyName: 'Công ty',
      taxId: null,
      chartOfAccounts: null,
      costCenter: null,
      roundOffCostCenter: null,
      // Migration 202612111400_company_page_split copies the company's cost centre here; the cost centres are gone above.
      depreciationCostCenter: null,
      ...Object.fromEntries(
        COMPANY_ACCOUNT_FIELDS.map((field) => [field, null]),
      ),
    })
    .where('id', '=', 'main')
    .execute();
}

test('the first setup, from a blank installation to its last step', async ({
  app,
  testApp,
  request,
}) => {
  // Nobody signed in.
  expect((await request('/erp/setup')).status).toBe(401);
  expect((await request('/erp/setup', send({ companyName: 'A' }))).status).toBe(
    401,
  );

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const first = await call(admin, '/erp/setup');
  expect(first.status).toBe(200);
  expect(first.data).toEqual({
    declared: false,
    company: { name: '', taxId: null },
    chart: { loaded: false, key: null },
    fiscalYear: null,
    guide: null,
  });

  // Refused before anything is written.
  const early = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty A',
      chart: 'vn_tt99_2025',
      fiscalYearStart: '2025-01-01',
    }),
  );
  expect(early.status).toBe(400);
  expect(early.error?.reason).toBe('ACCOUNTING_SETUP_TT99_START');
  expect(early.error?.fieldViolations?.[0]?.field).toBe('fiscalYearStart');
  for (const [body, reason] of [
    [{ companyName: '  ' }, 'ACCOUNTING_SETUP_COMPANY_NAME'],
    [{ companyName: 'A' }, 'ACCOUNTING_SETUP_CHART'],
    [
      {
        companyName: 'A',
        chart: 'vn_tt133_2016',
        fiscalYearStart: '2026-02-30',
      },
      'ACCOUNTING_SETUP_START',
    ],
  ] as const)
    expect((await call(admin, '/erp/setup', send(body))).error?.reason).toBe(
      reason,
    );
  expect(await rows(app, 'accounts')).toHaveLength(0);

  // It breaks after the chart: the company and the chart stay, the year is missing.
  const documents = app.container.resolve(documentServiceToken);
  const broken = vi
    .spyOn(documents, 'create')
    .mockRejectedValueOnce(new Error('the database went away'));
  const declaration = {
    companyName: 'Công ty TNHH Thử',
    taxId: '0101234567',
    chart: 'vn_tt99_2025',
    fiscalYearStart: '2026-01-01',
    valuationMethod: 'Specific Identification',
    vatMethod: 'direct',
  };
  const key = `${Date.now()}.${randomUUID()}`;
  expect((await admin.fetch('/erp/setup', send(declaration, key))).status).toBe(
    500,
  );
  broken.mockRestore();
  const half = (await call(admin, '/erp/setup')).data!;
  expect(half.declared).toBe(false);
  expect(half.chart).toEqual({ loaded: true, key: 'vn_tt99_2025' });
  expect(half.company).toEqual({
    name: 'Công ty TNHH Thử',
    taxId: '0101234567',
  });
  const loaded = await accountIds(app);

  // The same request again finishes the rest and does not load the chart again.
  const done = await call(admin, '/erp/setup', send(declaration, key));
  expect(done.status).toBe(200);
  expect(done.data?.declared).toBe(true);
  expect(done.data?.fiscalYear).toEqual({ start: '2026-01-01' });
  expect(await accountIds(app)).toEqual(loaded);
  // The two choices of the form are the company's.
  expect((await rows(app, 'companies'))[0]).toMatchObject({
    valuationMethod: 'Specific Identification',
    vatMethod: 'direct',
  });
  expect((await rows(app, 'fiscalYears')).map((year) => year.name)).toEqual([
    '2026',
  ]);
  const repeat = await call(admin, '/erp/setup', send(declaration, key));
  expect(repeat.status).toBe(200);
  expect(repeat.headers.get('idempotency-replayed')).toBe('true');
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);

  // What the migrations and the chart made by themselves counts for nothing; the one person is not enough either.
  expect(done.data?.guide?.state).toBe('open');
  expect(done.data?.guide?.steps).toEqual(
    STEPS.map((key) => ({
      key,
      done: false,
      skipped: false,
      count: key === 'users' ? 1 : 0,
      capped: false,
    })),
  );
  for (const [type, name] of [
    ['customer', 'Khách một'],
    ['supplier', 'Nhà cung cấp một'],
  ] as const) {
    const made = await admin.fetch(
      `/documents/${type}/records`,
      send({ values: { name } }),
    );
    expect([made.status, await made.text()]).toEqual([201, expect.anything()]);
  }

  // A person with the read permission only, and one with none.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'setupReader',
    grants: [
      {
        resource: { type: 'settings', id: 'accounting.settings' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  const person = async (name: string, role?: string) => {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await admin.fetch(
      '/users',
      send({
        name,
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as { data: { id: string } };
    if (role)
      await authz.permissionSets.assign({
        permissionSet: role,
        subject: { type: 'user', id: data.id },
      });
    return signIn(testApp, { username, password: PASSWORD });
  };
  const reader = await person('reader', 'setupReader');
  const stranger = await person('stranger');
  expect((await call(stranger, '/erp/setup')).status).toBe(403);
  expect((await call(stranger, '/erp/setup', send(declaration))).status).toBe(
    403,
  );
  expect((await call(reader, '/erp/setup')).status).toBe(200);
  expect((await call(reader, '/erp/setup', send(declaration))).status).toBe(
    403,
  );
  for (const [path, body] of [
    ['/erp/setup/guideState', { state: 'later' }],
    ['/erp/setup/skippedSteps', { step: 'bank' }],
  ] as const) {
    expect((await request(path, send(body))).status).toBe(401);
    expect((await call(stranger, path, send(body))).status).toBe(403);
    expect((await call(reader, path, send(body))).status).toBe(403);
  }
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'finished' })))
      .status,
  ).toBe(400);
  expect(
    (await call(admin, '/erp/setup/skippedSteps', send({ step: 'company' })))
      .status,
  ).toBe(400);

  const counted = (await call(admin, '/erp/setup')).data;
  expect(step(counted, 'customers')).toMatchObject({ done: true, count: 1 });
  expect(step(counted, 'suppliers')).toMatchObject({ done: true, count: 1 });
  expect(step(counted, 'stock')).toMatchObject({ done: false, count: 0 });
  expect(step(counted, 'users')).toMatchObject({ done: true, count: 3 });

  // Put off, and continued: the same for everyone.
  const later = await call(
    admin,
    '/erp/setup/guideState',
    send({ state: 'later' }),
  );
  expect(later.data?.guide?.state).toBe('later');
  expect((await call(reader, '/erp/setup')).data?.guide?.state).toBe('later');
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'open' }))).data
      ?.guide?.state,
  ).toBe('open');

  // Skipped steps stay skipped, two at once as well.
  await Promise.all(
    ['bank', 'stock'].map((key) =>
      admin.fetch('/erp/setup/skippedSteps', send({ step: key })),
    ),
  );
  const skipped = await call(
    admin,
    '/erp/setup/skippedSteps',
    send({ step: 'bank' }),
  );
  expect(skipped.data?.guide?.state).toBe('open');
  expect(step(skipped.data, 'bank')).toMatchObject({
    done: false,
    skipped: true,
  });
  expect(step(skipped.data, 'stock')?.skipped).toBe(true);
  expect(step(skipped.data, 'opening')?.skipped).toBe(false);

  // The last one skipped: finished, nothing counted any more, and it stays so after the data goes.
  const finished = await call(
    admin,
    '/erp/setup/skippedSteps',
    send({ step: 'opening' }),
  );
  expect(finished.data?.guide).toEqual({ state: 'finished', steps: null });
  await connectionOf(app)
    .query.deleteFrom('customers')
    .allowAllRows()
    .execute();
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'open' }))).data
      ?.guide,
  ).toEqual({ state: 'finished', steps: null });
  expect((await call(reader, '/erp/setup')).data?.guide?.state).toBe(
    'finished',
  );

  // Circular 133, with a year that starts before 2026 and in the middle of a calendar year.
  await blank(app);
  const second = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty Nhỏ',
      chart: 'vn_tt133_2016',
      fiscalYearStart: '2025-07-01',
    }),
  );
  expect(second.status).toBe(200);
  expect(second.data?.chart.key).toBe('vn_tt133_2016');
  expect((await rows(app, 'fiscalYears')).map((year) => year.name)).toEqual([
    '2025-2026',
  ]);

  // A chart already in the books (with an entry on it) and no year: it is not loaded again, whatever the request names.
  await connectionOf(app)
    .query.deleteFrom('fiscalYears')
    .allowAllRows()
    .execute();
  const held = await accountIds(app);
  const accounting = app.container.resolve(accountingServiceToken);
  const load = vi.spyOn(accounting, 'loadTemplate');
  const again = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty Nhỏ',
      chart: 'vn_tt99_2025',
      fiscalYearStart: '2026-01-01',
    }),
  );
  expect(again.data?.declared).toBe(true);
  expect(again.data?.chart.key).toBe('vn_tt133_2016');
  expect(load).not.toHaveBeenCalled();
  expect(await accountIds(app)).toEqual(held);
}, 120_000);
