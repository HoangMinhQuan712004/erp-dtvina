import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { PROJECT_CEILING } from '../../server/features/project.js';
import { payableEntries } from '../../server/purchasing/payables.js';
import { usableParts } from '../../server/stock/usable.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  TODAY,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';

/**
 * The company of DT Vina as its server runs (`.agents/rules/project.md`): declared by the first setup, with everything of
 * `PROJECT_CEILING` closed. The tests of the goods slips start from it and read their figures with `figuresOf`.
 */
export const DTV_CONFIG = {
  app: { publicOrigin: 'http://localhost' },
  auth: { secret: 'test-auth-secret-at-least-32-characters' },
  features: { disabled: [...PROJECT_CEILING], accountingRegime: 'TT133' },
};

export const RECEIPT = 'dtvGoodsReceipt';
type TestApp = Parameters<typeof signIn>[0];

export interface DtvWorld {
  readonly admin: Session;
  readonly uom: string;
  readonly itemGroup: string;
  readonly warehouse: string;
  /** VAT 10 % on the whole order. */
  readonly vat10: string;
}

export const named = (word: string): string =>
  `${word} ${randomUUID().slice(0, 8)}`;

export async function dtvWorld(
  app: Application,
  testApp: TestApp,
): Promise<DtvWorld> {
  // The job of PostgreSQL proves nothing for a test that made itself a SQLite of its own.
  expect(connectionOf(app).dialect).toBe(
    process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
  );
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const setup = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'DT Vina thử',
      taxId: '0318245967',
      address: 'Bắc Ninh',
      fiscalYearStart: `${TODAY.slice(0, 4)}-01-01`,
      industries: ['manufacturing'],
      primaryIndustry: null,
      employeesBand: 'over10',
      revenueBand: null,
      capitalOver3: null,
      selfBooked: false,
      incomeTaxBasis: null,
      regime: null,
      valuationMethod: 'Moving Average',
      valuationPeriodKind: null,
      vatMethod: 'deduction',
      enable: ['purchasing', 'purchaseOrdering', 'sales', 'stock'],
    }),
  );
  expect([setup.status, setup.body.error]).toEqual([200, undefined]);
  const uom = await create(admin, 'uom', { name: named('Cái') });
  const itemGroup = await create(admin, 'itemGroup', { name: named('Nhóm') });
  const warehouse = await create(admin, 'warehouse', { name: named('Kho') });
  const vat10 = await create(
    admin,
    'purchaseTaxesAndChargesTemplate',
    { name: named('VAT 10') },
    {
      lines: {
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              rate: 10,
              category: 'total',
              addDeductTax: 'add',
            },
          },
        ],
      },
    },
  );
  return { admin, uom, itemGroup, warehouse, vat10 };
}

export const newItem = (w: DtvWorld, extra: Row = {}): Promise<string> =>
  create(
    w.admin,
    'item',
    { name: named('Thép'), uom: w.uom, itemGroup: w.itemGroup },
    extra,
  );

export const newSupplier = (w: DtvWorld): Promise<string> =>
  create(w.admin, 'supplier', { name: named('Thép Bắc') });

/** The answer of a call that must have worked. */
export function ok(reply: Reply, status: number): string {
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status,
    error: undefined,
  });
  return reply.body.data?.id ?? '';
}

export interface Order {
  readonly id: string;
  readonly lines: readonly string[];
}

/** An approved purchase order, VAT 10 % on all of it unless `values` say otherwise. */
export async function ordered(
  app: Application,
  w: DtvWorld,
  supplier: string,
  rows: readonly Row[],
  values: Row = {},
): Promise<Order> {
  const id = ok(
    await call(
      w.admin,
      '/documents/purchaseOrder/records',
      send({
        values: {
          supplier,
          transactionDate: TODAY,
          scheduleDate: TODAY,
          setWarehouse: w.warehouse,
          taxesAndCharges: w.vat10,
          ...values,
        },
        lines: { items: rows.map((values) => ({ values })) },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'purchaseOrder', id, 'submit'), 200);
  const knex = await connectionOf(app).client<Knex>();
  const lines = (await knex('purchase_order_items')
    .where({ document_id: id })
    .orderBy('sort')
    .select('id')) as { id: string }[];
  return { id, lines: lines.map((line) => line.id) };
}

export interface SlipLine extends Row {
  /** Index of the order line this one takes from. */
  readonly from?: number;
}

/** Writes a draft slip: of an order when `order` is given, else of goods that come with none. */
export function draft(
  session: Session,
  w: DtvWorld,
  rows: readonly SlipLine[],
  order?: Order,
  values: Row = {},
): Promise<Reply> {
  return call(
    session,
    `/documents/${RECEIPT}/records`,
    send({
      values: { postingDate: TODAY, warehouseId: w.warehouse, ...values },
      ...(order ? { sources: [{ type: 'purchaseOrder', id: order.id }] } : {}),
      lines: {
        items: rows.map(({ from = 0, ...row }) => ({
          values: row,
          ...(order
            ? {
                source: {
                  type: 'purchaseOrder',
                  id: order.id,
                  lineId: order.lines[from],
                },
              }
            : {}),
        })),
      },
    }),
  );
}

/** Writes a slip and confirms it: what the button "Nhập kho" does. */
export async function received(
  w: DtvWorld,
  rows: readonly SlipLine[],
  order?: Order,
  values: Row = {},
): Promise<string> {
  const id = ok(await draft(w.admin, w, rows, order, values), 201);
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  return id;
}

export interface Figures {
  stock: number;
  averageRate: number;
  incoming: number;
  promised: number;
  received?: number;
  orderStatus?: string;
  payable?: number;
  prepaid?: number;
}

/** What the screens of the core say, read by the core's own readers wherever it has one. */
export async function figuresOf(
  app: Application,
  w: DtvWorld,
  x: {
    readonly item: string;
    readonly warehouse?: string;
    readonly purchaseOrder?: string;
    readonly supplier?: string;
  },
): Promise<Figures> {
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const warehouse = x.warehouse ?? w.warehouse;
  const bin = (await knex('stock_bins')
    .where({ item_code: x.item, warehouse })
    .first()) as Row | undefined;
  const parts = (await usableParts(connection, [x.item])).filter(
    (part) => part.warehouse === warehouse,
  );
  const sum = (kinds: readonly string[]) =>
    parts
      .filter((part) => kinds.includes(part.kind))
      .reduce((total, part) => total + part.qty, 0);
  const figures: Figures = {
    stock: Number(bin?.actual_qty ?? 0),
    averageRate: Number(bin?.valuation_rate ?? 0),
    incoming: sum(['purchase', 'billed']),
    promised: sum(['promised']),
  };
  if (x.purchaseOrder) {
    const lines = (await knex('purchase_order_items').where({
      document_id: x.purchaseOrder,
      item_code: x.item,
    })) as Row[];
    figures.received = lines.reduce(
      (total, line) => total + Number(line.received_qty ?? 0),
      0,
    );
    const head = (await knex('purchase_orders')
      .where({ id: x.purchaseOrder })
      .first()) as Row;
    figures.orderStatus = String(head.status);
  }
  if (x.supplier) {
    const entries = await payableEntries(connection, {
      today: TODAY,
      companyCurrency: 'VND',
      supplier: x.supplier,
      visible: {
        purchaseInvoice: true,
        purchaseReceipt: true,
        landedCostVoucher: true,
      },
    });
    const of = (kind: string) =>
      entries
        .filter((entry) => entry.kind === kind)
        .reduce((total, entry) => total + entry.base, 0);
    figures.payable = of('debt') + of('unbilled');
    figures.prepaid = of('prepaid');
  }
  return figures;
}

/** Every row a slip could leave behind, counted: equal before and after means nothing was written. */
export async function traces(
  app: Application,
): Promise<Record<string, number>> {
  const knex = await connectionOf(app).client<Knex>();
  const out: Record<string, number> = {};
  for (const table of [
    'purchase_invoices',
    'purchase_invoice_items',
    'stock_entries',
    'stock_ledger_entries',
    'gl_entries',
    'payment_ledger_entries',
  ]) {
    const row = (await knex(table).count({ n: '*' }).first()) as { n: unknown };
    out[table] = Number(row.n);
  }
  return out;
}

export const slipRow = async (app: Application, id: string): Promise<Row> => {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('dtv_goods_receipts').where({ id }).first()) as Row;
};

/** A signed-in person with the rights given, each over every record. */
export async function personWith(
  app: Application,
  testApp: TestApp,
  w: DtvWorld,
  rights: Readonly<Record<string, readonly string[]>>,
): Promise<Session & { readonly userId: string }> {
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const password = 'Member-test-123!';
  const userId = ok(
    await call(
      w.admin,
      '/users',
      send({
        name: username,
        username,
        email: `${username}@example.test`,
        password,
      }),
    ),
    201,
  );
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: `s${username}`,
    grants: Object.entries(rights).map(([type, actions]) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: actions.map((action) => ({
        action,
        // Creating reads no record, so its grant has no scope of records.
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: `s${username}`,
    subject: { type: 'user', id: userId },
  });
  return Object.assign(await signIn(testApp, { username, password }), {
    userId,
  });
}
