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

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';

import { warningsOf } from '../accounting/cost-center-allocation.js';
import { dimensionOptions, sourceValues } from '../accounting/dimension-options.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { dimensionSourceTypes } from '../accounting/dimension-sources.js';
import {
  ALLOCATION_TYPE,
  DIMENSION_TYPE,
} from '../accounting/dimension-types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Options = z
  .object({
    /** The voucher type whose form asks: the caller needs view on it. */
    forType: z.string().min(1).max(64),
    search: z.string().max(200).optional(),
    ids: z.string().max(4000).optional(),
  })
  .strict();
/** A dimension is named by the `fieldname` of its column. */
const Fieldname = z
  .object({ fieldname: z.string().regex(/^[a-z][a-z0-9]{0,39}$/u) })
  .strict();

/** The report filters name a cell: `project` or the `fieldname` of a dimension. */
const FilterName = z
  .object({ name: z.string().regex(/^[a-z][a-z0-9]{0,39}$/u) })
  .strict();
const FilterOptions = z
  .object({
    search: z.string().max(200).optional(),
    ids: z.string().max(4000).optional(),
  })
  .strict();

const SourceType = z.object({ type: z.string().min(1).max(64) }).strict();

const Warnings = z
  .object({
    mainCostCenter: z.string().min(1).max(64),
    validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
    /** The allocation being edited, left out of the "later" search. */
    exceptId: z.string().min(1).max(64).optional(),
  })
  .strict();

/**
 * What the screens of the dimensions and of the cost centre allocation need beyond the generic `/api/documents/...` routes: the
 * catalogs a dimension can be made of (the "Dimension" box of the form) and the warning ERPNext shows when an allocation of the
 * same centre starts later (`validate_backdated_allocation`). Mounting authenticates nothing: each route installs `auth.required()`
 * and asks for view on the type it serves.
 */
export const accountingDimensionRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/dimensions/sources',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The catalogs a dimension can be made of',
        description:
          'Every catalog that is not part of the books (not an account, cost centre, fiscal year, project, dimension, filter, period or allocation), by `type` with its `title` key. 403 `ACTION_DENIED` without view on the Accounting Dimension type.',
        operationId: 'listDimensionSources',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                type: z.string(),
                title: z.string(),
                subsystem: z.string(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) => {
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(callerOf(context), DIMENSION_TYPE),
        );
        return context.json({
          data: dimensionSourceTypes(app.container.resolve(documentRegistryToken)),
        });
      },
    );

    router.get(
      '/accounting/dimensions/:fieldname/options',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values of an accounting dimension',
        description:
          'The records in use of the catalog the dimension with that `fieldname` names, by code and name, twenty at a time (`search`), or the comma-separated `ids` a form already holds. For a voucher form: the caller needs view on `forType`, the voucher type, and not on the catalog itself, as every picker of a form. 404 `ACCOUNTING_DIMENSION_NOT_FOUND` when no dimension has that `fieldname` or it is off.',
        operationId: 'listDimensionValues',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                code: z.string(),
                name: z.string(),
                active: z.boolean(),
              }),
            ),
          ),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', Fieldname),
      apiValidator('query', Options),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(callerOf(context), query.forType),
        );
        const ids = query.ids
          ? [...new Set(query.ids.split(',').filter(Boolean))].slice(0, 100)
          : undefined;
        const found = await dimensionOptions(
          app.container.resolve(databaseManagerToken).connection(),
          app.container.resolve(documentRegistryToken),
          context.req.valid('param').fieldname,
          { search: query.search, ids },
        );
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ACCOUNTING_DIMENSION_NOT_FOUND',
            domain: 'accounting',
            message: 'No accounting dimension is in use with that fieldname.',
          });
        return context.json({ data: found });
      },
    );

    router.get(
      '/accounting/dimensions/sources/:type/options',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values of a catalog a dimension can be made of',
        description:
          'For the default of a dimension and the values of a filter: the records in use of a catalog a dimension can be made of (see `sources`), or of the cost centres (leaf ones) and the projects, by code and name, twenty at a time (`search`), or the comma-separated `ids`. The caller needs view on `forType`, the type whose form asks. 404 `ACCOUNTING_DIMENSION_SOURCE_NOT_FOUND` for any other catalog.',
        operationId: 'listDimensionSourceValues',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                code: z.string(),
                name: z.string(),
                active: z.boolean(),
              }),
            ),
          ),
          '404': apiErrorResponse(404),
          ...errors,
        },
      }),
      apiValidator('param', SourceType),
      apiValidator('query', Options),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(callerOf(context), query.forType),
        );
        const ids = query.ids
          ? [...new Set(query.ids.split(',').filter(Boolean))].slice(0, 100)
          : undefined;
        const found = await sourceValues(
          app.container.resolve(databaseManagerToken).connection(),
          app.container.resolve(documentRegistryToken),
          context.req.valid('param').type,
          { search: query.search, ids },
        );
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ACCOUNTING_DIMENSION_SOURCE_NOT_FOUND',
            domain: 'accounting',
            message: 'That catalog cannot be a dimension.',
          });
        return context.json({ data: found });
      },
    );

    router.get(
      '/accounting/reports/dimensionOptions/:name',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values a report filter can pick for a dimension or the project',
        description:
          'For the Filter panel of the accounting reports: the records in use of the catalog the dimension named by its `fieldname` has, or the projects (`project`), by code and name, twenty at a time (`search`), or the comma-separated `ids` the filter already holds (in use or not). Needs `accounting.reports` view. 404 `ACCOUNTING_DIMENSION_NOT_FOUND` when no dimension has that `fieldname`.',
        operationId: 'listReportDimensionValues',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                code: z.string(),
                name: z.string(),
                active: z.boolean(),
              }),
            ),
          ),
          '403': apiErrorResponse(403),
          '404': apiErrorResponse(404),
          '401': apiErrorResponse(401),
        },
      }),
      apiValidator('param', FilterName),
      apiValidator('query', FilterOptions),
      async (context) => {
        const allowed = await (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz.can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        });
        if (!allowed)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${REPORT_ACCESS.id} view.`,
          });
        const { name } = context.req.valid('param');
        const query = context.req.valid('query');
        const ids = query.ids
          ? [...new Set(query.ids.split(',').filter(Boolean))].slice(0, 100)
          : undefined;
        const connection = app.container.resolve(databaseManagerToken).connection();
        const registry = app.container.resolve(documentRegistryToken);
        const found =
          name === 'project'
            ? await sourceValues(connection, registry, 'project', {
                search: query.search,
                ids,
              })
            : await dimensionOptions(
                connection,
                registry,
                name,
                { search: query.search, ids },
              );
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'ACCOUNTING_DIMENSION_NOT_FOUND',
            domain: 'accounting',
            message: 'No accounting dimension is in use with that fieldname.',
          });
        return context.json({ data: found });
      },
    );

    router.get(
      '/accounting/costCenterAllocations/warnings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The warnings of a cost centre allocation',
        description:
          'For a main cost centre and a `valid_from` (and the allocation being edited, `exceptId`): `FUTURE_ALLOCATION` when an approved allocation of the same centre starts on or after that day, so this one applies up to the day before it. A warning does not stop the save. 403 `ACTION_DENIED` without view on the Cost Center Allocation type.',
        operationId: 'getCostCenterAllocationWarnings',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                reason: z.literal('FUTURE_ALLOCATION'),
                message: z.string(),
                metadata: z.record(z.string(), z.unknown()),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('query', Warnings),
      async (context) => {
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(callerOf(context), ALLOCATION_TYPE),
        );
        const query = context.req.valid('query');
        const warnings = await warningsOf(
          app.container.resolve(databaseManagerToken).connection(),
          {
            id: query.exceptId,
            mainCostCenter: query.mainCostCenter,
            validFrom: query.validFrom,
            lines: [],
          },
        );
        return context.json({ data: warnings });
      },
    );

    return router;
  });
