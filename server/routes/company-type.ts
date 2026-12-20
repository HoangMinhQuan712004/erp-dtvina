import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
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
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  INDUSTRIES,
  REVENUE_BANDS,
  type RevenueBand,
} from '../company-type/presets.js';
import {
  CompanyTypeError,
  companyTypeServiceToken,
} from '../company-type/service.js';
import { COMPANY_TYPE_SETTINGS } from '../providers/company-type.js';

const tags = ['Company type'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Industry = z.enum(INDUSTRIES);
const Fields = z.object({
  industries: z.array(Industry).min(1).max(4),
  primaryIndustry: Industry.nullable(),
  scale: z.enum(['household', 'micro', 'company']),
  regime: z.enum(['tt152', 'tt58', 'tt133', 'tt99']),
  employeesBand: z.enum(['upTo10', 'over10']).nullable(),
  revenueBand: z.enum(REVENUE_BANDS as [RevenueBand, ...RevenueBand[]]).nullable(),
  capitalOver3: z.boolean().nullable(),
  selfBooked: z.boolean().nullable(),
  incomeTaxBasis: z.enum(['profit', 'revenue']).nullable(),
  incomeTaxBasisFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u)
    .nullable(),
});
const View = z.object({
  version: z.number(),
  type: Fields.extend({
    source: z.enum(['chosen', 'inferred', 'preset']),
    applied: z.array(z.string()),
    appliedAt: z.string().nullable(),
    updatedAt: z.string(),
    updatedById: z.string().nullable(),
  }).nullable(),
});
const SaveInput = Fields.extend({ version: z.number().int().min(0) }).strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const allowed = (action: 'read' | 'update') =>
  createMiddleware(async (context, next) => {
    if (
      !(await authzOf(context).can({
        resource: { type: 'settings', id: COMPANY_TYPE_SETTINGS.id },
        action,
      }))
    )
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'COMPANY_TYPE_FORBIDDEN',
        domain: 'companyType',
        message: `Needs ${COMPANY_TYPE_SETTINGS.id} ${action}.`,
      });
    await next();
  });

/**
 * `/api/erp/company-type`: the company's type, read and written with `erp.companyType` (docs/design/loai-cong-ty-plan.md, đợt 2).
 * Mounting authenticates nothing: the path installs its own checks.
 */
export const companyTypeRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(companyTypeServiceToken);

    router.use('/erp/company-type', auth.required(), authz.middleware());

    router.get(
      '/erp/company-type',
      allowed('read'),
      describeRoute({
        tags,
        summary: 'The company type',
        description: `Industries, scale, books and the answers behind them. \`type\` is null while the company has none; \`version\` is 0 then. Needs \`${COMPANY_TYPE_SETTINGS.id}\` read.`,
        operationId: 'getCompanyType',
        responses: { '200': dataResponse(View), ...errors },
      }),
      async (context) => context.json({ data: await service().read() }),
    );

    router.put(
      '/erp/company-type',
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Save the company type',
        description: `Replaces the type. \`version\` is the one read: 409 \`COMPANY_TYPE_STALE\` when saved meanwhile (which also makes a retry safe). 400 \`COMPANY_TYPE_INVALID\` names the fields in \`error.metadata.issues\`; 409 \`COMPANY_TYPE_SCALE_LOCKED\` or \`COMPANY_TYPE_REGIME_LOCKED\` once the ledger has entries. Written to the audit trail. Needs \`${COMPANY_TYPE_SETTINGS.id}\` update.`,
        operationId: 'updateCompanyType',
        responses: {
          '200': dataResponse(View),
          ...errors,
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('json', SaveInput),
      async (context) => {
        const principal = authzOf(context).identity.principal;
        if (principal.type !== 'user')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'USER_REQUIRED',
            domain: 'companyType',
            message: 'The company type is changed by people.',
          });
        try {
          return context.json({
            data: await service().save(principal.id, context.req.valid('json')),
          });
        } catch (error) {
          if (!(error instanceof CompanyTypeError)) throw error;
          throw new ApiError({
            status:
              error.code === 'COMPANY_TYPE_INVALID'
                ? 'INVALID_ARGUMENT'
                : 'ABORTED',
            reason: error.code,
            domain: 'companyType',
            message: error.message,
            metadata: error.details,
          });
        }
      },
    );

    return router;
  });
