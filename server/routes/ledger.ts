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
          'Runs the posting path on the saved document without writing: the lines it would make (with the account number and name) and every reason it would be refused (`issues`, each with a `reason` the client translates and the 1-based `line` of the builder when it is about one). 404 for a type that posts nothing. Needs the person to be able to read the document.',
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
        const data = await translate(() =>
          app.container
            .resolve(postingServiceToken)
            .preview(app.container.resolve(databaseManagerToken).connection(), {
              type,
              id,
              actorId: caller.userId,
            }),
        );
        return context.json({ data });
      },
    );

    return router;
  });
