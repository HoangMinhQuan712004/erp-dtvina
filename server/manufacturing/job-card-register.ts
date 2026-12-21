import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../accounting/company-today.js';
import { postingServiceToken } from '../accounting/posting.js';
import { documentRegistryToken, docKey } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import type { DocumentRules } from '../documents/rules.js';
import { processEngineToken } from '../process/engine.js';
import {
  JOB_CARD,
  afterJobCardStep,
  fillJobCard,
  readCard,
} from './job-card.js';
import { orderStepCards } from './job-card-order.js';
import { jobCardType } from './job-card-types.js';
import { text, type Row } from './material-common.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * What a save of a job card fills in and checks (`fillJobCard`, job-card.ts): the card's own fields from the order's operation row, the
 * minutes of each time log, the totals and the loss. The quantity rules that need the other cards and the order run at the save as well;
 * those that decide an approval run at the step (`afterJobCardStep`), under the order's lock.
 */
export function jobCardRules(): DocumentRules {
  return {
    beforeCreate: ({ caller }, values) => {
      values.postingDate ??= companyToday();
      // The person who makes a card has it under "Của tôi" at once (before any run is written): the tab reads this column.
      if (caller.userId) values.lastWorkerId ??= caller.userId;
      return Promise.resolve();
    },
    lines: async ({ tx, caller }, { id, before, values, lines }) => {
      const head: Row = { ...(before ?? {}), ...values };
      if (!text(head.workOrderId)) return;
      // A person writing runs becomes the worker of the card ("Của tôi" of the list).
      if (lines?.timeLogs && caller.userId) values.lastWorkerId = caller.userId;
      const logs = lines?.timeLogs ?? (id ? (await readCard(tx, id)).logs : []);
      await fillJobCard(tx, id ?? null, head, logs, values);
    },
  };
}

/**
 * Joins the job card to the application: its type, rules and the step that writes the operation row of the order when a card is approved
 * or cancelled. `ManufacturingProvider.boot` calls it after the work order is registered, in place of the `shell(JOB_CARD, ...)` of
 * `types.ts` (the list "nối sau commit" at the end of docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md). Returns the way back.
 */
export function registerJobCards(
  container: Application['container'],
): (() => void)[] {
  const registry = container.resolve(documentRegistryToken);
  const documents = container.resolve(documentServiceToken);
  const posting = container.resolve(postingServiceToken);
  return [
    registry.add(jobCardType()),
    documents.useRules(JOB_CARD, jobCardRules()),
    // The order's approval makes the cards of its operations; its cancelling puts the draft ones away and refuses while one is in force.
    posting.useStepHandler(WORK_ORDER, (tx, step) =>
      orderStepCards(
        tx,
        { documents: () => documents, registry: () => registry },
        step,
      ),
    ),
    // After the step the order counts the cards below it: "Chưa bắt đầu" to "Đang làm" (the engine's `settle`).
    posting.useStepHandler(JOB_CARD, async (tx: DatabaseConnection, step) => {
      const approving =
        step.to === 'approved' &&
        (step.transition === 'submit' || step.transition === 'approve');
      const cancelling =
        step.to === 'cancelled' && step.transition === 'cancel';
      if (!approving && !cancelling) return;
      await afterJobCardStep(tx, { id: step.id, cancelling });
      const head = await tx.query
        .selectFrom('jobCards')
        .select(['workOrderId'])
        .where('id', '=', step.id)
        .executeTakeFirst<Row>();
      const order = text(head?.workOrderId);
      if (!order || !container.has(processEngineToken)) return;
      await container
        .resolve(processEngineToken)
        .settle(tx, [docKey(WORK_ORDER, order)], {
          type: JOB_CARD,
          id: step.id,
          number: null,
        });
    }),
  ];
}
