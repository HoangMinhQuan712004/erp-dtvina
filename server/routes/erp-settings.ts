import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  accountingServiceToken,
  type AccountingService,
} from '../accounting/service.js';
import { ROUNDING_METHODS } from '../accounting/settings.js';
import { ACCOUNTING_SETTINGS } from '../providers/accounting.js';
import { SYSTEM_SETTINGS } from '../providers/features.js';
import { featuresServiceToken } from '../features/service.js';
import { MANUFACTURING_SETTINGS } from '../manufacturing/access.js';
import { PURCHASING_SETTINGS } from '../purchasing/access.js';
import { SALES_SETTINGS } from '../sales/access.js';
import {
  isSettingGroup,
  NUMBER_FORMATS,
  type SettingGroup,
} from '../settings/erp-settings.js';
import { translate } from './documents.js';

const SETTINGS = { type: 'settings', id: ACCOUNTING_SETTINGS.id } as const;
/** The group's own item; who holds `accounting.settings` keeps what they could do. */
const OWN_ITEM: Partial<Record<SettingGroup, string>> = {
  system: SYSTEM_SETTINGS.id,
  stock: 'stock.settings',
  buying: PURCHASING_SETTINGS.id,
  selling: SALES_SETTINGS.id,
  manufacturing: MANUFACTURING_SETTINGS.id,
};
const tags = ['Settings'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const id = z.string().min(1).max(64).nullable();
const digits = (min: number) => z.number().int().min(min).max(9).nullable();

/** One body per group: the fields of server/settings/erp-settings.ts, as Frappe's Select and Link give them. */
const INPUTS: Readonly<Record<SettingGroup, z.ZodType>> = {
  system: z
    .object({
      roundingMethod: z.enum(ROUNDING_METHODS),
      currencyPrecision: digits(0),
      floatPrecision: digits(2),
      numberFormat: z.enum(NUMBER_FORMATS as [string, ...string[]]),
      useNumberFormatFromCurrency: z.boolean(),
    })
    .partial()
    .strict(),
  selling: z
    .object({
      customerGroup: id,
      territory: id,
      sellingPriceList: id,
      // Dot 0 of Bán hàng (server/settings/erp-settings.ts).
      soRequired: z.boolean(),
      dnRequired: z.boolean(),
      skipDeliveryNoteForServiceItems: z.boolean(),
      maintainSameRate: z.boolean(),
      maintainSameRateAction: z.enum(['block', 'warn']),
      overrideRateRole: z.string().max(64).nullable(),
      allowMultipleItems: z.boolean(),
      allowAgainstMultiplePo: z.boolean(),
      validateSellingPrice: z.boolean(),
      allowOrderFromExpiredQuotation: z.boolean(),
      overDeliveryAllowance: z.number().min(0).max(100),
      overBillingAllowance: z.number().min(0).max(100),
      overDeliveryRole: z.string().max(64).nullable(),
      allowNegativeRates: z.boolean(),
      fallbackToDefaultPriceList: z.boolean(),
      hideTaxId: z.boolean(),
      creditController: z.string().max(64).nullable(),
    })
    .partial()
    .strict(),
  buying: z
    .object({
      supplierGroup: id,
      buyingPriceList: id,
      poRequired: z.boolean(),
      prRequired: z.boolean(),
      maintainSameRate: z.boolean(),
      maintainSameRateAction: z.enum(['block', 'warn']),
      overrideRateRole: z.string().max(64).nullable(),
      overReceiptAllowance: z.number().min(0).max(100),
      overBillingAllowance: z.number().min(0).max(100),
      overReceiptRole: z.string().max(64).nullable(),
      overOrderAllowance: z.number().min(0).max(100),
      allowMultipleItems: z.boolean(),
      autoFillLastRate: z.boolean(),
      checkSupplierInvoiceUniqueness: z.boolean(),
    })
    .partial()
    .strict(),
  stock: z
    .object({
      itemGroup: id,
      stockUom: id,
      // K1a and K2s fields (server/settings/erp-settings.ts): the page sends them, so the body names them; the service checks each one
      // by its definition (the choice's options, the link's table, the date and the number range).
      valuationMethod: z.string().min(1).max(64).nullable(),
      allowNegativeStock: z.boolean(),
      stockFrozenUpto: z.string().max(10).nullable(),
      stockFrozenUptoDays: z.number().int().min(0).max(3650).nullable(),
      stockAuthRole: z.string().max(64).nullable(),
      roleAllowedToCreateEditBackDatedTransactions: z
        .string()
        .max(64)
        .nullable(),
      validateMaterialTransferWarehouses: z.boolean(),
      autoReorder: z.boolean(),
      reorderTime: z.string().max(5),
      reorderNotifyRole: z.string().max(64).nullable(),
      stockCountShortageAccount: id,
      stockCountSurplusAccount: id,
      // K57a: the scan box and the boxes of variants (the strict body refused them, so Thiết lập kho could not save them).
      showBarcodeField: z.boolean(),
      doNotUpdateVariants: z.boolean(),
      allowRenameAttributeValue: z.boolean(),
      allowDifferentUom: z.boolean(),
      // K57b (cong-tac.html, `thiet-lap`): lots and serial numbers.
      autoCreateBatch: z.boolean(),
      pickBatchBy: z.enum(['expiry', 'fifo']),
      batchExpiryAlertDays: z.number().int().min(1).max(3650),
      pickSerialBy: z.enum(['fifo', 'none']),
      // K57c: quality inspection.
      actionIfQualityInspectionIsNotSubmitted: z.enum(['Stop', 'Warn']),
      actionIfQualityInspectionIsRejected: z.enum(['Stop', 'Warn']),
      allowToMakeQualityInspectionAfterPurchaseOrDelivery: z.boolean(),
    })
    .partial()
    .strict(),
  // Thiết lập Sản xuất (docs/design/san-xuat-fields/dot-0-nen.md).
  manufacturing: z
    .object({
      overproductionPercentageForWorkOrder: z.number().min(0).max(100),
      transferExtraMaterialsPercentage: z.number().min(0).max(100),
      backflushRawMaterialsBasedOn: z.enum(['bom', 'transferred']),
      materialConsumption: z.boolean(),
      validateComponentsQuantitiesPerBom: z.boolean(),
      enableOperationsAndJobCards: z.boolean(),
      defaultWipWarehouseId: id,
      defaultFgWarehouseId: id,
      defaultOperatingCostAccountId: id,
    })
    .partial()
    .strict(),
};

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * `/api/settings/:group`: System, Selling, Buying and Stock Settings (`system`, `selling`, `buying`, `stock`) of System settings. Read by
 * any signed-in person, because a form needs them (the group a new customer starts in, the digits of an amount); saved by whoever may
 * update the settings item `accounting.settings`, the same as Accounts Settings. Mounting authenticates nothing: every route installs
 * `auth.required()` and its own check.
 */
export const erpSettingsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const accounting = (): AccountingService =>
      app.container.resolve(accountingServiceToken);
    const groupOf = (context: Context): SettingGroup => {
      const group = context.req.param('group') ?? '';
      if (!isSettingGroup(group))
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'SETTINGS_GROUP_NOT_FOUND',
          domain: 'settings',
          message: `There are no ${group} settings.`,
        });
      return group;
    };

    router.use('/settings/:group', auth.required(), authz.middleware());
    // The settings of a subsystem that is switched off are not there.
    router.use('/settings/:group', async (context, next) => {
      const off = await app.container.resolve(featuresServiceToken).closed();
      if (off.settingsGroups.has(context.req.param('group') ?? ''))
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'FEATURE_OFF',
          domain: 'features',
          message: 'There is nothing here: this part is switched off.',
        });
      await next();
    });

    /** The fields a part switched off hides from this group: not shown, not saved, their stored values still used. */
    const hiddenIn = async (group: string): Promise<readonly string[]> =>
      (await app.container.resolve(featuresServiceToken).closed())
        .hiddenSettings[group] ?? [];
    const shown = async (group: string, values: unknown) => {
      const hidden = await hiddenIn(group);
      return Object.fromEntries(
        Object.entries(values as object).filter(
          ([name]) => !hidden.includes(name),
        ),
      );
    };

    router.get(
      '/settings/:group',
      describeRoute({
        tags,
        summary: 'System, Selling, Buying or Stock Settings',
        description:
          '`group` is `system`, `selling`, `buying`, `stock` or `manufacturing`. Any signed-in person may read it. `system` also carries the read-only `companyCurrency`.',
        operationId: 'getErpSettings',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        const group = groupOf(context);
        const values = await shown(
          group,
          await accounting().erpSettings(group),
        );
        // The company's currency is all of the company a buying form needs and Mua hàng runs without Kế toán:
        // `system` carries it, read only (the PUT body does not take it); nothing else of the company is here.
        if (group === 'system')
          return context.json({
            data: {
              ...values,
              companyCurrency: (await accounting().company()).defaultCurrency,
            },
          });
        return context.json({ data: values });
      },
    );

    router.put(
      '/settings/:group',
      createMiddleware(async (context, next) => {
        const own = OWN_ITEM[groupOf(context)];
        const authzContext = authzOf(context);
        const may =
          (await authzContext.can({ resource: SETTINGS, action: 'update' })) ||
          (own !== undefined &&
            (await authzContext.can({
              resource: { type: 'settings', id: own },
              action: 'update',
            })));
        if (!may)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${own ? `${own} or ` : ''}${ACCOUNTING_SETTINGS.id} update.`,
          });
        await next();
      }),
      describeRoute({
        tags,
        summary: 'Save System, Selling, Buying or Stock Settings',
        description:
          'The fields sent change, the rest stay. A choice must be one of its options and a link must name a record that is on (400 `ACCOUNTING_ERP_SETTINGS_*`). Written to the audit trail. Needs `accounting.settings` update; `system` also takes `erp.systemSettings` update, `stock` also `stock.settings` update, `buying` also `purchasing.settings` update, `selling` also `sales.settings` update, `manufacturing` also `manufacturing.settings` update.',
        operationId: 'updateErpSettings',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      async (context) => {
        const group = groupOf(context);
        const parsed = INPUTS[group].safeParse(await context.req.json());
        if (!parsed.success)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'INVALID_BODY',
            domain: 'settings',
            message:
              parsed.error.issues[0]?.message ?? 'The body is not valid.',
          });
        const principal = authzOf(context).identity.principal;
        if (principal.type !== 'user')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'USER_REQUIRED',
            domain: 'settings',
            message: 'Settings are changed by people.',
          });
        const hidden = await hiddenIn(group);
        const named = Object.keys(parsed.data as object).find((name) =>
          hidden.includes(name),
        );
        if (named)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'FIELD_NOT_ALLOWED',
            domain: 'settings',
            message: `Unknown field ${named}.`,
          });
        const saved = await translate(() =>
          accounting().updateErpSettings(
            group,
            principal.id,
            parsed.data as Record<string, unknown>,
          ),
        );
        return context.json({ data: await shown(group, saved) });
      },
    );

    return router;
  });
