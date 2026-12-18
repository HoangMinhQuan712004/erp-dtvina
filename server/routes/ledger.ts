import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { balancesByNode } from '../accounting/balances.js';
import { PCV_TYPE } from '../accounting/period.js';
import {
  ledgerEntriesOf,
  nameLedgerLines,
} from '../accounting/ledger-entries.js';
import { postingServiceToken } from '../accounting/posting.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

const BalanceQuery = z
  .object({
    tree: z.enum(['account', 'costCenter']),
    from: day.optional(),
    to: day.optional(),
  })
  .strict();
const BalanceSchema = z.array(
  z.object({
    id: z.string(),
    debit: z.number(),
    credit: z.number(),
    balance: z.number(),
  }),
);

const PreviewParams = z
  .object({
    type: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u),
    id: z.string().min(1).max(64),
  })
  .strict();
const PreviewSchema = z.object({
  lines: z.array(z.record(z.string(), z.unknown())),
  issues: z.array(
    z.object({
      reason: z.string(),
      message: z.string(),
      line: z.number().optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  totalDebit: z.number(),
  totalCredit: z.number(),
  postingDate: z.string().nullable(),
});
const EntriesSchema = z.object({
  postingStatus: z.string().nullable(),
  lines: z.array(z.record(z.string(), z.unknown())),
  totalDebit: z.number(),
  totalCredit: z.number(),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * Two reads of the general ledger. Mounting authenticates nothing: each route installs `auth.required()` and its own check.
 * `GET /api/accounting/ledger/balances` needs the role's `view` on the catalog of the tree (Account or Cost Center); `GET
 * /api/accounting/ledger/preview/:type/:id` needs the person to be able to read that document (its own view grant and record
 * scope), and writes nothing.
 */
/** Buying types whose entries are read only with the prices of the document. */
const PRICED_BUYING_TYPES: ReadonlySet<string> = new Set([
  'purchaseReceipt',
  'purchaseInvoice',
]);

export const ledgerRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/ledger/balances',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The balance of every node of the account or cost centre tree',
        description:
          'Debit, credit and balance (debit minus credit) of the live entries of each account (or cost centre); a group is the sum of what is below it. `from` and `to` (`YYYY-MM-DD`, both included) bound the posting date. Cancelled entries are skipped. Needs view on the Account (or Cost Center) catalog.',
        operationId: 'getLedgerBalances',
        responses: { '200': dataResponse(BalanceSchema), ...errors },
      }),
      apiValidator('query', BalanceQuery),
      async (context) => {
        const { tree, from, to } = context.req.valid('query');
        callerOf(context);
        const type = app.container.resolve(documentRegistryToken).get(tree);
        if (!type)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'LEDGER_TREE_NOT_FOUND',
            domain: 'accounting',
            message: `The catalog ${tree} is not registered.`,
          });
        const decision = await authzOf(context).authorize({
          resource: { type: 'composite', id: type.compositeId },
          action: 'view',
        });
        if (decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: `You may not view ${type.key}.`,
          });
        const data = await balancesByNode(
          app.container.resolve(databaseManagerToken).connection(),
          tree,
          { from, to },
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/ledger/preview/:type/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The entries a document would post',
        description:
          'Runs the posting path on the saved document without writing: the lines it would make (with the account number and name, and the party and the cost centre named) and every reason it would be refused (`issues`, each with a `reason` the client translates and the 1-based `line` of the builder when it is about one). 404 for a type that posts nothing. Needs the person to be able to read the document.',
        operationId: 'previewLedgerEntries',
        responses: { '200': dataResponse(PreviewSchema), ...errors },
      }),
      apiValidator('param', PreviewParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const caller = callerOf(context);
        const registered = app.container
          .resolve(documentRegistryToken)
          .get(type);
        if (!registered?.accounting)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'TYPE_POSTS_NOTHING',
            domain: 'accounting',
            message: `The document type ${type} posts nothing to the ledger.`,
          });
        const decision = await authzOf(context).authorize({
          resource: { type: 'composite', id: registered.compositeId },
          action: 'view',
        });
        if (decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: `You may not view ${type}.`,
          });
        // Then reading the document is the check of the person's record scope.
        await translate(() =>
          app.container.resolve(documentServiceToken).get(caller, type, id),
        );
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const preview = await translate(() =>
          app.container.resolve(postingServiceToken).preview(connection, {
            type,
            id,
            actorId: caller.userId,
          }),
        );
        // The lines carry ids; the tab shows the party and the cost centre by name.
        const named = await nameLedgerLines(connection, preview.lines);
        const data = {
          ...preview,
          lines: preview.lines.map((line, index) => ({
            ...line,
            ...named[index],
          })),
        };
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/ledger/entries/:type/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The entries a document posted',
        description:
          "The ledger lines the document wrote, in the order they were written (those of a cancelled document and the reversal its cancel added too, `isCancelled` and `reversal`), each with the account number and name, the party and the cost centre named, and the document's `postingStatus` (`pending` waits for the background job, `posted`, `reversed`; null for a draft). 404 for a type that posts nothing. Needs the person to be able to read the document.",
        operationId: 'getLedgerEntries',
        responses: { '200': dataResponse(EntriesSchema), ...errors },
      }),
      apiValidator('param', PreviewParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const caller = callerOf(context);
        const registered = app.container
          .resolve(documentRegistryToken)
          .get(type);
        // The period closing voucher has no `accounting` step list (it posts by its own path) but its entries are ledger lines
        // of its own, so its tab reads them here like any posting document's.
        if (!registered || (!registered.accounting && type !== PCV_TYPE))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'TYPE_POSTS_NOTHING',
            domain: 'accounting',
            message: `The document type ${type} posts nothing to the ledger.`,
          });
        const decision = await authzOf(context).authorize({
          resource: { type: 'composite', id: registered.compositeId },
          action: 'view',
        });
        if (decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: `You may not view ${type}.`,
          });
        const seen = await translate(() =>
          app.container.resolve(documentServiceToken).get(caller, type, id),
        );
        // A buying receipt or invoice read without its prices (the total is hidden) posts nothing the person may see:
        // its entries are all amounts.
        // A landed cost voucher has no total of its own: its price group (`totalToStock`) is what the person may lack.
        const hidden =
          type === 'landedCostVoucher'
            ? seen.totalToStock === undefined
            : PRICED_BUYING_TYPES.has(type) && seen.grandTotal === undefined;
        if (hidden)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: `You may not see the amounts of ${type}.`,
          });
        const data = await ledgerEntriesOf(
          app.container.resolve(databaseManagerToken).connection(),
          { type, collection: registered.collection, id },
        );
        return context.json({ data });
      },
    );

    return router;
  });
