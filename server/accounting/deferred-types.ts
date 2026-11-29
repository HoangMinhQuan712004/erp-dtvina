import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Process Deferred Accounting, "Chạy phân bổ" (B19, docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3.3; ERPNext
 * accounts/doctype/process_deferred_accounting). Names and declarations only: the rules and the booking are `deferred-rules.ts` and
 * `deferred-booking.ts`. The table is `database/main/migrations/202611300600_accounting_deferred.ts`; a change here needs a new
 * migration. `company` is no column (one company) and `amended_from` is not made (a wrong run is cancelled and made again).
 */

export const PROCESS_DEFERRED = 'processDeferredAccounting';
export const PROCESS_DEFERRED_COLLECTION = 'processDeferredAccountings';

/** process_deferred_accounting.json `type`: Income books deferred revenue (sales invoices), Expense deferred expense (purchase). */
export const DEFERRED_TYPES = ['income', 'expense'] as const;
export type DeferredType = (typeof DEFERRED_TYPES)[number];

const B = 'accounting.processDeferred';

const make = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${B}.fields.${name}` });

export function createProcessDeferredType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: PROCESS_DEFERRED,
    collection: PROCESS_DEFERRED_COLLECTION,
    kind: 'document',
    title: `${B}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-PDA-.#####
    numbering: { pattern: 'CPB-{#####}', reset: 'never' },
    fields: {
      type: make('type', {
        type: 'choice',
        options: DEFERRED_TYPES.map((value) => ({
          value,
          title: `${B}.options.type.${value}`,
        })),
        required: true,
        filterable: true,
      }),
      startDate: make('startDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      endDate: make('endDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      // Defaults to the day the run is made (process_deferred_accounting.json `posting_date`, default Today).
      postingDate: make('postingDate', { type: 'date', filterable: true }),
      // Only the rows booking to this holding account (`account`); empty: every account.
      account: make('account', {
        type: 'catalog',
        catalog: 'account',
        filterable: true,
        pickWhere: { isGroup: false, reportType: 'balanceSheet' },
      }),
    },
    lines: [],
    ...(onStep ? { onStep } : {}),
  });
}
