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
  defaultBooks,
  readAssetItem,
  readCategory,
} from '../accounting/asset-rules.js';
import { ASSET } from '../accounting/asset-types.js';
import { booksOff } from '../features/company-access.js';
import { readCompany } from '../accounting/company.js';
import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const Query = z
  .object({
    itemCode: z.string().min(1).max(64),
    netPurchaseAmount: z.coerce.number().min(0).max(1e15).default(0),
  })
  .strict();
const Defaults = z.object({
  itemCode: z.string(),
  itemName: z.string(),
  assetCategory: z.string(),
  nonDepreciableCategory: z.boolean(),
  enableCwipAccounting: z.boolean(),
  defaultFinanceBook: z.string().nullable(),
  calculateDepreciation: z.boolean(),
  financeBooks: z.array(z.record(z.string(), z.unknown())),
});

/**
 * What the form of an asset card needs beyond `/api/documents` (B20-1, gd3-tai-san.md 2.2): what a card takes from its item and the item's
 * category (`get_item_details`, asset.py:1281): the category, the company's default finance book, and the rows of the books with the
 * salvage value worked out from the net purchase amount. The card itself is read and written through `/api/documents`. Mounting
 * authenticates nothing: the route installs `auth.required()` and asks for create of the card.
 */
export const accountingAssetRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    router.get(
      '/assets/defaults',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What a new asset card takes from its item',
        description:
          "For a fixed asset item: its asset category, whether the category is non-depreciable or books capital work in progress, the company's default finance book, and the depreciation book rows of the category as a new card takes them (the salvage value is the category's percentage of `netPurchaseAmount`; the start date is the category's or today's). 404 for an unknown item and 400 for an item that is not a fixed asset. Needs create of the asset card.",
        operationId: 'getAssetDefaults',
        responses: { '200': dataResponse(Defaults), ...errors },
      }),
      apiValidator('query', Query),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const found = app.container.resolve(documentRegistryToken).get(ASSET);
        if (
          !found ||
          (await documents().roleScope(caller, found, 'create')) === false
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: `You may not create ${ASSET}.`,
          });
        const db = connection();
        const item = await readAssetItem(db, query.itemCode);
        if (!item)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The item does not exist.',
          });
        const category = item.assetCategory
          ? await readCategory(db, item.assetCategory)
          : undefined;
        if (!item.isFixedAsset || !category)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ACCOUNTING_ASSET_ITEM_NOT_FIXED',
            domain: 'accounting',
            message: 'The item is not a fixed asset item with an asset category.',
          });
        const company = await readCompany(db);
        const books =
          category.nonDepreciableCategory || (await booksOff(app))
          ? []
          : defaultBooks(category, numberOf(query.netPurchaseAmount), companyToday());
        return context.json({
          data: {
            itemCode: item.id,
            itemName: item.name,
            assetCategory: category.id,
            nonDepreciableCategory: category.nonDepreciableCategory,
            enableCwipAccounting: category.enableCwipAccounting,
            defaultFinanceBook: company.defaultFinanceBook,
            calculateDepreciation: books.length > 0,
            financeBooks: books,
          },
        });
      },
    );

    return router;
  });
