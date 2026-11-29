import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import {
  LEDGER_MERGE_TYPE,
  ledgerMergeServiceToken,
} from '../accounting/ledger-merge.js';
import {
  REPOST_PAYMENT_TYPE,
  REPOST_TYPE,
  repostServiceToken,
} from '../accounting/repost.js';
import {
  allowedRepostTypes,
  mergeAccountChoices,
  postingTypes,
  voucherChoices,
} from '../accounting/repost-choices.js';
import { readSettings } from '../accounting/settings.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const Id = z.object({ id: z.string().min(1).max(64) }).strict();
const Started = z.object({ status: z.string() });
const flagText = z.enum(['true', 'false']);
const ids = z.string().max(2000).optional();
const splitIds = (value: string | undefined): string[] | undefined =>
  value
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 100);
const TypesSchema = z.object({
  postable: z.array(z.string()),
  allowed: z.array(z.string()),
});
const VoucherQuery = z
  .object({
    type: z.string().min(1).max(64),
    search: z.string().max(100).optional(),
    ids,
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const VoucherChoiceSchema = z.array(
  z.object({
    id: z.string(),
    code: z.string(),
    number: z.string(),
    name: z.string(),
    active: z.boolean(),
    postingDate: z.string().nullable(),
  }),
);
const AccountQuery = z
  .object({
    rootType: z.string().min(1).max(32),
    isGroup: flagText.optional(),
    accountType: z.string().max(64).optional(),
    exclude: ids,
    search: z.string().max(100).optional(),
    ids,
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const AccountChoiceSchema = z.array(
  z.object({
    id: z.string(),
    code: z.string(),
    number: z.string().nullable(),
    name: z.string(),
    active: z.boolean(),
    rootType: z.string().nullable(),
    accountType: z.string().nullable(),
    isGroup: z.boolean(),
  }),
);

/**
 * The buttons of the repost tools and of the ledger merge (`start_repost`, `start_merge` and its Retry): the documents themselves are
 * ordinary types, saved, approved and cancelled through `/api/documents/...`. Starting runs the job for this request and answers its
 * status; a process that dies is replaced by the schedule's sweep. Mounting authenticates nothing: each route installs
 * `auth.required()` and asks for update on the document type (403 `ACTION_DENIED` without it).
 */
export const accountingRepostRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    const mayUpdate = async (
      context: Parameters<typeof callerOf>[0],
      typeKey: string,
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(callerOf(context), type, 'update')) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not change this document.',
        });
    };

    const database = () => app.container.resolve(databaseManagerToken);
    /** The caller may do `action` on at least one of the types (403 `ACTION_DENIED` otherwise). */
    const mayAny = async (
      context: Parameters<typeof callerOf>[0],
      typeKeys: readonly string[],
      action: 'view' | 'create',
    ): Promise<void> => {
      const registry = app.container.resolve(documentRegistryToken);
      const service = app.container.resolve(documentServiceToken);
      for (const key of typeKeys) {
        const type = registry.get(key);
        if (
          type &&
          (await service.roleScope(callerOf(context), type, action)) !== false
        )
          return;
      }
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'ACTION_DENIED',
        domain: 'accounting',
        message: 'You may not use this list.',
      });
    };

    const startRoute = (
      path: string,
      typeKey: string,
      operationId: string,
      summary: string,
      description: string,
      start: (id: string) => Promise<string>,
    ): void => {
      router.post(
        path,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description,
          operationId,
          responses: { '200': dataResponse(Started), ...errors },
        }),
        apiValidator('param', Id),
        async (context) => {
          await mayUpdate(context, typeKey);
          const status = await translate(() =>
            start(context.req.valid('param').id),
          );
          return context.json({ data: { status } });
        },
      );
    };

    startRoute(
      '/accounting/repostAccountingLedgers/:id/start',
      REPOST_TYPE,
      'startRepostAccountingLedger',
      'Start or restart a Repost Accounting Ledger',
      'Runs the repost of an approved document (`start_repost`): a voucher at a time, each in its own transaction. A completed or cancelled repost is not started again (409 `ACCOUNTING_REPOST_FINISHED`), a running one is refused (409 `ACCOUNTING_REPOST_IN_PROGRESS`); the rows that failed are taken again. Answers the status the document ends with. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) => app.container.resolve(repostServiceToken).start(REPOST_TYPE, id),
    );
    startRoute(
      '/accounting/repostPaymentLedgers/:id/start',
      REPOST_PAYMENT_TYPE,
      'startRepostPaymentLedger',
      'Start or restart a Repost Payment Ledger',
      'Runs the repost of an approved document: the payment ledger rows of each voucher are made again from what the voucher says now. Same rules as the accounting ledger repost. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) =>
        app.container.resolve(repostServiceToken).start(REPOST_PAYMENT_TYPE, id),
    );
    startRoute(
      '/accounting/ledgerMerges/:id/start',
      LEDGER_MERGE_TYPE,
      'startLedgerMerge',
      'Start or retry a Ledger Merge',
      'Merges the listed accounts into the target one account at a time (`start_merge`); the rows that failed are tried again. A merge that already ended in success, or one that is running, is refused (409 `ACCOUNTING_MERGE_IN_PROGRESS`). Answers `pending`, `success`, `partialSuccess` or `error`. Needs update on the type: 403 `ACTION_DENIED` otherwise.',
      (id) => app.container.resolve(ledgerMergeServiceToken).start(id),
    );

    router.get(
      '/accounting/repost/types',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The document types a repost may name',
        description:
          '`postable` are the types that post to the ledger; `allowed` are the ones Accounts Settings `repostAllowedTypes` lets a repost take (the default four when it was never set). For the type cell of a repost and the setting that chooses them. Needs view on a repost type or on the accounting settings, else 403 `ACTION_DENIED`.',
        operationId: 'listRepostTypes',
        responses: { '200': dataResponse(TypesSchema), ...errors },
      }),
      async (context) => {
        await mayAny(
          context,
          [REPOST_TYPE, REPOST_PAYMENT_TYPE, 'accountSettings'],
          'view',
        );
        const settings = await readSettings(database().connection());
        return context.json({
          data: {
            postable: postingTypes(app.container.resolve(documentRegistryToken)),
            allowed: allowedRepostTypes(settings.repostAllowedTypes),
          },
        });
      },
    );

    router.get(
      '/accounting/repost/voucherChoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The vouchers a repost may name',
        description:
          'The approved vouchers of `type` (newest first) for the voucher cell of a repost row; `search` matches the number and `ids` (comma-separated) names the values a form carries. Needs create on a repost type, else 403 `ACTION_DENIED`.',
        operationId: 'listRepostVoucherChoices',
        responses: { '200': dataResponse(VoucherChoiceSchema), ...errors },
      }),
      apiValidator('query', VoucherQuery),
      async (context) => {
        const query = context.req.valid('query');
        await mayAny(context, [REPOST_TYPE, REPOST_PAYMENT_TYPE], 'create');
        return context.json({
          data: await voucherChoices(
            database().connection(),
            app.container.resolve(documentRegistryToken),
            {
              type: query.type,
              search: query.search,
              ids: splitIds(query.ids),
              limit: query.limit,
            },
          ),
        });
      },
    );

    router.get(
      '/accounting/ledgerMerges/accountChoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The accounts a ledger merge may take',
        description:
          'Accounts of `rootType` for the cells of the ledger merge form. With `isGroup` the list is what `get_accounts` of the ERPNext form filters: the same group flag and, for a ledger account, the same `accountType`; `exclude` (comma-separated ids) leaves out the target and the rows already listed. Without `isGroup` it is every account of the root type, for the target cell. Needs create on the Ledger Merge type, else 403 `ACTION_DENIED`.',
        operationId: 'listLedgerMergeAccountChoices',
        responses: { '200': dataResponse(AccountChoiceSchema), ...errors },
      }),
      apiValidator('query', AccountQuery),
      async (context) => {
        const query = context.req.valid('query');
        await mayAny(context, [LEDGER_MERGE_TYPE], 'create');
        return context.json({
          data: await mergeAccountChoices(database().connection(), {
            rootType: query.rootType,
            isGroup:
              query.isGroup === undefined ? undefined : query.isGroup === 'true',
            accountType: query.accountType,
            exclude: splitIds(query.exclude),
            search: query.search,
            ids: splitIds(query.ids),
            limit: query.limit,
          }),
        });
      },
    );

    return router;
  });
