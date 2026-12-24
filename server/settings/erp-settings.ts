import type { DatabaseConnection } from '@nocobase/db';

import { ROUNDING_METHODS } from '../accounting/settings.js';
import {
  setSystemPrecision,
  type SystemPrecision,
} from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { writeDefaultMethod } from '../stock/context.js';
import { isShortEntry } from '../features/short-entry.js';
import { assertPeriodValuationOpen } from '../stock/period-gate.js';
import { stockError } from '../stock/errors.js';
import { SUPPORTED_METHODS, VALUATION_METHODS } from '../stock/methods.js';
import {
  AccountingError,
  type AccountingErrorReason,
} from '../accounting/errors.js';
import type { AuditService } from '../audit/service.js';
import { diffFields } from '../audit/service.js';
import { NUMBER_FORMAT_DECIMALS } from '@erp2/accounting-calc';

/**
 * The four settings pages of ERPNext/Frappe that erp2 has a feature for (docs/design/catalogs.md, "Cài đặt"): System Settings,
 * Selling Settings, Buying Settings and Stock Settings. Each is one row `main` of its own table
 * (`202611302900_erp_settings_tables`). A field is here only when a screen or a rule of erp2 reads it; the rest of each doctype needs
 * modules the app does not have (orders, delivery notes, stock entries) and is not added.
 */

export const SETTING_GROUPS = [
  'system',
  'selling',
  'buying',
  'stock',
  'manufacturing',
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** `time` is `HH:mm` of the company day. */
type Kind = 'choice' | 'link' | 'int' | 'date' | 'text' | 'percent' | 'time';

interface FieldDefinition {
  readonly kind: Kind;
  /** `choice`: the values. */
  readonly options?: readonly string[];
  /** `link`: the table the id is in and a check on the row. */
  readonly table?: string;
  readonly where?: Readonly<Record<string, unknown>>;
  /** `int`: the range; an empty value is allowed. */
  readonly min?: number;
  readonly max?: number;
  readonly nullable?: boolean;
  /** `choice`: the options that are computed; the others are valid names and are refused as "not supported yet". */
  readonly supported?: readonly string[];
  readonly boolean?: boolean;
  readonly default?: unknown;
  /** The column lives in another single-row table than the group's: one setting, two places to change it. */
  readonly storedIn?: string;
}

interface GroupDefinition {
  readonly table: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, FieldDefinition>>;
}

export const NUMBER_FORMATS = Object.keys(NUMBER_FORMAT_DECIMALS);

const DEFINITIONS: Readonly<Record<SettingGroup, GroupDefinition>> = {
  // frappe/core/doctype/system_settings/system_settings.json.
  system: {
    table: 'systemSettings',
    title: 'System Settings',
    fields: {
      roundingMethod: {
        kind: 'choice',
        options: ROUNDING_METHODS,
        default: 'bankers',
      },
      currencyPrecision: { kind: 'int', min: 0, max: 9, nullable: true },
      floatPrecision: { kind: 'int', min: 2, max: 9, nullable: true },
      numberFormat: {
        kind: 'choice',
        options: NUMBER_FORMATS,
        default: 'commaDot2',
      },
      useNumberFormatFromCurrency: { kind: 'choice', boolean: true },
    },
  },
  // selling/doctype/selling_settings/selling_settings.json.
  selling: {
    table: 'sellingSettings',
    title: 'Selling Settings',
    fields: {
      customerGroup: {
        kind: 'link',
        table: 'customerGroups',
        where: { isGroup: false },
        nullable: true,
      },
      territory: {
        kind: 'link',
        table: 'territories',
        where: { isGroup: false },
        nullable: true,
      },
      sellingPriceList: {
        kind: 'link',
        table: 'priceLists',
        where: { selling: true },
        nullable: true,
      },
      // Dot 0 of Bán hàng (docs/design/ban-hang-fields/dot-0-nen.md 2; selling_settings.json), with ERPNext's defaults. The chain
      // documents of the later dots read them; `dontReserveOnReturn` is left out because nothing here reserves stock for an order.
      soRequired: { kind: 'choice', boolean: true },
      dnRequired: { kind: 'choice', boolean: true },
      skipDeliveryNoteForServiceItems: { kind: 'choice', boolean: true },
      maintainSameRate: { kind: 'choice', boolean: true },
      maintainSameRateAction: { kind: 'choice', options: ['block', 'warn'] },
      overrideRateRole: { kind: 'text', nullable: true },
      allowMultipleItems: { kind: 'choice', boolean: true },
      allowAgainstMultiplePo: { kind: 'choice', boolean: true },
      validateSellingPrice: { kind: 'choice', boolean: true },
      allowOrderFromExpiredQuotation: { kind: 'choice', boolean: true },
      overDeliveryAllowance: { kind: 'percent' },
      overBillingAllowance: { kind: 'percent' },
      overDeliveryRole: { kind: 'text', nullable: true },
      allowNegativeRates: { kind: 'choice', boolean: true },
      fallbackToDefaultPriceList: { kind: 'choice', boolean: true },
      hideTaxId: { kind: 'choice', boolean: true },
      // Accounts Settings' own row (`credit_controller`): Kế toán's page and this one change the same value.
      creditController: {
        kind: 'text',
        nullable: true,
        storedIn: 'accountSettings',
      },
    },
  },
  // buying/doctype/buying_settings/buying_settings.json.
  buying: {
    table: 'buyingSettings',
    title: 'Buying Settings',
    fields: {
      supplierGroup: {
        kind: 'link',
        table: 'supplierGroups',
        where: { isGroup: false },
        nullable: true,
      },
      buyingPriceList: {
        kind: 'link',
        table: 'priceLists',
        where: { buying: true },
        nullable: true,
      },
      // The purchase order and the goods receipt (docs/design/mua-hang-fields/dot-1-don-va-nhan.md).
      poRequired: { kind: 'choice', boolean: true },
      prRequired: { kind: 'choice', boolean: true },
      maintainSameRate: { kind: 'choice', boolean: true },
      maintainSameRateAction: { kind: 'choice', options: ['block', 'warn'] },
      overrideRateRole: { kind: 'text', nullable: true },
      overReceiptAllowance: { kind: 'percent' },
      overBillingAllowance: { kind: 'percent' },
      overReceiptRole: { kind: 'text', nullable: true },
      // How far an order may go past what a material request asks (dot-3 1.5).
      overOrderAllowance: { kind: 'percent' },
      allowMultipleItems: { kind: 'choice', boolean: true },
      autoFillLastRate: { kind: 'choice', boolean: true },
      // Accounts Settings' own row: purchase invoices stay when Kế toán is off, so Thiết lập mua hàng shows it too.
      checkSupplierInvoiceUniqueness: {
        kind: 'choice',
        boolean: true,
        storedIn: 'accountSettings',
      },
    },
  },
  // manufacturing/doctype/manufacturing_settings/manufacturing_settings.json (docs/design/san-xuat-fields/dot-0-nen.md): only what the
  // later dots read, with ERPNext's defaults. `defaultOperatingCostAccountId` is hidden with Kế toán off (features manifest).
  manufacturing: {
    table: 'manufacturingSettings',
    title: 'Manufacturing Settings',
    fields: {
      overproductionPercentageForWorkOrder: { kind: 'percent' },
      transferExtraMaterialsPercentage: { kind: 'percent' },
      backflushRawMaterialsBasedOn: {
        kind: 'choice',
        options: ['bom', 'transferred'],
      },
      materialConsumption: { kind: 'choice', boolean: true },
      validateComponentsQuantitiesPerBom: { kind: 'choice', boolean: true },
      enableOperationsAndJobCards: { kind: 'choice', boolean: true },
      defaultWipWarehouseId: {
        kind: 'link',
        table: 'warehouses',
        where: { isGroup: false },
        nullable: true,
      },
      defaultFgWarehouseId: {
        kind: 'link',
        table: 'warehouses',
        where: { isGroup: false },
        nullable: true,
      },
      defaultOperatingCostAccountId: {
        kind: 'link',
        table: 'accounts',
        where: { isGroup: false },
        nullable: true,
      },
    },
  },
  // stock/doctype/stock_settings/stock_settings.json.
  stock: {
    table: 'stockSettings',
    title: 'Stock Settings',
    fields: {
      itemGroup: {
        kind: 'link',
        table: 'itemGroups',
        where: { isGroup: false },
        nullable: true,
      },
      stockUom: { kind: 'link', table: 'uoms', nullable: true },
      // K1a (stock_settings.json): the valuation method of an item that names none, negative stock, the frozen date and days, and the
      // roles that may write into the frozen days and write back-dated vouchers (docs/design/kho-fields/k-thiet-lap.md).
      valuationMethod: {
        kind: 'choice',
        options: VALUATION_METHODS,
        supported: SUPPORTED_METHODS,
        nullable: true,
      },
      allowNegativeStock: { kind: 'choice', boolean: true },
      stockFrozenUpto: { kind: 'date', nullable: true },
      stockFrozenUptoDays: { kind: 'int', min: 0, max: 3650, nullable: true },
      stockAuthRole: { kind: 'text', nullable: true },
      roleAllowedToCreateEditBackDatedTransactions: {
        kind: 'text',
        nullable: true,
      },
      // The nightly reorder of items below their reorder level (dot-3 2.3, 2.4) and who is told.
      autoReorder: { kind: 'choice', boolean: true },
      reorderTime: { kind: 'time', default: '06:00' },
      reorderNotifyRole: { kind: 'text', nullable: true },
      // K2s (k-thiet-lap.md): the source warehouse of a transfer may not be the target; the two accounts a stock count writes its
      // difference to (decision of 2026-12-15: 1381 for a shortage, 3381 for a surplus; TT99 TK152 3.13 b), the default of a count.
      validateMaterialTransferWarehouses: { kind: 'choice', boolean: true },
      // K57a (stock_settings.json `show_barcode_field`): the scan box on the stock entry, the count, the receipt and the purchase invoice.
      // Hidden with the `itemBarcodes` switch (server/features/manifest.ts).
      showBarcodeField: { kind: 'choice', boolean: true },
      // K57a (item_variant_settings.json): the three boxes of the one settings record of variants, kept with the stock settings.
      doNotUpdateVariants: { kind: 'choice', boolean: true },
      allowRenameAttributeValue: { kind: 'choice', boolean: true },
      allowDifferentUom: { kind: 'choice', boolean: true },
      // K57b (cong-tac.html, `thiet-lap`): lots and serial numbers. The first two are the core (a receipt that names no batch makes one);
      // the lot offered first, the days of warning, the serials an issue takes and their default series go with the switches Hạn dùng and Số sê-ri.
      autoCreateBatch: { kind: 'choice', boolean: true },
      pickBatchBy: { kind: 'choice', options: ['expiry', 'fifo'] },
      batchExpiryAlertDays: { kind: 'int', min: 1, max: 3650 },
      pickSerialBy: { kind: 'choice', options: ['fifo', 'none'] },
      // K57c (stock_settings.json): what a voucher does with a row whose quality inspection is not approved or did not pass, and whether
      // inspections may follow the voucher. Hidden with the `qualityInspection` switch.
      actionIfQualityInspectionIsNotSubmitted: { kind: 'choice', options: ['Stop', 'Warn'] },
      actionIfQualityInspectionIsRejected: { kind: 'choice', options: ['Stop', 'Warn'] },
      allowToMakeQualityInspectionAfterPurchaseOrDelivery: { kind: 'choice', boolean: true },
      stockCountShortageAccount: {
        kind: 'link',
        table: 'accounts',
        where: { isGroup: false },
        nullable: true,
      },
      stockCountSurplusAccount: {
        kind: 'link',
        table: 'accounts',
        where: { isGroup: false },
        nullable: true,
      },
    },
  },
};

export type SettingsValues = Record<string, string | number | boolean | null>;

export const isSettingGroup = (value: string): value is SettingGroup =>
  (SETTING_GROUPS as readonly string[]).includes(value);

export const settingFields = (group: SettingGroup): string[] =>
  Object.keys(DEFINITIONS[group].fields);

function viewOf(
  group: SettingGroup,
  row: Record<string, unknown>,
): SettingsValues {
  const view: SettingsValues = {};
  for (const [name, field] of Object.entries(DEFINITIONS[group].fields)) {
    const value = row[name];
    if (field.boolean)
      view[name] = value === true || value === 1 || value === 't';
    else if (field.kind === 'percent') view[name] = Number(value ?? 0);
    else if (field.kind === 'int')
      view[name] = value === null || value === undefined ? null : Number(value);
    else if (field.kind === 'date') view[name] = dateText(value);
    else
      view[name] =
        value === undefined || value === '' ? null : (value as string);
  }
  return view;
}

export async function readSettingsGroup(
  connection: DatabaseConnection,
  group: SettingGroup,
): Promise<SettingsValues> {
  const { table, title, fields } = DEFINITIONS[group];
  const readRow = async (from: string): Promise<Record<string, unknown>> => {
    const row = await connection.query
      .selectFrom(from)
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) throw new Error(`The ${title} row is missing.`);
    return row;
  };
  const row = { ...(await readRow(table)) };
  for (const [name, field] of Object.entries(fields))
    if (field.storedIn) row[name] = (await readRow(field.storedIn))[name];
  const view = viewOf(group, row);
  if (group !== 'system' && (await isShortEntry(connection)))
    Object.assign(view, shortValues(group, view));
  return view;
}

/**
 * What the short forms take for the settings their pages no longer have. A bill may go as far past the order as the goods
 * may, or a delivery inside its allowance could not be billed.
 */
function shortValues(
  group: SettingGroup,
  view: SettingsValues,
): SettingsValues {
  if (group === 'selling')
    return { overBillingAllowance: view.overDeliveryAllowance };
  if (group === 'buying')
    return {
      overBillingAllowance: view.overReceiptAllowance,
      checkSupplierInvoiceUniqueness: true,
    };
  if (group === 'stock')
    return { showBarcodeField: true, autoCreateBatch: true };
  if (group === 'manufacturing') return { materialConsumption: true };
  return {};
}

/** `get_field_precision` and the rounding of the books read these. */
export function precisionOfSystem(values: SettingsValues): SystemPrecision {
  return {
    currencyPrecision:
      typeof values.currencyPrecision === 'number'
        ? values.currencyPrecision
        : null,
    numberFormat: String(values.numberFormat ?? 'commaDot2'),
    useNumberFormatFromCurrency: values.useNumberFormatFromCurrency === true,
    floatPrecision:
      typeof values.floatPrecision === 'number' ? values.floatPrecision : 3,
  };
}

/** The system's precision settings, given to `precisionOf` (start-up and every save of System Settings). */
export async function loadSystemPrecision(
  connection: DatabaseConnection,
): Promise<void> {
  setSystemPrecision(
    precisionOfSystem(await readSettingsGroup(connection, 'system')),
  );
}

export interface SettingsWriteContext {
  readonly userId: string;
  readonly audit: AuditService | undefined;
}

const invalid = (
  code: AccountingErrorReason,
  message: string,
  field: string,
): AccountingError => new AccountingError(code, message, field);

/** Saves the fields sent; the rest stay. Every value is checked as ERPNext's Select or Link would: a choice from its options, a link to a record. */
export async function updateSettingsGroup(
  tx: DatabaseConnection,
  group: SettingGroup,
  input: Readonly<Record<string, unknown>>,
  context: SettingsWriteContext,
): Promise<{ before: SettingsValues; after: SettingsValues }> {
  const definition = DEFINITIONS[group];
  const before = await readSettingsGroup(tx, group);
  const after: SettingsValues = { ...before };
  for (const [name, field] of Object.entries(definition.fields)) {
    if (!(name in input)) continue;
    const raw = input[name] as string | number | boolean | null | undefined;
    const empty = raw === null || raw === undefined || raw === '';
    if (field.boolean) {
      if (typeof raw !== 'boolean')
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_INVALID',
          `${name} is on or off.`,
          name,
        );
      after[name] = raw;
    } else if (empty) {
      if (!field.nullable)
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_REQUIRED',
          `${name} is required.`,
          name,
        );
      after[name] = null;
    } else if (field.kind === 'choice') {
      if (!field.options?.includes(String(raw)))
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_INVALID',
          `${name} must be one of ${field.options?.join(', ')}.`,
          name,
        );
      if (field.supported && !field.supported.includes(String(raw)))
        throw stockError(
          'ACCOUNTING_STOCK_METHOD_UNSUPPORTED',
          `${String(raw)} is not supported yet.`,
          name,
        );
      after[name] = String(raw);
    } else if (field.kind === 'date') {
      if (
        !/^\d{4}-\d{2}-\d{2}$/u.test(String(raw)) ||
        Number.isNaN(Date.parse(`${String(raw)}T00:00:00Z`))
      )
        throw invalid(
          'ACCOUNTING_STOCK_SETTING_INVALID',
          `${name} is a date.`,
          name,
        );
      after[name] = String(raw);
    } else if (field.kind === 'time') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw)))
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_INVALID',
          `${name} is a time of day, HH:mm.`,
          name,
        );
      after[name] = String(raw);
    } else if (field.kind === 'text') {
      // A role key; whether anybody holds it is read when a voucher is written (`holdsRole`), so a key that names no role closes the gate to all.
      if (String(raw).length > 64)
        throw invalid(
          'ACCOUNTING_STOCK_SETTING_INVALID',
          `${name} is a role key of at most 64 characters.`,
          name,
        );
      after[name] = String(raw);
    } else if (field.kind === 'percent') {
      const number = Number(raw);
      if (!Number.isFinite(number) || number < 0 || number > 100)
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_INVALID',
          `${name} is a percentage from 0 to 100.`,
          name,
        );
      after[name] = number;
    } else if (field.kind === 'int') {
      const number = Number(raw);
      if (
        !Number.isInteger(number) ||
        number < (field.min ?? 0) ||
        number > (field.max ?? 9)
      )
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_INVALID',
          `${name} is a whole number from ${field.min} to ${field.max}.`,
          name,
        );
      after[name] = number;
    } else {
      const id = String(raw);
      const row = await tx.query
        .selectFrom(field.table as string)
        .select(['id', 'active'])
        .where('id', '=', id)
        .executeTakeFirst<{ id: string; active: unknown }>();
      if (!row || row.active === false)
        throw invalid(
          'ACCOUNTING_ERP_SETTINGS_LINK_NOT_FOUND',
          `${name} names a record that does not exist or is turned off.`,
          name,
        );
      for (const [column, wanted] of Object.entries(field.where ?? {})) {
        const found = await tx.query
          .selectFrom(field.table as string)
          .select(['id'])
          .where('id', '=', id)
          .where(column, '=', wanted as never)
          .executeTakeFirst();
        if (!found)
          throw invalid(
            'ACCOUNTING_ERP_SETTINGS_LINK_NOT_ALLOWED',
            `${name} cannot name this record.`,
            name,
          );
      }
      after[name] = id;
    }
  }
  const changed = diffFields(before, after, Object.keys(definition.fields));
  const names = Object.keys(changed);
  if (!names.length) return { before, after: before };
  if (group === 'stock' && names.includes('valuationMethod')) {
    await assertPeriodValuationOpen(tx, { method: after.valuationMethod as string | null }, 'valuationMethod');
    // company.py `cant_change_valuation_method`; owner decision 18/12/2026: with stock rows written the default method never changes (no change command).
    const used = await tx.query
      .selectFrom('stockLedgerEntries')
      .select(['id'])
      .limit(1)
      .executeTakeFirst();
    if (
      used &&
      (before.valuationMethod ?? 'FIFO') !== (after.valuationMethod ?? 'FIFO')
    )
      throw stockError(
        'ACCOUNTING_STOCK_METHOD_LOCKED',
        'The default method of valuation cannot change: there are stock ledger rows.',
        'valuationMethod',
      );
    await writeDefaultMethod(tx, after.valuationMethod as string | null);
  }
  const writes = new Map<string, Record<string, unknown>>();
  for (const name of names) {
    const table = definition.fields[name]?.storedIn ?? definition.table;
    const values = writes.get(table) ?? {
      updatedById: context.userId,
      updatedAt: new Date(),
    };
    values[name] = after[name];
    writes.set(table, values);
  }
  for (const [table, values] of writes)
    await tx.query
      .updateTable(table)
      .set(values)
      .where('id', '=', 'main')
      .execute();
  await context.audit?.record(tx, {
    category: 'admin',
    action: `settings.${group}Update`,
    objectType: `settings.${group}`,
    objectId: 'main',
    objectLabel: definition.title,
    changes: { fields: changed },
  });
  return { before, after };
}
