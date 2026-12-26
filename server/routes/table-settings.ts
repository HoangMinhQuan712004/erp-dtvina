import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  TABLE_ID_PATTERN,
  TableSettings,
  tableSettingsServiceToken,
} from '../providers/table-settings.js';

const userOf = (context: Context): string => {
  const id = (context.var as { auth?: { user?: { id?: unknown } } }).auth?.user
    ?.id;
  if (typeof id !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'tableSettings',
      message: 'Sign in to keep table settings.',
    });
  return id;
};

const tableIdOf = (context: Context): string => {
  const tableId = context.req.param('tableId') ?? '';
  if (!TABLE_ID_PATTERN.test(tableId))
    throw new ApiError({
      status: 'INVALID_ARGUMENT',
      reason: 'INVALID_TABLE_ID',
      domain: 'tableSettings',
      message: 'The table id is not valid.',
    });
  return tableId;
};

/**
 * `/api/me/tableSettings/:tableId`: the caller's own column settings of one table (docs/design/table.md). The route
 * takes no user id, so nobody reads or writes another person's settings; signing in is the only permission.
 */
export const tableSettingsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const settings = () => app.container.resolve(tableSettingsServiceToken);
    router.use('/me/tableSettings/*', auth.required());

    router.use('/me/savedTableSettings', auth.required());
    router.get(
      '/me/savedTableSettings',
      describeRoute({
        tags: ['Table settings'],
        summary:
          "Read all the caller's saved table and drawer settings at once",
        description: '`data` maps a table id to its settings.',
        operationId: 'listSavedTableSettings',
        responses: {
          '200': dataResponse(z.record(z.string(), TableSettings)),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) =>
        context.json({ data: await settings().all(userOf(context)) }),
    );

    router.get(
      '/me/tableSettings/:tableId',
      describeRoute({
        tags: ['Table settings'],
        summary: "Read the caller's column settings of a table",
        description: '`data` is `null` until the caller changes the table.',
        operationId: 'getTableSettings',
        responses: {
          '200': dataResponse(TableSettings.nullable()),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) =>
        context.json({
          data: await settings().get(userOf(context), tableIdOf(context)),
        }),
    );

    router.put(
      '/me/tableSettings/:tableId',
      describeRoute({
        tags: ['Table settings'],
        summary: "Replace the caller's column settings of a table",
        operationId: 'setTableSettings',
        responses: {
          '204': emptyResponse('Saved.'),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', TableSettings),
      async (context) => {
        await settings().set(
          userOf(context),
          tableIdOf(context),
          context.req.valid('json'),
        );
        return context.body(null, 204);
      },
    );

    router.delete(
      '/me/tableSettings/:tableId',
      describeRoute({
        tags: ['Table settings'],
        summary:
          "Reset a table to the columns its code declares (removes the caller's settings)",
        operationId: 'resetTableSettings',
        responses: {
          '204': emptyResponse('Reset.'),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        await settings().reset(userOf(context), tableIdOf(context));
        return context.body(null, 204);
      },
    );

    return router;
  });
