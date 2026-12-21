import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { DocumentChain } from '../documents/chain.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { createJobCards, JOB_CARD } from './job-card.js';
import { text, type Row } from './material-common.js';

/**
 * What the approval and the cancelling of a work order do to its job cards (docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md, "Nối sau
 * commit" 4): approving an order with operations makes a draft card for each operation row that has none (`create_job_card_from_wo`,
 * operations.py:139, called from `on_submit`); cancelling it puts its draft cards away, and an order with an approved card is not cancelled
 * (`validate_cancel` asks the cards to go first). The cards are made as the server (every right), for the person who approved.
 */
const systemCaller = (userId: string): DocumentCaller => ({
  userId,
  authz: {
    authorize: () => Promise.resolve({ effect: 'permit' }),
  } as unknown as DocumentCaller['authz'],
});

export async function orderStepCards(
  tx: DatabaseConnection,
  deps: {
    readonly documents: () => DocumentService;
    readonly registry: () => DocumentRegistry;
  },
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
    readonly actorId: string;
  },
): Promise<void> {
  const approving =
    step.to === 'approved' &&
    (step.transition === 'submit' || step.transition === 'approve');
  if (approving) {
    await createJobCards(tx, deps, systemCaller(step.actorId), step.id);
    return;
  }
  if (!(step.to === 'cancelled' && step.transition === 'cancel')) return;
  const cards = await tx.query
    .selectFrom('jobCards')
    .select(['id', 'status'])
    .where('workOrderId', '=', step.id)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  if (cards.some((card) => text(card.status) !== 'draft'))
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_HAS_ENTRIES',
      'Cannot cancel: a job card of this work order is in force. Cancel it first.',
    );
  const chain = new DocumentChain(deps.registry());
  for (const card of cards) {
    await tx.query
      .updateTable('jobCards')
      .set({ status: 'cancelled' })
      .where('id', '=', String(card.id))
      .execute();
    await chain.touch(tx, docKey(JOB_CARD, String(card.id)), {
      status: 'cancelled',
    });
  }
}
