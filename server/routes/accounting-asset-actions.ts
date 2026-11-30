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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { accountingMailerToken } from '../accounting/accounting-mail.js';
import type { DepreciationDeps } from '../accounting/asset-depreciation.js';
import { makeAssets } from '../accounting/asset-purchase.js';
import { restoreAsset, scrapAsset } from '../accounting/asset-scrap.js';
import { splitAsset } from '../accounting/asset-split.js';
import { ASSET } from '../accounting/asset-types.js';
import { postingServiceToken } from '../accounting/posting.js';
import { accountingServiceToken } from '../accounting/service.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  claimReceipt,
  finishReceipt,
  markReplayed,
  operationReceipt,
  receiptCall,
  releaseReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const id = z.string().min(1).max(64);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const Id = z.object({ id }).strict();
const ScrapBody = z.object({ date: date.optional() }).strict();
const EmptyBody = z.object({}).strict();
const SplitBody = z
  .object({ quantity: z.number().int().min(1).max(1_000_000) })
  .strict();
const Done = z.object({ id, journalEntry: z.string().nullable() });
const Split = z.object({ id, number: z.string().nullable() });
const Made = z.object({ assets: z.array(z.string()) });

/**
 * The actions of the fixed assets that are not a plain write of a document (B20-3, gd3-tai-san.md 2.3, 2.5, 10.2 and 11): scrap and
 * restore a card, split a card, and make the cards of an approved purchase invoice again. The sale of a card is the sales invoice's own
 * approval. Mounting authenticates nothing: each route installs `auth.required()`, asks for its own action of the card
 * (`doc.asset.scrap`, `doc.asset.restore`, update, create), takes an Idempotency-Key and leaves a row in the audit trail. The
 * journal entries are made in the caller's name, so what a journal entry needs (create, submit) applies too.
 */
export const accountingAssetActionRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const need = async (
      context: Context,
      action: 'scrap' | 'restore' | 'update' | 'create',
    ): Promise<void> => {
      const caller = callerOf(context);
      const found = app.container.resolve(documentRegistryToken).get(ASSET);
      if (
        !found ||
        (await documents().roleScope(caller, found, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${ASSET}.`,
        });
    };
    /** The card, read as the caller: its data scope applies (a card they cannot see is a 404). */
    const readable = async (context: Context, assetId: string) => {
      const caller = callerOf(context);
      await translate(() => documents().assertCanView(caller, ASSET));
      return translate(() => documents().get(caller, ASSET, assetId));
    };
    const deps = (
      context: Context,
    ): DepreciationDeps & { readonly asCaller: ReturnType<typeof callerOf> } => {
      const caller = callerOf(context);
      return {
        database: connection,
        documents,
        callerFor: () => caller,
        asCaller: caller,
        mailer: () =>
          app.container.has(accountingMailerToken)
            ? app.container.resolve(accountingMailerToken)
            : undefined,
        holdersOf: (role) =>
          app.container.resolve(accountingServiceToken).holdersOf(role),
      };
    };
    const audited = async (
      action: string,
      assetId: string,
      actorLabel: string | null,
      details: Record<string, unknown>,
    ): Promise<void> => {
      await connection().transaction(async (tx) => {
        await app.container.resolve(auditServiceToken).record(tx, {
          category: 'data',
          action,
          objectType: ASSET,
          objectId: assetId,
          ...(actorLabel ? { objectLabel: actorLabel } : {}),
          changes: { details },
        });
      });
    };
    /** One Idempotency-Key, one effect: a retry with the key answers what the first call did. */
    const once = async <T>(
      context: Context,
      operation: string,
      input: unknown,
      action: 'scrap' | 'restore' | 'update' | 'create',
      run: () => Promise<T>,
    ) => {
      const caller = callerOf(context);
      const receipt = operationReceipt(context, app.appName, caller.userId);
      const call = receiptCall(receipt, {
        operation,
        input,
        authorize: () => need(context, action),
      })!;
      const db = connection();
      const claim = await claimReceipt<T>(db, call);
      if (!claim.owned) {
        markReplayed(context, receipt);
        return claim.value;
      }
      try {
        const done = await run();
        await finishReceipt(db, call, done);
        return done;
      } catch (error) {
        await releaseReceipt(db, call).catch(() => undefined);
        throw error;
      }
    };

    router.post(
      '/accounting/assets/:id/scrap',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Scrap an asset',
        description:
          'The "Huỷ bỏ tài sản" button (`scrap_asset`, depreciation.py:375). The card must be approved and not Cancelled, Sold, Scrapped or Capitalized; `date` (today by default) is not in the future, not before the purchase date and, when the card is depreciated, not before the last depreciation entry. The schedule is planned again up to `date`, the depreciation up to it is booked, then one Asset Disposal journal entry is approved in the name of the caller: Có the fixed-asset account (cost), Nợ the accumulated depreciation, Nợ the loss account of the company (the value left). The card becomes Scrapped and names the entry. Needs `doc.asset.scrap` and what the journal entry needs.' +
          RECEIPT_NOTE,
        operationId: 'scrapAsset',
        responses: {
          '200': dataResponse(Done),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', ScrapBody),
      async (context) => {
        const { id: assetId } = context.req.valid('param');
        const body = context.req.valid('json');
        await need(context, 'scrap');
        const card = await readable(context, assetId);
        const done = await once(
          context,
          'accounting.assetScrap',
          { id: assetId, ...body },
          'scrap',
          async () => {
            const result = await translate(() =>
              scrapAsset(deps(context), assetId, body.date),
            );
            await audited('asset.scrap', assetId, text(card.number), {
              date: body.date ?? null,
              journalEntry: result.journalEntry,
            });
            return { id: assetId, journalEntry: result.journalEntry };
          },
        );
        return context.json({ data: done });
      },
    );

    router.post(
      '/accounting/assets/:id/restore',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Restore a scrapped asset',
        description:
          'The "Khôi phục tài sản" button (`restore_asset`, depreciation.py:468): the depreciation entry made on the day of the scrap goes (unless it fell on the schedule\'s own date), the schedule is planned again as the card is, the scrap entry is cancelled and the status is worked out again. 400 `ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED` when the card is not scrapped. Needs `doc.asset.restore` and what cancelling a journal entry needs.' +
          RECEIPT_NOTE,
        operationId: 'restoreAsset',
        responses: {
          '200': dataResponse(Done),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', EmptyBody),
      async (context) => {
        const { id: assetId } = context.req.valid('param');
        await need(context, 'restore');
        const card = await readable(context, assetId);
        const done = await once(
          context,
          'accounting.assetRestore',
          { id: assetId },
          'restore',
          async () => {
            await translate(() => restoreAsset(deps(context), assetId));
            await audited('asset.restore', assetId, text(card.number), {});
            return { id: assetId, journalEntry: null };
          },
        );
        return context.json({ data: done });
      },
    );

    router.post(
      '/accounting/assets/:id/split',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Split an asset',
        description:
          'The "Tách tài sản" button (`split_asset`, mapper.py:195): `quantity` is the part that is left, it becomes a new approved card (`splitFrom` names this one) and this card keeps the rest; every amount is scaled by the share and both schedules are the rows of the old one scaled by the share, and a depreciation entry already booked is shared by both cards. The card must be approved and not Sold, Scrapped or Capitalized; `quantity` is above 0 and below the quantity of the card. Approving a sales invoice that sells part of a card splits it by itself. Needs update of the asset and create of the asset.' +
          RECEIPT_NOTE,
        operationId: 'splitAsset',
        responses: {
          '200': dataResponse(Split),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', SplitBody),
      async (context) => {
        const { id: assetId } = context.req.valid('param');
        const body = context.req.valid('json');
        await need(context, 'update');
        await need(context, 'create');
        const card = await readable(context, assetId);
        const caller = callerOf(context);
        const done = await once(
          context,
          'accounting.assetSplit',
          { id: assetId, ...body },
          'update',
          async () => {
            const result = await translate(() =>
              splitAsset(
                {
                  database: connection,
                  documents,
                  posting: () => app.container.resolve(postingServiceToken),
                  caller,
                },
                assetId,
                body.quantity,
              ),
            );
            await audited('asset.split', assetId, text(card.number), {
              quantity: body.quantity,
              newAsset: result.id,
            });
            return result;
          },
        );
        return context.json({ data: done });
      },
    );

    router.post(
      '/accounting/purchaseInvoices/:id/makeAssets',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Make the asset cards of a purchase invoice',
        description:
          'The cards an approved purchase invoice should have made (`auto_make_assets`) and has not: for each row of an item that creates assets automatically, one draft card for each unit that has none, linked to the row. Rows of items that do not create assets automatically, and units that already have a card, are left alone. Answers the ids of the cards made. Needs create of the asset and view of the invoice.' +
          RECEIPT_NOTE,
        operationId: 'makePurchaseInvoiceAssets',
        responses: {
          '200': dataResponse(Made),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', EmptyBody),
      async (context) => {
        const { id: invoiceId } = context.req.valid('param');
        const caller = callerOf(context);
        await need(context, 'create');
        await translate(() =>
          documents().get(caller, 'purchaseInvoice', invoiceId),
        );
        const done = await once(
          context,
          'accounting.purchaseInvoiceMakeAssets',
          { id: invoiceId },
          'create',
          async () => ({
            assets: await translate(() =>
              makeAssets(
                {
                  database: connection,
                  documents,
                  callerFor: () => caller,
                  log: () => undefined,
                },
                invoiceId,
                caller.userId,
              ),
            ),
          }),
        );
        return context.json({ data: done });
      },
    );

    return router;
  });

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}
