import type { Knex } from 'knex';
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
import { registerBoardReader } from '../home-board/readers.js';
import { z } from 'zod';

import { ASSET } from '../accounting/asset-types.js';
import { auditServiceToken } from '../audit/service.js';
import { assetsBoard } from '../assets/board.js';
import { cardMoves, movementCards } from '../assets/card-moves.js';
import { declareCost } from '../assets/declare-cost.js';
import { ASSETS_REPORTS } from '../assets/access.js';
import { assetsByLocation, maintenanceDue } from '../assets/reports.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { booksOff } from '../features/company-access.js';
import {
  claimReceipt,
  finishReceipt,
  markReplayed,
  operationReceipt,
  receiptCall,
  releaseReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { excelServiceToken } from '../excel/service.js';
import { callerOf, translate } from './documents.js';
import { excelTranslate, actorOf } from './excel.js';

const tags = ['Assets'];
const DOMAIN = 'assets';
const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const paging = {
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
};

export const ByLocationBody = z
  .object({
    location: id.optional(),
    assetCategory: id.optional(),
    custodian: id.optional(),
    assetStatus: z.string().min(1).max(32).optional(),
    ...paging,
  })
  .strict();
export const MaintenanceDueBody = z
  .object({
    withinDays: z.number().int().min(0).max(3650).optional(),
    onlyOverdue: z.boolean().optional(),
    team: id.optional(),
    assignee: id.optional(),
    assetCategory: id.optional(),
    ...paging,
  })
  .strict();
const DeclareBody = z
  .object({
    netPurchaseAmount: z.number().gt(0).max(1e15),
    openingAccumulatedDepreciation: z.number().min(0).max(1e15).default(0),
    openingNumberOfBookedDepreciations: z
      .number()
      .int()
      .min(0)
      .max(100_000)
      .default(0),
    calculateDepreciation: z.boolean(),
    depreciationStartDate: day.optional(),
    costCenter: id.optional(),
  })
  .strict();

const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

/**
 * `/api/assets/*`: what Tài sản answers with Kế toán on or off (docs/design/tai-san-khong-ke-toan.md, 3.2): the two equipment
 * reports, which carry no amount, and the options of their filters. Every route installs `auth.required()` and asks for
 * `assets.reports` view. "Khai nguyên giá" needs Kế toán on and update of the card. (`GET assets/defaults` is in
 * `accounting-assets.ts`.)
 */
export const assetsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const knex = async (): Promise<Knex> => connection().client<Knex>();

    const needsReports = async (context: Context): Promise<void> => {
      const allowed = await (
        context.var as unknown as {
          authz: { can: (check: unknown) => Promise<boolean> };
        }
      ).authz.can({
        resource: { type: 'settings', id: ASSETS_REPORTS.id },
        action: 'view',
      });
      if (!allowed)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ASSETS_REPORTS_FORBIDDEN',
          domain: DOMAIN,
          message: `Needs ${ASSETS_REPORTS.id} view.`,
        });
    };

    const read = <S extends z.ZodTypeAny>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      schema: S,
      work: (body: z.infer<S>) => Promise<unknown>,
    ): void => {
      router.post(
        `/assets/reports/${path}`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description: `${description} Needs \`assets.reports\` view.`,
          operationId,
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('json', schema),
        async (context) => {
          await needsReports(context);
          const body = context.req.valid('json' as never) as z.infer<S>;
          return context.json({ data: await work(body) });
        },
      );
    };

    read(
      'byLocation',
      'Equipment by place of use',
      'The approved cards, grouped by place of use (`location`, with everything below it when a place is filtered), with the holder, the category, the serial number, the maker, the date it came into use and its status; `groups` counts the cards of every place. No amount.',
      'getAssetsByLocation',
      ByLocationBody,
      async ({ page, limit, ...filters }) =>
        assetsByLocation(await knex(), clean({ ...filters, page, limit })),
    );
    read(
      'maintenanceDue',
      'Maintenance due and overdue',
      'The tasks of the maintenance schedules whose next due date falls within `withinDays` (30 by default) or is already past, the nearest first, with the days left, the assignee and the last completion; `overdue` counts the late ones. `onlyOverdue` keeps those. ERPNext\'s report "Asset Maintenance".',
      'getAssetMaintenanceDue',
      MaintenanceDueBody,
      async ({ page, limit, ...filters }) =>
        maintenanceDue(await knex(), clean({ ...filters, page, limit })),
    );

    router.post(
      '/assets/reports/export',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Queue the Excel file or the PDF of an equipment report',
        description:
          'The same rows as the screen for the same filters (every row, at most 50,000), written in the background like every export (the jobs service): answers 202 with the task; poll `GET /api/excel/tasks/:id`, then download its file. `format` is `xlsx` or `pdf` (the print). No amount. Needs `assets.reports` view. ' +
          RECEIPT_NOTE,
        operationId: 'startAssetReportExport',
        responses: { '202': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'json',
        z
          .object({
            report: z.enum(['byLocation', 'maintenanceDue']),
            filters: z.record(z.string(), z.string().max(200)).default({}),
            language: z.enum(['vi', 'en', 'zh']).default('vi'),
            format: z.enum(['xlsx', 'pdf']).default('xlsx'),
          })
          .strict(),
      ),
      async (context) => {
        await needsReports(context);
        const body = context.req.valid('json');
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await excelTranslate(() =>
          app.container
            .resolve(excelServiceToken)
            .startAssetExport(actor, body, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.get(
      '/assets/reports/options/:kind',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary:
          'Places, categories or teams for the filters of the equipment reports',
        description:
          'Twenty places (`location`), asset categories (`assetCategory`) or maintenance teams (`maintenanceTeam`) that match `search`, or the ones `ids` names (comma-separated, at most 100). Needs `assets.reports` view.',
        operationId: 'listAssetsReportOptions',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator(
        'param',
        z
          .object({
            kind: z.enum(['location', 'assetCategory', 'maintenanceTeam']),
          })
          .strict(),
      ),
      apiValidator(
        'query',
        z
          .object({
            search: z.string().max(100).optional(),
            ids: z.string().max(4000).optional(),
          })
          .strict(),
      ),
      async (context) => {
        await needsReports(context);
        const { kind } = context.req.valid('param');
        const { search, ids: wanted } = context.req.valid('query');
        const table = {
          location: 'locations',
          assetCategory: 'asset_categories',
          maintenanceTeam: 'maintenance_teams',
        }[kind];
        const named = wanted?.split(',').filter(Boolean).slice(0, 100);
        const words = (search ?? '')
          .toLowerCase()
          .split(/\s+/u)
          .filter(Boolean)
          .slice(0, 5);
        const rows: { id: unknown; name: unknown }[] = await (
          await knex()
        )(table)
          .select('id', 'name')
          .modify((query) => {
            if (named?.length) query.whereIn('id', named);
            else {
              query.orderBy('name').limit(20);
              for (const word of words)
                query.whereRaw('lower(name) like ?', [`%${word}%`]);
            }
          });
        return context.json({
          data: rows.map((row) => ({
            id: textOf(row.id),
            name: textOf(row.name),
          })),
        });
      },
    );

    /** The board, as the route answers it and as the home page reads it (`server/home-board/readers.ts`). */
    const readBoard = async (context: Context, step: string | undefined) => {
      return translate(async () => {
        const board = await assetsBoard(
          {
            documents: app.container.resolve(documentServiceToken),
            connection: app.container
              .resolve(databaseManagerToken)
              .connection(),
          },
          callerOf(context),
          step as Parameters<typeof assetsBoard>[2],
        );
        if (!board)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'You may not view any equipment.',
          });
        return board;
      });
    };
    registerBoardReader('assets', readBoard);

    router.get(
      '/assets/home/board',
      auth.required(),
      authz.middleware(),
      apiValidator(
        'query',
        z
          .object({
            step: z.enum(['places', 'drafts', 'movements']).optional(),
          })
          .strict(),
      ),
      describeRoute({
        tags,
        summary:
          'The overview of Tài sản: the equipment by place and what is not yet confirmed',
        description:
          'Cards and movements are read by the view scope of the person; a list they may not see is left out. No money.',
        operationId: 'getAssetsHomeBoard',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({
          data: await readBoard(context, context.req.valid('query').step),
        }),
    );

    router.get(
      '/assets/movement-cards',
      auth.required(),
      authz.middleware(),
      apiValidator(
        'query',
        z.object({ ids: z.string().min(1).max(8000) }).strict(),
      ),
      describeRoute({
        tags,
        summary:
          'The machines and places of the movements of one page of the list',
        description:
          'At most 100 ids, comma separated. Movements outside the view scope of the person are left out. No money.',
        operationId: 'listAssetMovementCards',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      async (context) => {
        const ids = context.req.valid('query').ids.split(',').slice(0, 100);
        const data = await translate(() =>
          movementCards(
            {
              documents: app.container.resolve(documentServiceToken),
              connection: connection(),
            },
            callerOf(context),
            ids,
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/assets/:id/movements',
      auth.required(),
      authz.middleware(),
      apiValidator('param', z.object({ id }).strict()),
      describeRoute({
        tags,
        summary: 'The movements of one card with the places and holders',
        description:
          'Newest first, cancelled ones included: where the card was and went, who held it before and after. The card and the movements are read by the view scope of the person. No money.',
        operationId: 'listAssetCardMovements',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      async (context) => {
        const data = await translate(() =>
          cardMoves(
            {
              documents: app.container.resolve(documentServiceToken),
              connection: connection(),
            },
            callerOf(context),
            context.req.valid('param').id,
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/assets/:id/declareCost',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Declare the cost of a card made while Kế toán was off',
        description:
          'The "Khai nguyên giá" button: an approved card that has no cost is given its net purchase amount, the depreciation already booked before (`openingAccumulatedDepreciation`, `openingNumberOfBookedDepreciations`) and, with `calculateDepreciation`, the first day of depreciation (`depreciationStartDate`, today by default), as ERPNext enters an existing asset. Nothing is booked and no earlier period is depreciated. Once only (400 `ACCOUNTING_ASSET_DECLARE_NOT_ALLOWED` after). 404 `FEATURE_OFF` while Kế toán is off. Needs update of the card. ' +
          RECEIPT_NOTE,
        operationId: 'declareAssetCost',
        responses: {
          '200': dataResponse(z.object({ id })),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', z.object({ id }).strict()),
      apiValidator('json', DeclareBody),
      async (context) => {
        const { id: assetId } = context.req.valid('param');
        const body = context.req.valid('json');
        if (await booksOff(app))
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'FEATURE_OFF',
            domain: DOMAIN,
            message: 'Not found.',
          });
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const type = app.container.resolve(documentRegistryToken).get(ASSET);
        const need = async (): Promise<void> => {
          if (
            !type ||
            (await documents.roleScope(caller, type, 'update')) === false
          )
            throw new ApiError({
              status: 'PERMISSION_DENIED',
              reason: 'ACTION_DENIED',
              domain: DOMAIN,
              message: `You may not update ${ASSET}.`,
            });
        };
        await need();
        // The card, read as the caller: its data scope applies (a card they cannot see is a 404).
        await translate(() => documents.assertCanView(caller, ASSET));
        const card = await translate(() =>
          documents.get(caller, ASSET, assetId),
        );
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'assets.declareCost',
          input: { id: assetId, ...body },
          authorize: need,
        })!;
        const db = connection();
        const claim = await claimReceipt<{ id: string }>(db, call);
        if (!claim.owned) {
          markReplayed(context, receipt);
          return context.json({ data: claim.value });
        }
        try {
          await translate(() =>
            db.transaction(async (tx) => {
              await declareCost(tx, assetId, body);
              await app.container.resolve(auditServiceToken).record(tx, {
                category: 'data',
                action: 'asset.declareCost',
                objectType: ASSET,
                objectId: assetId,
                ...(typeof card.number === 'string'
                  ? { objectLabel: card.number }
                  : {}),
                changes: { details: body },
              });
            }),
          );
          const done = { id: assetId };
          await finishReceipt(db, call, done);
          return context.json({ data: done });
        } catch (error) {
          await releaseReceipt(db, call).catch(() => undefined);
          throw error;
        }
      },
    );

    return router;
  });
