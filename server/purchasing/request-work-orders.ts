/** The work order each material request line was asked for, shown under the lines of a purchase order (noi-2). */
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';

export interface RequestWorkOrder {
  readonly item: string;
  readonly workOrder: string;
  readonly number: string;
  /** Whether the person may open the work order; else its number is plain words. */
  readonly open: boolean;
}

export async function workOrdersOfRequestLines(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  items: readonly string[],
): Promise<RequestWorkOrder[]> {
  if (!items.length) return [];
  const lines = await connection.query
    .selectFrom('materialRequestItems')
    .select(['id', 'workOrder'])
    .where('id', 'in', [...items])
    .execute<{ id: string; workOrder: string | null }>();
  const wanted = [
    ...new Set(
      lines.flatMap((line) => (line.workOrder ? [line.workOrder] : [])),
    ),
  ];
  if (!wanted.length) return [];
  const orders = await connection.query
    .selectFrom('workOrders')
    .select(['id', 'number'])
    .where('id', 'in', wanted)
    .execute<{ id: string; number: string | null }>();
  const open = new Set<string>();
  // One after the other: SQLite takes one statement at a time.
  for (const id of wanted)
    try {
      await documents.get(caller, 'workOrder', id);
      open.add(id);
    } catch (error) {
      if (!(error instanceof DocumentError)) throw error;
    }
  const numbers = new Map(
    orders.map((order) => [order.id, order.number ?? '']),
  );
  return lines.flatMap((line) =>
    line.workOrder && numbers.has(line.workOrder)
      ? [
          {
            item: line.id,
            workOrder: line.workOrder,
            number: numbers.get(line.workOrder)!,
            open: open.has(line.workOrder),
          },
        ]
      : [],
  );
}
