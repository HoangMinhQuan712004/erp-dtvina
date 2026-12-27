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
import { Hono } from 'hono';
import type { Knex } from 'knex';
import { z } from 'zod';

import { assignmentServiceToken } from '../assignment/service.js';
import { documentServiceToken, TOTAL_CAP } from '../documents/service.js';
import type { DocumentFilterCondition } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { companyToday } from '../accounting/company-today.js';
import { addDays } from '../accounting/date-math.js';
import {
  companyAmount,
  earliestDue,
  type HomeAmountType,
} from '../accounting/home-amounts.js';
import {
  initialsOf,
  approvalFigure,
  assignedFigure,
  byUrgency,
  latestReturn,
  returnedFigure,
  WORK_KINDS,
  type HomeGroup,
  type HomeUrgency,
  type QueueDeps,
  type Spread,
  type WorkKey,
} from '../accounting/home-queue.js';
import { quickCreate, welcome } from '../accounting/home-people.js';
import { homeFinance } from '../accounting/reports/home-finance.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { databaseManagerToken } from '@nocobase/db';
import { documentRegistryToken } from '../documents/registry.js';
import { organizationServiceToken } from '../organization/service.js';
import { userDirectoryToken } from '../users/directory.js';
import { callerOf } from './documents.js';
import { featuresServiceToken } from '../features/service.js';
import { HOME_MODULES, homeWork } from '../home-board/home-work.js';
import { homeStamp, keptAnswer, keptPart } from '../home-board/kept-answer.js';
import type { BoardModule } from '../home-board/readers.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import { readCompany } from '../accounting/company.js';

const tags = ['Accounting'];

/**
 * The person's own kept answer (`home-board/kept-answer.ts`). An API key may hold less than its owner, so a request made
 * with one is always worked out afresh.
 */
async function keptForPerson<T>(
  app: Application,
  userId: string,
  asked: string,
  compute: () => Promise<T>,
): Promise<T> {
  if (requestTelemetryStore.getStore()?.caller?.()?.apiKey) return compute();
  return keptAnswer(
    app.container.resolve(databaseManagerToken).connection(),
    `${userId}|${companyToday()}|${asked}`,
    compute,
  );
}
/** Keeps each module's part of `homeWork`, so a write of one kind works out only the modules that read it. */
async function partsForPerson(
  app: Application,
  userId: string,
): Promise<
  (<T>(module: BoardModule, read: () => Promise<T>) => Promise<T>) | undefined
> {
  if (requestTelemetryStore.getStore()?.caller?.()?.apiKey) return undefined;
  const connection = app.container.resolve(databaseManagerToken).connection();
  const stamp = await homeStamp(connection);
  const day = companyToday();
  return (module, read) =>
    keptPart(connection, stamp, `${userId}|${day}|${module}`, module, read);
}
const errors = {
  '401': apiErrorResponse(401),
};

/**
 * How many records, counted up to the cap every list counts to; `capped` says the real number is higher. With `detail` the
 * home page's rows also carry `amount` (the total in the company's currency) or `oldest` (since when the oldest one waits).
 */
const ModuleSchema = z.enum([
  'accounting',
  'purchasing',
  'sales',
  'stock',
  'fixedAssets',
]);
const PersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  initials: z.string(),
});
const CountSchema = z.object({
  count: z.number(),
  capped: z.boolean(),
  amount: z.number().optional(),
  oldest: z.string().nullable().optional(),
  /** `detail` only, on the rows counted by what is owed: the earliest due day (`YYYY-MM-DD`) among their invoices. */
  oldestDue: z.string().nullable().optional(),
  /** `detail` only: the module the work belongs to (for work spanning modules, the one holding most of it). */
  module: ModuleSchema.optional(),
  /** `detail` only: `overdue`, `waiting` (waits for the caller) or `open` (left unfinished). */
  group: z.enum(['overdue', 'waiting', 'open']).optional(),
  /** `detail` only: how soon it needs the caller. */
  urgency: z.enum(['high', 'medium', 'low']).optional(),
  /** `detail` only, for work spanning modules: how many of it each module holds. */
  byModule: z.record(z.string(), z.number()).optional(),
  /** `assigned` (detail): how many are due today, and how many were due before. */
  dueToday: z.number().optional(),
  overdue: z.number().optional(),
  /** `approvals` (detail): up to three people who sent the tasks, the one waiting longest first, and how many in all. */
  submitters: z.array(PersonSchema).optional(),
  submitterCount: z.number().optional(),
});
type Count = z.infer<typeof CountSchema>;

/**
 * What "Cần chú ý" and the figures of the module homes (Kế toán, Bán hàng, Mua hàng) ask for, in one answer. Each key is
 * present only when the caller's roles may view the document type it counts: a figure the person may not see is not in the
 * answer, so a page draws no tile for it.
 */
export const HomeSummarySchema = z.object({
  /** Approved sales invoices past their due day (`paymentStatus` overdue). */
  overdueSales: CountSchema.optional(),
  /** Sales invoices not yet approved. */
  draftSales: CountSchema.optional(),
  /** Approved payments that still have an unallocated amount. */
  unallocatedPayments: CountSchema.optional(),
  /** Journal entries (phiếu kế toán) not yet approved. */
  draftVouchers: CountSchema.optional(),
  /** Purchase invoices that fall due in the next seven days and are not past due. */
  purchaseDueSoon: CountSchema.optional(),
  /** Purchase invoices not yet approved. */
  draftPurchase: CountSchema.optional(),
  /** `detail` only: approved purchase invoices past their due day. */
  overduePurchase: CountSchema.optional(),
  /** `detail` only: the approval tasks that wait for the caller. */
  approvals: CountSchema.optional(),
  /** `detail` only: the caller's own documents that an approver sent back. */
  returned: CountSchema.optional(),
  /** `detail` only: the ToDo and work items given to the caller. */
  assigned: CountSchema.optional(),
  /** `detail` only: work waiting in the caller's departments for someone to take or give it. */
  unclaimed: CountSchema.optional(),
  /** `detail` only: the keys above that have work, the most urgent first. */
  order: z.array(z.string()).optional(),
  /** `detail` only: the keys of each group, `focus` left out. */
  groups: z
    .object({
      overdue: z.array(z.string()),
      waiting: z.array(z.string()),
      open: z.array(z.string()),
    })
    .optional(),
  /** `detail` only: the card "làm trước", the most urgent kind of work, with who sent a document back when it is that. */
  focus: z
    .object({
      key: z.string(),
      returnedBy: z
        .object({
          type: z.string(),
          typeTitle: z.string(),
          recordId: z.string(),
          number: z.string().nullable(),
          by: PersonSchema.nullable(),
          at: z.string().nullable(),
          reason: z.string().nullable(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
  /** `detail` only: the company's currency, the one of every `amount`. */
  currency: z.string().optional(),
});
export type HomeSummary = z.infer<typeof HomeSummarySchema>;

const SummaryQuery = z
  .object({ detail: z.enum(['true', 'false']).optional() })
  .strict();

const FinanceBalance = z.object({
  amount: z.number(),
  accounts: z.array(z.string()),
  monthStart: z.number(),
});
const FinanceDebt = z.object({
  outstanding: z.number(),
  overdue: z.number(),
  notDue: z.number(),
  topOverdue: z
    .object({
      partyType: z.string(),
      party: z.string(),
      name: z.string(),
      amount: z.number(),
    })
    .nullable(),
});
export const HomeFinanceSchema = z
  .object({
    currency: z.string(),
    date: z.string(),
    fiscalYear: z.object({
      id: z.string(),
      name: z.string(),
      start: z.string(),
      end: z.string(),
    }),
    cash: FinanceBalance,
    bank: FinanceBalance,
    receivable: FinanceDebt,
    payable: FinanceDebt,
    daily: z.array(z.object({ date: z.string(), balance: z.number() })),
    dropDay: z
      .object({
        date: z.string(),
        amount: z.number(),
        note: z.string().nullable(),
      })
      .nullable(),
    months: z.array(
      z.object({
        from: z.string(),
        to: z.string(),
        revenue: z.number(),
        expense: z.number(),
        current: z.boolean(),
        through: z.string().optional(),
      }),
    ),
  })
  .nullable();

/**
 * `GET /api/accounting/homeSummary`: the counts behind "Cần chú ý", the module homes and the home page, one request for the page
 * (architecture.md: one request for one page, counted up to the cap). Mounting authenticates nothing: the route installs
 * `auth.required()` and the document service judges each count with the caller's own roles and record scope, so a count
 * never includes a record the caller could not open from the list.
 */
export const accountingHomeRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/homeSummary',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The counts behind the module homes',
        description:
          'One answer for the Kế toán, Bán hàng and Mua hàng homes and the home page: `overdueSales` (approved sales invoices past due), `draftSales`, `unallocatedPayments` (approved payments with an unallocated amount), `draftVouchers` (journal entries not approved), `purchaseDueSoon` (purchase invoices due in the next 7 days, not yet past due) and `draftPurchase`. Each is `{ count, capped }`, counted up to 1 000 (`capped` when there are more). A key is left out when the caller may not view the document type it counts, and its records follow the caller’s record scope; no permission at all gives `{}`. With `detail=true` (the home page) the answer also has `overduePurchase`, `approvals` (the caller’s waiting approval tasks) and `currency`; the rows about money carry `amount`, their total in the company’s currency, and the drafts and approvals carry `oldest`. 401 without a session.',
        operationId: 'getAccountingHomeSummary',
        responses: { '200': dataResponse(HomeSummarySchema), ...errors },
      }),
      apiValidator('query', SummaryQuery),
      async (context) => {
        const detail = context.req.valid('query').detail === 'true';
        const caller = callerOf(context);
        const answer = async (): Promise<HomeSummary> => {
          const documents = app.container.resolve(documentServiceToken);
          const today = companyToday();
          const soon = addDays(today, 7);
          const knex = detail
            ? await app.container
                .resolve(databaseManagerToken)
                .connection()
                .client<Knex>()
            : (undefined as unknown as Knex);
          /** Names and initials of people by id, from the user directory (one memory read per request). */
          const peopleOf = async (ids: readonly string[]) => {
            const found = new Map<
              string,
              { id: string; name: string; initials: string }
            >();
            if (!ids.length) return found;
            const wanted = new Set(ids);
            for (const person of await app.container
              .resolve(userDirectoryToken)
              .people())
              if (wanted.has(person.id))
                found.set(person.id, {
                  id: person.id,
                  name: person.name,
                  initials: initialsOf(person.name),
                });
            return found;
          };
          const eq = (
            field: string,
            value: string,
          ): DocumentFilterCondition => ({
            field,
            op: 'eq',
            value,
          });
          const inValues = (
            field: string,
            value: string[],
          ): DocumentFilterCondition => ({ field, op: 'in', value });
          const currency = detail
            ? (
                await app.container
                  .resolve(accountingReportServiceToken)
                  .defaults()
              ).currency
            : '';
          const registry = app.container.resolve(documentRegistryToken);
          const deps = (): QueueDeps => ({
            knex,
            documents,
            caller,
            currency,
            today,
            typeOf: (key) => {
              const type = registry.get(key);
              return type
                ? {
                    key: type.key,
                    subsystem: type.subsystem,
                    kind: type.kind,
                    title: type.title,
                  }
                : undefined;
            },
          });
          /**
           * The home page's answer: each kind of work with its module, group and urgency (a kind with nothing in it is left
           * out), then the order, the groups and the card "làm trước" (the most urgent kind, which the groups do not repeat).
           */
          const arrange = async (
            into: HomeSummary,
            spread: {
              approvals?: Awaited<ReturnType<typeof approvalFigure>>;
              returned?: Awaited<ReturnType<typeof returnedFigure>>;
              assigned?: Awaited<ReturnType<typeof assignedFigure>>;
            },
          ): Promise<void> => {
            const out = into as Record<string, unknown>;
            const present: { key: WorkKey; urgency: HomeUrgency }[] = [];
            for (const key of Object.keys(WORK_KINDS) as WorkKey[]) {
              const figure = (out[key] ?? undefined) as Count | undefined;
              if (!figure || figure.count === 0) {
                delete out[key];
                continue;
              }
              const base = WORK_KINDS[key];
              out[key] = {
                ...figure,
                module: base.module,
                group: base.group,
                urgency: base.urgency,
              };
              present.push({ key, urgency: base.urgency });
            }
            const people = spread.approvals
              ? await peopleOf(spread.approvals.submitters.map((row) => row.id))
              : new Map<
                  string,
                  { id: string; name: string; initials: string }
                >();
            const place = (
              key: WorkKey,
              found: Spread,
              urgency: HomeUrgency,
            ) => {
              const { byModule, module, ...rest } = found;
              out[key] = {
                ...rest,
                byModule,
                module,
                group: WORK_KINDS[key].group,
                urgency,
              };
              present.push({ key, urgency });
            };
            if (spread.approvals) {
              place('approvals', spread.approvals, 'high');
              const figure = out.approvals as Record<string, unknown>;
              figure.submitters = spread.approvals.submitters.flatMap((row) => {
                const person = people.get(row.id);
                return person ? [person] : [];
              });
              figure.submitterCount = spread.approvals.submitterCount;
            }
            // The newest returned paper, named whether or not it is the card "làm trước": the factory home lists it too.
            let returnedBy;
            if (spread.returned) {
              const { ids: _ids, ...figure } = spread.returned;
              place('returned', figure, 'high');
              const latest = await latestReturn(deps(), spread.returned);
              if (latest) {
                const by = latest.by
                  ? (await peopleOf([latest.by])).get(latest.by)
                  : undefined;
                returnedBy = { ...latest, by: by ?? null };
                (out.returned as Record<string, unknown>).latest = returnedBy;
              }
            }
            if (spread.assigned) {
              const late =
                spread.assigned.dueToday + spread.assigned.overdue > 0;
              place('assigned', spread.assigned, late ? 'high' : 'medium');
              const figure = out.assigned as Record<string, unknown>;
              figure.dueToday = spread.assigned.dueToday;
              figure.overdue = spread.assigned.overdue;
            }
            const order = byUrgency(present);
            const first = order[0];
            const groups: Record<HomeGroup, string[]> = {
              overdue: [],
              waiting: [],
              open: [],
            };
            for (const key of order.slice(1))
              groups[WORK_KINDS[key].group].push(key);
            into.order = order;
            into.groups = groups;
            if (!first) {
              into.focus = null;
              return;
            }
            into.focus = {
              key: first,
              ...(first === 'returned' && returnedBy ? { returnedBy } : {}),
            };
          };
          /** What a row says under its name, in the home page's answer. */
          type Extra = { amount: HomeAmountType; field: string } | 'oldest';
          const count = async (
            type: string,
            filter: readonly DocumentFilterCondition[],
            extra?: Extra,
          ): Promise<Count | undefined> => {
            try {
              await documents.assertCanView(caller, type);
              const query = { filter, includeCancelled: false };
              if (detail && extra && extra !== 'oldest') {
                // Sorting on the amount makes the service refuse a caller who may not read it.
                const found = await documents.list(
                  caller,
                  type,
                  { ...query, sort: [extra.field] },
                  { idsOnly: true },
                );
                const ids = found.items.map((item) => String(item.id));
                const oldestDue =
                  extra.amount === 'paymentEntry'
                    ? undefined
                    : await earliestDue(
                        app.container
                          .resolve(databaseManagerToken)
                          .connection(),
                        extra.amount,
                        ids,
                      );
                return {
                  count: Math.min(ids.length, TOTAL_CAP),
                  capped: ids.length > TOTAL_CAP,
                  ...(oldestDue === undefined ? {} : { oldestDue }),
                  // The sort above is not refused for every type that carries money (a payment): the total has its own say.
                  ...((await documents.seesTotal(caller, type))
                    ? {
                        amount: await companyAmount(
                          app.container
                            .resolve(databaseManagerToken)
                            .connection(),
                          extra.amount,
                          ids,
                          currency,
                        ),
                      }
                    : {}),
                };
              }
              const oldest = detail && extra === 'oldest';
              const page = await documents.list(caller, type, {
                ...query,
                ...(oldest ? { sort: ['createdAt'] } : {}),
                limit: 1,
                count: true,
              });
              const first = page.items[0]?.createdAt;
              return {
                count: page.total ?? 0,
                capped: page.totalCapped === true,
                ...(oldest
                  ? {
                      oldest: first
                        ? new Date(first as string | Date).toISOString()
                        : null,
                    }
                  : {}),
              };
            } catch (error) {
              // No right to the money of this side (money rights per side): the row is counted without its total.
              if (
                error instanceof DocumentError &&
                error.reason === 'FIELD_NOT_ALLOWED' &&
                extra &&
                extra !== 'oldest'
              )
                return count(type, filter);
              // No right to view the type: its figure is not in the answer. Anything else is a failure.
              if (
                error instanceof DocumentError &&
                error.reason === 'ACTION_DENIED'
              )
                return undefined;
              throw error;
            }
          };
          const owed = (type: HomeAmountType): Extra => ({
            amount: type,
            field:
              type === 'paymentEntry'
                ? 'unallocatedAmount'
                : 'outstandingAmount',
          });
          const [
            overdueSales,
            draftSales,
            unallocatedPayments,
            draftVouchers,
            purchaseDueSoon,
            draftPurchase,
            overduePurchase,
            approvals,
            returned,
            assigned,
            unclaimed,
          ] = await Promise.all([
            count(
              'salesInvoice',
              [inValues('paymentStatus', ['overdue'])],
              owed('salesInvoice'),
            ),
            count('salesInvoice', [eq('status', 'draft')], 'oldest'),
            count(
              'paymentEntry',
              [
                eq('status', 'approved'),
                { field: 'unallocatedAmount', op: 'gt', value: 0 },
              ],
              owed('paymentEntry'),
            ),
            count('journalEntry', [eq('status', 'draft')], 'oldest'),
            count(
              'purchaseInvoice',
              [
                inValues('paymentStatus', ['unpaid', 'partlyPaid']),
                { field: 'dueDate', op: 'gte', value: today },
                { field: 'dueDate', op: 'lte', value: soon },
              ],
              owed('purchaseInvoice'),
            ),
            count('purchaseInvoice', [eq('status', 'draft')], 'oldest'),
            detail
              ? count(
                  'purchaseInvoice',
                  [inValues('paymentStatus', ['overdue'])],
                  owed('purchaseInvoice'),
                )
              : undefined,
            detail ? approvalFigure(deps()) : undefined,
            detail ? returnedFigure(deps()) : undefined,
            detail ? assignedFigure(deps()) : undefined,
            detail && app.container.has(assignmentServiceToken)
              ? app.container
                  .resolve(assignmentServiceToken)
                  .badge(caller.userId)
                  .then((badge) => badge.unclaimed)
              : 0,
          ]);
          const data: HomeSummary = {
            ...(overdueSales ? { overdueSales } : {}),
            ...(draftSales ? { draftSales } : {}),
            ...(unallocatedPayments ? { unallocatedPayments } : {}),
            ...(draftVouchers ? { draftVouchers } : {}),
            ...(purchaseDueSoon ? { purchaseDueSoon } : {}),
            ...(draftPurchase ? { draftPurchase } : {}),
            ...(overduePurchase ? { overduePurchase } : {}),
            ...(unclaimed
              ? { unclaimed: { count: unclaimed, capped: false } }
              : {}),
            ...(detail ? { currency } : {}),
          };
          if (detail) await arrange(data, { approvals, returned, assigned });
          return data;
        };
        return context.json({
          data: await keptForPerson(
            app,
            caller.userId,
            `summary|${String(detail)}`,
            answer,
          ),
        });
      },
    );

    router.get(
      '/accounting/homeFinance',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The money figures of the home page',
        description:
          'Cash and bank balances (the trial balance to today, `daily` their balance at the end of each of the last 30 days and `dropDay` the day of that series with the largest fall, with the remarks of its largest outgoing voucher, with `monthStart`, the balance at the end of the day before the month began), receivable and payable (the ageing report at today) split into `overdue` and `notDue` with `topOverdue`, the customer or supplier with the most past due, and revenue and expense by month of the current fiscal year (the profit and loss statement), in the company’s currency. The month that holds today has `current` and `through` (today); a company that began mid-year has no month before its first entry. `data` is null while the books hold no entry. May be up to 60 seconds old. Needs `accounting.reports` view.',
        operationId: 'getAccountingHomeFinance',
        responses: {
          '200': dataResponse(HomeFinanceSchema),
          ...errors,
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const { authz: permissions } = context.var as unknown as {
          authz: AuthorizationContext;
        };
        if (
          !(await permissions.can({
            resource: { type: 'settings', id: REPORT_ACCESS.id },
            action: 'view',
          }))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${REPORT_ACCESS.id} view.`,
          });
        const reports = app.container.resolve(accountingReportServiceToken);
        return context.json({
          data: await homeFinance(await reports.context()),
        });
      },
    );

    const registryOf = () => app.container.resolve(documentRegistryToken);
    const typeOf = (key: string) => {
      const type = registryOf().get(key);
      return type
        ? {
            key: type.key,
            subsystem: type.subsystem,
            kind: type.kind,
            title: type.title,
          }
        : undefined;
    };

    router.get(
      '/accounting/homeWork',
      auth.required(),
      authz.middleware(),
      apiValidator(
        'query',
        z
          .object({
            // The modules the person has in their menu (`purchasing,sales,...`): the others are not read.
            modules: z
              .string()
              .regex(/^[a-zA-Z]+(,[a-zA-Z]+)*$/)
              .optional(),
          })
          .strict(),
      ),
      describeRoute({
        tags,
        summary: 'The work of the modules and what is late, for the home page',
        description:
          'For each module the caller works in (a module that is switched off or that they may not view is left out): `total`, the number its own overview says, and `late`. `late.rows` is the late work of all the modules in one list, the longest late first, each record once even when several modules show it (with the button of the module that can go on with it), at most 50 rows; `late.count` is how many records are late. Every figure, button and price is the one `<module>/home/board` gives the same person. 401 without a session.',
        operationId: 'getAccountingHomeWork',
        responses: {
          '200': dataResponse(
            z.object({
              today: z.string(),
              currency: z.string(),
              zones: z.array(
                z.object({
                  key: z.enum([
                    'purchasing',
                    'sales',
                    'stock',
                    'manufacturing',
                    'assets',
                  ]),
                  total: z.number(),
                  late: z.number(),
                }),
              ),
              late: z.object({
                count: z.number(),
                rows: z.array(z.record(z.string(), z.unknown())),
              }),
            }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const modules = context.req.valid('query').modules;
        const closed = await app.container
          .resolve(featuresServiceToken)
          .closed();
        return context.json({
          data: await keptForPerson(
            app,
            callerOf(context).userId,
            `work|${modules ?? ''}|${HOME_MODULES.filter(({ feature }) =>
              closed.has(feature),
            )
              .map(({ key }) => key)
              .join(',')}`,
            async () =>
              homeWork(
                context,
                closed,
                (
                  await readCompany(
                    app.container.resolve(databaseManagerToken).connection(),
                  )
                ).defaultCurrency,
                modules?.split(','),
                await partsForPerson(app, callerOf(context).userId),
              ),
          ),
        });
      },
    );

    router.get(
      '/accounting/homeQuickCreate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The kinds of document to offer under "Tạo nhanh"',
        description:
          'Up to three kinds of document (four with `count=4`, for the factory home page) the caller wrote most in the last 30 days (`recent` is how many) among those they may create; someone who wrote none is offered the first ones they may create (`recent` 0). `title` is a translation key. No right to create anything gives an empty list. 401 without a session.',
        operationId: 'getAccountingHomeQuickCreate',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                type: z.string(),
                title: z.string(),
                module: ModuleSchema,
                recent: z.number(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({ count: z.enum(['3', '4']).optional() }).strict(),
      ),
      async (context) => {
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const count = Number(context.req.valid('query').count ?? 3);
        return context.json({
          data: await keptForPerson(
            app,
            caller.userId,
            `quick|${count}`,
            async () =>
              quickCreate({
                knex: await app.container
                  .resolve(databaseManagerToken)
                  .connection()
                  .client<Knex>(),
                caller,
                viewable: await documents.viewableTypes(caller),
                typeOf,
                count,
              }),
          ),
        });
      },
    );

    router.get(
      '/accounting/homeWelcome',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The welcome of a person with no work yet',
        description:
          'The caller’s unit and its head (`head` is null when the caller is the head, `isHead`), and for each module the caller may open up to four pages with how many records they can see on each (counted up to 1 000, `capped` beyond), following the caller’s roles and record scope. Read once per request. 401 without a session.',
        operationId: 'getAccountingHomeWelcome',
        responses: {
          '200': dataResponse(
            z.object({
              unit: z
                .object({
                  id: z.string(),
                  title: z.string(),
                  isHead: z.boolean(),
                  head: PersonSchema.nullable(),
                })
                .nullable(),
              modules: z.array(
                z.object({
                  module: ModuleSchema,
                  pages: z.array(
                    z.object({
                      type: z.string(),
                      title: z.string(),
                      count: z.number(),
                      capped: z.boolean(),
                    }),
                  ),
                }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const organization = app.container.resolve(organizationServiceToken);
        return context.json({
          data: await welcome({
            caller: callerOf(context),
            documents: app.container.resolve(documentServiceToken),
            snapshot: () => organization.snapshot(),
            people: () => app.container.resolve(userDirectoryToken).people(),
            typeOf,
          }),
        });
      },
    );

    return router;
  });
