import { databaseManagerToken } from '@nocobase/db';

import { text } from '../../../accounting/records.js';
import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import { MANUFACTURE_ENTRY } from '../../../manufacturing/finished-goods.js';
import type { ServerPart } from '../part.js';
import { checkEntry, lockOrder } from './gate.js';
import { qualityRoutes } from './routes.js';
import { inspectionRules } from './rules.js';
import { DTV_INSPECTION, INSPECTIONS, inspectionType } from './types.js';

type Step = { readonly id: string };

/** Kiểm soát chất lượng: the inspections of a work order, and what a failed one holds back. */
export const qualityPart: ServerPart = {
  routes: [qualityRoutes],
  register: (container) => {
    const documents = container.resolve(documentServiceToken);
    // Inside a step this is the step's own transaction.
    const connection = () =>
      container.resolve(databaseManagerToken).connection();
    const entry = (_caller: unknown, { id }: Step) =>
      checkEntry(connection(), id);
    const inspection = async (_caller: unknown, { id }: Step) => {
      const row = await connection()
        .query.selectFrom(INSPECTIONS)
        .select(['workOrderId'])
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      const order = text(row?.workOrderId);
      if (order) await lockOrder(connection(), order);
    };
    return [
      container.resolve(documentRegistryToken).add(inspectionType()),
      documents.useRules(DTV_INSPECTION, inspectionRules()),
      // Confirmed at once, or at the end of an approval flow.
      documents.useBeforeApproval(DTV_INSPECTION, inspection),
      documents.useBeforeFlowApproval(DTV_INSPECTION, inspection),
      documents.useBeforeApproval(MANUFACTURE_ENTRY, entry),
      documents.useBeforeFlowApproval(MANUFACTURE_ENTRY, entry),
    ];
  },
};
