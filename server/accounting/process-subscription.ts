import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { companyToday } from './company-today.js';
import { dateText, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Process Subscription, "Chạy thuê bao" (ERPNext accounts/doctype/process_subscription; process_subscription.json `is_submittable 1`).
 * Names and declarations only; the table is `database/main/migrations/202611302720_accounting_process_subscription.ts`.
 *
 * `posting_date` is required, `subscription` is optional (empty: every subscription that is not cancelled, `process_all_subscription`,
 * process_subscription.py:31-45). Approving it runs the subscriptions as of the posting date (`on_submit`); the daily job makes and
 * approves one (`create_subscription_process`, process_subscription.py:51-57; hooks.py:570). `company` is no column (one company) and
 * `amended_from` is not made (a wrong run is cancelled and made again).
 */
export const PROCESS_SUBSCRIPTION = 'processSubscription';
export const PROCESS_SUBSCRIPTION_COLLECTION = 'processSubscriptions';

const B = 'accounting.processSubscription';

const make = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${B}.fields.${name}` });

export function createProcessSubscriptionType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: PROCESS_SUBSCRIPTION,
    collection: PROCESS_SUBSCRIPTION_COLLECTION,
    kind: 'document',
    title: `${B}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series: none in process_subscription.json (hash naming); erp2 numbers every document.
    numbering: { pattern: 'CTB-{#####}', reset: 'never' },
    fields: {
      postingDate: make('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      subscription: make('subscription', {
        type: 'catalog',
        catalog: 'subscription',
        filterable: true,
      }),
    },
    lines: [],
    ...(onStep ? { onStep } : {}),
  });
}

/** `posting_date` is required with no default in the json, but the form starts from today (the new document's `Today`). */
export function processSubscriptionRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      if (!dateText(values.postingDate)) values.postingDate = companyToday();
      return Promise.resolve();
    },
  };
}

export interface ProcessSubscriptionDeps {
  /** Runs the subscriptions of a posting date (`process_all`); one subscription when named, else every one that is not cancelled. */
  readonly run: (input: {
    readonly postingDate: string;
    readonly subscription: string | null;
  }) => Promise<unknown>;
}

/**
 * `on_submit`: the subscriptions are processed after the step has committed (ERPNext enqueues them with `enqueue_after_commit`),
 * each under its own lease and in its own invoice transaction, so nothing here holds a lock while invoices are made.
 */
export function processSubscriptionOnStep(deps: ProcessSubscriptionDeps): (
  tx: DatabaseConnection,
  step: { readonly id: string; readonly to: string },
) => Promise<void> {
  return async (tx, step) => {
    if (step.to !== 'approved') return;
    const row = await tx.query
      .selectFrom(PROCESS_SUBSCRIPTION_COLLECTION)
      .select(['postingDate', 'subscription'])
      .where('id', '=', step.id)
      .executeTakeFirst<Record<string, unknown>>();
    const postingDate = dateText(row?.postingDate);
    if (!postingDate) return;
    const subscription = text(row?.subscription);
    tx.afterCommit(async () => {
      await deps.run({ postingDate, subscription });
    });
  };
}
