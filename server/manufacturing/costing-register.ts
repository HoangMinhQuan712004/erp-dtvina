import type { Application } from '@nocobase/app-server/application';

import { postingServiceToken } from '../accounting/posting.js';
import { dateText } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { documentServiceToken } from '../documents/service.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import { costingStepHandler, PRODUCTION_COSTING } from './costing.js';
import { costingError } from './costing-errors.js';
import { productionCostingType } from './costing-types.js';
import { numberOf } from './material-common.js';

/** The fields the run and the approval write: a save never takes them from the client. */
const SERVER_FIELDS = [
  'totalIncurred',
  'totalExcess',
  'totalVariance',
  'runAt',
  'approvedAt',
  'booking',
] as const;

/**
 * What a save of a costing checks and derives: the period is whole, the posting day is its last day, and the ending work in progress of a
 * line is a quantity and a percentage of 0 to 100. The figures of the lines are the run's, not the client's.
 */
export function costingRules(): DocumentRules {
  return {
    lines: (_context, change) => {
      for (const name of SERVER_FIELDS) delete change.values[name];
      const merged = { ...(change.before ?? {}), ...change.values };
      const from = dateText(merged.periodFrom);
      const to = dateText(merged.periodTo);
      if (!from || !to || from > to)
        throw costingError(
          'ACCOUNTING_MFG_COSTING_PERIOD',
          'The period needs a first and a last day, the last not before the first.',
          'periodTo',
        );
      change.values.postingDate = to;
      for (const line of change.lines?.lines ?? []) {
        for (const field of [
          'endingWipMaterialPercent',
          'endingWipLaborPercent',
          'endingWipOverheadPercent',
        ]) {
          const percent = numberOf(line[field]);
          if (percent < 0 || percent > 100)
            throw costingError(
              'ACCOUNTING_MFG_COSTING_ENDING',
              'The percentage finished of the work in progress is from 0 to 100.',
              field,
            );
        }
      }
      return Promise.resolve();
    },
  };
}

/**
 * Joins the period costing to the application: its type, rules and the step that works the entries out and posts them
 * (`costingStepHandler`). `ManufacturingProvider.boot` calls it after the work order is registered, in place of the `shell(PRODUCTION_COSTING,
 * ...)` of `types.ts` (the list "nối sau commit" at the end of docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md). Returns the way back.
 */
export function registerProductionCosting(
  container: Application['container'],
): (() => void)[] {
  const registry = container.resolve(documentRegistryToken);
  const documents = container.resolve(documentServiceToken);
  const posting = container.resolve(postingServiceToken);
  return [
    registry.add(productionCostingType()),
    documents.useRules(PRODUCTION_COSTING, costingRules()),
    posting.useStepHandler(
      PRODUCTION_COSTING,
      costingStepHandler(posting, {
        stock: () => container.resolve(stockLedgerServiceToken),
      }),
    ),
  ];
}
