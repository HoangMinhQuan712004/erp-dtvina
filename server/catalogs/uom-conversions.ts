import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import { isUniqueConstraintViolation } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import type { AuditService } from '../audit/service.js';
import type { DocumentRules } from '../documents/rules.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';
import { receipted } from '../stock/receipted.js';
import { uomError } from './uom.js';

/**
 * The common table of conversions between two units, shown on each unit's record: 1 `fromUom` = `factor` × `toUom`. One row per pair,
 * whichever way round. Each write and its audit row commit together, under the caller's `Idempotency-Key`.
 */

export interface UomConversionView {
  readonly id: string;
  readonly fromUom: string;
  readonly fromName: string;
  readonly toUom: string;
  readonly toName: string;
  readonly factor: number;
}

export interface UomConversionInput {
  readonly fromUom: string;
  readonly toUom: string;
  readonly factor: number;
}

type Row = Record<string, unknown>;

const TABLE = 'uomConversions';

async function names(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom('uoms')
    .select(['id', 'name'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), String(row.name)]));
}

async function views(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<UomConversionView[]> {
  const nameOf = await names(
    tx,
    rows.flatMap((row) => [String(row.fromUom), String(row.toUom)]),
  );
  return rows.map((row) => ({
    id: String(row.id),
    fromUom: String(row.fromUom),
    fromName: nameOf.get(String(row.fromUom)) ?? String(row.fromUom),
    toUom: String(row.toUom),
    toName: nameOf.get(String(row.toUom)) ?? String(row.toUom),
    factor: numberOf(row.factor),
  }));
}

/** The rows naming `uom` on either side. */
export async function listConversions(
  connection: DatabaseConnection,
  uom: string,
): Promise<UomConversionView[]> {
  const read = (field: 'fromUom' | 'toUom') =>
    connection.query
      .selectFrom(TABLE)
      .selectAll()
      .where(field, '=', uom)
      .execute<Row>();
  const rows = [...(await read('fromUom')), ...(await read('toUom'))];
  return (await views(connection, rows)).sort(
    (a, b) => a.fromName.localeCompare(b.fromName, 'vi') || b.factor - a.factor,
  );
}

async function assertPair(
  tx: DatabaseConnection,
  input: UomConversionInput,
  ownId?: string,
): Promise<void> {
  if (!(input.factor > 0))
    throw uomError(
      'ITEM_UOM_FACTOR',
      'A conversion factor is more than zero.',
      'factor',
    );
  if (input.fromUom === input.toUom)
    throw uomError(
      'UOM_CONVERSION_SAME',
      'A conversion is between two different units.',
      'toUom',
    );
  const found = await names(tx, [input.fromUom, input.toUom]);
  for (const field of ['fromUom', 'toUom'] as const)
    if (!found.has(input[field]))
      throw uomError(
        'UOM_CONVERSION_NOT_FOUND',
        'The unit does not exist.',
        field,
      );
  for (const [from, to] of [
    [input.fromUom, input.toUom],
    [input.toUom, input.fromUom],
  ]) {
    const row = await tx.query
      .selectFrom(TABLE)
      .select('id')
      .where('fromUom', '=', from)
      .where('toUom', '=', to)
      .executeTakeFirst<Row>();
    if (row && String(row.id) !== ownId) throw duplicate(found, input);
  }
}

const duplicate = (
  found: ReadonlyMap<string, string>,
  input: UomConversionInput,
) => {
  const pair = {
    from: found.get(input.fromUom) ?? input.fromUom,
    to: found.get(input.toUom) ?? input.toUom,
  };
  return uomError(
    'UOM_CONVERSION_DUPLICATE',
    `The conversion between ${pair.from} and ${pair.to} already exists.`,
    'toUom',
    pair,
  );
};

export interface ConversionWrites {
  readonly audit: () => AuditService | undefined;
  readonly receipt?: OperationReceipt;
}

/** `view` is the row the audit line is about; the line sits on the first unit and is linked to the second. */
async function log(
  tx: DatabaseConnection,
  deps: ConversionWrites,
  action: 'uomConversionCreate' | 'uomConversionUpdate' | 'uomConversionDelete',
  view: UomConversionView,
  before: number | null,
  after: number | null,
): Promise<void> {
  await deps.audit()?.record(tx, {
    category: 'admin',
    action: `catalogs.${action}`,
    objectType: 'uom',
    objectId: view.fromUom,
    objectLabel: `${view.fromName} → ${view.toName}`,
    changes: { fields: { factor: { from: before, to: after } } },
    links: [{ type: 'uom', id: view.toUom }],
  });
}

async function readRow(tx: DatabaseConnection, id: string): Promise<Row> {
  const row = await tx.query
    .selectFrom(TABLE)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row)
    throw uomError(
      'UOM_CONVERSION_NOT_FOUND',
      'The conversion does not exist.',
      'id',
    );
  return row;
}

export function createConversion(
  connection: DatabaseConnection,
  input: UomConversionInput,
  deps: ConversionWrites,
): Promise<UomConversionView> {
  return receipted(
    connection,
    deps.receipt,
    'catalogs.uomConversionCreate',
    input,
    async (tx) => {
      await assertPair(tx, input);
      const id = randomUUID();
      const now = new Date();
      try {
        await tx.query
          .insertInto(TABLE)
          .values({ id, ...input, createdAt: now, updatedAt: now })
          .execute();
      } catch (error) {
        // Two processes adding the same pair: the unique index answers the one that lost.
        if (isUniqueConstraintViolation(error))
          throw duplicate(
            await names(connection, [input.fromUom, input.toUom]),
            input,
          );
        throw error;
      }
      const [view] = await views(tx, [await readRow(tx, id)]);
      await log(tx, deps, 'uomConversionCreate', view, null, view.factor);
      return view;
    },
  );
}

export function updateConversion(
  connection: DatabaseConnection,
  id: string,
  factor: number,
  deps: ConversionWrites,
): Promise<UomConversionView> {
  return receipted(
    connection,
    deps.receipt,
    `catalogs.uomConversionUpdate:${id}`,
    { factor },
    async (tx) => {
      if (!(factor > 0))
        throw uomError(
          'ITEM_UOM_FACTOR',
          'A conversion factor is more than zero.',
          'factor',
        );
      const before = numberOf((await readRow(tx, id)).factor);
      await tx.query
        .updateTable(TABLE)
        .set({ factor, updatedAt: new Date() })
        .where('id', '=', id)
        .execute();
      const [view] = await views(tx, [await readRow(tx, id)]);
      if (before !== view.factor)
        await log(tx, deps, 'uomConversionUpdate', view, before, view.factor);
      return view;
    },
  );
}

export function deleteConversion(
  connection: DatabaseConnection,
  id: string,
  deps: ConversionWrites,
): Promise<{ readonly id: string }> {
  return receipted(
    connection,
    deps.receipt,
    `catalogs.uomConversionDelete:${id}`,
    {},
    async (tx) => {
      const [view] = await views(tx, [await readRow(tx, id)]);
      await tx.query.deleteFrom(TABLE).where('id', '=', id).execute();
      await log(tx, deps, 'uomConversionDelete', view, view.factor, null);
      return { id };
    },
  );
}

/** A unit that is deleted takes its rows of the common table with it. */
export function uomRules(): DocumentRules {
  return {
    beforeRemove: async (context, { id }) => {
      for (const field of ['fromUom', 'toUom'] as const)
        await context.tx.query
          .deleteFrom(TABLE)
          .where(field, '=', id)
          .execute();
    },
  };
}
