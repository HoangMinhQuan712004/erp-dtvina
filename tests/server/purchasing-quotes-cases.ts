import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  call,
  create,
  rowOf,
  send,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { approve, strangerOf, today, type World } from './purchasing-cases.js';
import { draft, made } from './purchasing-requests-cases.js';

export const addDays = (days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

export const okay = async <T = Row>(
  reply: ReturnType<typeof call>,
): Promise<T> => {
  const done = await reply;
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return done.body.data as unknown as T;
};

export const newSupplier = (w: World, name: string, values: Row = {}) =>
  create(w.admin, 'supplier', {
    name: `${name} ${randomUUID().slice(0, 4)}`,
    ...values,
  });

export const rfqDraft = (
  w: World,
  rows: Row[],
  suppliers: (string | Row)[],
  values: Row = {},
) =>
  call(
    w.admin,
    '/documents/requestForQuotation/records',
    send({
      values: {
        transactionDate: today,
        scheduleDate: today,
        deliveryWarehouse: w.warehouse,
        ...values,
      },
      lines: {
        items: rows.map((row) => ({ values: row })),
        suppliers: suppliers.map((one) => ({
          values: typeof one === 'string' ? { supplier: one } : one,
        })),
      },
    }),
  );

export async function makeRfq(
  w: World,
  rows: Row[],
  suppliers: (string | Row)[],
  values: Row = {},
): Promise<string> {
  const id = await made(rfqDraft(w, rows, suppliers, values));
  await approve(w, 'requestForQuotation', id);
  return id;
}

export const quotationDraft = (
  w: World,
  supplier: string,
  rfq: string | null,
  rows: Row[],
  values: Row = {},
) =>
  draft(
    w,
    'supplierQuotation',
    {
      supplier,
      transactionDate: today,
      ...(rfq ? { requestForQuotation: rfq } : {}),
      ...values,
    },
    rows,
  );

export async function makeQuotation(
  w: World,
  supplier: string,
  rfq: string | null,
  rows: Row[],
  values: Row = {},
): Promise<string> {
  const id = await made(quotationDraft(w, supplier, rfq, rows, values));
  await approve(w, 'supplierQuotation', id);
  return id;
}

export interface Cell {
  quotationItemId: string | null;
  quoted: boolean;
  price: number | null;
  amount: number | null;
  lowest: boolean;
  picked: boolean;
  selectable: boolean;
}

export interface Comparison {
  rows: {
    requestItemId: string;
    neededQty: number;
    orderedQty: number;
    remainingQty: number;
    cells: Cell[];
  }[];
  quotations: {
    id: string;
    number: string;
    supplier: { id: string };
    expired: boolean;
  }[];
  waiting: { id: string }[];
  singles: {
    supplier: { id: string };
    total: number | null;
    missing: string[];
    complete: boolean;
    difference: number | null;
    ordersSaved: number | null;
    picks: { requestItemId: string; quotationItemId: string }[];
  }[];
  chosen: {
    picks: { requestItemId: string; quotationItemId: string }[];
    total: number | null;
    orderCount: number;
    bySupplier: { supplier: { id: string }; total: number | null }[];
  };
  footnotes: { currency: string; conversionRate: number }[];
  actions: {
    createOrders: { enabled: boolean; reason: string | null; count: number };
  };
}

export const comparisonOf = (w: World, rfq: string, session = w.admin) =>
  okay<Comparison>(call(session, `/purchasing/rfqs/${rfq}/comparison`));

export const orderPicks = (
  w: World,
  rfq: string,
  picks: Comparison['chosen']['picks'],
) =>
  call(
    w.admin,
    `/purchasing/rfqs/${rfq}/comparison/createOrders`,
    send({ picks }),
  );

export const statusOf = async (app: Application, table: string, id: string) =>
  String((await rowOf(app, table, id)).status);

/** A signed-in person holding `actions` on the types named, and nothing else. */
export async function personWith(
  app: Application,
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  grants: Readonly<Record<string, readonly string[]>>,
): Promise<Session & { userId: string }> {
  const person = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `quotes${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: Object.entries(grants).map(([type, actions]) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    })) as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

export const orderQuotation = (
  w: World,
  quotation: string,
  session = w.admin,
  warehouse?: string,
) =>
  call(
    session,
    `/purchasing/quotations/${quotation}/createOrders`,
    send(warehouse ? { warehouse } : {}),
  );
