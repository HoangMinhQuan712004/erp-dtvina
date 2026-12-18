// @vitest-environment node
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { describe, expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Reply,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeOrder,
  newItem,
  orderLines,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import {
  invoice,
  invoiceLines,
  owed,
  pay,
  reason,
  received,
  supplierOf,
} from './purchasing-returns-cases.js';

/** Buying costs typed by hand and still owed are paid like invoices; what guards them. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

type Row = Record<string, unknown>;
type TestApp = Parameters<typeof buildWorld>[1];

let built: Promise<World> | undefined;
const world = async (app: Application, testApp: TestApp) =>
  supplierOf(await (built ??= buildWorld(app, testApp, 'vn_tt99_2025')));

const knexOf = (app: Application) => connectionOf(app).client<Knex>();

async function ok(reply: Promise<Reply>): Promise<Reply> {
  const done = await reply;
  expect({
    failed: done.status >= 300 ? done.status : undefined,
    error: done.body.error,
  }).toEqual({ failed: undefined, error: undefined });
  return done;
}

async function voucher(
  w: World,
  receipts: readonly string[],
  charges: readonly Row[],
  values: Row = {},
  session = w.admin,
): Promise<Reply> {
  return call(
    session,
    '/documents/landedCostVoucher/records',
    send({
      values: { postingDate: today, ...values },
      lines: {
        receipts: receipts.map((receiptId) => ({
          values: { receiptType: 'purchaseReceipt', receiptId },
        })),
        charges: charges.map((one) => ({
          values: { chargeType: 'transport', sourceKind: 'manual', ...one },
        })),
      },
    }),
  );
}

/** A confirmed voucher that owes `amount` to the supplier. */
async function owing(app: Application, w: World, amount: number) {
  const goods = await received(app, w, 10, 100_000);
  const id = (
    await ok(voucher(w, [goods.receipt], [{ amount, supplier: w.supplier }]))
  ).body.data!.id;
  await approve(w, 'landedCostVoucher', id);
  const knex = await knexOf(app);
  const row = await knex('landed_cost_vouchers').where({ id }).first('number');
  return { id, number: String(row.number), receipt: goods.receipt };
}

const payDebt = (
  w: World,
  type: 'landedCostVoucher' | 'buyingCharge',
  id: string,
  amount: number,
  more: Row = {},
) => pay(w, { amount, allocations: [{ type, id, amount }], ...more });

const data = (reply: Reply) => reply.body.data as unknown as Row;

async function lastPayment(app: Application, supplier: string) {
  const knex = await knexOf(app);
  return (await knex('payment_entries')
    .where({ party: supplier })
    .orderBy('created_at', 'desc')
    .first('id', 'remarks', 'status')) as Row;
}

async function costDebts(w: World): Promise<Row[]> {
  const reply = await ok(
    call(w.admin, `/accounting/paymentCostDebts?supplier=${w.supplier}`),
  );
  return (reply.body.data as unknown as { items: Row[] }).items;
}

describe('paying a buying cost still owed', () => {
  test('in parts, never over, and a cancelled payment opens it again', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const debt = await owing(app, w, 900_000);

    const open = await ok(
      call(w.admin, `/purchasing/pay/open?supplier=${w.supplier}`),
    );
    expect(JSON.stringify(open.body.data)).toContain(debt.number);
    expect(await costDebts(w)).toMatchObject([
      {
        type: 'landedCostVoucher',
        id: debt.id,
        number: debt.number,
        outstanding: 900_000,
      },
    ]);

    await ok(payDebt(w, 'landedCostVoucher', debt.id, 300_000));
    const first = await lastPayment(app, w.supplier);
    expect(String(first.remarks)).toContain(debt.number);
    expect(await owed(app, debt.id)).toBe(600_000);

    await ok(payDebt(w, 'landedCostVoucher', debt.id, 100_000));
    expect(await owed(app, debt.id)).toBe(500_000);

    const over = await payDebt(w, 'landedCostVoucher', debt.id, 600_000);
    expect(over.status).toBe(400);
    expect(await owed(app, debt.id)).toBe(500_000);

    // Two people at once: the debt takes one of them only.
    const both = await Promise.all([
      payDebt(w, 'landedCostVoucher', debt.id, 400_000),
      payDebt(w, 'landedCostVoucher', debt.id, 400_000),
    ]);
    expect(both.filter((reply) => reply.status < 300)).toHaveLength(1);
    expect(Math.max(...both.map((reply) => reply.status))).toBeLessThan(500);
    expect(await owed(app, debt.id)).toBe(100_000);

    await ok(step(w.admin, 'paymentEntry', String(first.id), 'cancel'));
    expect(await owed(app, debt.id)).toBe(400_000);

    // The reports name the debt by the voucher's number.
    const aging = await ok(
      call(
        w.admin,
        `/accounting/reports/aging?accountType=payable&mode=detail&reportDate=${today}&parties=${w.supplier}`,
      ),
    );
    expect(JSON.stringify(aging.body.data)).toContain(
      `"voucherNumber":"${debt.number}"`,
    );
  });

  test('cancelling what owes it lets the payment go, or is refused', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const settings = (unlink: boolean) =>
      ok(
        call(
          w.admin,
          '/accounting/settings',
          send({ unlinkPaymentOnCancellationOfInvoice: unlink }, 'PUT'),
        ),
      );

    const held = await owing(app, w, 200_000);
    await ok(payDebt(w, 'landedCostVoucher', held.id, 200_000));
    await settings(false);
    try {
      const refused = await step(
        w.admin,
        'landedCostVoucher',
        held.id,
        'cancel',
      );
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(refused.body.error)).toContain(
        'PURCHASING_LC_PAID',
      );
      expect(await owed(app, held.id)).toBe(0);
    } finally {
      await settings(true);
    }
    await ok(step(w.admin, 'landedCostVoucher', held.id, 'cancel'));
    const payment = await lastPayment(app, w.supplier);
    expect(payment.status).toBe('approved');
    const knex = await knexOf(app);
    expect(
      await knex('payment_entry_references')
        .where({ reference_name: held.id })
        .select('id'),
    ).toEqual([]);
  });

  test('typed on a receipt, through the payment entry of the books and without them', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const receipt = await call(
      w.admin,
      '/documents/purchaseReceipt/records',
      send({
        values: { supplier: w.supplier, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: (await received(app, w, 1, 1000)).item,
                qty: 1,
                rate: 1000,
                warehouse: w.warehouse,
              },
            },
          ],
          charges: [
            {
              values: {
                chargeType: 'transport',
                amount: 250_000,
                supplier: w.supplier,
              },
            },
          ],
        },
      }),
    );
    expect(receipt.body.error).toBeUndefined();
    const id = receipt.body.data!.id;
    await approve(w, 'purchaseReceipt', id);
    const [debt] = (await costDebts(w)).filter((one) => one.id === id);
    expect(debt).toMatchObject({ type: 'buyingCharge', outstanding: 250_000 });

    const knex = await knexOf(app);
    const cash = await knex('accounts')
      .where({ account_type: 'cash', is_group: false })
      .orderBy('account_number')
      .first('id');
    const made = await ok(
      call(
        w.admin,
        '/documents/paymentEntry/records',
        send({
          values: {
            paymentType: 'pay',
            postingDate: today,
            paidAmount: 100_000,
            partyType: 'supplier',
            party: w.supplier,
            paidFrom: String(cash.id),
            paidTo: String(debt.account),
          },
          lines: {
            references: [
              {
                values: {
                  referenceDoctype: 'buyingCharge',
                  referenceName: id,
                  allocatedAmount: 100_000,
                },
              },
            ],
          },
        }),
      ),
    );
    await ok(step(w.admin, 'paymentEntry', made.body.data!.id, 'submit'));
    expect((await costDebts(w)).find((one) => one.id === id)).toMatchObject({
      outstanding: 150_000,
    });

    await books(app, true, w.admin);
    try {
      await ok(payDebt(w, 'buyingCharge', id, 150_000));
      expect((await costDebts(w).catch(() => [])).length).toBe(0);
      const left = await knex('payment_ledger_entries')
        .where({
          against_voucher_type: 'buyingCharge',
          against_voucher_no: id,
          delinked: false,
        })
        .sum('amount as sum');
      expect(Number(left[0].sum)).toBe(0);
    } finally {
      await books(app, false, w.admin);
    }
  });
});

/** A confirmed receipt whose typed cost is still owed to the supplier. */
async function typedOwing(app: Application, w: World, amount: number) {
  const goods = await received(app, w, 1, 1000);
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: { supplier: w.supplier, postingDate: today },
      lines: {
        items: [
          {
            values: {
              itemCode: goods.item,
              qty: 1,
              rate: 1000,
              warehouse: w.warehouse,
            },
          },
        ],
        charges: [
          {
            values: {
              chargeType: 'transport',
              amount,
              supplier: w.supplier,
            },
          },
        ],
      },
    }),
  );
  expect(made.body.error).toBeUndefined();
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  return id;
}

/** A payment to the supplier that names nothing yet. */
async function advance(app: Application, w: World, amount: number, to: string) {
  const knex = await knexOf(app);
  const cash = await knex('accounts')
    .where({ account_type: 'cash', is_group: false })
    .orderBy('account_number')
    .first('id');
  const made = await ok(
    call(
      w.admin,
      '/documents/paymentEntry/records',
      send({
        values: {
          paymentType: 'pay',
          postingDate: today,
          paidAmount: amount,
          partyType: 'supplier',
          party: w.supplier,
          paidFrom: String(cash.id),
          paidTo: to,
        },
      }),
    ),
  );
  await ok(step(w.admin, 'paymentEntry', made.body.data!.id, 'submit'));
  return made.body.data!.id;
}

describe('a receipt whose typed cost is paid', () => {
  test('cancels and lets the payment go, or is refused', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const settings = (unlink: boolean) =>
      ok(
        call(
          w.admin,
          '/accounting/settings',
          send({ unlinkPaymentOnCancellationOfInvoice: unlink }, 'PUT'),
        ),
      );
    const id = await typedOwing(app, w, 300_000);
    await ok(payDebt(w, 'buyingCharge', id, 100_000));
    const knex = await knexOf(app);
    const references = () =>
      knex('payment_entry_references')
        .where({ reference_name: id })
        .select('id');
    await settings(false);
    try {
      const refused = await step(w.admin, 'purchaseReceipt', id, 'cancel');
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(reason(refused)).toContain('PURCHASING_LC_PAID');
      expect(await references()).toHaveLength(1);
    } finally {
      await settings(true);
    }
    await ok(step(w.admin, 'purchaseReceipt', id, 'cancel'));
    expect(await references()).toEqual([]);
    expect((await lastPayment(app, w.supplier)).status).toBe('approved');
  });
});

describe('both kinds of cost debt in the books', () => {
  test('show in the ledger and on the supplier page, reconcile and come apart', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const voucherDebt = await owing(app, w, 400_000);
    const typed = await typedOwing(app, w, 250_000);
    const debts = await costDebts(w);
    const account = String(debts[0].account);
    const payment = await advance(app, w, 500_000, account);

    const entries = await ok(
      call(
        w.admin,
        `/accounting/reconciliation/entries?partyType=supplier&party=${w.supplier}&receivablePayableAccount=${account}`,
      ),
    );
    const open = JSON.stringify(data(entries).invoices);
    expect(open).toContain(voucherDebt.id);
    expect(open).toContain(typed);

    const pairs = [
      ['landedCostVoucher', voucherDebt.id, 300_000],
      ['buyingCharge', typed, 200_000],
    ] as const;
    await ok(
      call(
        w.admin,
        '/accounting/reconciliation/reconcile',
        send({
          partyType: 'supplier',
          party: w.supplier,
          receivablePayableAccount: account,
          allocations: pairs.map(([invoiceType, invoiceNumber, amount]) => ({
            referenceType: 'paymentEntry',
            referenceName: payment,
            invoiceType,
            invoiceNumber,
            allocatedAmount: amount,
          })),
        }),
      ),
    );
    const left = async () =>
      Object.fromEntries(
        (await costDebts(w)).map((one) => [String(one.id), one.outstanding]),
      );
    expect(await left()).toMatchObject({
      [voucherDebt.id]: 100_000,
      [typed]: 50_000,
    });

    const page = await ok(
      call(w.admin, `/purchasing/suppliers/${w.supplier}/overview`),
    );
    const shown = (data(page).debts as { invoices: Row[] }).invoices;
    expect(
      Object.fromEntries(
        shown.map((one) => [String(one.voucherId), one.amount]),
      ),
    ).toMatchObject({ [voucherDebt.id]: 100_000, [typed]: 50_000 });
    expect(shown.find((one) => one.voucherId === voucherDebt.id)?.number).toBe(
      voucherDebt.number,
    );

    const apart = await call(
      w.admin,
      '/accounting/unreconcile',
      send({
        voucherType: 'paymentEntry',
        voucherNo: payment,
        allocations: pairs.map(([referenceDoctype, referenceName]) => ({
          referenceDoctype,
          referenceName,
        })),
      }),
    );
    expect(apart.body.error).toBeUndefined();
    expect(await left()).toMatchObject({
      [voucherDebt.id]: 400_000,
      [typed]: 250_000,
    });

    // A payment naming the voucher shows it in the ledger by its number.
    await ok(payDebt(w, 'landedCostVoucher', voucherDebt.id, 50_000));
    const knex = await knexOf(app);
    const paid = await knex('payment_entry_references')
      .where({ reference_name: voucherDebt.id })
      .first('document_id');
    const ledger = await ok(
      call(
        w.admin,
        `/accounting/reports/generalLedger?from=${today}&to=${today}&voucher=${String(paid.document_id)}`,
      ),
    );
    expect(JSON.stringify(ledger.body.data)).toContain(
      `"againstVoucherNumber":"${voucherDebt.number}"`,
    );
  });
});

describe('when a cost still owed is due', () => {
  test("by the paid supplier's payment terms, else on its posting date", async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const term = await create(w.admin, 'paymentTerm', {
      name: `30 ngày ${randomUUID().slice(0, 6)}`,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 30,
      invoicePortion: 100,
    });
    const terms = await create(
      w.admin,
      'paymentTermsTemplate',
      { name: `Trả sau ${randomUUID().slice(0, 6)}` },
      {
        lines: {
          terms: [
            {
              values: {
                paymentTerm: term,
                invoicePortion: 100,
                dueDateBasedOn: 'daysAfterInvoiceDate',
                creditDays: 30,
              },
            },
          ],
        },
      },
    );
    const later = await create(w.admin, 'supplier', {
      name: `Vận tải ${randomUUID().slice(0, 8)}`,
      paymentTerms: terms,
    });
    const group = await create(w.admin, 'supplierGroup', {
      name: `Nhóm vận tải ${randomUUID().slice(0, 6)}`,
      paymentTerms: terms,
    });
    const grouped = await create(w.admin, 'supplier', {
      name: `Bốc xếp ${randomUUID().slice(0, 8)}`,
      supplierGroup: group,
    });
    const due = new Date(Date.parse(today) + 30 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const goods = await received(app, w, 10, 100_000);
    const id = (
      await ok(
        voucher(
          w,
          [goods.receipt],
          [
            { amount: 100_000, supplier: later },
            { amount: 50_000, supplier: w.supplier },
            { amount: 60_000, supplier: grouped },
          ],
        ),
      )
    ).body.data!.id;
    await approve(w, 'landedCostVoucher', id);
    const receipt = await call(
      w.admin,
      '/documents/purchaseReceipt/records',
      send({
        values: { supplier: w.supplier, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: goods.item,
                qty: 1,
                rate: 1000,
                warehouse: w.warehouse,
              },
            },
          ],
          charges: [
            {
              values: {
                chargeType: 'transport',
                amount: 70_000,
                supplier: later,
              },
            },
          ],
        },
      }),
    );
    const typed = receipt.body.data!.id;
    await approve(w, 'purchaseReceipt', typed);

    const knex = await knexOf(app);
    const dueOf = async (voucherNo: string, party: string) => {
      const row = await knex('payment_ledger_entries')
        .where({ against_voucher_no: voucherNo, party, delinked: false })
        .first('due_date');
      const value: unknown = row.due_date;
      return value instanceof Date
        ? value.toLocaleDateString('en-CA')
        : String(value).slice(0, 10);
    };
    expect(await dueOf(id, later)).toBe(due);
    expect(await dueOf(id, w.supplier)).toBe(today);
    // Its own terms come first, then its group's: as an invoice of that supplier.
    expect(await dueOf(id, grouped)).toBe(due);
    expect(await dueOf(typed, later)).toBe(due);
  });
});

describe('what a restricted person may link', () => {
  test('a receipt or invoice outside their scope answers as one that is not there', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const theirs = await received(app, w, 5, 1000);
    const knex = await knexOf(app);
    const line = await knex('purchase_receipt_items')
      .where({ document_id: theirs.receipt })
      .first('id');

    const billed = await invoice(app, w, [
      { itemCode: theirs.item, qty: 1, rate: 1000 },
    ]);
    const [billedLine] = await invoiceLines(app, billed);

    const person = await strangerOf(testApp, w);
    const registry = app.container.resolve(documentRegistryToken);
    const authz = app.container.resolve(authorizationToken);
    const key = `own${randomUUID().slice(0, 8)}`;
    await authz.permissionSets.create({
      key,
      grants: (
        ['purchaseReceipt', 'purchaseInvoice', 'landedCostVoucher'] as const
      ).map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: ['view', 'create', 'update'].map((action) => ({
          action,
          policy: {
            type: 'composite',
            scopes: action === 'create' ? {} : { records: 'erp.personal' },
          },
        })),
      })) as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: person.userId },
    });

    const missing = randomUUID();
    const answers = async (receipt: string) => {
      const reply = await voucher(
        w,
        [receipt],
        [{ amount: 100, supplier: w.supplier }],
        {},
        person,
      );
      return {
        status: reply.status,
        error: JSON.stringify(reply.body.error)
          .replaceAll(receipt, 'X')
          .replace(/"requestId":"[^"]*"/u, ''),
      };
    };
    const hidden = await answers(theirs.receipt);
    expect(hidden.status).toBeGreaterThanOrEqual(400);
    expect(hidden.status).toBeLessThan(500);
    expect(hidden).toEqual(await answers(missing));

    const create_ = (type: string, values: Row, items: Row) =>
      call(
        person,
        `/documents/${type}/records`,
        send({
          values: { supplier: w.supplier, postingDate: today, ...values },
          lines: { items: [{ values: items }] },
        }),
      );
    const item = { itemCode: theirs.item, qty: 1, rate: 1000 };
    for (const reply of [
      await create_(
        'purchaseReceipt',
        { isReturn: true, returnAgainst: theirs.receipt },
        { ...item, qty: -1, returnAgainstItem: String(line.id) },
      ),
      await create_(
        'purchaseInvoice',
        {},
        {
          ...item,
          purchaseReceipt: theirs.receipt,
        },
      ),
      await create_(
        'purchaseInvoice',
        {},
        {
          ...item,
          purchaseReceiptItem: String(line.id),
        },
      ),
      await create_(
        'purchaseReceipt',
        {},
        {
          ...item,
          warehouse: w.warehouse,
          purchaseInvoiceItem: String(billedLine.id),
        },
      ),
      // A charge naming an invoice line, with no receipt to be refused first.
      await voucher(
        w,
        [],
        [
          {
            amount: 100,
            sourceKind: 'invoice',
            purchaseInvoiceItem: String(billedLine.id),
          },
        ],
        {},
        person,
      ),
    ]) {
      expect(reply.status).toBe(404);
      expect(JSON.stringify(reply.body.error)).toContain('SOURCE_NOT_FOUND');
    }
    expect(
      await knex('purchase_invoices')
        .where({ created_by_id: person.userId })
        .select('id'),
    ).toEqual([]);
  });
});

describe('the order a receipt or invoice is linked to', () => {
  test('is linked by whoever may read it; outside their scope it is not there', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const registry = app.container.resolve(documentRegistryToken);
    const authz = app.container.resolve(authorizationToken);
    const person = await strangerOf(testApp, w);
    const key = `order${randomUUID().slice(0, 8)}`;
    const grant = (type: string, actions: readonly string[]) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.personal' },
        },
      })),
    });
    await authz.permissionSets.create({
      key,
      grants: [
        grant('purchaseReceipt', ['view', 'create', 'update']),
        grant('purchaseInvoice', ['view', 'create', 'update']),
        grant('purchaseOrder', ['view', 'create']),
      ] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: person.userId },
    });

    // Theirs is the administrator's order; mine the person made, so it is within "Của tôi".
    const ordered = async (by = w.admin) => {
      const item = await newItem(w);
      const id = await makeOrder({ ...w, admin: by }, [
        { itemCode: item, qty: 4, rate: 1000 },
      ]);
      await approve(w, 'purchaseOrder', id);
      const [line] = await orderLines(app, id);
      return { item, id, line: String(line.id) };
    };
    const theirs = await ordered();
    const mine = await ordered(person);

    const make = (type: string, item: string, link: Row) =>
      call(
        person,
        `/documents/${type}/records`,
        send({
          values: { supplier: w.supplier, postingDate: today },
          lines: {
            items: [
              {
                values: {
                  itemCode: item,
                  qty: 1,
                  rate: 1000,
                  warehouse: w.warehouse,
                  ...link,
                },
              },
            ],
          },
        }),
      );
    for (const type of ['purchaseReceipt', 'purchaseInvoice']) {
      for (const link of [
        { purchaseOrder: theirs.id },
        { purchaseOrderItem: theirs.line },
      ]) {
        const refused = await make(type, theirs.item, link);
        expect(refused.status).toBe(404);
        expect(JSON.stringify(refused.body.error)).toContain(
          'SOURCE_NOT_FOUND',
        );
      }
    }
    const allowed = await make('purchaseReceipt', mine.item, {
      purchaseOrder: mine.id,
      purchaseOrderItem: mine.line,
    });
    expect(allowed.body.error).toBeUndefined();
    expect(allowed.status).toBe(201);
  });
});

describe('split by quantity', () => {
  test("counts in the items' own units, and stops only when they cannot be added", async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const box = await create(w.admin, 'uom', {
      name: `Thùng ${randomUUID().slice(0, 6)}`,
    });
    const item = (uom: string, extra: Row = {}) =>
      create(
        w.admin,
        'item',
        {
          name: `Hàng ${randomUUID().slice(0, 8)}`,
          uom,
          itemGroup: w.itemGroup,
          isStockItem: true,
        },
        extra,
      );
    const boxed = await item(box);
    const single = await item(w.uom, {
      lines: { uoms: [{ values: { uom: box, conversionFactor: 12 } }] },
    });
    const loose = await item(w.uom);
    const receive = async (lines: readonly Row[]) => {
      const made = await call(
        w.admin,
        '/documents/purchaseReceipt/records',
        send({
          values: { supplier: w.supplier, postingDate: today },
          lines: {
            items: lines.map((values) => ({
              values: { rate: 1000, warehouse: w.warehouse, ...values },
            })),
          },
        }),
      );
      expect(made.body.error).toBeUndefined();
      await approve(w, 'purchaseReceipt', made.body.data!.id);
      return made.body.data!.id;
    };
    const shared = async (receipt: string) =>
      voucher(w, [receipt], [{ amount: 400, supplier: w.supplier }], {
        distributeBy: 'qty',
      });
    const knex = await knexOf(app);
    // The loose unit first: the boxed item cannot count in it, so both count in boxes.
    const made = await shared(
      await receive([
        { itemCode: single, qty: 24 },
        { itemCode: boxed, qty: 2 },
      ]),
    );
    expect(made.body.error).toBeUndefined();
    const rows = await knex('landed_cost_items')
      .where({ document_id: made.body.data!.id })
      .orderBy('sort');
    expect(rows.map((row: Row) => Number(row.total))).toEqual([200, 200]);

    const stuckReceipt = await receive([
      { itemCode: loose, qty: 24 },
      { itemCode: boxed, qty: 2 },
    ]);
    const stuck = await shared(stuckReceipt);
    const id = stuck.body.data!.id;
    const refused = await step(w.admin, 'landedCostVoucher', id, 'submit');
    expect(reason(refused)).toContain('PURCHASING_LC_UNITS');
    // The preview tells, whatever way it splits now, that the split by quantity is not offered.
    const asked = await call(
      w.admin,
      '/purchasing/landedCosts/preview',
      send({
        postingDate: today,
        distributeBy: 'amount',
        receipts: [{ receiptType: 'purchaseReceipt', receiptId: stuckReceipt }],
        charges: [{ sourceKind: 'manual', supplier: w.supplier, amount: 400 }],
      }),
    );
    expect(asked.body.data?.qtyBlocked).toBeTruthy();
  });
});

describe('cash to one seller in one day', () => {
  test('costs count beside the invoices when paying in cash', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const goods = await received(app, w, 10, 1_000_000);
    const first = (
      await ok(
        voucher(
          w,
          [goods.receipt],
          [{ amount: 3_000_000, supplier: w.supplier, paymentSource: 'cash' }],
        ),
      )
    ).body.data!.id;
    await approve(w, 'landedCostVoucher', first);
    const debt = await owing(app, w, 2_500_000);
    const preview = async (amount: number) =>
      data(
        await ok(
          call(
            w.admin,
            '/purchasing/pay/preview',
            send({
              supplier: w.supplier,
              source: 'cash',
              date: today,
              amount,
              allocations: [{ type: 'landedCostVoucher', id: debt.id, amount }],
            }),
          ),
        ),
      ).cashWarning as { disallowed: number } | null;
    expect(await preview(1_000_000)).toBeNull();
    expect((await preview(2_000_000))?.disallowed).toBe(2_000_000);
    await ok(payDebt(w, 'landedCostVoucher', debt.id, 1_000_000));
    // 3 000 000 paid at once and 1 000 000 paid since: another 1 000 000 reaches the limit.
    expect((await preview(1_000_000))?.disallowed).toBe(1_000_000);
  });

  test('a cost paid in cash counts against an invoice of the same seller and day', async ({
    app,
    testApp,
  }) => {
    // The invoice alone is below the limit; with what was paid at once beside it, it is not.
    const lost = async (costFirst: boolean) => {
      const w = await world(app, testApp);
      const goods = await received(app, w, 10, 1_000_000);
      if (costFirst) {
        const id = (
          await ok(
            voucher(
              w,
              [goods.receipt],
              [
                {
                  amount: 3_000_000,
                  supplier: w.supplier,
                  paymentSource: 'cash',
                },
              ],
            ),
          )
        ).body.data!.id;
        await approve(w, 'landedCostVoucher', id);
      }
      const bill = await invoice(app, w, [
        { itemCode: goods.item, qty: 1, rate: 2_000_000 },
      ]);
      const reply = await ok(
        call(
          w.admin,
          '/purchasing/pay/preview',
          send({
            supplier: w.supplier,
            source: 'cash',
            date: today,
            amount: 2_200_000,
            allocations: [
              { type: 'purchaseInvoice', id: bill, amount: 2_200_000 },
            ],
          }),
        ),
      );
      return data(reply).cashWarning as { lostVat: number } | null;
    };
    expect(await lost(false)).toBeNull();
    expect((await lost(true))?.lostVat).toBe(200_000);
  });
});

const run = promisify(execFile);

async function pdfText(bytes: Buffer): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'erp2-slip-'));
  try {
    const file = path.join(directory, 'slip.pdf');
    await writeFile(file, bytes);
    return (await run('pdftotext', ['-layout', file, '-'])).stdout;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('the payment slip of a cost paid at once', () => {
  test('keeps its number from typed payments, prints as 02 - TT, and needs the right to view', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const goods = await received(app, w, 10, 100_000);
    const id = (
      await ok(
        voucher(
          w,
          [goods.receipt],
          [
            {
              amount: 1_234_000,
              paymentSource: 'cash',
              payeeName: 'Đội bốc xếp Tân Cảng',
            },
          ],
        ),
      )
    ).body.data!.id;
    await approve(w, 'landedCostVoucher', id);
    const knex = await knexOf(app);
    const charge = await knex('landed_cost_charges')
      .where({ document_id: id })
      .first('id', 'payment_number');
    const number = String(charge.payment_number);
    expect(number).toMatch(/^PC-/u);

    // Typed by hand: the slip's number is taken.
    await ok(
      call(
        w.admin,
        '/numbering/types/paymentEntry/settings',
        send({ manualNumber: true }, 'PUT'),
      ),
    );
    const cash = await knex('accounts')
      .where({ account_type: 'cash', is_group: false })
      .orderBy('account_number')
      .first('id');
    const typed = (typedNumber: string) =>
      call(
        w.admin,
        '/documents/paymentEntry/records',
        send({
          number: typedNumber,
          values: {
            paymentType: 'pay',
            postingDate: today,
            paidAmount: 1000,
            partyType: 'supplier',
            party: w.supplier,
            paidFrom: String(cash.id),
          },
        }),
      );
    const refused = await typed(number);
    expect(JSON.stringify(refused.body.error)).toContain('NUMBER_TAKEN');
    // The other way round: the next slip passes over a number someone typed.
    const next = number.replace(/\d+$/u, (digits) =>
      String(Number(digits) + 1).padStart(digits.length, '0'),
    );
    await ok(typed(next));
    const other = (
      await ok(
        voucher(
          w,
          [goods.receipt],
          [{ amount: 1000, paymentSource: 'cash', payeeName: 'Anh Ba' }],
        ),
      )
    ).body.data!.id;
    await approve(w, 'landedCostVoucher', other);
    const second = await knex('landed_cost_charges')
      .where({ document_id: other })
      .first('payment_number');
    expect(String(second.payment_number)).not.toBe(next);
    expect(String(second.payment_number)).not.toBe(number);

    const url = `/purchasing/landedCosts/${id}/charges/${String(charge.id)}/slip`;
    const printed = await w.admin.fetch(url);
    expect(printed.status).toBe(200);
    expect(printed.headers.get('content-type')).toBe('application/pdf');
    const words = await pdfText(Buffer.from(await printed.arrayBuffer()));
    for (const part of [
      number,
      'Đội bốc xếp Tân Cảng',
      '1.234.000',
      'Một triệu hai trăm ba mươi bốn nghìn đồng',
    ])
      expect(words.replace(/\s+/gu, ' ')).toContain(part);

    const stranger = await strangerOf(testApp, w);
    expect([403, 404]).toContain((await call(stranger, url)).status);
  });
});
