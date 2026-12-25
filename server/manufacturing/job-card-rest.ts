/**
 * What is left of an operation whose confirmed cards made less than the order asks ("Còn 20 L"): carried on with on a card of its
 * own, or given up as loss (ERPNext: the first card is submitted with its pending quantity, and another job card takes it). Both
 * lock the order first, so two presses, or two people, never make two cards for the same quantity.
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { JOB_CARD } from './job-card-types.js';
import {
  numberOf,
  readOrder,
  roundTo,
  text,
  type Row,
} from './material-common.js';
import { sliceOfRow } from './work-order-products.js';
import { WORK_ORDER } from './work-order-types.js';

export interface RestResult {
  /** The card that takes the rest; null when nothing is left to take. */
  readonly cardId: string | null;
}

export async function takeRest(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  input: {
    readonly orderId: string;
    readonly rowId: string;
    /** Nobody makes the rest: it is written as loss and the operation is done. */
    readonly giveUp: boolean;
  },
): Promise<RestResult> {
  const { orderId, rowId, giveUp } = input;
  if (tx.dialect !== 'sqlite') {
    const knex = await tx.client<Knex>();
    await knex('work_orders').where('id', orderId).forUpdate().first('id');
  }
  return documents.join(tx, async () => {
    // The reader's own right to the order.
    await documents.get(caller, WORK_ORDER, orderId);
    const row = await tx.query
      .selectFrom('workOrderOperations')
      .select(['id', 'status'])
      .where('id', '=', rowId)
      .where('documentId', '=', orderId)
      .executeTakeFirst<Row>();
    if (!row)
      throw new DocumentError(
        'DOC_NOT_FOUND',
        'The order has no such operation.',
      );
    const cards = await tx.query
      .selectFrom('jobCards')
      .select(['id', 'status', 'forQuantity', 'pendingQty'])
      .where('workOrderOperationId', '=', rowId)
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    // Only the rest of an operation some of which is confirmed: the first card of an operation is made elsewhere.
    if (
      text(row.status) === 'completed' ||
      !cards.some((card) => text(card.status) === 'approved')
    )
      return { cardId: null };
    const draft = cards.find((card) => text(card.status) !== 'approved');
    const run = draft
      ? await tx.query
          .selectFrom('jobCardTimeLogs')
          .select(['id'])
          .where('documentId', '=', String(draft.id))
          .executeTakeFirst<Row>()
      : undefined;
    if (draft && !giveUp) return { cardId: String(draft.id) };
    if (run)
      throw new DocumentError(
        'ACTION_DENIED',
        'A card is being worked for the rest of this operation: finish it instead.',
      );
    // What the confirmed cards hold and do not hand on, as the server counts a new card (`fillJobCard`).
    const used = cards
      .filter((card) => text(card.status) === 'approved')
      .reduce(
        (sum, card) =>
          sum + numberOf(card.forQuantity) - numberOf(card.pendingQty),
        0,
      );
    const left = draft
      ? numberOf(draft.forQuantity)
      : roundTo(
          numberOf(
            sliceOfRow(await readOrder(tx, orderId), rowId).head.qty,
          ) - used,
          9,
        );
    if (left <= 0) return { cardId: null };
    let cardId = draft ? String(draft.id) : '';
    if (!cardId) {
      const made = await documents.create(caller, JOB_CARD, {
        sources: [{ type: WORK_ORDER, id: orderId }],
        values: { workOrderId: orderId, workOrderOperationId: rowId },
      });
      cardId = String(made.id);
    }
    if (!giveUp) return { cardId };
    const now = new Date().toISOString();
    // A card is confirmed with a time log: one of no length, by nobody.
    await documents.update(
      caller,
      JOB_CARD,
      cardId,
      { processLossQty: left },
      {
        timeLogs: [{ values: { fromTime: now, toTime: now, completedQty: 0 } }],
      },
    );
    await documents.transition(caller, JOB_CARD, cardId, 'submit');
    return { cardId };
  });
}
