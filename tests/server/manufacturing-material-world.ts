import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { DocumentChain } from '../../server/documents/chain.js';
import {
  documentRegistryToken,
  docKey,
} from '../../server/documents/registry.js';
import { processEngineToken } from '../../server/process/engine.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import {
  afterConsumptionStep,
  consumptionVoucher,
} from '../../server/manufacturing/consumption.js';
import {
  afterEntryStep,
  entryVoucher,
} from '../../server/manufacturing/finished-goods.js';
import {
  afterTransferStep,
  transferVoucher,
} from '../../server/manufacturing/material-issue.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  newItem,
  today,
  type World,
} from './purchasing-cases.js';

export { today, type World };

/** The world of a chart, made once per test file (the chart is loaded once into the application). */
export function worldFor(chart: 'vn_tt99_2025' | 'vn_tt133_2016') {
  let built: Promise<World> | undefined;
  return (
    app: Parameters<typeof buildWorld>[0],
    testApp: Parameters<typeof buildWorld>[1],
  ) => (built ??= buildWorld(app, testApp, chart));
}

export const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);
export const ID = () => randomUUID().replaceAll('-', '');

/** The phân hệ Sản xuất starts off: every feature switched on for the test. */
export async function switchOn(w: World) {
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled: [] }, 'PUT'),
  );
  expect(saved.status).toBe(200);
}

export const settings = async (w: World, body: Row) => {
  const saved = await call(
    w.admin,
    '/settings/manufacturing',
    send(body, 'PUT'),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

export interface Shop {
  readonly world: World;
  readonly wip: string;
  readonly fg: string;
  readonly source: string;
  readonly item: string;
  readonly materials: readonly string[];
  readonly order: string;
}

/** A work order for 20 of a finished good: 4 of the first material and 6 of the second (the bill is for 10: 2 and 3), 100 of each in stock. */
export async function shop(
  app: Application,
  w: World,
  options: {
    readonly extra?: number;
    readonly consumption?: boolean;
    /** The stock account of each warehouse (ids of the chart), for a test of the books. */
    readonly accounts?: { source: string; wip: string; fg: string };
  } = {},
): Promise<Shop> {
  await switchOn(w);
  const accounts = options.accounts;
  const wip = await create(w.admin, 'warehouse', {
    name: `Xuong ${tag()}`,
    ...(accounts && { account: accounts.wip }),
  });
  const fg = await create(w.admin, 'warehouse', {
    name: `TP ${tag()}`,
    ...(accounts && { account: accounts.fg }),
  });
  const source = await create(w.admin, 'warehouse', {
    name: `NVL ${tag()}`,
    ...(accounts && { account: accounts.source }),
  });
  await settings(w, {
    enableOperationsAndJobCards: false,
    defaultWipWarehouseId: wip,
    defaultFgWarehouseId: fg,
    transferExtraMaterialsPercentage: options.extra ?? 0,
    overproductionPercentageForWorkOrder: 0,
    materialConsumption: options.consumption ?? false,
    backflushRawMaterialsBasedOn: 'bom',
  });
  const item = await newItem(w);
  const materials = [
    await create(w.admin, 'item', {
      name: `Vat tu ${tag()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationRate: 1000,
    }),
    await create(w.admin, 'item', {
      name: `Vat tu ${tag()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationRate: 1000,
    }),
  ];
  const bom = await call(
    w.admin,
    '/documents/bom/records',
    send({
      values: { itemId: item, quantity: 10, uomId: w.uom },
      lines: {
        items: materials.map((itemId, index) => ({
          values: { itemId, qty: 2 + index, uomId: w.uom },
        })),
      },
    }),
  );
  expect(bom.status).toBe(201);
  await approve(w, 'bom', bom.body.data!.id);
  const made = await call(
    w.admin,
    '/documents/workOrder/records',
    send({
      values: {
        itemId: item,
        bomId: bom.body.data!.id,
        qty: 20,
        sourceWarehouseId: source,
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const order = made.body.data!.id;
  await approve(w, 'workOrder', order);
  // 100 of each material in the source warehouse, at 1,000.
  const stock = app.container.resolve(stockLedgerServiceToken);
  for (const material of materials)
    await connectionOf(app).transaction((tx) =>
      stock.post(tx, {
        voucherType: 'stockTest',
        voucherId: ID(),
        postingDate: today,
        postingTime: '00:00:01',
        entries: [
          {
            itemCode: material,
            warehouse: source,
            actualQty: 100,
            incomingRate: 1000,
          },
        ],
      }),
    );
  return { world: w, wip, fg, source, item, materials, order };
}

export const orderRows = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('workOrderItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
export const orderOf = async (app: Application, id: string) =>
  (await connectionOf(app)
    .query.selectFrom('workOrders')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>())!;

export const binQty = async (
  app: Application,
  item: string,
  warehouse: string,
) => {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_bins')
    .where({ item_code: item, warehouse })
    .first('actual_qty');
  return Number(row?.actual_qty ?? 0);
};

export const insert = async (
  tx: DatabaseConnection,
  table: string,
  values: Row,
): Promise<string> => {
  const id = ID();
  await tx.query
    .insertInto(table)
    .values({ id, ...values })
    .execute();
  return id;
};

export const TYPE_OF = {
  transfer: 'manufactureTransfer',
  consumption: 'manufactureConsumption',
  entry: 'manufactureEntry',
} as const;

/** A paper as a save leaves it (a draft) with its rows; `approvePaper` puts it in force. */
export async function paper(
  app: Application,
  kind: 'transfer' | 'consumption' | 'entry',
  head: Row,
  rows: readonly Row[],
): Promise<string> {
  const tables = {
    transfer: ['manufactureTransfers', 'manufactureTransferItems'],
    consumption: ['manufactureConsumptions', 'manufactureConsumptionItems'],
    entry: ['manufactureEntries', 'manufactureEntryItems'],
  } as const;
  const [headTable, rowTable] = tables[kind];
  const type = TYPE_OF[kind];
  const chain = new DocumentChain(app.container.resolve(documentRegistryToken));
  return connectionOf(app).transaction(async (tx) => {
    const id = await insert(tx, headTable, {
      status: 'draft',
      postingDate: today,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...head,
    });
    let sort = 0;
    for (const row of rows) {
      sort += 1;
      await insert(tx, rowTable, {
        documentId: id,
        sort,
        conversionFactor: 1,
        stockQty: row.qty,
        ...row,
      });
    }
    // What the document service does when a paper is saved from the order: the chain below the order, which the engine reads.
    await chain.register(tx, {
      type,
      recordId: id,
      number: null,
      status: 'draft',
      unitId: null,
      ownerId: null,
      createdById: null,
    });
    if (head.workOrderId)
      await chain.link(tx, docKey(type, id), [
        { key: docKey('workOrder', String(head.workOrderId)) },
      ]);
    return id;
  });
}

/** What the approval does: the voucher, the ledger, the step after it. */
export async function approvePaper(
  app: Application,
  kind: 'transfer' | 'consumption' | 'entry',
  id: string,
) {
  const stock = app.container.resolve(stockLedgerServiceToken);
  const loaders = {
    transfer: [transferVoucher, afterTransferStep],
    consumption: [consumptionVoucher, afterConsumptionStep],
    entry: [entryVoucher, afterEntryStep],
  } as const;
  const [load, after] = loaders[kind];
  const table = {
    transfer: 'manufactureTransfers',
    consumption: 'manufactureConsumptions',
    entry: 'manufactureEntries',
  }[kind];
  await connectionOf(app).transaction(async (tx) => {
    // The approval's own step: the paper is in force before the ledger takes it (the others count it as made).
    await tx.query
      .updateTable(table)
      .set({ status: 'approved' })
      .where('id', '=', id)
      .execute();
    const voucher = await load(tx, id);
    await stock.post(tx, voucher);
    await after(tx, { id, cancelling: false });
    // The chain and the engine, as the step that approves the paper leaves them: the order counts what is below it and moves itself.
    const type = TYPE_OF[kind];
    await new DocumentChain(app.container.resolve(documentRegistryToken)).touch(
      tx,
      docKey(type, id),
      { status: 'approved' },
    );
    const head = await tx.query
      .selectFrom(table)
      .select(['workOrderId'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (head?.workOrderId)
      await app.container
        .resolve(processEngineToken)
        .settle(tx, [docKey('workOrder', String(head.workOrderId))], {
          type,
          id,
          number: null,
        });
  });
}

/** The step that cancels an approved paper: the ledger gives its rows back, the paper leaves the chain's count, the engine moves the order. */
export async function cancelPaper(
  app: Application,
  kind: 'transfer' | 'consumption' | 'entry',
  id: string,
) {
  const stock = app.container.resolve(stockLedgerServiceToken);
  const afters = {
    transfer: afterTransferStep,
    consumption: afterConsumptionStep,
    entry: afterEntryStep,
  } as const;
  const type = TYPE_OF[kind];
  const table = {
    transfer: 'manufactureTransfers',
    consumption: 'manufactureConsumptions',
    entry: 'manufactureEntries',
  }[kind];
  await connectionOf(app).transaction(async (tx) => {
    await tx.query
      .updateTable(table)
      .set({ status: 'cancelled' })
      .where('id', '=', id)
      .execute();
    await new DocumentChain(app.container.resolve(documentRegistryToken)).touch(
      tx,
      docKey(type, id),
      { status: 'cancelled' },
    );
    await stock.cancel(tx, { voucherType: type, voucherId: id });
    await afters[kind](tx, { id, cancelling: true });
    const head = await tx.query
      .selectFrom(table)
      .select(['workOrderId'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    await app.container
      .resolve(processEngineToken)
      .settle(tx, [docKey('workOrder', String(head!.workOrderId))], {
        type,
        id,
        number: null,
      });
  });
}

export const reasonOf = async (
  run: () => Promise<unknown>,
): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return String((error as { reason?: unknown }).reason ?? error);
  }
  return 'NO_ERROR';
};

export const transferRows = (s: Shop, qty: readonly number[]): Row[] =>
  s.materials.map((itemId, index) => ({
    itemId,
    qty: qty[index],
    stockQty: qty[index],
    sourceWarehouseId: s.source,
    targetWarehouseId: s.wip,
  }));
