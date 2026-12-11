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
import { z } from 'zod';

import {
  AUTO_EMAIL_DAYS,
  AUTO_EMAIL_FORMATS,
  AUTO_EMAIL_FREQUENCIES,
  AUTO_EMAIL_PERIODS,
  REPORT_DATE_FIELDS,
  autoEmailReportServiceToken,
  type AutoEmailCaller,
} from '../accounting/auto-email-report.js';
import { AccountingError } from '../accounting/errors.js';
import { companyFramework } from '../accounting/financial/statutory.js';
import { ofOtherFramework } from '../accounting/framework.js';
import { REPORT_KEYS } from '../accounting/reports/export.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';

const tags = ['Accounting'];
const DOMAIN = 'accounting';
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const Id = z.object({ id: z.string().min(1).max(64) }).strict();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const field = z.string().max(64).nullable();

/** `auto_email_report.json`, field by field. `userId` is the report's owner (only a manager of the settings may name another). */
const Body = z
  .object({
    report: z.enum(REPORT_KEYS),
    userId: z.string().min(1).max(64),
    enabled: z.boolean(),
    sendIfData: z.boolean(),
    filters: z.record(z.string(), z.unknown()).nullable(),
    fromDateField: field,
    toDateField: field,
    dynamicDatePeriod: z.enum(AUTO_EMAIL_PERIODS).nullable(),
    useFirstDayOfPeriod: z.boolean(),
    emailTo: z.string().max(2000),
    frequency: z.enum(AUTO_EMAIL_FREQUENCIES),
    dayOfWeek: z.enum(AUTO_EMAIL_DAYS),
    format: z.enum(AUTO_EMAIL_FORMATS),
    description: z.string().max(2000).nullable(),
    reportTitle: z.string().max(140),
  })
  .partial()
  .strict();
const Create = Body.required({ report: true });
const List = z.object({ report: z.enum(REPORT_KEYS).optional() }).strict();
void day;

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * `/api/accounting/autoEmailReports`: the Auto Email Report (Frappe `email/doctype/auto_email_report`, F112). Mounting authenticates
 * nothing: every route installs `auth.required()` and asks for `accounting.reports` view (the report it names is read as the person
 * who saved it). A person sees and changes their own; the manager of the accounting settings every one.
 */
export const accountingAutoEmailRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(autoEmailReportServiceToken);

    const callerOf = async (context: Context): Promise<AutoEmailCaller> => {
      const ctx = authzOf(context);
      const principal = ctx.identity.principal;
      if (principal.type !== 'user')
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'USER_REQUIRED',
          domain: DOMAIN,
          message: 'Reports are emailed by people.',
        });
      if (
        !(await ctx.can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
          domain: DOMAIN,
          message: `Needs ${REPORT_ACCESS.id} view.`,
        });
      const user = (context.var as { auth?: { user?: { email?: string } } })
        .auth?.user;
      return {
        userId: principal.id,
        email: user?.email ?? null,
        all: await ctx.can({
          resource: { type: 'settings', id: 'accounting.settings' },
          action: 'update',
        }),
      };
    };
    const offeredReports = async () => {
      const framework = await companyFramework(
        app.container.resolve(databaseManagerToken).connection(),
      );
      return REPORT_KEYS.filter((key) => !ofOtherFramework(key, framework));
    };
    const translate = async <T>(work: () => Promise<T>): Promise<T> => {
      try {
        return await work();
      } catch (caught) {
        if (caught instanceof AccountingError)
          throw new ApiError({
            status: caught.reason.endsWith('_NOT_FOUND')
              ? 'NOT_FOUND'
              : 'INVALID_ARGUMENT',
            reason: caught.reason,
            domain: DOMAIN,
            message: caught.message,
            ...(caught.field
              ? {
                  fieldViolations: [
                    { field: caught.field, description: caught.message },
                  ],
                }
              : {}),
          });
        throw caught;
      }
    };
    const missing = () =>
      new ApiError({
        status: 'NOT_FOUND',
        reason: 'ACCOUNTING_AER_NOT_FOUND',
        domain: DOMAIN,
        message: 'This email report does not exist.',
      });

    router.get(
      '/accounting/autoEmailReports',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'List the Auto Email Reports',
        description:
          'The person\'s own, or every one for the manager of the accounting settings; `report` narrows to one report (the "Setup Auto Email" of a report screen). Needs `accounting.reports` view.',
        operationId: 'listAutoEmailReports',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', List),
      async (context) => {
        const caller = await callerOf(context);
        const query = context.req.valid('query');
        return context.json({
          data: await service().list(
            caller,
            query.report ? { report: query.report } : {},
          ),
          dateFields: REPORT_DATE_FIELDS,
          // The reports the dialog offers: not those of the circular the company does not keep its books under.
          reportKeys: await offeredReports(),
        });
      },
    );

    router.get(
      '/accounting/autoEmailReports/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One Auto Email Report',
        operationId: 'getAutoEmailReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = await callerOf(context);
        const row = await service().get(caller, context.req.valid('param').id);
        if (!row) throw missing();
        return context.json({ data: row });
      },
    );

    router.post(
      '/accounting/autoEmailReports',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Make an Auto Email Report',
        description:
          "The report, its filters, who gets it, the format and how often (`auto_email_report.json`). The name is the report's title (`reportTitle`) with a number when taken. 400 `ACCOUNTING_AER_EMAIL_INVALID`, `ACCOUNTING_AER_FILTERS`, `ACCOUNTING_AER_DATE_FIELD`, 400 `ACCOUNTING_AER_LIMIT` for more than 20 enabled reports of one person.",
        operationId: 'createAutoEmailReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', Create),
      async (context) => {
        const caller = await callerOf(context);
        const { reportTitle, ...input } = context.req.valid('json');
        const data = await translate(() =>
          service().save(caller, input as never, undefined, reportTitle),
        );
        return context.json({ data });
      },
    );

    router.put(
      '/accounting/autoEmailReports/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Change an Auto Email Report',
        operationId: 'updateAutoEmailReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', Body),
      async (context) => {
        const caller = await callerOf(context);
        const { reportTitle, ...input } = context.req.valid('json');
        void reportTitle;
        const data = await translate(() =>
          service().save(caller, input as never, context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    router.delete(
      '/accounting/autoEmailReports/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Delete an Auto Email Report',
        operationId: 'deleteAutoEmailReport',
        responses: {
          '200': dataResponse(z.object({ deleted: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = await callerOf(context);
        if (!(await service().remove(caller, context.req.valid('param').id)))
          throw missing();
        return context.json({ data: { deleted: true } });
      },
    );

    router.post(
      '/accounting/autoEmailReports/:id/sendNow',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Send an Auto Email Report now',
        description:
          'Frappe\'s `send_now`: the report for today\'s filters to every address at once, whether or not it is due. `{ sent: false, reason }` when there is no data and "send only if there is data" is on (`noData`), or no email channel can carry it (`notConfigured`, `switchedOff`).',
        operationId: 'sendAutoEmailReportNow',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = await callerOf(context);
        const row = await service().get(caller, context.req.valid('param').id);
        if (!row) throw missing();
        return context.json({
          data: await translate(() => service().send(row)),
        });
      },
    );

    router.get(
      '/accounting/autoEmailReports/:id/download',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Download an Auto Email Report',
        description:
          "The report for today's filters as a file in the saved format (Excel, CSV, PDF or HTML), the same file the email carries.",
        operationId: 'downloadAutoEmailReport',
        responses: { '200': { description: 'The file' }, ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const caller = await callerOf(context);
        const row = await service().get(caller, context.req.valid('param').id);
        if (!row) throw missing();
        const file = await translate(() => service().download(row));
        return new Response(file.bytes, {
          headers: {
            'Content-Type': file.contentType,
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
          },
        });
      },
    );

    return router;
  });
