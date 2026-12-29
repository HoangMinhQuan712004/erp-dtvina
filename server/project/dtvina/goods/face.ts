import { AsyncLocalStorage } from 'node:async_hooks';

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  defineHttpMiddleware,
  describeRoute,
  type AppApiRouteContribution,
  type AppHttpMiddleware,
} from '@nocobase/app-server/router';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { buildFilter } from '@nocobase/repository-input';
import { Hono } from 'hono';
import { z } from 'zod';

import type { PostingStepHandler } from '../../../accounting/posting.js';
import type { AssignmentService } from '../../../assignment/service.js';
import {
  parseDocKey,
  type DocumentRegistry,
} from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import type { DocumentService } from '../../../documents/service.js';
import { isSystemWrite } from '../../../documents/system-write.js';
import type { Closed } from '../../../features/closed.js';
import type { NumberingService } from '../../../numbering/service.js';
import type { ProcessEngine } from '../../../process/engine.js';
import { callerOf } from '../../../routes/documents.js';
import { HIDDEN_TABLES, type HiddenType } from './hidden.js';
import {
  DTV_GOODS_ISSUE,
  DTV_GOODS_RECEIPT,
  GOODS_ISSUES,
  GOODS_RECEIPTS,
} from './types.js';

/**
 * A voucher the server writes behind a slip is never met as a paper of its own: whatever names it names the slip. All of
 * that is here, so no screen of the core is told about slips.
 *
 * - The voucher carries the number of its slip, and belongs to whom the slip belongs to. Debts, the stock ledger, the
 *   history of a customer and every export read number and owner from the voucher, so they say the slip's.
 * - A closed type is nobody's to view, which would empty the debts. On the paths of figures (`FIGURES`) the vouchers are read
 *   with the rights on the slips, and their money with the rights on the money of the orders.
 * - The log of an order says the slip moved it on, not the voucher.
 * - The voucher is not listed beside its slip among the related papers of an order, not even as one the person may not see.
 * - A step of work whose paper is closed is not offered or made: nobody could take it.
 * - A stock entry behind a slip is out of the lists, the search and the pages of stock entries, whose type stays open.
 * - `GET /dtv/goods/slipOf` answers the slip of a voucher, for a link that still names the voucher
 *   (`client/project/dtvina/slip-forward.tsx`).
 */

/** The face a voucher is given while it is made. */
interface Face {
  readonly type: HiddenType;
  readonly number: string;
}
const wearing = new AsyncLocalStorage<Face>();

/** Of a slip's row: what its voucher takes over. */
export interface SlipFace {
  readonly id: string;
  readonly number: string;
  readonly ownerId: string | null;
  readonly unitId: string | null;
  readonly scopeUsers: string;
  readonly scopeUnits: string;
}

export const makingFor = <T>(
  type: HiddenType,
  slip: SlipFace,
  make: () => Promise<T>,
): Promise<T> => wearing.run({ type, number: slip.number }, make);

/** The slip whose step is being taken. */
const moving = new AsyncLocalStorage<{ type: string; id: string }>();

/** The step of a slip, known while it runs as what moves the order on. */
export const namingSlip =
  (type: string, handler: PostingStepHandler): PostingStepHandler =>
  (tx, step) =>
    moving.run({ type, id: step.id }, () => handler(tx, step));

/** Begins the reference of a stock entry behind a slip: the mark that keeps it out of the lists of stock entries. */
const MARK = `${DTV_GOODS_RECEIPT}:`;

/** The voucher is its slip's owner's, unit's and followers', whoever confirmed the slip, and follows it when they change. */
export async function belongsToSlip(
  tx: DatabaseConnection,
  type: HiddenType,
  id: string,
  slip: SlipFace,
): Promise<void> {
  await tx.query
    .updateTable(HIDDEN_TABLES[type])
    .set({
      ownerId: slip.ownerId,
      unitId: slip.unitId,
      scopeUsers: slip.scopeUsers,
      scopeUnits: slip.scopeUnits,
      ...(type === 'stockEntry' ? { referenceNo: `${MARK}${slip.id}` } : {}),
    })
    .where('id', '=', id)
    .execute();
}

const SLIPS = [
  { type: DTV_GOODS_RECEIPT, table: GOODS_RECEIPTS },
  { type: DTV_GOODS_ISSUE, table: GOODS_ISSUES },
] as const;

/** The vouchers of the slips among these documents, belonging to whom the slips belong to now. */
async function followSlips(
  tx: DatabaseConnection,
  keys: readonly string[],
): Promise<void> {
  const documents = keys.map((key) => parseDocKey(key));
  for (const { type, table } of SLIPS) {
    const ids = documents.flatMap((one) => (one.type === type ? [one.id] : []));
    if (!ids.length) continue;
    const slips = await tx.query
      .selectFrom(table)
      .select([
        'id',
        'number',
        'ownerId',
        'unitId',
        'scopeUsers',
        'scopeUnits',
        'hiddenType',
        'hiddenId',
      ])
      .where('id', 'in', [...new Set(ids)])
      .where('hiddenId', 'is not', null)
      .execute<SlipFace & { hiddenType: HiddenType; hiddenId: string }>();
    for (const { hiddenType, hiddenId, ...slip } of slips)
      await belongsToSlip(tx, hiddenType, hiddenId, slip);
  }
}

/** Whose rights open the figures of a closed paper: the slip's to see it, the order's to see its money. */
const THROUGH: Readonly<Record<string, { slip: string; order: string }>> = {
  purchaseInvoice: { slip: DTV_GOODS_RECEIPT, order: 'purchaseOrder' },
  purchaseReceipt: { slip: DTV_GOODS_RECEIPT, order: 'purchaseOrder' },
  salesInvoice: { slip: DTV_GOODS_ISSUE, order: 'salesOrder' },
  deliveryNote: { slip: DTV_GOODS_ISSUE, order: 'salesOrder' },
};
const MONEY = /^group\.(?:cost|price)\.(?:view|edit)$/u;

/**
 * The paths that only add up vouchers: debts, reports, the history of a customer or a supplier. The boards are left out: their
 * steps are work on the papers themselves ("to invoice", "to deliver"), which nobody does here.
 */
const FIGURES = /^(?:sales|purchasing|stock|reports)(?:\/|$)/u;
const BOARDS = /^(?:sales|purchasing|stock)\/home\/board$/u;
const figures = new AsyncLocalStorage<true>();

export const figuresMiddleware: AppHttpMiddleware<Application> =
  defineHttpMiddleware<Application>({
    name: 'dtvina/goods-figures',
    register(router) {
      router.use('/api/*', (context, next) => {
        const path = context.req.path.replace(/^.*?\/api\//u, '');
        return FIGURES.test(path) && !BOARDS.test(path)
          ? figures.run(true, next)
          : next();
      });
    },
  });

/**
 * Puts the slip's face on the core's services. The instances are wrapped, as `guardAuthorization` wraps the Authorization
 * instance; nothing changes while `dtvPapers` is open. Returns the way back.
 */
export function wearSlips(services: {
  readonly documents: DocumentService;
  readonly numbering: NumberingService;
  readonly work: AssignmentService;
  readonly process: ProcessEngine;
  readonly registry: DocumentRegistry;
  readonly closed: () => Promise<Closed>;
}): () => void {
  const { documents, numbering, work, process, registry, closed } = services;
  const roleScope = documents.roleScope.bind(documents);
  const viewScope = documents.viewScope.bind(documents);
  const related = documents.related.bind(documents);
  // Every change of owner, unit or order ends here, in its own transaction, for one record or for many.
  const chain = documents['chain'];
  const recompute = chain.recompute.bind(chain);
  const issue = numbering.issue.bind(numbering);
  const steps = work.steps.bind(work);
  const settle = process.settle.bind(process);

  /** The slip or order whose rights answer for a closed paper here; undefined where nothing answers for it. */
  const through = async (type: string, kind: 'slip' | 'order') => {
    if (!figures.getStore() || !(type in THROUGH)) return undefined;
    if (!(await closed()).types.has(type)) return undefined;
    return registry.get(THROUGH[type][kind]);
  };

  numbering.issue = async (tx, plan) => {
    const face = wearing.getStore();
    return face && plan.type.key === face.type
      ? { number: face.number, seriesId: plan.series.id }
      : issue(tx, plan);
  };
  documents.roleScope = async (caller, type, action) => {
    const kind =
      action === 'view' ? 'slip' : MONEY.test(action) ? 'order' : undefined;
    const other = kind && (await through(type.key, kind));
    return roleScope(caller, other ?? type, action);
  };
  documents.viewScope = async (caller, type) => {
    const slip = await through(type.key, 'slip');
    const scope = await viewScope(caller, slip ?? type);
    if (
      type.key !== 'stockEntry' ||
      scope === false ||
      isSystemWrite(type.key) ||
      !(await closed()).has('dtvPapers')
    )
      return scope;
    const own = buildFilter((f) =>
      f.or([
        f.string('referenceNo').empty(),
        f.string('referenceNo').notIncludes(MARK),
      ]),
    );
    return scope === true
      ? own
      : {
          kind: 'filter',
          version: 1,
          root: { kind: 'group', logic: 'and', items: [scope.root, own.root] },
        };
  };
  documents.related = async (caller, type, id) => {
    const found = await related(caller, type, id);
    const off = await closed();
    if (!off.has('dtvPapers')) return found;
    const shown = (item: { readonly type: string }) =>
      !off.types.has(item.type);
    return {
      ...found,
      ancestors: found.ancestors.filter(shown),
      descendants: found.descendants.filter(shown),
    };
  };
  work.steps = async (sourceType) => {
    const found = await steps(sourceType);
    const off = await closed();
    return off.has('dtvPapers')
      ? found.filter(
          (step) =>
            !off.types.has(step.targetType) && !off.types.has(step.sourceType),
        )
      : found;
  };
  process.settle = (tx, keys, cause) => {
    const slip = moving.getStore();
    // The number is the slip's already.
    return settle(
      tx,
      keys,
      slip && cause && cause.type in HIDDEN_TABLES
        ? { ...cause, ...slip }
        : cause,
    );
  };
  chain.recompute = async (tx, keys) => {
    const written = await recompute(tx, keys);
    await followSlips(tx, keys);
    return written;
  };
  return () => {
    chain.recompute = recompute;
    Object.assign(documents, { roleScope, viewScope, related });
    numbering.issue = issue;
    work.steps = steps;
    process.settle = settle;
  };
}

/** The slip behind which a voucher was written; null for any other voucher, and for a slip the person may not open. */
export const slipOfRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono<{ Variables: { authz: AuthorizationContext } }>();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const PATH = '/dtv/goods/slipOf';
    router.use(PATH, auth.required(), authz.middleware());
    router.get(
      PATH,
      describeRoute({
        tags: ['Stock'],
        summary: 'The goods slip a voucher was written for',
        description:
          'Answers the type and id of the slip whose confirmation wrote this voucher; null when there is none or the caller may not view it.',
        operationId: 'getDtvSlipOfVoucher',
        responses: {
          '200': dataResponse(
            z.object({ type: z.string(), id: z.string() }).nullable(),
          ),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
        },
      }),
      apiValidator(
        'query',
        z
          .object({
            type: z.enum(['purchaseInvoice', 'salesInvoice', 'stockEntry']),
            id: z.string().min(1).max(64),
          })
          .strict(),
      ),
      async (context) => {
        const { type, id } = context.req.valid('query');
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        for (const slips of SLIPS) {
          const slip = await connection.query
            .selectFrom(slips.table)
            .select(['id'])
            .where('hiddenId', '=', id)
            .where('hiddenType', '=', type)
            .executeTakeFirst<{ id: string }>();
          if (!slip) continue;
          const seen = await documents.viewable(caller, slips.type, [slip.id]);
          return context.json({
            data: seen.has(slip.id) ? { type: slips.type, id: slip.id } : null,
          });
        }
        return context.json({ data: null });
      },
    );
    return router;
  });
