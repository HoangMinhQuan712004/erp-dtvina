// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  glOf,
  send,
  type Row,
  type Session,
  until,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Bán hàng round 0: with Kế toán off a customer, a sales invoice, a return, the money from a customer and the receivables
 * all work and agree with what Kế toán on shows. Mirrors the Mua hàng round 0b tests.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const year = today.slice(0, 4);
let built: Promise<World> | undefined;

async function customerInvoice(
  w: World,
  customer: string,
  item: string,
  qty: number,
  rate: number,
  values: Row = {},
  tax = 10,
) {
  return create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today, ...values },
    {
      lines: {
        items: [{ values: { itemCode: item, qty, rate } }],
        taxes: tax
          ? [
              {
                values: {
                  chargeType: 'onNetTotal',
                  rate: tax,
                },
              },
            ]
          : [],
      },
    },
  );
}

const service = (w: World) =>
  create(w.admin, 'item', {
    name: `Dịch vụ ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });

const newCustomer = (w: World) =>
  create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });

const read = async (w: World, path: string) => {
  const reply = await call(w.admin, path);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

const sum = (rows: Row[], field: string) =>
  rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);

const owedOn = async (w: World, base: string, customer: string) => {
  const data = (await read(
    w,
    `/${base}/reports/aging?mode=summary&accountType=receivable&reportDate=${today}&parties=${customer}`,
  )) as { rows: Row[] };
  return sum(data.rows, 'outstanding');
};

async function stranger(
  app: Parameters<typeof signIn>[0] & { container: never },
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
  grants: string[],
  /** Rights on document types, over every record. */
  types: Readonly<Record<string, readonly string[]>> = {},
): Promise<Session> {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const username = `u${tag}`;
  const password = 'Member-test-123!';
  const made = await call(
    admin,
    '/users',
    send({
      name: username,
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  if (grants.length || Object.keys(types).length) {
    const authz = (
      (
        app as unknown as {
          container: { resolve: (token: unknown) => unknown };
        }
      ).container.resolve as (token: unknown) => {
        permissionSets: {
          create: (set: unknown) => Promise<unknown>;
          assign: (input: unknown) => Promise<unknown>;
        };
      }
    )(authorizationToken);
    await authz.permissionSets.create({
      key: `s${tag}`,
      grants: [
        ...grants.map((id) => ({
          resource: { type: 'settings', id },
          actions: [{ action: 'view' }],
        })),
        ...Object.entries(types).map(([type, actions]) => ({
          resource: { type: 'composite', id: `doc.${type}` },
          actions: actions.map((action) => ({
            action,
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          })),
        })),
      ],
    });
    await authz.permissionSets.assign({
      permissionSet: `s${tag}`,
      subject: { type: 'user', id: made.body.data!.id },
    });
  }
  return signIn(testApp, { username, password });
}

test('with Kế toán off: customer, invoice, receipt, return and receivables agree, and Kế toán on shows the same', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await newCustomer(w);
  const item = await service(w);
  await books(app, true, w.admin);
  try {
    // An invoice of 10 000 000 and 10 % VAT: nobody names an account.
    const invoice = await customerInvoice(w, customer, item, 10, 1_000_000);
    await approve(w, 'salesInvoice', invoice);
    const record = await read(w, `/documents/salesInvoice/records/${invoice}`);
    expect(Number(record.grandTotal)).toBe(11_000_000);
    expect(Number(record.outstandingAmount)).toBe(11_000_000);
    expect(JSON.stringify(record)).not.toMatch(/"debitTo"|incomeAccount/u);
    expect(await owedOn(w, 'sales', customer)).toBe(11_000_000);

    // The receipt: money in cash against the invoice.
    const receipt = await create(
      w.admin,
      'paymentEntry',
      {
        paymentType: 'receive',
        partyType: 'customer',
        party: customer,
        postingDate: today,
        paidAmount: 4_000_000,
        paymentSource: 'cash',
      },
      {
        lines: {
          references: [
            {
              values: {
                referenceDoctype: 'salesInvoice',
                referenceName: invoice,
                allocatedAmount: 4_000_000,
              },
            },
          ],
        },
      },
    );
    await approve(w, 'paymentEntry', receipt);
    const paid = await read(w, `/documents/salesInvoice/records/${invoice}`);
    expect(Number(paid.outstandingAmount)).toBe(7_000_000);
    expect(await owedOn(w, 'sales', customer)).toBe(7_000_000);

    // A return of one tenth takes the debt down; the screens agree.
    const returned = await customerInvoice(w, customer, item, -1, 1_000_000, {
      isReturn: true,
      returnAgainst: invoice,
    });
    await approve(w, 'salesInvoice', returned);
    const owed = await owedOn(w, 'sales', customer);
    expect(owed).toBe(5_900_000);
    const ledger = await read(
      w,
      `/sales/reports/partyLedger?from=${year}-01-01&to=${today}&parties=${customer}`,
    );
    expect(JSON.stringify(ledger)).not.toMatch(/costCenter/iu);
    const made = send({
      from: `${year}-01-01`,
      to: today,
      parties: [customer],
    });
    const summary = await call(w.admin, '/sales/reports/partySummary', made);
    expect(summary.status).toBe(200);
    const rows = (summary.body.data as unknown as { rows: Row[] }).rows;
    expect(Number(rows[0].closing)).toBe(owed);

    // Kế toán back on: the same figures, and the entries balance.
    await books(app, false, w.admin);
    expect(await owedOn(w, 'accounting', customer)).toBe(owed);
    expect(await owedOn(w, 'sales', customer)).toBe(owed);
    // The entries were posted underneath: debits equal credits, and the receivable holds the invoice's total.
    const lines = (await glOf(app, invoice)).filter(
      (row) => row.isCancelled !== true && row.isCancelled !== 1,
    );
    expect(sum(lines, 'debit')).toBe(sum(lines, 'credit'));
    expect(sum(lines, 'debit')).toBe(11_000_000);
  } finally {
    await books(app, false, w.admin);
  }
});

test('with Kế toán off: accounting fields and screens are refused, and the sales routes ask for a session and the right', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await newCustomer(w);
  const item = await service(w);
  await books(app, true, w.admin);
  try {
    // Writing an accounting field is refused.
    const refused = await call(
      w.admin,
      '/documents/salesInvoice/records',
      send({
        values: { customer, postingDate: today, dueDate: today, debitTo: 'x' },
        lines: { items: [{ values: { itemCode: item, qty: 1, rate: 1 } }] },
      }),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);
    const refusedLine = await call(
      w.admin,
      '/documents/salesInvoice/records',
      send({
        values: { customer, postingDate: today, dueDate: today },
        lines: {
          items: [
            { values: { itemCode: item, qty: 1, rate: 1, incomeAccount: 'x' } },
          ],
        },
      }),
    );
    expect([refusedLine.status, refusedLine.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);

    // Dunning and subscriptions close with Kế toán; the customer, the invoice and the receivables stay.
    for (const url of [
      '/documents/dunning/records',
      '/documents/subscription/records',
      `/accounting/reports/aging?mode=summary&accountType=receivable&reportDate=${today}`,
      '/accounting/settings',
    ])
      expect([url, (await call(w.admin, url)).status]).toEqual([url, 404]);
    const open = [
      '/documents/customer/records',
      '/documents/salesInvoice/records',
      '/documents/paymentEntry/records',
      `/sales/reports/aging?mode=summary&reportDate=${today}`,
      '/sales/formSettings',
      '/sales/paymentSources',
    ];
    for (const url of open)
      expect([url, (await call(w.admin, url)).status]).toEqual([url, 200]);

    // No session: 401. A session without `sales.reports`: 403; with it: 200.
    const reports = `/sales/reports/aging?mode=summary&reportDate=${today}`;
    expect(
      (
        await testApp.fetch(
          new Request(
            `http://localhost${testApp.publicBasePath}/api${reports}`,
          ),
        )
      ).status,
    ).toBe(401);
    const nobody = await stranger(app as never, testApp, w.admin, []);
    expect((await call(nobody, reports)).status).toBe(403);
    const reader = await stranger(app as never, testApp, w.admin, [
      'sales.reports',
    ]);
    expect((await call(reader, reports)).status).toBe(200);
    expect(
      (
        await call(
          reader,
          `/accounting/reports/aging?mode=summary&accountType=receivable&reportDate=${today}`,
        )
      ).status,
    ).toBe(404);
  } finally {
    await books(app, false, w.admin);
  }
});

/** A write the way the app sends it: with its operation key. */
const keyed = (body: unknown) => {
  const made = send(body);
  return {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  };
};

test('with Kế toán off the receivable reports export to Excel and print, under `sales.reports` only', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await newCustomer(w);
  const item = await service(w);
  await books(app, true, w.admin);
  try {
    const invoice = await customerInvoice(w, customer, item, 3, 1_000_000);
    await approve(w, 'salesInvoice', invoice);
    const filters = {
      agingDetail: { reportDate: today, parties: [customer] },
      agingSummary: { reportDate: today, parties: [customer] },
      partyLedger: { from: `${year}-01-01`, to: today, parties: [customer] },
      partySummary: { from: `${year}-01-01`, to: today, parties: [customer] },
    } as const;
    for (const report of [
      'agingDetail',
      'agingSummary',
      'partyLedger',
      'partySummary',
    ] as const) {
      const queued = await call(
        w.admin,
        '/sales/reports/export',
        keyed({ report, filters: filters[report], format: 'xlsx' }),
      );
      expect([report, queued.status]).toEqual([report, 202]);
      const id = String((queued.body.data as unknown as Row).id);
      const finished = await until(
        () => call(w.admin, `/excel/tasks/${id}`),
        (reply) =>
          ['completed', 'failed'].includes(
            String((reply.body.data as unknown as Row).status),
          ),
      );
      expect([report, (finished.body.data as unknown as Row).status]).toEqual([
        report,
        'completed',
      ]);
      const file = await w.admin.fetch(`/excel/tasks/${id}/file`);
      expect(file.status).toBe(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await file.arrayBuffer());
      const text = JSON.stringify(book.worksheets[0].getSheetValues());
      // The invoice of 3 000 000 + 10 % VAT is in the file.
      expect(text).toMatch(/3300000|3,300,000/u);
      // The print asks the same columns.
      const columns = await call(
        w.admin,
        '/sales/reports/columns',
        send({ report, filters: filters[report] }),
      );
      expect([report, columns.status]).toEqual([report, 200]);
    }

    // A report that is not Bán hàng's is refused, and Kế toán's own route stays closed.
    const other = await call(
      w.admin,
      '/sales/reports/export',
      keyed({ report: 'trialBalance', filters: {}, format: 'xlsx' }),
    );
    expect(other.status).toBe(400);
    expect(
      (
        await call(
          w.admin,
          '/accounting/reports/export',
          keyed({
            report: 'agingDetail',
            filters: filters.agingDetail,
            format: 'xlsx',
          }),
        )
      ).status,
    ).toBe(404);

    // No session: 401. No `sales.reports`: 403. With it: 202.
    const body = {
      report: 'agingDetail',
      filters: filters.agingDetail,
      format: 'xlsx',
    };
    expect(
      (
        await testApp.fetch(
          new Request(
            `http://localhost${testApp.publicBasePath}/api/sales/reports/export`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            },
          ),
        )
      ).status,
    ).toBe(401);
    const nobody = await stranger(app as never, testApp, w.admin, []);
    expect(
      (await call(nobody, '/sales/reports/export', keyed(body))).status,
    ).toBe(403);
    expect(
      (
        await call(
          nobody,
          '/sales/reports/columns',
          send({ report: body.report, filters: body.filters }),
        )
      ).status,
    ).toBe(403);
    // The report alone takes no file out: that needs the export right and the money of the invoices it lists.
    const viewer = await stranger(app as never, testApp, w.admin, [
      'sales.reports',
    ]);
    expect(
      (await call(viewer, '/sales/reports/export', keyed(body))).status,
    ).toBe(403);
    const reader = await stranger(
      app as never,
      testApp,
      w.admin,
      ['sales.reports'],
      {
        salesInvoice: ['view', 'export', 'group.price.view'],
        paymentEntry: ['view', 'collect'],
      },
    );
    expect(
      (await call(reader, '/sales/reports/export', keyed(body))).status,
    ).toBe(202);
  } finally {
    await books(app, false, w.admin);
  }
});
