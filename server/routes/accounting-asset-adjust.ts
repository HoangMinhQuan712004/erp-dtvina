import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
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
  ASSET_CAPITALIZATION,
  ASSET_REPAIR,
  ASSET_VALUE_ADJUSTMENT,
} from '../accounting/asset-adjust-names.js';
import {
  repairExpenseAccounts,
  unallocatedRepairCost,
} from '../accounting/asset-adjust.js';
import { fixedAssetAccountOf } from '../accounting/asset-purchase.js';
import { disposalValues } from '../accounting/asset-sale.js';
import { readAsset, readBooks } from '../accounting/asset-schedule.js';
import { readCompany } from '../accounting/company.js';
import { AccountingError } from '../accounting/errors.js';
import { numberOf } from '../accounting/posting-math.js';
import { documentServiceToken } from '../documents/service.js';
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

const Defaults = z.object({
  currentAssetValue: z.number(),
  costCenter: z.string().nullable(),
  assetCategory: z.string().nullable(),
  financeBooks: z.array(z.string().nullable()),
});
const RepairAccounts = z.object({
  accounts: z.array(z.object({ expenseAccount: z.string(), available: z.number() })),
});
const Consumed = z.object({
  assetName: z.string().nullable(),
  itemCode: z.string().nullable(),
  assetValue: z.number(),
  assetGrossValue: z.number(),
  fixedAssetAccount: z.string().nullable(),
  isComponent: z.boolean(),
});

/**
 * The readings the screens of the value adjustment, the repair and the capitalisation fill their rows from (B20-4,
 * docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8): the value of a card in a book, the expense accounts of a purchase invoice with
 * what no other repair has taken, the cost and the value left of a card to consume. They write nothing. Mounting authenticates
 * nothing: each route installs `auth.required()` and asks for what the document it serves asks for (to read its type).
 */
export const accountingAssetAdjustRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () => app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const guard = async (context: Parameters<typeof callerOf>[0], type: string) =>
      translate(() => documents().assertCanView(callerOf(context), type));
    const missing = (message: string): never => {
      throw new AccountingError('ACCOUNTING_ASSET_NOT_FOUND', message, 'asset');
    };

    router.get(
      '/accounting/assets/:id/valueAdjustmentDefaults',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What a value adjustment of an asset starts from',
        description:
          'The value of the card in the book named by `financeBook` (the first book when none), its category and the cost center of the depreciation of the company. The form shows them and works the difference out as the person types the new value. Needs to read the value adjustments.',
        operationId: 'assetValueAdjustmentDefaults',
        responses: { '200': dataResponse(Defaults), ...errors },
      }),
      apiValidator('param', z.object({ id }).strict()),
      apiValidator('query', z.object({ financeBook: id.optional(), date: date.optional() }).strict()),
      async (context) => {
        await guard(context, ASSET_VALUE_ADJUSTMENT);
        const { id: assetId } = context.req.valid('param');
        const query = context.req.valid('query');
        const out = await translate(async () => {
          const db = connection();
          const asset = (await readAsset(db, assetId)) ?? missing('The asset does not exist.');
          const books = await readBooks(db, assetId);
          const book = books.find((item) => item.financeBook === (query.financeBook ?? null)) ?? books[0];
          const company = await readCompany(db);
          return {
            currentAssetValue: asset.calculateDepreciation
              ? numberOf(book?.raw.valueAfterDepreciation ?? asset.valueAfterDepreciation)
              : asset.valueAfterDepreciation,
            costCenter: company.depreciationCostCenter,
            assetCategory: asset.assetCategory,
            financeBooks: books.map((item) => item.financeBook),
          };
        });
        return context.json({ data: out });
      },
    );

    router.get(
      '/accounting/assetRepairs/purchaseInvoiceAccounts',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The expense accounts of a purchase invoice a repair can take',
        description:
          'The expense accounts of the rows of the approved purchase invoice that are neither stock nor a fixed asset, each with what the invoice booked to it less what the other approved repairs took (`exclude` is the repair being edited). Needs to read the asset repairs.',
        operationId: 'assetRepairInvoiceAccounts',
        responses: { '200': dataResponse(RepairAccounts), ...errors },
      }),
      apiValidator('query', z.object({ purchaseInvoice: id, exclude: id.optional() }).strict()),
      async (context) => {
        await guard(context, ASSET_REPAIR);
        const query = context.req.valid('query');
        const accounts = await translate(async () => {
          const db = connection();
          const list: { expenseAccount: string; available: number }[] = [];
          for (const account of await repairExpenseAccounts(db, query.purchaseInvoice))
            list.push({
              expenseAccount: account,
              available: await unallocatedRepairCost(db, query.purchaseInvoice, account, query.exclude ?? null),
            });
          return list;
        });
        return context.json({ data: { accounts } });
      },
    );

    router.get(
      '/accounting/assetCapitalizations/consumedAsset',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The cost and the value left of a card to consume',
        description:
          'What a row of a capitalization shows for the card: its cost, its value left (in the book named by `financeBook`) and its fixed-asset account; a composite component credits nothing of its own (`isComponent`). The value on the day of the approval is worked out again when the document is approved. Needs to read the asset capitalizations.',
        operationId: 'assetCapitalizationConsumedAsset',
        responses: { '200': dataResponse(Consumed), ...errors },
      }),
      apiValidator('query', z.object({ asset: id, financeBook: id.optional() }).strict()),
      async (context) => {
        await guard(context, ASSET_CAPITALIZATION);
        const query = context.req.valid('query');
        const out = await translate(async () => {
          const db = connection();
          const asset = (await readAsset(db, query.asset)) ?? missing('The asset does not exist.');
          const values = await disposalValues(db, asset, query.financeBook ?? null, 0);
          return {
            assetName: (asset.row.assetName as string | null) ?? null,
            itemCode: (asset.row.itemCode as string | null) ?? null,
            assetValue: values.value,
            assetGrossValue: values.gross,
            fixedAssetAccount: asset.assetCategory ? await fixedAssetAccountOf(db, asset.assetCategory) : null,
            isComponent: asset.assetType === 'compositeComponent',
          };
        });
        return context.json({ data: out });
      },
    );

    return router;
  });
