import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { OperationReceipt } from '../shared/operation-receipt.js';
import {
  BUDGET,
  BUDGET_COLLECTION,
  BUDGET_DISTRIBUTION,
  BUDGET_DISTRIBUTION_COLLECTION,
} from './budget-types.js';
import { AccountingError } from './errors.js';
import { dateText, text } from './records.js';

type Row = Record<string, unknown>;

export interface BudgetServiceDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
}

/** The columns of a budget that are the document's own: never copied to a revision. */
const SYSTEM = new Set([
  'id',
  'number',
  'numberingSeriesId',
  'referenceNo',
  'unitId',
  'status',
  'scopeUsers',
  'scopeUnits',
  'viewerUsers',
  'approverUsers',
  'workUnits',
  'paramVersionId',
  'lifecycleVersion',
  'statusChangedAt',
  'processDefinition',
  'ownerId',
  'createdById',
  'updatedById',
  'searchText',
  'createdAt',
  'updatedAt',
  'revisionOf',
  // Written by the rules from the fiscal years and the periods.
  'budgetStartDate',
  'budgetEndDate',
  'budgetDistributionTotal',
]);

/**
 * A key of the shape the receipts take (`<13 digit ms>.<uuid v4>`) made from the route's key and the name of the step, so the same
 * route key always gives the same step key.
 */
function derivedKey(key: string, suffix: string): string {
  const hex = createHash('sha256').update(`${key}:${suffix}`).digest('hex');
  const variant = '89ab'[Number.parseInt(hex.charAt(16), 16) % 4];
  return `${key.slice(0, 13)}.${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * `revise_budget` (budget.py:60): the approved budget is cancelled and a copy of it is made as a draft, with `revisionOf` naming the
 * old one. The cancel and the copy are two writes of the document service, each under a receipt derived from the route's, so a
 * retry with the same `Idempotency-Key` answers the first result; a budget that was cancelled by a revise that stopped before the
 * copy is copied by the retry (it has no revision yet).
 */
export class BudgetService {
  constructor(private readonly deps: BudgetServiceDeps) {}

  async revise(
    caller: DocumentCaller,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<{ readonly id: string; readonly revisionOf: string }> {
    const connection = this.deps.database();
    const old = await connection.query
      .selectFrom(BUDGET_COLLECTION)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!old)
      throw new AccountingError(
        'ACCOUNTING_BUDGET_REVISE_STATE',
        'The budget does not exist.',
      );
    const status = text(old.status);
    if (status === 'cancelled') {
      const made = await connection.query
        .selectFrom(BUDGET_COLLECTION)
        .select('id')
        .where('revisionOf', '=', id)
        .executeTakeFirst<Row>();
      // A retry (or a second click) after the copy was made answers the copy.
      if (made) return { id: String(made.id), revisionOf: id };
    } else if (status !== 'approved')
      throw new AccountingError(
        'ACCOUNTING_BUDGET_REVISE_STATE',
        'Only an approved budget can be revised.',
      );
    const lines = await connection.query
      .selectFrom(BUDGET_DISTRIBUTION_COLLECTION)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .orderBy('startDate')
      .execute<Row>();

    const documents = this.deps.documents();
    const derived = (suffix: string): OperationReceipt | undefined =>
      receipt ? new OperationReceipt(derivedKey(receipt.key, suffix), receipt.principal) : undefined;
    if (status === 'approved')
      await documents.transition(caller, BUDGET, id, 'cancel', { reason: 'Revised' }, derived('cancel'));

    const values: Record<string, unknown> = { revisionOf: id };
    for (const [name, value] of Object.entries(old))
      if (!SYSTEM.has(name) && value !== null && value !== undefined) values[name] = value;
    const made = await documents.create(
      caller,
      BUDGET,
      {
        values,
        lines: {
          [BUDGET_DISTRIBUTION]: lines.map((row) => ({
            startDate: dateText(row.startDate),
            endDate: dateText(row.endDate),
            amount: row.amount,
            percent: row.percent,
          })),
        },
      } as never,
      undefined,
      undefined,
      derived('create'),
    );
    return { id: String(made.id), revisionOf: id };
  }
}

export const budgetServiceToken: ServiceToken<BudgetService> =
  createServiceToken<BudgetService>('erp2.accounting.budget');
