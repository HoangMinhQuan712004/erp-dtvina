import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import type { DocumentCaller } from '../../server/documents/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { asSystemWrite } from '../../server/documents/system-write.js';
import { DocumentError } from '../../server/documents/values.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import type { Level, LevelSubsystem } from '../../server/permissions/levels.js';
import {
  HIDDEN_TABLES,
  type HiddenType,
} from '../../server/project/dtvina/goods/hidden.js';
import { payableEntries } from '../../server/purchasing/payables.js';
import { receivableEntries } from '../../server/sales/receivables.js';
import { usableParts } from '../../server/stock/usable.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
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
export const ISSUE = 'dtvGoodsIssue';
/** What each slip takes its lines from. */
const SOURCE = { [RECEIPT]: 'purchaseOrder', [ISSUE]: 'salesOrder' } as const;
type SlipType = keyof typeof SOURCE;
type TestApp = Parameters<typeof signIn>[0];

export interface DtvWorld {
  readonly admin: Session;
  readonly uom: string;
  readonly itemGroup: string;
  readonly warehouse: string;
  /** VAT 10 % on the whole order. */
  readonly vat10: string;
}

/**
 * Cancels a hidden voucher by itself, as the core could on its own. A person cannot name an invoice that way: its type is
 * closed.
 */
export async function cancelBehind(
  app: Application,
  type: HiddenType,
  id: string,
): Promise<Reply> {
  const { ownerId } = await connectionOf(app)
    .query.selectFrom(HIDDEN_TABLES[type])
    .select(['ownerId'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow<{ ownerId: string }>();
  const server = {
    userId: ownerId,
    authz: { authorize: () => Promise.resolve({ effect: 'permit' }) },
  } as unknown as DocumentCaller;
  try {
    await asSystemWrite([type], () =>
      app.container
        .resolve(documentServiceToken)
        .cancel(server, type, id, 'thử hủy thẳng'),
    );
    return { status: 200, body: {} };
  } catch (error) {
    if (!(error instanceof DocumentError)) throw error;
    const { reason, message, metadata } = error;
    return {
      status: 400,
      body: { error: { reason, message, ...(metadata ? { metadata } : {}) } },
    };
  }
}

export const named = (word: string): string =>
  `${word} ${randomUUID().slice(0, 8)}`;

export async function dtvWorld(
  app: Application,
  testApp: TestApp,
  /** Parts ticked in the setup besides buying, selling and stock. */
  parts: readonly string[] = [],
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
      enable: ['purchasing', 'purchaseOrdering', 'sales', 'stock', ...parts],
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

export const newCustomer = (
  w: DtvWorld,
  values: Row = {},
  extra: Row = {},
): Promise<string> =>
  create(w.admin, 'customer', { name: named('Cơ khí'), ...values }, extra);

/** What a person picks on a line of the short order form: the VAT the setup made. */
export async function lineVat(app: Application, rate: number): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const row = (await knex('item_tax_templates')
    .where({ name: `Thuế GTGT ${rate}%` })
    .first()) as Row | undefined;
  expect(row).toBeDefined();
  return String(row?.id);
}

/**
 * A VAT template of the selling side, on the whole order. Copied from the one the setup made, in the database: with Kế toán
 * off the core cannot make one (its rules for the sales template are not told that nobody chooses an account).
 */
export async function salesVat(
  app: Application,
  rate: number,
  includedInPrintRate = false,
): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const [head, line] = [
    'sales_taxes_and_charges_templates',
    'sales_taxes_and_charges',
  ];
  const made = (await knex(head)
    .where({ name: 'Thuế GTGT 10%' })
    .first()) as Row;
  const row = (await knex(line).where({ document_id: made.id }).first()) as Row;
  const id = randomUUID();
  await knex(head).insert({
    ...made,
    id,
    code: named('T'),
    name: named(`VAT bán ${rate}`),
    is_default: false,
  });
  await knex(line).insert({
    ...row,
    id: randomUUID(),
    document_id: id,
    rate,
    included_in_print_rate: includedInPrintRate,
  });
  return id;
}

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

async function approvedOrder(
  app: Application,
  w: DtvWorld,
  type: 'purchaseOrder' | 'salesOrder',
  rows: readonly Row[],
  values: Row,
): Promise<Order> {
  const id = ok(
    await call(
      w.admin,
      `/documents/${type}/records`,
      send({
        values: {
          transactionDate: TODAY,
          setWarehouse: w.warehouse,
          ...values,
        },
        lines: { items: rows.map((values) => ({ values })) },
      }),
    ),
    201,
  );
  ok(await step(w.admin, type, id, 'submit'), 200);
  const knex = await connectionOf(app).client<Knex>();
  const lines = (await knex(
    type === 'purchaseOrder' ? 'purchase_order_items' : 'sales_order_items',
  )
    .where({ document_id: id })
    .orderBy('sort')
    .select('id')) as { id: string }[];
  return { id, lines: lines.map((line) => line.id) };
}

/** An approved purchase order, VAT 10 % on all of it unless `values` say otherwise. */
export const ordered = (
  app: Application,
  w: DtvWorld,
  supplier: string,
  rows: readonly Row[],
  values: Row = {},
): Promise<Order> =>
  approvedOrder(app, w, 'purchaseOrder', rows, {
    supplier,
    scheduleDate: TODAY,
    taxesAndCharges: w.vat10,
    ...values,
  });

/** An approved sales order, with no VAT unless `values` name a template (`salesVat`). */
export const sold = (
  app: Application,
  w: DtvWorld,
  customer: string,
  rows: readonly Row[],
  values: Row = {},
): Promise<Order> =>
  approvedOrder(app, w, 'salesOrder', rows, {
    customer,
    deliveryDate: TODAY,
    ...values,
  });

export interface SlipLine extends Row {
  /** Index of the order line this one takes from. */
  readonly from?: number;
}

function draftOf(
  type: SlipType,
  session: Session,
  w: DtvWorld,
  rows: readonly SlipLine[],
  order?: Order,
  values: Row = {},
): Promise<Reply> {
  return call(
    session,
    `/documents/${type}/records`,
    send({
      values: { postingDate: TODAY, warehouseId: w.warehouse, ...values },
      ...(order ? { sources: [{ type: SOURCE[type], id: order.id }] } : {}),
      lines: {
        items: rows.map(({ from = 0, ...row }) => ({
          values: row,
          ...(order
            ? {
                source: {
                  type: SOURCE[type],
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

type DraftArgs =
  Parameters<typeof draftOf> extends [SlipType, ...infer Rest] ? Rest : never;

/** Writes a draft slip of goods in: of an order when one is given, else of goods that come with none. */
export const draft = (...args: DraftArgs): Promise<Reply> =>
  draftOf(RECEIPT, ...args);

/** The same for goods out. */
export const issueDraft = (...args: DraftArgs): Promise<Reply> =>
  draftOf(ISSUE, ...args);

const confirmed =
  (type: SlipType) =>
  async (
    w: DtvWorld,
    rows: readonly SlipLine[],
    order?: Order,
    values: Row = {},
  ): Promise<string> => {
    const id = ok(await draftOf(type, w.admin, w, rows, order, values), 201);
    ok(await step(w.admin, type, id, 'submit'), 200);
    return id;
  };

/** Writes a slip and confirms it: what the button "Nhập kho" does. */
export const received = confirmed(RECEIPT);

/** What the button "Xuất kho" does. */
export const issued = confirmed(ISSUE);

export interface Figures {
  stock: number;
  averageRate: number;
  incoming: number;
  promised: number;
  received?: number;
  orderStatus?: string;
  delivered?: number;
  payable?: number;
  receivable?: number;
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
    readonly salesOrder?: string;
    readonly customer?: string;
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
  if (x.salesOrder) {
    const lines = (await knex('sales_order_items').where({
      document_id: x.salesOrder,
      item_code: x.item,
    })) as Row[];
    figures.delivered = lines.reduce(
      (total, line) => total + Number(line.delivered_qty ?? 0),
      0,
    );
    const head = (await knex('sales_orders')
      .where({ id: x.salesOrder })
      .first()) as Row;
    figures.orderStatus = String(head.status);
  }
  if (x.customer) {
    const entries = await receivableEntries(connection, {
      today: TODAY,
      companyCurrency: 'VND',
      customer: x.customer,
      visible: true,
    });
    const of = (kind: string) =>
      entries
        .filter((entry) => entry.kind === kind)
        .reduce((total, entry) => total + entry.outstandingBase, 0);
    figures.receivable = of('debt');
    figures.prepaid = -of('advance') || 0;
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
    'sales_invoices',
    'sales_invoice_items',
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

export const slipRow = async (
  app: Application,
  id: string,
  type: SlipType = RECEIPT,
): Promise<Row> => {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex(
    type === RECEIPT ? 'dtv_goods_receipts' : 'dtv_goods_issues',
  )
    .where({ id })
    .first()) as Row;
};

/**
 * A signed-in person with the rights given, each over every record, or over their own with `<type>@personal`; `settings:<id>`
 * names an item of the settings.
 */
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
    grants: Object.entries(rights).map(([type, actions]) =>
      type.startsWith('settings:')
        ? {
            resource: { type: 'settings', id: type.slice('settings:'.length) },
            actions: actions.map((action) => ({ action })),
          }
        : {
            resource: { type: 'composite', id: `doc.${type.split('@')[0]}` },
            actions: actions.map((action) => ({
              action,
              // Creating reads no record, so its grant has no scope of records.
              policy: {
                type: 'composite',
                scopes:
                  action === 'create'
                    ? {}
                    : { records: `erp.${type.split('@')[1] ?? 'all'}` },
              },
            })),
          },
    ),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: `s${username}`,
    subject: { type: 'user', id: userId },
  });
  return Object.assign(await signIn(testApp, { username, password }), {
    userId,
  });
}

/** Somebody whose only role has this level of one subsystem, given as the role page gives it. */
export async function personAtLevel(
  app: Application,
  testApp: TestApp,
  w: DtvWorld,
  subsystem: LevelSubsystem,
  level: Level,
): Promise<Session> {
  const key = `vai_${randomUUID().slice(0, 8)}`;
  const made = await call(
    w.admin,
    '/erp/permissions/roles',
    send({ key, title: key }),
  );
  ok(made, 201);
  const subsystems = { [subsystem]: { level, scope: 'erp.all' } };
  const saved = await call(
    w.admin,
    `/erp/permissions/roles/${key}/levels`,
    send(
      {
        expectedRevision: made.body.data?.revision,
        subsystems,
        prices: { sell: false, buy: false },
      },
      'PUT',
    ),
  );
  ok(saved, 200);
  expect(saved.body.data).toMatchObject({ levels: { subsystems } });
  const person = await personWith(app, testApp, w, {});
  await app.container.resolve(authorizationToken).permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

/** An approved default BOM: for 100 pieces, so much of each material. */
export async function bomOf(
  w: DtvWorld,
  item: string,
  materials: Readonly<Record<string, number>>,
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 100,
          isActive: true,
          isDefault: true,
        },
        lines: {
          items: Object.entries(materials).map(([itemId, qty]) => ({
            values: { itemId, qty, sourceWarehouseId: w.warehouse },
          })),
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', id, 'submit'), 200);
  return id;
}

/** An issue of so much of one material to the workshop of a work order, confirmed; the first refusal, when there is one. */
export async function issueMaterial(
  app: Application,
  w: DtvWorld,
  order: string,
  itemId: string,
  qty: number,
): Promise<Reply> {
  const { wipWarehouseId } = await rowOf(app, 'workOrders', order);
  const made = await call(
    w.admin,
    '/documents/manufactureTransfer/records',
    send({
      sources: [{ type: 'workOrder', id: order }],
      values: { workOrderId: order },
      lines: {
        items: [
          {
            values: {
              itemId,
              qty,
              sourceWarehouseId: w.warehouse,
              targetWarehouseId: wipWarehouseId,
            },
          },
        ],
      },
    }),
  );
  return step(w.admin, 'manufactureTransfer', ok(made, 201), 'submit');
}
