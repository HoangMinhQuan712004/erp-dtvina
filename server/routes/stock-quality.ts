import { authenticationToken, userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken, type AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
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

import { companyToday } from '../accounting/company-today.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { INSPECTED_KEYS, QUALITY_INSPECTION } from '../stock/quality-documents.js';
import { qualitySummary, voucherState } from '../stock/quality-report.js';
import { reachFor } from '../stock/reports-reach.js';
import { callerOf, translate } from './documents.js';

/**
 * Quality inspection (K57c; docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md, part A), under `/api/stock/quality/`; the whole path
 * closes with the `qualityInspection` switch (404 `FEATURE_OFF`). The inspections, parameters and templates are records of the document
 * API (`/api/documents/qualityInspection/records`, …); this adds what the records cannot answer:
 * - `voucher`: the rows of a purchase receipt, a purchase invoice or a stock entry with their inspection and what holds the approval back;
 * - `summary`: Tóm tắt kiểm tra chất lượng, the approved inspections of a period.
 * Each path owns its check: the caller reads the voucher, or holds `view` of the inspection.
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const authzOf = (context: Context) => (context.var as unknown as { authz: AuthorizationContext }).authz;

const Any = z.record(z.string(), z.unknown());
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const VoucherQuery = z.object({ type: z.enum(INSPECTED_KEYS as [string, ...string[]]), id: z.string().min(1).max(64), v: z.string().max(20).optional() }).strict();
const SummaryQuery = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    result: z.enum(['Accepted', 'Rejected']).optional(),
    itemCode: z.string().min(1).max(64).optional(),
    inspectedBy: z.string().min(1).max(64).optional(),
  })
  .strict();

export const stockQualityRoutes: AppApiRouteContribution<Application> = defineApiRoutes((app) => {
  const router = new Hono();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  const database = () => app.container.resolve(databaseManagerToken).connection();
  const documents = () => app.container.resolve(documentServiceToken);

  router.use('/stock/quality/*', auth.required(), authz.middleware());

  router.get(
    '/stock/quality/voucher',
    describeRoute({
      tags,
      summary: 'The inspection state of the rows of a voucher',
      description:
        'For a purchase receipt, a purchase invoice or a stock entry the caller may read: whether it is inspected at all (a return, an invoice that moves no stock and a stock entry without `inspectionRequired` are not), and for each row whether it must be, the inspection it holds (number, approved or draft, accepted or rejected), what holds the approval back (`required`, `notSubmitted`, `rejected`, `reference`, each with whether it blocks under the Thiết lập kho boxes), and for a row that must be inspected the last six inspections of the item.',
      operationId: 'stockQualityVoucher',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('query', VoucherQuery),
    async (context) => {
      const { type, id } = context.req.valid('query');
      // Reading the voucher is the permission: the scope of the person over it applies.
      await translate(() => documents().get(callerOf(context), type, id));
      const state = await translate(() => voucherState(database(), type, id));
      if (!state)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'RECORD_NOT_FOUND',
          domain: 'accounting',
          message: 'The voucher does not exist.',
        });
      return context.json({ data: state });
    },
  );

  router.get(
    '/stock/quality/summary',
    describeRoute({
      tags,
      summary: 'Tóm tắt kiểm tra chất lượng',
      description:
        'The approved quality inspections of a period (this month by default), oldest first, with the count accepted and rejected and, for an empty answer, how many items are flagged for inspection (ERPNext Quality Inspection Summary: filters from, to, status, item and inspector).',
      operationId: 'stockQualitySummary',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('query', SummaryQuery),
    async (context) => {
      const type = app.container.resolve(documentRegistryToken).get(QUALITY_INSPECTION);
      const decision = await authzOf(context).authorize({
        resource: { type: 'composite', id: type?.compositeId ?? `doc.${QUALITY_INSPECTION}` },
        action: 'view',
      });
      if (decision.effect === 'deny')
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not view quality inspections.',
        });
      const query = context.req.valid('query');
      const today = companyToday();
      const from = query.from ?? `${today.slice(0, 8)}01`;
      const to = query.to ?? today;
      if (from > to)
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'RANGE_INVALID',
          domain: 'accounting',
          message: 'The first day is after the last.',
        });
      const reach = await reachFor(documents(), callerOf(context));
      if (!reach)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not view items.',
        });
      const summary = await translate(() =>
        qualitySummary(database(), reach, {
          from,
          to,
          ...(query.result ? { result: query.result } : {}),
          ...(query.itemCode ? { itemCode: query.itemCode } : {}),
          ...(query.inspectedBy ? { inspectedBy: query.inspectedBy } : {}),
        }),
      );
      const ids = [...new Set(summary.rows.map((row) => row.inspectedBy).filter((one): one is string => Boolean(one)))].slice(0, 200);
      const names: Record<string, string> = {};
      if (ids.length && app.container.has(userAdministrationServiceToken)) {
        const page = await app.container.resolve(userAdministrationServiceToken).list({ userIds: ids, pageSize: 200, kind: 'all' });
        for (const user of page.items) names[user.id] = user.name;
      }
      return context.json({ data: { from, to, ...summary, names } });
    },
  );

  return router;
});
