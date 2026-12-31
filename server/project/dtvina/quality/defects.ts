import type { DatabaseConnection } from '@nocobase/db';
import { z } from 'zod';

import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { IN_FORCE } from './gate.js';
import {
  DEFECT_KINDS,
  DTV_INSPECTION,
  INSPECTION_DEFECTS,
  INSPECTIONS,
} from './types.js';

type Row = Record<string, unknown>;

/** The newest defects the list holds. */
export const MOST_DEFECTS = 300;

const Nullable = z.string().nullable();
export const DefectSchema = z.object({
  id: z.string(),
  inspectionId: z.string(),
  inspectionNumber: z.string(),
  inspectedOn: Nullable,
  workOrderId: z.string(),
  workOrderNumber: z.string(),
  itemId: Nullable,
  itemName: z.string(),
  operationId: Nullable,
  operationName: z.string(),
  kind: z.enum(DEFECT_KINDS),
  qty: z.number(),
  note: z.string(),
});
export type Defect = z.infer<typeof DefectSchema>;

/** One column of the rows of `ids`, by id. */
export async function columnOf(
  connection: DatabaseConnection,
  table: string,
  column: string,
  ids: readonly unknown[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.map(text).filter((id) => id !== null))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(['id', column])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), text(row[column]) ?? '']));
}

/**
 * The defects of the newest confirmed inspections, or of those between two days: every list and every figure of defects comes
 * from here. Refuses who may not view inspections.
 */
export async function defectsOf(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  span?: { readonly from: string; readonly to: string },
  most = MOST_DEFECTS,
): Promise<Defect[]> {
  if (
    (await documents.roleScope(
      caller,
      documents.type(DTV_INSPECTION),
      'view',
    )) === false
  )
    throw new DocumentError('ACTION_DENIED', 'You may not view inspections.');
  let select = connection.query
    .selectFrom(INSPECTIONS)
    .select([
      'id',
      'number',
      'inspectedOn',
      'workOrderId',
      'itemId',
      'operationId',
    ])
    .where('status', 'in', IN_FORCE)
    // The rules ask for a defect of exactly these.
    .where((eb) => eb.or([eb('result', '=', 'fail'), eb('failedQty', '>', 0)]))
    .orderBy('inspectedOn', 'desc')
    .orderBy('createdAt', 'desc')
    .limit(most);
  if (span)
    select = select
      .where('inspectedOn', '>=', span.from)
      .where('inspectedOn', '<=', span.to);
  const heads = await select.execute<Row>();
  const seen = await documents.viewable(
    caller,
    DTV_INSPECTION,
    heads.map((row) => String(row.id)),
  );
  const kept = heads.filter((row) => seen.has(String(row.id)));
  if (!kept.length) return [];
  const lines = await connection.query
    .selectFrom(INSPECTION_DEFECTS)
    .select(['id', 'documentId', 'kind', 'qty', 'note'])
    .where(
      'documentId',
      'in',
      kept.map((row) => String(row.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  const [orders, items, operations] = [
    await columnOf(
      connection,
      'workOrders',
      'number',
      kept.map((row) => row.workOrderId),
    ),
    await columnOf(
      connection,
      'items',
      'name',
      kept.map((row) => row.itemId),
    ),
    await columnOf(
      connection,
      'operations',
      'name',
      kept.map((row) => row.operationId),
    ),
  ];
  const linesOf = new Map<string, Row[]>();
  for (const line of lines) {
    const id = String(line.documentId);
    const held = linesOf.get(id);
    if (held) held.push(line);
    else linesOf.set(id, [line]);
  }
  return kept.flatMap((head) =>
    (linesOf.get(String(head.id)) ?? []).map((line) => ({
      id: String(line.id),
      inspectionId: String(head.id),
      inspectionNumber: text(head.number) ?? '',
      inspectedOn: dateText(head.inspectedOn),
      workOrderId: String(head.workOrderId),
      workOrderNumber: orders.get(String(head.workOrderId)) ?? '',
      itemId: text(head.itemId),
      itemName: items.get(String(head.itemId)) ?? '',
      operationId: text(head.operationId),
      operationName: operations.get(String(head.operationId)) ?? '',
      kind: DEFECT_KINDS.find((kind) => kind === line.kind) ?? 'broken',
      qty: numberOf(line.qty),
      note: text(line.note) ?? '',
    })),
  );
}
