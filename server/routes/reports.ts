/**
 * `/api/reports`: the report pages of the five modules (`server/reports/`). Each tab checks its own right on every call; the
 * figures follow the record scope of the person and money they may not see never leaves the server.
 */
import { authenticationToken } from '@nocobase/app-plugin-authentication';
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
import ExcelJS from 'exceljs';
import { Hono, type Context } from 'hono';
import type { Knex } from 'knex';
import { z } from 'zod';

import { readCompany } from '../accounting/company.js';
import { companyToday } from '../accounting/company-today.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { PERIODS, type ReportContext, seesCost } from '../reports/common.js';
import { stockDrill } from '../reports/stock.js';
import { REPORT_TABS, TAB_KEYS, type TabKey } from '../reports/tabs.js';
import { callerOf } from './documents.js';

const tags = ['Reports'];
const errors = { '400': apiErrorResponse(400), '401': apiErrorResponse(401), '403': apiErrorResponse(403) };
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), 'Not a date.');
/** A range that cannot be read is refused, never answered with another period (#236). */
const checkRange = (query: { period: string; from?: string; to?: string }, ctx: z.RefinementCtx): void => {
  if (query.period !== 'range') return;
  for (const key of ['from', 'to'] as const)
    if (!query[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'A range needs both days.' });
  if (query.from && query.to && query.from > query.to)
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end date is before the start date.' });
};
const id = z.string().min(1).max(64);
const QueryShape = z
  .object({
    period: z.enum(PERIODS).default('month'),
    from: day.optional(),
    to: day.optional(),
    warehouse: id.optional(),
    item: id.optional(),
    by: z.string().max(30).optional(),
  })
  .strict();
const Query = QueryShape.superRefine(checkRange);
const DrillQuery = QueryShape.extend({ item: id, place: id.optional() }).strict().superRefine(checkRange);
const Params = z.object({ tab: z.enum(TAB_KEYS) });
const Cell = z.union([z.string().max(2000), z.number(), z.null()]);
const ExportBody = z
  .object({
    title: z.string().min(1).max(200),
    subtitle: z.string().max(500),
    columns: z
      .array(z.object({ title: z.string().max(200), group: z.string().max(200), format: z.enum(['text', 'number', 'percent']), width: z.number() }))
      .min(1)
      .max(60),
    rows: z.array(z.object({ cells: z.array(Cell).max(60), level: z.enum(['row', 'group', 'total']) })).max(20_000),
  })
  .strict();

const forbidden = () =>
  new ApiError({ status: 'PERMISSION_DENIED', reason: 'ACTION_DENIED', domain: 'reports', message: 'This report is not open to you.' });

export const reportRoutes: AppApiRouteContribution<Application> = defineApiRoutes((app) => {
  const router = new Hono();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);

  router.use('/reports', auth.required(), authz.middleware());
  router.use('/reports/*', auth.required(), authz.middleware());

  async function contextOf(context: Context): Promise<ReportContext> {
    const connection = app.container.resolve(databaseManagerToken).connection();
    const knex = await connection.client<Knex>();
    const company = await readCompany(connection);
    return {
      knex,
      connection,
      documents: app.container.resolve(documentServiceToken),
      caller: callerOf(context),
      authz: (context.var as unknown as { authz: AuthorizationContext }).authz,
      today: companyToday(),
      currency: company.defaultCurrency,
    };
  }

  async function open(ctx: ReportContext, tab: TabKey): Promise<boolean> {
    return REPORT_TABS[tab].allowed(ctx);
  }

  router.get(
    '/reports',
    describeRoute({
      tags,
      summary: 'The report tabs the caller may open',
      operationId: 'listReportTabs',
      responses: { '200': dataResponse(z.array(z.string())), ...errors },
    }),
    async (context) => {
      const ctx = await contextOf(context);
      const found = await Promise.all(TAB_KEYS.map(async (tab) => ((await open(ctx, tab)) ? tab : null)));
      // Without the cost the profit tab holds sales only and is named so.
      return context.json({ data: found.filter(Boolean), cost: await seesCost(ctx) });
    },
  );

  router.get(
    '/reports/stock-summary/drill',
    describeRoute({
      tags,
      summary: 'The vouchers behind the in and out figures of one item of the stock summary',
      operationId: 'getStockSummaryDrill',
      responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
    }),
    apiValidator('query', DrillQuery),
    async (context) => {
      const ctx = await contextOf(context);
      if (!(await open(ctx, 'stock-summary'))) throw forbidden();
      return context.json({ data: await stockDrill(ctx, context.req.valid('query')) });
    },
  );

  router.get(
    '/reports/:tab',
    describeRoute({
      tags,
      summary: 'The rows of one report tab',
      description:
        'Flat facts the screen groups and adds up, within the caller’s record scope. Money fields are null without the price or cost group.',
      operationId: 'getReportTab',
      responses: { '200': dataResponse(z.record(z.string(), z.unknown())), ...errors },
    }),
    apiValidator('param', Params),
    apiValidator('query', Query),
    async (context) => {
      const { tab } = context.req.valid('param');
      const ctx = await contextOf(context);
      if (!(await open(ctx, tab))) throw forbidden();
      const data = await REPORT_TABS[tab].read(ctx, context.req.valid('query'), app.container.resolve(documentRegistryToken));
      return context.json({ data });
    },
  );

  router.post(
    '/reports/export',
    describeRoute({
      tags,
      summary: 'The table on screen as an Excel file',
      description: 'The caller sends the rows they are looking at; the server only writes the file.',
      operationId: 'exportReportTable',
      responses: { '200': { description: 'The xlsx file' }, ...errors },
    }),
    apiValidator('json', ExportBody),
    async (context) => {
      const body = context.req.valid('json');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(body.title.replace(/[\\/?*[\]:]/gu, ' ').slice(0, 31), {
        pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
      });
      sheet.addRow([body.title]).font = { bold: true, size: 14 };
      sheet.addRow([body.subtitle]);
      const grouped = body.columns.some((column) => column.group);
      if (grouped) sheet.addRow(body.columns.map((column) => column.group)).font = { bold: true };
      sheet.addRow(body.columns.map((column) => column.title)).font = { bold: true };
      const headRows = sheet.rowCount;
      if (grouped) {
        let start = 0;
        body.columns.forEach((column, at) => {
          if (body.columns[at + 1]?.group === column.group && column.group) return;
          if (column.group && at > start) sheet.mergeCells(headRows - 1, start + 1, headRows - 1, at + 1);
          start = at + 1;
        });
      }
      sheet.views = [{ state: 'frozen', ySplit: headRows, xSplit: 1 }];
      sheet.pageSetup.printTitlesRow = `${grouped ? headRows - 1 : headRows}:${headRows}`;
      for (const row of body.rows) {
        const added = sheet.addRow(row.cells);
        if (row.level !== 'row') added.font = { bold: true };
      }
      body.columns.forEach((column, at) => {
        const target = sheet.getColumn(at + 1);
        target.width = Math.min(Math.max(column.width, 8), 60);
        if (column.format === 'number') target.numFmt = '#,##0.###;-#,##0.###';
        if (column.format === 'percent') target.numFmt = '0.0%';
      });
      const buffer = await workbook.xlsx.writeBuffer();
      return new Response(buffer, {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="report.xlsx"',
        },
      });
    },
  );

  return router;
});
