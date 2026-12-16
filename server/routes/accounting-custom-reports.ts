import { randomUUID } from 'node:crypto';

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
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import type { Knex } from 'knex';
import { z } from 'zod';

import { REPORT_ACCESS } from '../accounting/reports/shared.js';

const tags = ['Accounting custom reports'];
const DOMAIN = 'accounting';
const TABLE = 'accounting_custom_reports';
const reportKey = z
  .string()
  .regex(/^(accounting|stock)\.[A-Za-z0-9._-]{1,110}$/u);

const ListQuery = z.object({ report: reportKey }).strict();
const SaveBody = z
  .object({
    report: reportKey,
    name: z.string().trim().min(1).max(140),
    // The query of the screen (`a=1&b=2`): the filters, without the page and the sort.
    filters: z.string().max(4000),
  })
  .strict();
const anyData = z.record(z.string(), z.unknown());

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/** The reports of the Kho module (`stock.<report>`, K3) are saved the same way and need the grant of Sổ kho instead (`stock.ledger` read). */
async function needs(context: Context, report: string): Promise<string> {
  const authz = authzOf(context);
  const stock = report.startsWith('stock.');
  if (
    !(await authz.can({
      resource: {
        type: 'settings',
        id: stock ? 'stock.ledger' : REPORT_ACCESS.id,
      },
      action: stock ? 'read' : 'view',
    }))
  )
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
      domain: DOMAIN,
      message: `Needs ${REPORT_ACCESS.id} view.`,
    });
  return authz.identity.principal.id;
}

interface Row {
  id: string;
  report_key: string;
  name: string;
  filters: string;
}
const shape = (row: Row) => ({
  id: row.id,
  report: row.report_key,
  name: row.name,
  filters: row.filters,
});

/**
 * `/api/accounting/customReports`: ERPNext's "Save" of a report (`query_report.js` ~2344, `frappe.desk.query_report.save_report`) makes a
 * Custom Report: a site-wide record with the name the person gave, pointing at the report it was saved from, keeping its filters; saving
 * under a name that exists updates it. "Related Reports" lists the ones saved from the same base. Whoever may view the accounting reports
 * may save (ERPNext asks a Report Manager; erp2 has no such role, and the item has the one action, `view`).
 */
export const accountingCustomReportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const knex = async (): Promise<Knex> =>
      app.container.resolve(databaseManagerToken).connection().client<Knex>();

    router.get(
      '/accounting/customReports',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The reports saved from one report ("Related Reports")',
        description:
          'Every Custom Report saved from `report`, by name. Needs `accounting.reports` view.',
        operationId: 'listCustomReports',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const { report } = context.req.valid('query');
        await needs(context, report);
        const rows = (await (
          await knex()
        )(TABLE)
          .select('id', 'report_key', 'name', 'filters')
          .where('report_key', report)
          .orderBy('name')) as Row[];
        return context.json({ data: rows.map(shape) });
      },
    );

    router.post(
      '/accounting/customReports',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Save a report (Custom Report)',
        description:
          '`save_report`: a name that exists is updated (its filters and the report it points at), else a new report is made. The answer is the saved report. Saving the same name and filters again is the same report. Needs `accounting.reports` view.',
        operationId: 'saveCustomReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', SaveBody),
      async (context) => {
        const body = context.req.valid('json');
        const userId = await needs(context, body.report);
        const db = await knex();
        const now = new Date();
        const found = (await db(TABLE).where('name', body.name).first()) as
          Row | undefined;
        if (found)
          await db(TABLE).where('id', found.id).update({
            report_key: body.report,
            filters: body.filters,
            updated_at: now,
          });
        else
          await db(TABLE).insert({
            id: randomUUID(),
            report_key: body.report,
            name: body.name,
            filters: body.filters,
            created_by_id: userId,
            created_at: now,
            updated_at: now,
          });
        const saved = (await db(TABLE).where('name', body.name).first()) as Row;
        return context.json({ data: { ...shape(saved), created: !found } });
      },
    );

    return router;
  });
