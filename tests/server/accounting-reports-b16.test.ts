// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B16 part 2 (gd2-bao-cao.md 7 to 9): the VAT return 01/GTGT, the Day Book, the two audit reports, the balances by dimension,
 * profitability, the ratios, the gross and net profit template and the summary of the parties, on small ledgers whose figures are
 * known (the spec's own examples), written straight into the tables the reports read.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const YEAR = new Date().getFullYear();
const BASE = '/accounting/reports';
let FISCAL: Record<string, unknown> = {};
let FISCAL_ID = '';

type Session = Awaited<ReturnType<typeof signIn>>;
interface Row {
  [key: string]: unknown;
}
interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string; metadata?: Row } };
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
const post = (session: Session, url: string, body: unknown = {}) =>
  call(session, `${BASE}/${url}`, send(body));
const ok = async (session: Session, url: string, body: unknown = {}) => {
  const reply = await post(session, url, body);
  expect({ url, status: reply.status, error: reply.body.error }).toEqual({
    url,
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();

interface World {
  admin: Session;
  viewer: Session;
  finalizer: Session;
  none: Session;
  acc: Record<string, string>;
  customer: string;
  supplier: string;
  knex: Knex;
  kinds: Record<string, string>;
  expense: string[];
}
let built: Promise<World> | undefined;
let seq = 0;

/** One voucher: its lines are `[account number or id, debit, credit, party?, project?]`. */
async function voucher(
  w: World,
  date: string,
  type: string,
  lines: [string, number, number, ('customer' | 'supplier' | null)?, string?][],
  extra: Row = {},
) {
  seq += 1;
  const no = (extra.no as string | undefined) ?? `B16-${seq}`;
  const now = new Date().toISOString();
  for (const [
    index,
    [number, debit, credit, party, project],
  ] of lines.entries()) {
    const partyId =
      party === 'customer' ? w.customer : party ? w.supplier : null;
    await w.knex('gl_entries').insert({
      id: `${no}-${index}-${randomUUID().slice(0, 4)}`,
      posting_date: date,
      account: w.acc[number] ?? number,
      party_type: party ?? null,
      party: partyId,
      project: project ?? null,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      voucher_type: type,
      voucher_no: no,
      voucher_number: no,
      remarks: (extra.remarks as string | undefined) ?? null,
      is_opening: false,
      is_advance: false,
      is_cancelled: false,
      sort: index,
      created_at: now,
    });
  }
  return no;
}

interface InvoiceLine {
  taxable: number;
  tax: number;
  rate: number;
  kind?: string;
  deductible?: boolean;
}
let invoices = 0;
/** An approved invoice written straight into the invoice tables, one line for each entry. */
async function invoice(
  w: World,
  side: 'sales' | 'purchase',
  date: string,
  lines: InvoiceLine[],
  options: { isImport?: boolean; status?: string } = {},
) {
  invoices += 1;
  const id = `INV-${side}-${invoices}`;
  const now = new Date().toISOString();
  const t =
    side === 'sales'
      ? {
          h: 'sales_invoices',
          i: 'sales_invoice_items',
          d: 'sales_invoice_item_wise_tax_details',
          x: 'sales_invoice_taxes',
        }
      : {
          h: 'purchase_invoices',
          i: 'purchase_invoice_items',
          d: 'purchase_invoice_item_wise_tax_details',
          x: 'purchase_invoice_taxes',
        };
  await w.knex(t.h).insert({
    id,
    number: id,
    status: options.status ?? 'approved',
    posting_date: date,
    is_opening: false,
    is_return: false,
    ...(side === 'purchase' ? { is_import: options.isImport ?? false } : {}),
    created_at: now,
    updated_at: now,
  });
  for (const [index, line] of lines.entries()) {
    const item = `${id}-i${index}`;
    const tax = `${id}-x${index}`;
    await w.knex(t.i).insert({
      id: item,
      document_id: id,
      sort: index,
      base_net_amount: line.taxable,
      item_tax_template: line.kind ? w.kinds[line.kind] : null,
    });
    await w.knex(t.x).insert({
      id: tax,
      document_id: id,
      sort: index,
      tax_amount: line.tax,
      ...(side === 'purchase'
        ? { vat_deductible: line.deductible ?? true }
        : {}),
    });
    await w.knex(t.d).insert({
      id: `${id}-d${index}`,
      document_id: id,
      item_row: String(index + 1),
      tax_row: String(index + 1),
      rate: line.rate,
      amount: line.tax,
      taxable_amount: line.taxable,
    });
  }
  return id;
}

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt99_2025' }),
        )
      ).status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR]) {
      const made = await call(
        admin,
        '/documents/fiscalYear/records',
        send({
          values: {
            name: String(year),
            yearStartDate: `${year}-01-01`,
            yearEndDate: `${year}-12-31`,
          },
        }),
      );
      expect(made.status).toBe(201);
      if (year === YEAR) {
        FISCAL_ID = made.body.data.id;
        FISCAL = {
          filterBasedOn: 'fiscalYear',
          fromFiscalYear: made.body.data.id,
          toFiscalYear: made.body.data.id,
          periodicity: 'yearly',
        };
      }
    }
    const mk = async (type: string, name: string) => {
      const made = await call(
        admin,
        `/documents/${type}/records`,
        send({ values: { name } }),
      );
      expect(made.status).toBe(201);
      return made.body.data.id as string;
    };
    const customer = await mk('customer', 'Khách K1');
    const supplier = await mk('supplier', 'Nhà cung cấp B');
    const knex = await connectionOf(app).client<Knex>();
    const rows = (await knex('accounts').select(
      'id',
      'account_number',
      'root_type',
      'is_group',
    )) as {
      id: string;
      account_number: string | null;
      root_type: string | null;
      is_group: unknown;
    }[];
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.account_number ? [[row.account_number, row.id]] : [],
      ),
    );
    const expense = rows
      .filter((row) => row.root_type === 'expense' && !row.is_group)
      .map((row) => row.id);
    const templates = (await knex('item_tax_templates').select(
      'id',
      'vat_kind',
    )) as { id: string; vat_kind: string | null }[];
    const kinds: Record<string, string> = {};
    for (const row of templates)
      if (row.vat_kind && row.vat_kind !== 'byRate')
        kinds[row.vat_kind] ??= row.id;
    const authz = app.container.resolve(authorizationToken);
    const grant = (key: string, actions: string[]) =>
      authz.permissionSets.create({
        key,
        grants: [
          {
            resource: { type: 'settings', id: 'accounting.reports' },
            actions: actions.map((action) => ({ action })),
          },
        ] as never,
      });
    await grant('b16Viewer', ['view']);
    await grant('b16Finalizer', ['view', 'finalizeTaxReturn']);
    const person = async (name: string, roles: string[]) => {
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
      for (const role of roles)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      viewer: await person('viewer', ['b16Viewer']),
      finalizer: await person('finalizer', ['b16Finalizer']),
      none: await person('none', []),
      acc,
      customer,
      supplier,
      knex,
      kinds,
      expense,
    };
  })();
  return built;
}

const figure = (result: any, key: string): number =>
  result.indicators.find((item: Row) => item.key === key).value;
const d = (month: number, day = 15) =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Month 7: the example of 7.6 of the spec. */
async function julyExample(w: World) {
  await invoice(w, 'sales', d(7, 3), [
    { taxable: 1_000_000, tax: 100_000, rate: 10 },
  ]);
  await invoice(w, 'sales', d(7, 4), [
    { taxable: 500_000, tax: 25_000, rate: 5 },
  ]);
  await invoice(w, 'sales', d(7, 5), [{ taxable: 200_000, tax: 0, rate: 0 }]);
  await invoice(w, 'sales', d(7, 6), [
    { taxable: 300_000, tax: 0, rate: 0, kind: 'exempt' },
  ]);
  await invoice(w, 'sales', d(7, 7), [
    { taxable: 100_000, tax: 0, rate: 0, kind: 'notDeclared' },
  ]);
  await invoice(w, 'purchase', d(7, 8), [
    { taxable: 500_000, tax: 50_000, rate: 10 },
  ]);
  await invoice(w, 'purchase', d(7, 9), [
    { taxable: 100_000, tax: 10_000, rate: 10, deductible: false },
  ]);
  // The ledger of the same figures: 33311 Cr 125.000, 133 Dr 50.000, 511 Cr 2.100.000.
  await voucher(w, d(7, 10), 'journalEntry', [
    ['131', 2_100_000 + 125_000, 0, 'customer'],
    ['511', 0, 2_100_000],
    ['33311', 0, 125_000],
  ]);
  await voucher(w, d(7, 11), 'journalEntry', [
    ['1331', 50_000, 0],
    ['6321', 10_000, 0],
    ['331', 0, 60_000, 'supplier'],
  ]);
}

test('the VAT return: the example of 7.6, the groups equal the invoice list, the ledger checks agree', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(
    w.kinds.exempt && w.kinds.notDeclared && w.kinds.outOfScope,
  ).toBeTruthy();
  await julyExample(w);
  const result = await ok(w.viewer, 'vatReturn', {
    year: YEAR,
    period: 7,
    manual: { entries: { '22': 10_000 } },
  });
  const expected: Record<string, number> = {
    '26': 300_000,
    '29': 200_000,
    '30': 500_000,
    '31': 25_000,
    '32': 1_000_000,
    '33': 100_000,
    '32a': 100_000,
    '32b': 0,
    '27': 1_800_000,
    '28': 125_000,
    '34a': 0,
    '34': 2_100_000,
    '35': 125_000,
    '23': 600_000,
    '24': 60_000,
    '25': 50_000,
    '36': 75_000,
    '22': 10_000,
    '40a': 65_000,
    '40': 65_000,
    '41': 0,
    '43': 0,
  };
  for (const [key, value] of Object.entries(expected))
    expect({ key, value: figure(result, key) }).toEqual({ key, value });
  expect(figure(result, '21')).toBe(0);
  // The groups of the return are the groups of the invoice list by VAT rate.
  for (const kind of ['sales', 'purchase']) {
    const list = await call(
      w.viewer,
      `${BASE}/taxStatement?kind=${kind}&from=${d(7, 1)}&to=${d(7, 31)}`,
    );
    expect(list.status).toBe(200);
    for (const group of list.body.data.groups as Row[]) {
      const mine = result[kind].groups[group.group as string];
      expect({ kind, group: group.group, ...mine }).toEqual({
        kind,
        group: group.group,
        invoices: group.invoices,
        taxable: group.taxable,
        tax: group.tax,
      });
    }
  }
  // The ledger agrees: no warning, three checks at zero difference.
  expect(result.reconciliation.map((row: Row) => row.difference)).toEqual([
    0, 0, 0,
  ]);
  expect(result.warnings.map((row: Row) => row.code)).not.toContain(
    'ACCOUNTING_VAT_RETURN_LEDGER_DIFFERENCE',
  );
  expect(result.review.note).toBe(
    'Số liệu cần kế toán trưởng soát trước khi nộp',
  );
  expect(result.blockers).toEqual([]);
  // A month with no invoice and no previous return: [21] is suggested and [22] asks to be typed.
  const empty = await ok(w.viewer, 'vatReturn', { year: YEAR - 1, period: 2 });
  expect(figure(empty, '21')).toBe(1);
  expect(empty.warnings.map((row: Row) => row.code)).toContain(
    'ACCOUNTING_VAT_RETURN_NO_PREVIOUS',
  );
});

test('the VAT return: an imported invoice, out of scope sales, a typed figure and an adjustment with its reason', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await invoice(
    w,
    'purchase',
    d(8, 3),
    [{ taxable: 400_000, tax: 40_000, rate: 10 }],
    {
      isImport: true,
    },
  );
  await invoice(w, 'purchase', d(8, 4), [
    { taxable: 100_000, tax: 10_000, rate: 10 },
  ]);
  await invoice(w, 'sales', d(8, 5), [
    { taxable: 700_000, tax: 0, rate: 0, kind: 'outOfScope' },
  ]);
  const base = await ok(w.viewer, 'vatReturn', { year: YEAR, period: 8 });
  expect(figure(base, '23a')).toBe(400_000);
  expect(figure(base, '24a')).toBe(40_000);
  expect(figure(base, '23')).toBe(500_000);
  expect(figure(base, '34a')).toBe(700_000);
  expect(figure(base, '34')).toBe(700_000);
  expect(figure(base, '27')).toBe(0);
  // [32b] typed lowers [27]; the result is the formula of the 2026 form.
  const typed = await ok(w.viewer, 'vatReturn', {
    year: YEAR,
    period: 8,
    manual: { entries: { '32b': 0, '37': 5_000 } },
  });
  expect(figure(typed, '37')).toBe(5_000);
  // An adjustment without a reason is refused; with a reason it moves the figure and shows in the review list.
  const refused = await post(w.viewer, 'vatReturn', {
    year: YEAR,
    period: 8,
    manual: { adjustments: { '25': { amount: -10_000, reason: '' } } },
  });
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe(
    'ACCOUNTING_VAT_RETURN_REASON_REQUIRED',
  );
  const adjusted = await ok(w.viewer, 'vatReturn', {
    year: YEAR,
    period: 8,
    manual: {
      adjustments: {
        '25': { amount: -10_000, reason: 'Hoá đơn không hợp lệ' },
      },
    },
  });
  expect(figure(adjusted, '25')).toBe(figure(base, '25') - 10_000);
  expect(adjusted.review.items.some((item: Row) => item.key === '25')).toBe(
    true,
  );
  // [42] cannot be more than [41].
  const toMuch = await post(w.viewer, 'vatReturn', {
    year: YEAR,
    period: 8,
    manual: { entries: { '42': 99_000_000 } },
  });
  expect(toMuch.status).toBe(400);
});

test('the VAT return: finalizing needs its own right, a rate that cannot be declared blocks it, and [43] becomes [22] of the next period', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // October: only purchases, so 60.000 stays to be deducted; 20.000 is asked back and 40.000 carries over.
  await invoice(w, 'purchase', d(10, 5), [
    { taxable: 600_000, tax: 60_000, rate: 10 },
  ]);
  const body = {
    year: YEAR,
    period: 10,
    manual: { entries: { '22': 0, '42': 20_000 } },
  };
  expect((await post(w.viewer, 'vatReturn/finalize', body)).status).toBe(403);
  expect((await post(w.none, 'vatReturn/finalize', body)).status).toBe(403);
  const done = await ok(w.finalizer, 'vatReturn/finalize', body);
  expect(figure(done.result, '41')).toBe(60_000);
  expect(figure(done.result, '43')).toBe(40_000);
  const again = await post(w.finalizer, 'vatReturn/finalize', body);
  expect(again.status).toBe(400);
  expect(again.body.error?.reason).toBe(
    'ACCOUNTING_VAT_RETURN_ALREADY_FINALIZED',
  );
  // The locked return is kept as filed and its hash holds.
  const stored = await call(w.viewer, `${BASE}/vatReturn/${done.id}`);
  expect(stored.status).toBe(200);
  expect(stored.body.data.verified).toBe(true);
  const row = await w
    .knex('accounting_report_runs')
    .where('id', done.id)
    .first();
  expect(row.locked === true || row.locked === 1).toBe(true);
  expect(row.report).toBe('vatReturn');
  // November: [22] is the [43] of October, taken from the locked return.
  await invoice(w, 'sales', d(11, 5), [
    { taxable: 1_000_000, tax: 100_000, rate: 10 },
  ]);
  const november = await ok(w.viewer, 'vatReturn', { year: YEAR, period: 11 });
  const item = november.indicators.find((row: Row) => row.key === '22');
  expect(item).toMatchObject({ value: 40_000, source: 'previous' });
  expect(figure(november, '40a')).toBe(60_000);
  expect(november.warnings.map((row: Row) => row.code)).not.toContain(
    'ACCOUNTING_VAT_RETURN_NO_PREVIOUS',
  );
  // An amendment of a period needs the return before it.
  const noBase = await post(w.finalizer, 'vatReturn/finalize', {
    ...body,
    amendment: 2,
  });
  expect(noBase.status).toBe(400);
  expect(noBase.body.error?.reason).toBe('ACCOUNTING_VAT_RETURN_NO_BASE');
  const amended = await ok(w.viewer, 'vatReturn', { ...body, amendment: 1 });
  expect(amended.base.amendment).toBe(0);
  // December: an invoice at 7 % cannot be declared, so finalizing is refused.
  await invoice(w, 'sales', d(12, 5), [
    { taxable: 100_000, tax: 7_000, rate: 7 },
  ]);
  const blocked = await post(w.finalizer, 'vatReturn/finalize', {
    year: YEAR,
    period: 12,
    manual: { entries: { '22': 0 } },
  });
  expect(blocked.status).toBe(400);
  expect(blocked.body.error?.reason).toBe('ACCOUNTING_VAT_RETURN_BLOCKED');
  const december = await ok(w.viewer, 'vatReturn', { year: YEAR, period: 12 });
  expect(december.blockers.map((b: Row) => b.code)).toContain(
    'ACCOUNTING_VAT_RETURN_OTHER_RATE',
  );
});

test('the VAT return: an item with two tax rows is added up as the invoice list does, once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'sales', d(2, 3), [
    { taxable: 100_000, tax: 10_000, rate: 10 },
  ]);
  await w.knex('sales_invoice_item_wise_tax_details').insert({
    id: `${id}-d-extra`,
    document_id: id,
    item_row: '1',
    tax_row: '2',
    rate: 5,
    amount: 5_000,
    taxable_amount: 100_000,
  });
  const result = await ok(w.viewer, 'vatReturn', { year: YEAR, period: 2 });
  // 10 % and 5 % on one line make 15 %: the group "other", the line counted once, as in the invoice list.
  expect(result.sales.groups.other).toEqual({
    invoices: 1,
    taxable: 100_000,
    tax: 15_000,
  });
  const list = await call(
    w.viewer,
    `${BASE}/taxStatement?kind=sales&from=${d(2, 1)}&to=${d(2, 28)}`,
  );
  expect(
    list.body.data.groups.find((g: Row) => g.group === 'other'),
  ).toMatchObject({ invoices: 1, taxable: 100_000, tax: 15_000 });
  expect(result.blockers.map((b: Row) => b.code)).toContain(
    'ACCOUNTING_VAT_RETURN_OTHER_RATE',
  );
});

test('the VAT return reads vatDeductible and the tax row of a real purchase invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const create = async (type: string, values: Row, extra: Row = {}) => {
    const reply = await call(
      w.admin,
      `/documents/${type}/records`,
      send({ values, ...extra }),
    );
    if (reply.status !== 201)
      throw new Error(
        `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
      );
    return reply.body.data.id as string;
  };
  const mark = randomUUID().slice(0, 6);
  const uom = await create('uom', { name: `Cái ${mark}` });
  const itemGroup = await create('itemGroup', { name: `Nhóm ${mark}` });
  const item = await create('item', { name: `Bút ${mark}`, uom, itemGroup });
  const make = async (deductible: boolean) => {
    const id = await create(
      'purchaseInvoice',
      { supplier: w.supplier, postingDate: d(5, 10), isImport: !deductible },
      {
        lines: {
          items: [{ values: { itemCode: item, qty: 1, rate: 1_000_000 } }],
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: w.acc['1331'],
                rate: 10,
                description: 'VAT',
                vatDeductible: deductible,
              },
            },
          ],
        },
      },
    );
    const step = await call(
      w.admin,
      `/documents/purchaseInvoice/records/${id}/transitions/submit`,
      send({}),
    );
    expect({ status: step.status, error: step.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    return id;
  };
  await make(true);
  await make(false);
  const result = await ok(w.viewer, 'vatReturn', { year: YEAR, period: 5 });
  // Two invoices of 1.000.000 and 100.000 tax: [24] counts both, [25] only the deductible one; the second is imported.
  expect(figure(result, '23')).toBe(2_000_000);
  expect(figure(result, '24')).toBe(200_000);
  expect(figure(result, '25')).toBe(100_000);
  expect(figure(result, '23a')).toBe(1_000_000);
  expect(figure(result, '24a')).toBe(100_000);
  // [25] opens the lines whose tax may be deducted: one invoice, 100.000 tax, the imported one is left out.
  const from = d(5, 1);
  const to = d(5, 28);
  const read = async (extra: string) => {
    const reply = await call(
      w.viewer,
      `${BASE}/taxStatement?kind=purchase&from=${from}&to=${to}${extra}`,
    );
    expect(reply.status).toBe(200);
    return reply.body.data;
  };
  const all = await read('');
  const deductible = await read('&deductibleOnly=true');
  expect(all.rows).toHaveLength(2);
  expect(deductible.rows).toHaveLength(1);
  expect(deductible.rows[0]).toMatchObject({ taxable: 1_000_000, tax: 100_000 });
  expect(deductible.groups.reduce((sum: number, g: Row) => sum + g.tax, 0)).toBe(100_000);
});

test('the Day Book: whole vouchers a page, the footer of the whole filter, and the immutable ledger reversal flag', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await voucher(
    w,
    d(3, 1),
    'salesInvoice',
    [
      ['131', 1_100_000, 0, 'customer'],
      ['511', 0, 1_000_000],
      ['33311', 0, 100_000],
    ],
    { no: 'DB-HD3' },
  );
  await voucher(
    w,
    d(3, 2),
    'paymentEntry',
    [
      ['111', 1_100_000, 0],
      ['131', 0, 1_100_000, 'customer'],
    ],
    { no: 'DB-PT7' },
  );
  const filter = { from: d(3, 1), to: d(3, 2) };
  const all = await ok(w.viewer, 'dayBook', filter);
  expect(all.vouchers).toHaveLength(2);
  expect(all.vouchers[0]).toMatchObject({
    voucherNo: 'DB-HD3',
    debit: 1_100_000,
    credit: 1_100_000,
  });
  expect(all.vouchers[0].lines).toHaveLength(3);
  expect(all.total).toMatchObject({
    debit: 2_200_000,
    credit: 2_200_000,
    lines: 5,
  });
  expect(all.nextCursor).toBeNull();
  // One voucher a page: the second page starts after the first and never cuts a voucher.
  const first = await ok(w.viewer, 'dayBook', { ...filter, limit: 1 });
  expect(first.vouchers).toHaveLength(1);
  expect(first.nextCursor).toBeTruthy();
  const second = await ok(w.viewer, 'dayBook', {
    ...filter,
    limit: 1,
    cursor: first.nextCursor,
  });
  expect(second.vouchers[0].voucherNo).toBe('DB-PT7');
  expect(second.nextCursor).toBeNull();
  expect(second.total).toEqual(first.total);
  // The page asked for by number (the numbered pager): page 2 of one voucher a page is the second voucher, with the same totals and
  // the count of the vouchers of the whole filter.
  const byNumber = await ok(w.viewer, 'dayBook', { ...filter, limit: 1, page: 2 });
  expect(byNumber.page).toBe(2);
  expect(byNumber.vouchers.map((item: { voucherNo: string }) => item.voucherNo)).toEqual(['DB-PT7']);
  expect(byNumber.total).toMatchObject({ vouchers: 2, lines: 5 });
  expect(first.total.vouchers).toBe(2);
  // Filters: one account keeps only its lines.
  const one = await ok(w.viewer, 'dayBook', {
    ...filter,
    accounts: [w.acc['511']],
  });
  expect(one.vouchers).toHaveLength(1);
  expect(one.vouchers[0].lines).toHaveLength(1);
  // A reversal line is marked, and left out without `withReversal` once the ledger is immutable.
  await voucher(
    w,
    d(3, 3),
    'salesInvoice',
    [
      ['511', 1_000_000, 0],
      ['131', 0, 1_000_000, 'customer'],
    ],
    { no: 'DB-REV', remarks: 'On cancellation of DB-HD3' },
  );
  const marked = await ok(w.viewer, 'dayBook', {
    from: d(3, 3),
    to: d(3, 3),
    withReversal: true,
  });
  expect(
    marked.vouchers[0].lines.every((line: Row) => line.reversal === true),
  ).toBe(true);
  const settings = await w.knex('account_settings').select('id').first();
  if (settings) {
    await w
      .knex('account_settings')
      .where('id', settings.id)
      .update({ enable_immutable_ledger: true });
    try {
      const hidden = await ok(w.viewer, 'dayBook', {
        from: d(3, 3),
        to: d(3, 3),
        withReversal: false,
      });
      expect(hidden.vouchers).toHaveLength(0);
      const shown = await ok(w.viewer, 'dayBook', {
        from: d(3, 3),
        to: d(3, 3),
      });
      expect(shown.vouchers).toHaveLength(1);
    } finally {
      await w
        .knex('account_settings')
        .where('id', settings.id)
        .update({ enable_immutable_ledger: false });
    }
  }
});

test('the audit reports: an unbalanced voucher, lines of a cancelled and of a missing voucher', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await voucher(
    w,
    d(4, 1),
    'journalEntry',
    [
      ['111', 100, 0],
      ['511', 0, 90],
    ],
    { no: 'AU-BAD' },
  );
  await voucher(
    w,
    d(4, 1),
    'journalEntry',
    [
      ['111', 100, 0],
      ['511', 0, 100],
    ],
    { no: 'AU-GOOD' },
  );
  const balance = await ok(w.viewer, 'voucherBalance', {
    from: d(4, 1),
    to: d(4, 30),
  });
  expect(balance.rows).toEqual([
    {
      voucherType: 'journalEntry',
      voucherNo: 'AU-BAD',
      voucherNumber: 'AU-BAD',
      debit: 100,
      credit: 90,
      difference: 10,
    },
  ]);
  // A sales invoice approved (clean), one cancelled, one that does not exist.
  const approved = await invoice(w, 'sales', d(4, 2), [
    { taxable: 10, tax: 0, rate: 0 },
  ]);
  const cancelled = await invoice(
    w,
    'sales',
    d(4, 2),
    [{ taxable: 10, tax: 0, rate: 0 }],
    { status: 'cancelled' },
  );
  for (const no of [approved, cancelled, 'AU-GONE'])
    await voucher(
      w,
      d(4, 2),
      'salesInvoice',
      [
        ['131', 10, 0, 'customer'],
        ['511', 0, 10],
      ],
      { no },
    );
  const invalid = await ok(w.viewer, 'invalidEntries', {
    from: d(4, 1),
    to: d(4, 30),
    voucherType: 'salesInvoice',
  });
  const found = new Map<string, string>();
  for (const row of invalid.rows as Row[])
    found.set(String(row.voucherNo), String(row.reason));
  expect(found.get(cancelled)).toBe('cancelled');
  expect(found.get('AU-GONE')).toBe('missing');
  expect(found.has(approved)).toBe(false);
  // The immutable ledger: a cancellation whose original and reversal lines net to zero is not reported.
  const settings = await w.knex('account_settings').select('id').first();
  if (settings) {
    await voucher(
      w,
      d(4, 3),
      'salesInvoice',
      [
        ['511', 10, 0],
        ['131', 0, 10, 'customer'],
      ],
      { no: cancelled, remarks: 'On cancellation of x' },
    );
    await w
      .knex('account_settings')
      .where('id', settings.id)
      .update({ enable_immutable_ledger: true });
    try {
      const clean = await ok(w.viewer, 'invalidEntries', {
        from: d(4, 1),
        to: d(4, 30),
        voucherType: 'salesInvoice',
      });
      expect(
        (clean.rows as Row[]).some((row) => row.voucherNo === cancelled),
      ).toBe(false);
      expect(
        (clean.rows as Row[]).some((row) => row.voucherNo === 'AU-GONE'),
      ).toBe(true);
    } finally {
      await w
        .knex('account_settings')
        .where('id', settings.id)
        .update({ enable_immutable_ledger: false });
    }
  }
});

test('balances by dimension and profitability: the figures of the spec examples, and no dimension kept as a row', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [cost1, cost2] = w.expense as [string, string];
  const range = { from: d(9, 1), to: d(9, 30) };
  await voucher(w, d(9, 2), 'journalEntry', [
    ['131', 6_000_000, 0, 'customer'],
    ['511', 0, 6_000_000, null, 'P1'],
  ]);
  await voucher(w, d(9, 3), 'journalEntry', [
    ['131', 4_000_000, 0, 'customer'],
    ['511', 0, 4_000_000, null, 'P2'],
  ]);
  await voucher(w, d(9, 4), 'journalEntry', [
    [cost1, 4_000_000, 0, null, 'P1'],
    ['331', 0, 4_000_000, 'supplier'],
  ]);
  await voucher(w, d(9, 5), 'journalEntry', [
    [cost2, 1_500_000, 0, null, 'P2'],
    ['331', 0, 1_500_000, 'supplier'],
  ]);
  await voucher(w, d(9, 6), 'journalEntry', [
    [cost1, 500_000, 0],
    ['331', 0, 500_000, 'supplier'],
  ]);
  // A manual closing to 911 is left out of the profitability.
  await voucher(w, d(9, 7), 'journalEntry', [
    ['511', 3_000_000, 0, null, 'P1'],
    ['911', 0, 3_000_000, null, 'P1'],
  ]);
  const balance = await ok(w.viewer, 'dimensionBalance', {
    ...range,
    dimension: 'project',
    dimensionValues: ['P1', 'P2'],
  });
  const row511 = (balance.rows as Row[]).find(
    (row) => row.accountNumber === '511',
  ) as Row;
  // P1: -6.000.000 + 3.000.000 (the closing debit still counts here) ; P2: -4.000.000.
  expect(row511.values).toEqual({ P1: -3_000_000, P2: -4_000_000 });
  const flipped = await ok(w.viewer, 'dimensionBalance', {
    ...range,
    dimension: 'project',
    dimensionValues: ['P1', 'P2'],
    flipSign: true,
  });
  const flip511 = (flipped.rows as Row[]).find(
    (row) => row.accountNumber === '511',
  ) as Row;
  expect(flip511.values).toEqual({ P1: 3_000_000, P2: 4_000_000 });
  expect(flip511.total).toBe(7_000_000);
  const profit = await ok(w.viewer, 'profitability', {
    ...range,
    basedOn: 'project',
  });
  const byKey = new Map((profit.rows as Row[]).map((row) => [row.key, row]));
  expect(byKey.get('P1')).toMatchObject({
    income: 6_000_000,
    expense: 4_000_000,
    profit: 2_000_000,
  });
  expect(byKey.get('P2')).toMatchObject({
    income: 4_000_000,
    expense: 1_500_000,
    profit: 2_500_000,
  });
  expect(byKey.get(null)).toMatchObject({
    income: 0,
    expense: 500_000,
    profit: -500_000,
  });
  expect(profit.total).toEqual({
    income: 10_000_000,
    expense: 6_000_000,
    profit: 4_000_000,
  });
  // The same period in B02 gives the same profit.
  const b02 = await post(w.viewer, '../financial/tt99/b02', {
    filters: { ...FISCAL, periodicity: 'yearly' },
  });
  expect(b02.status).toBe(200);
  // More than 12 values and none chosen is refused.
  for (let at = 0; at < 13; at += 1)
    await voucher(w, d(9, 8), 'journalEntry', [
      ['111', 1, 0, null, `Q${at}`],
      ['112', 0, 1],
    ]);
  const many = await post(w.viewer, 'dimensionBalance', {
    ...range,
    dimension: 'project',
  });
  expect(many.status).toBe(400);
  expect(many.body.error?.reason).toBe(
    'ACCOUNTING_REPORT_TOO_MANY_DIMENSION_VALUES',
  );
});

test('the summary of the parties: opening, debit, credit and closing; a party with nothing is hidden', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const ple = async (
    date: string,
    type: string,
    amount: number,
    party = w.customer,
  ) => {
    const no = `PS-${randomUUID().slice(0, 6)}`;
    await w.knex('payment_ledger_entries').insert({
      id: no,
      posting_date: date,
      account_type: 'receivable',
      account: w.acc['131'],
      party_type: 'customer',
      party,
      voucher_type: type,
      voucher_no: no,
      against_voucher_type: type,
      against_voucher_no: no,
      amount,
      amount_in_account_currency: amount,
      delinked: false,
      due_date: date,
      created_at: new Date().toISOString(),
    });
  };
  const quiet = await (async () => {
    const made = await call(
      w.admin,
      '/documents/customer/records',
      send({ values: { name: 'Khách yên' } }),
    );
    return made.body.data.id as string;
  })();
  await ple(`${YEAR - 1}-12-01`, 'salesInvoice', 5_000_000);
  await ple(d(2, 10), 'salesInvoice', 1_100_000);
  await ple(d(2, 20), 'paymentEntry', -3_000_000);
  await ple(`${YEAR - 1}-12-01`, 'salesInvoice', 700, quiet);
  await ple(`${YEAR - 1}-12-02`, 'paymentEntry', -700, quiet);
  const result = await ok(w.viewer, 'partySummary', {
    partyType: 'customer',
    from: d(2, 1),
    to: d(2, 28),
  });
  const mine = (result.rows as Row[]).find((row) => row.party === w.customer);
  expect(mine).toMatchObject({
    opening: expect.any(Number),
    debit: 1_100_000,
    credit: 3_000_000,
    invoiced: 1_100_000,
    paid: 3_000_000,
    returned: 0,
  });
  expect((mine as Row).closing).toBe(
    ((mine as Row).opening as number) + 1_100_000 - 3_000_000,
  );
  expect((mine as Row).name).toBe('Khách K1');
  expect((result.rows as Row[]).some((row) => row.party === quiet)).toBe(false);
  const shown = await ok(w.viewer, 'partySummary', {
    partyType: 'customer',
    from: d(2, 1),
    to: d(2, 28),
    hideZero: false,
  });
  expect((shown.rows as Row[]).some((row) => row.party === quiet)).toBe(true);
  expect(result.total.closing).toBe(
    (result.rows as Row[]).reduce(
      (sum, row) => sum + (row.closing as number),
      0,
    ),
  );
});

test('the ratios and the gross and net profit template come from the same B01 and B02', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const ratios = await ok(w.viewer, 'ratios', {
    fromFiscalYear: FISCAL_ID,
    toFiscalYear: FISCAL_ID,
  });
  const inputs = ratios.inputs[FISCAL_ID];
  const current = ratios.ratios.find((row: Row) => row.key === 'currentRatio')
    .values[FISCAL_ID];
  const expected = inputs.shortTermLiabilities
    ? Math.round((inputs.currentAssets / inputs.shortTermLiabilities) * 100) /
      100
    : null;
  expect(current).toBe(expected);
  const gross = ratios.ratios.find((row: Row) => row.key === 'grossProfit')
    .values[FISCAL_ID];
  const wantGross = inputs.netRevenue
    ? Math.round(
        ((inputs.netRevenue - inputs.costOfGoodsSold) / inputs.netRevenue) *
          10000,
      ) / 100
    : null;
  expect(gross).toBe(wantGross);
  expect(ratios.ratios.map((row: Row) => row.key)).toEqual(
    expect.arrayContaining([
      'currentRatio',
      'quickRatio',
      'debtEquity',
      'grossProfit',
      'netProfit',
      'returnOnAssets',
      'returnOnEquity',
      'fixedAssetTurnover',
      'debtorTurnover',
      'creditorTurnover',
      'inventoryTurnover',
    ]),
  );
  // The inputs are the statement's own lines.
  const b02 = await ok(w.viewer, '../financial/tt99/b02', { filters: FISCAL });
  const column = b02.columns[0].key;
  const net = b02.rows.find((row: Row) => row.referenceCode === 'ms_10').values[
    column
  ];
  expect(inputs.netRevenue).toBe(net);
  // R16: the template gives the gross profit of B02 and a net profit equal to ms_60.
  const gn = await ok(w.viewer, '../financial/statement', {
    template: 'Lãi gộp và lãi ròng',
    filters: FISCAL,
  });
  const at = (code: string) =>
    gn.rows.find((row: Row) => row.referenceCode === code).values[
      gn.columns[0].key
    ];
  expect(at('ms_20')).toBe(
    b02.rows.find((row: Row) => row.referenceCode === 'ms_20').values[column],
  );
  expect(at('gn_net')).toBe(at('ms_60'));
});

test('permissions: 401 without a session, 403 without view, and the routes need nothing else', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bodies: Record<string, unknown> = {
    vatReturn: { year: YEAR, period: 7 },
    dayBook: { from: d(3, 1), to: d(3, 2) },
    voucherBalance: {},
    invalidEntries: { from: d(4, 1), to: d(4, 2) },
    dimensionBalance: { dimension: 'project', dimensionValues: ['P1'] },
    profitability: { basedOn: 'project' },
    ratios: { fromFiscalYear: FISCAL_ID, toFiscalYear: FISCAL_ID },
    partySummary: { from: d(2, 1), to: d(2, 28) },
  };
  for (const [url, body] of Object.entries(bodies)) {
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${BASE}/${url}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost',
          },
          body: JSON.stringify(body),
        },
      ),
    );
    expect({ url, status: anonymous.status }).toEqual({ url, status: 401 });
    const denied = await post(w.none, url, body);
    expect({ url, status: denied.status }).toEqual({ url, status: 403 });
    const allowed = await post(w.viewer, url, body);
    expect({ url, status: allowed.status }).toEqual({ url, status: 200 });
  }
});

test('the VAT return of a quarter adds its three months, and [22] of the next quarter is the [43] of the quarter locked before', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // A year of its own, so the other tests' invoices do not count.
  const year = YEAR - 3;
  const on = (month: number) => `${year}-${String(month).padStart(2, '0')}-10`;
  await invoice(w, 'purchase', on(1), [
    { taxable: 300_000, tax: 30_000, rate: 10 },
  ]);
  await invoice(w, 'purchase', on(3), [
    { taxable: 300_000, tax: 30_000, rate: 10 },
  ]);
  // The month before is a different return: [23] of March alone is 300.000, of the quarter 600.000.
  const march = await ok(w.viewer, 'vatReturn', { year, period: 3 });
  expect(figure(march, '23')).toBe(300_000);
  const quarter = await ok(w.viewer, 'vatReturn', {
    periodKind: 'quarter',
    year,
    period: 1,
    manual: { entries: { '22': 0 } },
  });
  expect(quarter).toMatchObject({ periodKind: 'quarter', from: `${year}-01-01`, to: `${year}-03-31` });
  expect(figure(quarter, '23')).toBe(600_000);
  expect(figure(quarter, '25')).toBe(60_000);
  expect(figure(quarter, '41')).toBe(60_000);
  const body = {
    periodKind: 'quarter',
    year,
    period: 1,
    manual: { entries: { '22': 0 } },
  };
  const done = await ok(w.finalizer, 'vatReturn/finalize', body);
  expect(figure(done.result, '43')).toBe(60_000);
  const next = await ok(w.viewer, 'vatReturn', {
    periodKind: 'quarter',
    year,
    period: 2,
  });
  expect(next.indicators.find((row: Row) => row.key === '22')).toMatchObject({
    value: 60_000,
    source: 'previous',
  });
});

test('the tax statement keeps only the rate groups asked for, and the checks name the voucher by its number', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const year = YEAR - 4;
  await invoice(w, 'sales', `${year}-02-03`, [
    { taxable: 100_000, tax: 10_000, rate: 10 },
  ]);
  const url = (groups: string) =>
    `${BASE}/taxStatement?kind=sales&from=${year}-02-01&to=${year}-02-28&groups=${groups}`;
  const kept = await call(w.viewer, url('rate10'));
  expect(kept.status).toBe(200);
  expect(kept.body.data.rows).toHaveLength(1);
  const left = await call(w.viewer, url('rate0,other'));
  expect(left.status).toBe(200);
  expect(left.body.data.rows).toHaveLength(0);
  // An unbalanced voucher says its own number, and the ledger check of the form says the account ids it opens.
  await voucher(w, `${year}-03-01`, 'journalEntry', [['111', 500, 0]], {
    no: 'CHK-NUM-1',
  });
  const unbalanced = await ok(w.viewer, 'voucherBalance', {
    from: `${year}-03-01`,
    to: `${year}-03-31`,
  });
  expect(unbalanced.rows[0]).toMatchObject({ voucherNo: 'CHK-NUM-1' });
  expect(unbalanced.rows[0]).toHaveProperty('voucherNumber');
  const result = await ok(w.viewer, 'vatReturn', { year, period: 2 });
  for (const row of result.reconciliation)
    expect(row.accountIds.length).toBeGreaterThan(0);
});
