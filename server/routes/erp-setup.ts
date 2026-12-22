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
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { accountingServiceToken } from '../accounting/service.js';
import {
  SETUP_STEPS,
  SETUP_VALUATION_METHODS,
  SetupService,
  type UnattendedBooks,
} from '../accounting/setup.js';
import {
  SETUP_KEYS,
  SETUP_PARTS,
  SetupApply,
  SetupApplyError,
  booksOn,
  type SetupInput,
} from '../company-type/apply.js';
import { INDUSTRIES, REVENUE_BANDS } from '../company-type/presets.js';
import type { RevenueBand } from '../company-type/presets.js';
import {
  CompanyTypeError,
  companyTypeServiceToken,
} from '../company-type/service.js';
import { featuresServiceToken } from '../features/service.js';
import { documentServiceToken } from '../documents/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { ensureFiscalYearFor } from '../accounting/fiscal-year.js';
import { FRAMEWORK_CHART_KEY } from '../accounting/framework.js';
import { postingServiceToken } from '../accounting/posting.js';
import type { FeaturesConfig } from '../config/features.js';
import { booksOff, companySettingsItem } from '../features/company-access.js';
import { writeDefaultMethod } from '../stock/context.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';
import {
  receiptCall,
  replayReceipt,
  runReceipt,
} from '../shared/operation-receipt.js';

const BASE = '/erp/setup';
const tags = ['Settings'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Declaration = z
  .object({
    companyName: z.string().max(255),
    taxId: z.string().max(32).nullable().optional(),
    chart: z.string().max(100).nullable().optional(),
    fiscalYearStart: z.string().max(10).nullable().optional(),
    valuationMethod: z.enum(SETUP_VALUATION_METHODS).optional(),
    vatMethod: z.enum(['deduction', 'direct']).optional(),
  })
  .strict();

const Industry = z.enum(INDUSTRIES);
/**
 * The setup of Loại công ty (docs/design/loai-cong-ty-plan.md, đợt 6): the answers of the three steps. The server works the type
 * out of the answers itself (`resolveScale`); the screen's own reading of them is never trusted.
 */
const Apply = z
  .object({
    companyName: z.string().max(255),
    taxId: z.string().max(32).nullable().optional(),
    address: z.string().max(500).nullable().optional(),
    fiscalYearStart: z.string().max(10),
    industries: z.array(Industry).min(1).max(4),
    primaryIndustry: Industry.nullable(),
    employeesBand: z.enum(['upTo10', 'over10']).nullable(),
    revenueBand: z
      .enum(REVENUE_BANDS as [RevenueBand, ...RevenueBand[]])
      .nullable(),
    capitalOver3: z.boolean().nullable(),
    selfBooked: z.boolean().nullable(),
    incomeTaxBasis: z.enum(['profit', 'revenue']).nullable(),
    regime: z.enum(['tt133', 'tt99']).nullable(),
    valuationMethod: z.enum(SETUP_VALUATION_METHODS).nullable(),
    valuationPeriodKind: z.enum(['month', 'quarter', 'year']).nullable(),
    vatMethod: z.enum(['deduction', 'direct']),
    enable: z.array(z.enum(SETUP_KEYS as [string, ...string[]])).max(20),
  })
  .strict();
/** "Nạp tiếp": carries on with the setup stored by the first request. */
const Resume = z.object({ resume: z.literal(true) }).strict();

const Progress = z.object({
  state: z.enum(['none', 'pending', 'applied']),
  busy: z.boolean(),
  regime: z.string().nullable(),
  parts: z.array(
    z.object({
      key: z.enum(SETUP_PARTS),
      state: z.enum(['done', 'waiting', 'failed']),
      error: z.object({ code: z.string(), message: z.string() }).optional(),
    }),
  ),
});

const Status = z.object({
  setup: Progress,
  declared: z.boolean(),
  company: z.object({ name: z.string(), taxId: z.string().nullable() }),
  chart: z.object({ loaded: z.boolean(), key: z.string().nullable() }),
  fiscalYear: z.object({ start: z.string() }).nullable(),
  guide: z
    .object({
      state: z.enum(['open', 'later', 'finished']),
      steps: z
        .array(
          z.object({
            key: z.enum(SETUP_STEPS),
            done: z.boolean(),
            skipped: z.boolean(),
            count: z.number(),
            capped: z.boolean(),
          }),
        )
        .nullable(),
    })
    .nullable(),
});

const GuideState = z.object({ state: z.enum(['open', 'later']) }).strict();
const SkippedStep = z.object({ step: z.enum(SETUP_STEPS) }).strict();

const toInput = (body: z.infer<typeof Apply>): SetupInput => ({
  ...body,
  taxId: body.taxId ?? null,
  address: body.address ?? null,
});

/**
 * `/api/erp/setup`: the first setup of an installation, shown on the home page (server/accounting/setup.ts). Reading it
 * needs `accounting.settings` read, declaring, putting the setup off
 * and skipping a step need update. Mounting authenticates nothing: every route
 * installs `auth.required()` and its own check.
 */
export const erpSetupRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    /** What the books keep underneath while Kế toán is off, for the chart of this regime. */
    const unattendedBooks = (regime: 'tt99' | 'tt133'): UnattendedBooks => ({
      chart: FRAMEWORK_CHART_KEY[regime],
      openYear: async (day) => {
        const type = app.container
          .resolve(documentRegistryToken)
          .get('fiscalYear');
        if (type) await ensureFiscalYearFor(connection(), type, day);
      },
      stockDefaults: async () => {
        await connection()
          .query.updateTable('companies')
          .set({ enableItemWiseInventoryAccount: true })
          .where('id', '=', 'main')
          .execute();
        // Only where nobody chose one on Thiết lập kho.
        const chosen = await connection()
          .query.selectFrom('stockSettings')
          .select(['valuationMethod'])
          .where('id', '=', 'main')
          .executeTakeFirst<{ valuationMethod: string | null }>();
        if (!chosen?.valuationMethod)
          await writeDefaultMethod(connection(), 'Moving Average');
        app.container.resolve(postingServiceToken).forget();
      },
    });
    /**
     * The regime of the books kept underneath: the company's type, once it has one (the setup of Loại công ty); the project's
     * configuration is only the value that stands before that (docs/design/loai-cong-ty-plan.md, section 2, row 7).
     */
    const regimeOf = async (): Promise<'tt99' | 'tt133'> => {
      const stored = (
        await app.container.resolve(companyTypeServiceToken).read()
      ).type?.regime;
      if (stored) return stored === 'tt99' ? 'tt99' : 'tt133';
      return app.config.get<FeaturesConfig>('features')?.accountingRegime ===
        'TT99'
        ? 'tt99'
        : 'tt133';
    };
    const newSetup = (
      unattended: () => Promise<UnattendedBooks | undefined>,
    ): SetupService =>
      new SetupService({
        connection,
        accounting: app.container.resolve(accountingServiceToken),
        documents: app.container.resolve(documentServiceToken),
        forget: () => app.container.resolve(postingServiceToken).forget(),
        closed: () => app.container.resolve(featuresServiceToken).closed(),
        unattended,
      });
    const setup = (): SetupService =>
      newSetup(async () =>
        (await booksOff(app)) ? unattendedBooks(await regimeOf()) : undefined,
      );
    const applier = (): SetupApply =>
      new SetupApply({
        database: app.container.resolve(databaseManagerToken),
        types: app.container.resolve(companyTypeServiceToken),
        features: () => app.container.resolve(featuresServiceToken),
        accounting: () => app.container.resolve(accountingServiceToken),
        // Kế toán is one of the parts the plan decides, so whether it is off comes from the plan, not from what the toggles say
        // at the moment (they are written by this very request).
        setup: ({ unattended, regime }) =>
          newSetup(() =>
            Promise.resolve(
              unattended
                ? unattendedBooks(regime === 'tt99' ? 'tt99' : 'tt133')
                : undefined,
            ),
          ),
        forget: () => app.container.resolve(postingServiceToken).forget(),
        // Read only while the project's ceiling closes Kế toán: the books are then kept underneath with this regime.
        hiddenRegime:
          app.config.get<FeaturesConfig>('features')?.accountingRegime ===
          'TT99'
            ? 'tt99'
            : 'tt133',
      });
    /** The status with the progress of the setup of Loại công ty beside it. */
    const withProgress = async (apply: SetupApply) => {
      const plan = await apply.storedPlan();
      const progress = await apply.progress();
      // Right after the toggles were written the memoised reading of them is old: the plan says whether the books are on.
      const status = plan
        ? await newSetup(() =>
            Promise.resolve(
              booksOn(plan)
                ? undefined
                : unattendedBooks(
                    progress.regime === 'tt99' ? 'tt99' : 'tt133',
                  ),
            ),
          ).status()
        : await setup().status();
      return { ...status, setup: progress };
    };

    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        const person = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        const item = await companySettingsItem(app);
        if (
          !(await person.can({
            resource: { type: 'settings', id: item },
            action,
          }))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${item} ${action}.`,
          });
        await next();
      });

    router.use(BASE, auth.required(), authz.middleware());
    router.use(`${BASE}/*`, auth.required(), authz.middleware());

    router.get(
      BASE,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'Where the first setup stands',
        description:
          'Whether a chart of accounts and a fiscal year exist (`declared`), what the declaration form starts with, and, once declared, whether the setup is open, put off or finished (`guide.state`) and how far each step is (`guide.steps`, null once finished; `count` stops at 1000). A setup whose steps are all done or skipped is finished from this read on. Needs `accounting.settings` read. With Kế toán off the permission is `erp.systemSettings`, the steps are those of the parts that are on (items, customers, suppliers, opening stock, opening debts, bills of materials, assets, users), and declaring takes only the name and tax code: the chart of the configured regime, the fiscal year of this calendar year and the stock accounting are set by the server.',
        operationId: 'getErpSetup',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      async (context) => context.json({ data: await withProgress(applier()) }),
    );

    router.post(
      BASE,
      allowed('update'),
      describeRoute({
        tags,
        summary:
          'Declare the company, the accounting regime and the first fiscal year',
        description:
          'Two bodies. (1) The declaration: saves the company name, tax code and, when given, the VAT method (`vatMethod`) and the default method of valuation (`valuationMethod`, ignored once stock has moved), loads the chart of accounts (`vn_tt99_2025` or `vn_tt133_2016`) and makes a twelve month fiscal year from `fiscalYearStart`. What already exists is left as it is, so a request that failed half way can be sent again. Circular 99 needs a start on or after 2026-01-01 (400 `ACCOUNTING_SETUP_TT99_START`). (2) The setup of Loại công ty (a body with `industries`, or `{ "resume": true }`): the answers of the three steps; the server works the company type out of them, then applies the parts one by one (`declare`, `features`, `masters`, `choices`, `location`), each in a transaction of its own, and answers the status with `setup.parts`: what is done, waiting, or failed with its reason. A part that fails stops the rest and the answer is still 200; sending the body again, or `{ "resume": true }`, does only the parts not done. Answers sent after a part is done are not read: the stored setup goes on. A second request while one is applying answers `setup.busy` and applies nothing. Needs `accounting.settings` update (`erp.systemSettings` with Kế toán off), and create on the fiscal years.' +
          RECEIPT_NOTE,
        operationId: 'declareErpSetup',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', z.union([Apply, Resume, Declaration])),
      async (context) => {
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const body = context.req.valid('json');
        if (!('resume' in body) && !('industries' in body)) {
          const status = await translate(() =>
            setup().declare(caller, body, receipt),
          );
          markReplayed(context, receipt);
          return context.json({
            data: { ...status, setup: await applier().progress() },
          });
        }
        const call = receiptCall(receipt, {
          operation: 'setup.apply',
          input: body,
        });
        const prior = await replayReceipt<
          Awaited<ReturnType<typeof withProgress>>
        >(connection(), call);
        if (prior) {
          markReplayed(context, receipt);
          return context.json({ data: prior.data });
        }
        const apply = applier();
        try {
          const progress = await translate(() =>
            apply.run(caller, 'resume' in body ? null : toInput(body)),
          );
          const data = await withProgress(apply);
          // Only a setup that is over is kept under the key: a failed one is sent again to go on.
          if (progress.state === 'applied')
            await runReceipt(connection(), call, () => Promise.resolve(data));
          return context.json({ data });
        } catch (error) {
          if (
            error instanceof SetupApplyError ||
            error instanceof CompanyTypeError
          )
            throw new ApiError({
              status:
                error.code === 'COMPANY_TYPE_STALE'
                  ? 'ABORTED'
                  : 'INVALID_ARGUMENT',
              reason: error.code,
              domain: 'companyType',
              message: error.message,
              ...(error.details ? { metadata: error.details } : {}),
            });
          throw error;
        }
      },
    );

    router.post(
      `${BASE}/guideState`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Put the first setup off, or continue it',
        description:
          '`later` folds the setup on the home page into one strip, `open` shows it again; for everyone. A finished setup stays finished. Answers the status. Needs `accounting.settings` update.',
        operationId: 'setErpSetupGuideState',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', GuideState),
      async (context) => {
        const service = setup();
        await service.setState(
          callerOf(context).userId,
          context.req.valid('json').state,
        );
        return context.json({ data: await service.status() });
      },
    );

    router.post(
      `${BASE}/skippedSteps`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Skip one step of the first setup',
        description:
          'The step counts as done, for everyone; skipping it again changes nothing, and adding its data later marks it done. Answers the status. Needs `accounting.settings` update.',
        operationId: 'skipErpSetupStep',
        responses: { '200': dataResponse(Status), ...errors },
      }),
      apiValidator('json', SkippedStep),
      async (context) => {
        const service = setup();
        await service.skip(
          callerOf(context).userId,
          context.req.valid('json').step,
        );
        return context.json({ data: await service.status() });
      },
    );

    return router;
  });
