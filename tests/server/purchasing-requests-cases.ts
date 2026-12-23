import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { documentServiceToken } from '../../server/documents/service.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { runReorder } from '../../server/purchasing/reorder.js';
import { call, create, send, type Row } from './accounting-fx-world.js';
import { connectionOf } from './accounting-fx-world.js';
import { today, type World } from './purchasing-cases.js';

/** A document, made as the form makes it; answers the reply so a refusal can be read. */
export const draft = (
  w: World,
  type: string,
  values: Row,
  rows: Row[],
  extra: Row = {},
) =>
  call(
    w.admin,
    `/documents/${type}/records`,
    send({
      values,
      lines: { items: rows.map((line) => ({ values: line })) },
      ...extra,
    }),
  );

export async function made(reply: ReturnType<typeof draft>): Promise<string> {
  const done = await reply;
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return done.body.data!.id;
}

export const requestValues = (w: World, values: Row = {}): Row => ({
  purpose: 'purchase',
  transactionDate: today,
  scheduleDate: today,
  setWarehouse: w.warehouse,
  ...values,
});

export const makeRequest = (w: World, rows: Row[], values: Row = {}) =>
  made(draft(w, 'materialRequest', requestValues(w, values), rows));

export interface RequestView {
  status: string;
  stage: string;
  progressOrdered: number;
  progressReceived: number;
  orderedLines: { done: number; total: number };
  lines: {
    id: string;
    qty: number;
    orderedQty: number;
    receivedQty: number;
    remainingQty: number;
    draftQty: number;
    supplier: { id: string } | null;
  }[];
  documents: { type: string; id: string; status: string }[];
  actions: Record<
    'createOrders' | 'createEntry',
    { shown: boolean; enabled: boolean; reason: string | null; count: number }
  >;
}

export async function viewOf(w: World, id: string): Promise<RequestView> {
  const reply = await call(w.admin, `/purchasing/requests/${id}`);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as RequestView;
}

export const orderFrom = (w: World, id: string, rows: Row[]) =>
  call(
    w.admin,
    `/purchasing/requests/${id}/createOrders`,
    send({ lines: rows }),
  );

export async function entryType(
  app: Application,
  purpose: string,
  addToTransit = false,
): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_entry_types')
    .where({ purpose, add_to_transit: addToTransit })
    .first('id');
  if (row) return String((row as Row).id);
  throw new Error(`No stock entry type for ${purpose}.`);
}

/** Puts stock on hand by a receipt entry. */
export async function stockUp(
  app: Application,
  w: World,
  item: string,
  qty: number,
  warehouse = w.warehouse,
): Promise<void> {
  const id = await made(
    draft(
      w,
      'stockEntry',
      {
        stockEntryType: await entryType(app, 'materialReceipt'),
        postingDate: today,
      },
      [{ itemCode: item, qty, tWarehouse: warehouse, basicRate: 1000 }],
    ),
  );
  const done = await call(
    w.admin,
    `/documents/stockEntry/records/${id}/transitions/submit`,
    send({}),
  );
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
}

export interface Level {
  warehouse?: string;
  warehouseGroup?: string;
  reorderLevel: number;
  reorderQty?: number;
  maxLevel?: number;
  purpose?: string;
  fromWarehouse?: string;
}

export function reorderItem(
  w: World,
  levels: Level[],
  values: Row = {},
  uoms: Row[] = [],
): Promise<string> {
  return create(
    w.admin,
    'item',
    {
      name: `Hàng ${randomUUID().slice(0, 8)}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      ...values,
    },
    {
      lines: {
        ...(uoms.length
          ? { uoms: uoms.map((line) => ({ values: line })) }
          : {}),
        itemReorders: levels.map((level) => ({
          values: { warehouse: w.warehouse, purpose: 'purchase', ...level },
        })),
      },
    },
  );
}

export async function autoReorderOn(app: Application): Promise<void> {
  await connectionOf(app)
    .query.updateTable('stockSettings')
    .set({ autoReorder: true, reorderTime: '00:00', reorderRunDay: null })
    .where('id', '=', 'main')
    .execute();
}

/** The night's run as the job does it; `again` forgets that the day was done. */
export async function reorderRun(
  app: Application,
  again = false,
  extra: Partial<Parameters<typeof runReorder>[0]> = {},
) {
  const connection = () =>
    app.container.resolve(databaseManagerToken).connection();
  if (again)
    await connection()
      .query.updateTable('stockSettings')
      .set({ reorderRunDay: null })
      .where('id', '=', 'main')
      .execute();
  return runReorder({
    connection,
    documents: () => app.container.resolve(documentServiceToken),
    caller: () => ({
      userId: 'system',
      authz: app.container
        .resolve(authorizationToken)
        .for({ principal: { type: 'user', id: 'system' } }),
    }),
    closed: (tx) => app.container.resolve(featuresServiceToken).closed(tx),
    ...extra,
  });
}

/** The request lines the night wrote for an item, newest request first. */
export async function machineLines(
  app: Application,
  item: string,
): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('material_request_items as i')
    .join('material_requests as r', 'r.id', 'i.document_id')
    .where('i.item_code', item)
    .where('r.auto_reorder', true)
    .orderBy('r.created_at', 'desc')
    .select(
      'r.id as request',
      'r.status as status',
      'r.number as number',
      'i.qty as qty',
      'i.uom as uom',
      'i.stock_qty as stockQty',
      'i.on_hand_qty as onHandQty',
      'i.projected_qty as projectedQty',
      'i.schedule_date as scheduleDate',
      'i.warehouse as warehouse',
    )) as Row[];
}
