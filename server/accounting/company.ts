import type { DatabaseConnection } from '@nocobase/db';

import { diffFields } from '../audit/service.js';
import type { AuditService } from '../audit/service.js';
import type { DocumentType } from '../documents/registry.js';
import { searchTextOf } from '../documents/search.js';
import { COMPANY_ACCOUNT_FIELDS } from './constants.js';
import { accountingFramework, type AccountingFramework } from './framework.js';
import { REVALUATION_FREQUENCIES } from './fx-types.js';
import { AccountingError } from './errors.js';
import type { LedgerProbe } from './ledger.js';
import { kindOfItem } from '../stock/item-rules.js';
import { featureIsOff } from '../features/off-gate.js';
import { assertPeriodValuationOpen } from '../stock/period-gate.js';
import { isPeriodKind, periodKindLocked } from '../stock/period-calendar.js';
import {
  allowedMethods,
  INVENTORY_METHODS,
  type InventoryMethod,
} from '../stock/methods.js';
import {
  asString,
  dateText,
  flag,
  forgetCompanyRow,
  readCompanyRow,
  text,
} from './records.js';

/**
 * The one company (accounts/doctype company/company.py, the accounting part: docs/design/accounting-fields/khai-bao.md,
 * Company, stage 1) and what saving it checks. erp2 has one company, so the row is `companies.id = 'main'`, made by the
 * migration; there is no create, no delete and no tree of companies.
 */

export const COMPANY_RECONCILIATION_OPTIONS = [
  'advancePaymentDate',
  'oldestOfInvoiceOrAdvance',
  'reconciliationDate',
] as const;

export const COMPANY_CHART_BASES = ['standardTemplate'] as const;

/** The company as the API shows it; dates are `YYYY-MM-DD`. */
export interface CompanyView {
  companyName: string;
  taxId: string | null;
  defaultCurrency: string;
  createChartOfAccountsBasedOn: string | null;
  chartOfAccounts: string | null;
  /** The accounting regime, read from the chart the company loaded (framework.ts); read only. */
  framework: AccountingFramework;
  defaultBankAccount: string | null;
  defaultCashAccount: string | null;
  defaultReceivableAccount: string | null;
  roundOffAccount: string | null;
  writeOffAccount: string | null;
  bankChargesAccount: string | null;
  defaultPayableAccount: string | null;
  defaultIncomeAccount: string | null;
  defaultExpenseAccount: string | null;
  defaultDiscountAccount: string | null;
  purchaseDiscountAccount: string | null;
  defaultAdvanceReceivedAccount: string | null;
  defaultAdvancePaidAccount: string | null;
  /** B17: the account both a gain and a loss go to when the two below are not set (company.json `exchange_gain_loss_account`). */
  exchangeGainLossAccount: string | null;
  exchangeGainAccount: string | null;
  exchangeLossAccount: string | null;
  /** B17: the one account the period-end revaluation books to (`unrealized_exchange_gain_loss_account`). */
  unrealizedExchangeGainLossAccount: string | null;
  /** B19: the account a deferred row of a sales or purchase invoice books to when it names none (3387, 242). */
  defaultDeferredRevenueAccount: string | null;
  defaultDeferredExpenseAccount: string | null;
  /** B20-1: the accounts of the fixed assets a category falls back to (company.json); the two disposal accounts are the TT99 split (811, 711). */
  accumulatedDepreciationAccount: string | null;
  depreciationExpenseAccount: string | null;
  capitalWorkInProgressAccount: string | null;
  assetReceivedButNotBilled: string | null;
  disposalGainAccount: string | null;
  disposalLossAccount: string | null;
  /** Imported goods (docs/design/nhap-khau.md): import duty 3333, excise 3332, environment tax 33381, import VAT 33312, and the
   * deductible input VAT of goods (1331) and of fixed assets (1332). */
  importDutyAccount: string | null;
  importExciseAccount: string | null;
  importEnvironmentTaxAccount: string | null;
  importVatAccount: string | null;
  importVatDeductibleAccount: string | null;
  importVatAssetAccount: string | null;
  /** B20-1: the cost centre depreciation books to when the card names none (`depreciation_cost_center`). */
  depreciationCostCenter: string | null;
  /** B20-1: kept from company.json `series_for_depreciation_entry`; erp2 numbers a journal by its numbering settings (no effect yet). */
  seriesForDepreciationEntry: string | null;
  /** B17: the finance book a report and the ledger take when none is picked (`default_finance_book`). */
  defaultFinanceBook: string | null;
  /**
   * K2u-b (màn Thiết lập kho): the stock columns of the company. `inventoryAccountingMethod` (`perpetual` or `periodic`) is chosen once
   * at setup: it is written with the form until the stock ledger has a row and never after (owner decision 18/12/2026; `checkInventoryMethod`).
   */
  inventoryAccountingMethod: string;
  /**
   * The period the price is averaged over: `month` (default), `quarter` or `year`; the fiscal year of the company sets the bounds. Chosen once
   * like the method: it saves until a price period or a closing of the period is queued or done, then 400 `ACCOUNTING_STOCK_PERIOD_KIND_LOCKED`
   * (Loại công ty, đợt 3).
   */
  valuationPeriodKind: 'month' | 'quarter' | 'year';
  enableItemWiseInventoryAccount: boolean;
  defaultInTransitWarehouse: string | null;
  defaultWarehouse: string | null;
  /**
   * How the company pays VAT (decision 11 of dot-2-hoa-don-va-tra-tien.md): by deduction, or directly on added value, and
   * then the VAT of what it buys is part of the cost.
   */
  vatMethod: 'deduction' | 'direct';
  /** B17: the revaluation makes itself every `autoErrFrequency` and its journals are approved at once when `submitErrJv`. */
  autoExchangeRateRevaluation: boolean;
  autoErrFrequency: string | null;
  submitErrJv: boolean;
  roundOffForOpening: string | null;
  roundOffCostCenter: string | null;
  costCenter: string | null;
  creditLimit: number | null;
  paymentTerms: string | null;
  bookAdvancePaymentsInSeparatePartyAccount: boolean;
  reconcileOnAdvancePaymentDate: boolean;
  reconciliationTakesEffectOn: string;
  accountsFrozenTillDate: string | null;
  roleAllowedForFrozenEntries: string | null;
  /** A person with this role is only warned by a budget set to `Stop` (company.json `exception_budget_approver_role`, B18). */
  exceptionBudgetApproverRole: string | null;
  /** company.json: the country (the id of its record in the Country catalog; required there), the founding date, how to reach the company, the registration text, a description and the logo (an image kept as a data URL). */
  country: string;
  /** company.json `default_letter_head`, `default_selling_terms`, `default_buying_terms`: what a new invoice takes when it names none. */
  defaultLetterHead: string | null;
  /** company.json `default_letter_head_report`: the letter head the printed reports carry. */
  defaultLetterHeadReport: string | null;
  defaultSellingTerms: string | null;
  defaultBuyingTerms: string | null;
  dateOfEstablishment: string | null;
  /** The address the prints put under the company's name. */
  address: string | null;
  phoneNo: string | null;
  email: string | null;
  website: string | null;
  registrationDetails: string | null;
  companyDescription: string | null;
  companyLogo: string | null;
  /** company.py:732 `set_reporting_currency`: always the company's currency (there is no parent company). Read only. */
  reportingCurrency: string;
}

/** The logo is a small image in the row (about 300 KB as an image, a third more as text). */
export const COMPANY_LOGO_MAX_CHARS = 420_000;

export type CompanyInput = Partial<Omit<CompanyView, 'framework'>>;

/**
 * The company's columns that name a catalog record, `[field, table, catalog]`: what saving checks and what a catalog record's
 * deletion counts (`DocumentRegistry.declareExternalLink`; Frappe `delete_doc.py check_if_doc_is_linked` refuses on any link).
 */
export const COMPANY_CATALOG_LINKS = [
  ['country', 'countries', 'country'],
  ['defaultLetterHead', 'letterHeads', 'letterHead'],
  ['defaultLetterHeadReport', 'letterHeads', 'letterHead'],
  ['defaultSellingTerms', 'termsAndConditions', 'termsAndConditions'],
  ['defaultBuyingTerms', 'termsAndConditions', 'termsAndConditions'],
  ['defaultFinanceBook', 'financeBooks', 'financeBook'],
] as const;

/** The columns a person may write: every one of the view. (`updatedById` and `updatedAt` are the row's own.) */
export const COMPANY_FIELDS = [
  'companyName',
  'taxId',
  'defaultCurrency',
  'createChartOfAccountsBasedOn',
  'chartOfAccounts',
  ...COMPANY_ACCOUNT_FIELDS,
  'defaultFinanceBook',
  'inventoryAccountingMethod',
  'valuationPeriodKind',
  'enableItemWiseInventoryAccount',
  'defaultInTransitWarehouse',
  'defaultWarehouse',
  'vatMethod',
  'autoExchangeRateRevaluation',
  'autoErrFrequency',
  'submitErrJv',
  'roundOffCostCenter',
  'costCenter',
  'depreciationCostCenter',
  'seriesForDepreciationEntry',
  'creditLimit',
  'paymentTerms',
  'bookAdvancePaymentsInSeparatePartyAccount',
  'reconcileOnAdvancePaymentDate',
  'reconciliationTakesEffectOn',
  'accountsFrozenTillDate',
  'roleAllowedForFrozenEntries',
  'exceptionBudgetApproverRole',
  'country',
  'defaultLetterHead',
  'defaultLetterHeadReport',
  'defaultSellingTerms',
  'defaultBuyingTerms',
  'dateOfEstablishment',
  'address',
  'phoneNo',
  'email',
  'website',
  'registrationDetails',
  'companyDescription',
  'companyLogo',
  'reportingCurrency',
] as readonly string[];

/** What a person may write: every field but `reportingCurrency`, which follows the currency. */
export const COMPANY_WRITABLE_FIELDS = COMPANY_FIELDS.filter(
  (name) => name !== 'reportingCurrency',
);

export function companyView(row: Record<string, unknown>): CompanyView {
  const view = {} as Record<string, unknown>;
  for (const name of COMPANY_FIELDS) view[name] = row[name] ?? null;
  const credit = row.creditLimit;
  return {
    ...(view as unknown as CompanyView),
    companyName: asString(row.companyName),
    defaultCurrency: asString(row.defaultCurrency, 'VND'),
    creditLimit:
      credit === null || credit === undefined ? null : Number(credit),
    bookAdvancePaymentsInSeparatePartyAccount: flag(
      row.bookAdvancePaymentsInSeparatePartyAccount,
    ),
    reconcileOnAdvancePaymentDate: flag(row.reconcileOnAdvancePaymentDate),
    reconciliationTakesEffectOn: asString(
      row.reconciliationTakesEffectOn,
      'oldestOfInvoiceOrAdvance',
    ),
    accountsFrozenTillDate: dateText(row.accountsFrozenTillDate),
    defaultFinanceBook: text(row.defaultFinanceBook),
    inventoryAccountingMethod:
      row.inventoryAccountingMethod === 'periodic' ? 'periodic' : 'perpetual',
    valuationPeriodKind: isPeriodKind(row.valuationPeriodKind)
      ? row.valuationPeriodKind
      : 'month',
    enableItemWiseInventoryAccount: flag(row.enableItemWiseInventoryAccount),
    defaultInTransitWarehouse: text(row.defaultInTransitWarehouse),
    defaultWarehouse: text(row.defaultWarehouse),
    vatMethod: row.vatMethod === 'direct' ? 'direct' : 'deduction',
    autoExchangeRateRevaluation: flag(row.autoExchangeRateRevaluation),
    autoErrFrequency: text(row.autoErrFrequency),
    submitErrJv: flag(row.submitErrJv),
    taxId: text(row.taxId),
    chartOfAccounts: text(row.chartOfAccounts),
    framework: accountingFramework(text(row.chartOfAccounts)),
    createChartOfAccountsBasedOn: text(row.createChartOfAccountsBasedOn),
    paymentTerms: text(row.paymentTerms),
    roleAllowedForFrozenEntries: text(row.roleAllowedForFrozenEntries),
    exceptionBudgetApproverRole: text(row.exceptionBudgetApproverRole),
    seriesForDepreciationEntry: text(row.seriesForDepreciationEntry),
    country: asString(row.country, 'country-vn'),
    defaultLetterHead: text(row.defaultLetterHead),
    defaultLetterHeadReport: text(row.defaultLetterHeadReport),
    defaultSellingTerms: text(row.defaultSellingTerms),
    defaultBuyingTerms: text(row.defaultBuyingTerms),
    dateOfEstablishment: dateText(row.dateOfEstablishment),
    address: text(row.address),
    phoneNo: text(row.phoneNo),
    email: text(row.email),
    website: text(row.website),
    registrationDetails: text(row.registrationDetails),
    companyDescription: text(row.companyDescription),
    companyLogo: text(row.companyLogo),
    reportingCurrency: asString(
      row.reportingCurrency,
      asString(row.defaultCurrency, 'VND'),
    ),
  };
}

export async function readCompany(
  connection: DatabaseConnection,
): Promise<CompanyView> {
  return companyView(await readCompanyRow(connection));
}

export interface CompanyContext {
  readonly userId: string;
  /** The keys of the roles that exist, read before the transaction. */
  readonly roles: ReadonlySet<string>;
  /** The keys of the chart templates shipped with the app. */
  readonly charts: ReadonlySet<string>;
  readonly ledger: LedgerProbe;
  readonly audit: AuditService | undefined;
  readonly costCenterType: DocumentType;
}

const trimmed = (value: string | null | undefined): string | null => {
  const clean = (value ?? '').trim();
  return clean || null;
};

/**
 * The inventory accounting method (perpetual or periodic) is chosen once at setup (owner decision 18/12/2026): once the stock ledger has a
 * row it never changes (400 `ACCOUNTING_STOCK_METHOD_LOCKED`). Before that, a method the circular does not allow under the new one
 * (k1-phuong-phap.md 4.10) for an item stops the change, naming the items.
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   raw knex rows are untyped; each value is narrowed where it is read (the same as server/stock/item-rules.ts). */
async function checkInventoryMethod(
  tx: DatabaseConnection,
  next: CompanyView,
): Promise<void> {
  const to = next.inventoryAccountingMethod;
  if (!(INVENTORY_METHODS as readonly string[]).includes(to))
    throw new AccountingError(
      'ACCOUNTING_STOCK_METHOD_INVALID',
      `${to} is not an inventory accounting method.`,
      'inventoryAccountingMethod',
    );
  await assertPeriodValuationOpen(tx, { inventoryMethod: to }, 'inventoryAccountingMethod');
  const used = await tx.query
    .selectFrom('stockLedgerEntries')
    .select(['id'])
    .limit(1)
    .executeTakeFirst();
  if (used)
    throw new AccountingError(
      'ACCOUNTING_STOCK_METHOD_LOCKED',
      'The inventory accounting method cannot change: there are stock ledger rows.',
      'inventoryAccountingMethod',
    );
  const knex = await tx.client<import('knex').Knex>();
  const stockItems = (await knex('items')
    .where('is_stock_item', true)
    .orderBy('id')
    .select('id', 'name', 'item_group', 'valuation_method'));
  const company = await stockColumnsOfCompany(knex);
  const lost: { id: string; name: string | null; method: string }[] = [];
  for (const row of stockItems) {
    const method =
      (row.valuation_method as string | null) ||
      company.valuationMethod ||
      'FIFO';
    const kind = await kindOfItem(
      knex,
      String(row.id),
      { itemGroup: row.item_group },
      company.defaultInventoryAccount,
    );
    if (
      !allowedMethods(
        next.framework,
        kind,
        to as InventoryMethod,
      ).includes(method as never)
    )
      lost.push({
        id: String(row.id),
        name: typeof row.name === 'string' ? row.name : null,
        method,
      });
  }
  if (lost.length)
    throw new AccountingError(
      'ACCOUNTING_STOCK_METHOD_INVALID',
      `Keeping stock by ${to} does not allow the method of: ${lost
        .slice(0, 20)
        .map((row) => `${row.name ?? row.id} (${row.method})`)
        .join(', ')}. Change those items first.`,
      'inventoryAccountingMethod',
    );
}

/** The period of the average price is chosen once (owner decision 18/12/2026): it changes until the first close, never after. */
async function checkPeriodKind(
  tx: DatabaseConnection,
  next: CompanyView,
): Promise<void> {
  if (!isPeriodKind(next.valuationPeriodKind))
    throw new AccountingError(
      'ACCOUNTING_STOCK_PERIOD_INVALID',
      'The price is closed by the month, the quarter or the year.',
      'valuationPeriodKind',
    );
  if (await periodKindLocked(await tx.client<import('knex').Knex>()))
    throw new AccountingError(
      'ACCOUNTING_STOCK_PERIOD_KIND_LOCKED',
      'The period of the price cannot change: a period has been closed.',
      'valuationPeriodKind',
    );
}

async function stockColumnsOfCompany(knex: import('knex').Knex): Promise<{
  valuationMethod: string | null;
  defaultInventoryAccount: string | null;
}> {
  const row = (await knex('companies')
    .where('id', 'main')
    .first('valuation_method', 'default_inventory_account'));
  return {
    valuationMethod: row?.valuation_method ?? null,
    defaultInventoryAccount: row?.default_inventory_account ?? null,
  };
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */

/**
 * `validate_default_accounts` and its neighbours (company.py 364 to 457): every default account exists, is in use, is a
 * ledger account and holds the company's currency (or none); the cost centres are ledger cost centres; the currency
 * cannot change once there are entries.
 */
async function check(
  tx: DatabaseConnection,
  before: CompanyView,
  next: CompanyView,
  context: CompanyContext,
): Promise<void> {
  if (!next.companyName)
    throw new AccountingError(
      'ACCOUNTING_COMPANY_ACCOUNT_INVALID',
      'The company needs a name.',
      'companyName',
    );
  // company.py 443 to 457 `check_if_transactions_exist`.
  if (
    next.defaultCurrency !== before.defaultCurrency &&
    (await context.ledger.hasAnyEntries(tx))
  )
    throw new AccountingError(
      'ACCOUNTING_COMPANY_CURRENCY_LOCKED',
      'The currency cannot change: the company already has transactions.',
      'defaultCurrency',
    );
  if (next.inventoryAccountingMethod !== before.inventoryAccountingMethod)
    await checkInventoryMethod(tx, next);
  if (next.valuationPeriodKind !== before.valuationPeriodKind)
    await checkPeriodKind(tx, next);
  if (next.chartOfAccounts && !context.charts.has(next.chartOfAccounts))
    throw new AccountingError(
      'ACCOUNTING_COMPANY_CHART_SOURCE',
      `${next.chartOfAccounts} is not a chart of accounts of this application.`,
      'chartOfAccounts',
    );
  // company.json `country` is a required link to the Country catalog.
  if (next.country !== before.country || !next.country) {
    const country = next.country
      ? await tx.query
          .selectFrom('countries')
          .select(['id'])
          .where('id', '=', next.country)
          .executeTakeFirst<Record<string, unknown>>()
      : undefined;
    if (!country)
      throw new AccountingError(
        'ACCOUNTING_COMPANY_INFO_INVALID',
        'The country does not exist.',
        'country',
      );
  }
  // company.json `default_letter_head`, `default_selling_terms` and `default_buying_terms`: records that exist and are in use.
  // `default_letter_head_report` too; the two letter heads are told apart by what they are for (company.js:79-95 `set_query`).
  for (const [field, table] of COMPANY_CATALOG_LINKS.filter(([, , catalog]) =>
    ['letterHead', 'termsAndConditions'].includes(catalog),
  )) {
    const id = next[field];
    if (!id || id === before[field]) continue;
    const row = await tx.query
      .selectFrom(table)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || !flag(row.active))
      throw new AccountingError(
        'ACCOUNTING_COMPANY_INFO_INVALID',
        'The record does not exist or is turned off.',
        field,
      );
    if (field === 'defaultLetterHead' || field === 'defaultLetterHeadReport') {
      const wanted = field === 'defaultLetterHead' ? 'docType' : 'report';
      if (
        (typeof row.letterHeadFor === 'string'
          ? row.letterHeadFor
          : 'docType') !== wanted
      )
        throw new AccountingError(
          'ACCOUNTING_COMPANY_INFO_INVALID',
          `This letter head is not for ${wanted === 'report' ? 'reports' : 'documents'}.`,
          field,
        );
    }
  }
  // A Vietnamese tax code has 10 digits, or 13 with the branch number (cai-dat-5-man-v2/01-cong-ty-loi-1440.png). A saved
  // value that is already wrong is not refused again while the person edits something else.
  if (next.taxId && next.taxId !== before.taxId) {
    const digits = next.taxId.replace(/\D/gu, '').length;
    if (digits !== 10 && digits !== 13)
      throw new AccountingError(
        'ACCOUNTING_COMPANY_TAX_ID_LENGTH',
        'A tax code has 10 or 13 digits.',
        'taxId',
        { digits },
      );
  }
  if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))
    throw new AccountingError(
      'ACCOUNTING_COMPANY_INFO_INVALID',
      `${next.email} is not a valid email address.`,
      'email',
    );
  if (next.companyLogo) {
    if (
      !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(
        next.companyLogo,
      ) ||
      next.companyLogo.length > COMPANY_LOGO_MAX_CHARS
    )
      throw new AccountingError(
        'ACCOUNTING_COMPANY_INFO_INVALID',
        'The logo is a PNG, JPEG, WebP or GIF image of at most 300 KB.',
        'companyLogo',
      );
  }
  for (const field of [
    'roleAllowedForFrozenEntries',
    'exceptionBudgetApproverRole',
  ] as const)
    if (next[field] && !context.roles.has(next[field]))
      throw new AccountingError(
        'ACCOUNTING_COMPANY_ROLE_NOT_FOUND',
        `The role ${next[field]} does not exist.`,
        field,
      );
  const ids = [
    ...new Set(
      COMPANY_ACCOUNT_FIELDS.map(
        (field) => next[field as keyof CompanyView] as string | null,
      ).filter((id): id is string => !!id),
    ),
  ];
  if (ids.length) {
    const rows = await tx.query
      .selectFrom('accounts')
      .select(['id', 'name', 'isGroup', 'active', 'accountCurrency'])
      .where('id', 'in', ids)
      .execute<Record<string, unknown>>();
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    for (const field of COMPANY_ACCOUNT_FIELDS) {
      const id = next[field as keyof CompanyView] as string | null;
      if (!id) continue;
      const row = byId.get(id);
      const invalid = (message: string) =>
        new AccountingError(
          'ACCOUNTING_COMPANY_ACCOUNT_INVALID',
          message,
          field,
        );
      if (!row) throw invalid('The account does not exist.');
      if (!flag(row.active)) throw invalid(`${String(row.name)} is disabled.`);
      if (flag(row.isGroup))
        throw invalid(`${String(row.name)} is a group, not a ledger account.`);
      // company.py:414 `validate_default_accounts` keeps this rule with many currencies: a default account is in the company's currency.
      const currency = text(row.accountCurrency);
      if (currency && currency !== next.defaultCurrency)
        throw invalid(
          `${String(row.name)} is in ${currency}, not in the company's currency ${next.defaultCurrency}.`,
        );
    }
  }
  // company.json `payment_terms` links a Payment Terms Template: one that exists and is in use.
  if (next.paymentTerms && next.paymentTerms !== before.paymentTerms) {
    const template = await tx.query
      .selectFrom('paymentTermsTemplates')
      .select(['id', 'active'])
      .where('id', '=', next.paymentTerms)
      .executeTakeFirst<Record<string, unknown>>();
    if (!template || !flag(template.active))
      throw new AccountingError(
        'ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID',
        'The payment terms template does not exist or is turned off.',
        'paymentTerms',
      );
  }
  // B17 (company.json): the default finance book is one of the catalog; the automatic revaluation needs how often it runs.
  if (next.defaultFinanceBook) {
    const book = await tx.query
      .selectFrom('financeBooks')
      .select(['id', 'active'])
      .where('id', '=', next.defaultFinanceBook)
      .executeTakeFirst<Record<string, unknown>>();
    if (!book || !flag(book.active))
      throw new AccountingError(
        'ACCOUNTING_FX_FINANCE_BOOK_INVALID',
        'The finance book does not exist or is turned off.',
        'defaultFinanceBook',
      );
  }
  if (
    next.autoErrFrequency &&
    !(REVALUATION_FREQUENCIES as readonly string[]).includes(
      next.autoErrFrequency,
    )
  )
    throw new AccountingError(
      'ACCOUNTING_FX_FREQUENCY_INVALID',
      'The frequency is daily, weekly or monthly.',
      'autoErrFrequency',
    );
  if (next.autoExchangeRateRevaluation && !next.autoErrFrequency)
    throw new AccountingError(
      'ACCOUNTING_FX_FREQUENCY_INVALID',
      'The automatic revaluation needs how often it runs.',
      'autoErrFrequency',
    );
  // K2u-b: the two warehouses of the company are warehouses that exist and hold stock (never a group).
  for (const field of [
    'defaultInTransitWarehouse',
    'defaultWarehouse',
  ] as const) {
    const id = next[field];
    if (!id || id === before[field]) continue;
    const row = await tx.query
      .selectFrom('warehouses')
      .select(['id', 'isGroup', 'active'])
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || flag(row.isGroup) || !flag(row.active))
      throw new AccountingError(
        'ACCOUNTING_COMPANY_WAREHOUSE_INVALID',
        'The warehouse must be an active warehouse that is not a group.',
        field,
      );
  }
  for (const field of [
    'roundOffCostCenter',
    'costCenter',
    'depreciationCostCenter',
  ] as const) {
    const id = next[field];
    if (!id) continue;
    const row = await tx.query
      .selectFrom('costCenters')
      .select(['id', 'isGroup', 'active'])
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || flag(row.isGroup) || !flag(row.active))
      throw new AccountingError(
        'ACCOUNTING_COMPANY_COST_CENTER_INVALID',
        'The cost centre must be an active cost centre that is not a group.',
        field,
      );
  }
}

/**
 * Saves the company: the fields sent change, the rest stay (a PUT of part of the form). The root cost centre follows the
 * company's name (company.py 216 to 224: the root cost centre is renamed with the company). One audit row names every field
 * that changed.
 */
export async function updateCompany(
  tx: DatabaseConnection,
  input: CompanyInput,
  context: CompanyContext,
): Promise<{ before: CompanyView; after: CompanyView }> {
  const before = await readCompany(tx);
  const next: CompanyView = { ...before };
  for (const field of COMPANY_WRITABLE_FIELDS) {
    if (!(field in input)) continue;
    const value = (input as Record<string, unknown>)[field];
    (next as unknown as Record<string, unknown>)[field] =
      typeof value === 'string' ? trimmed(value) : (value ?? null);
  }
  if (!next.defaultCurrency) next.defaultCurrency = before.defaultCurrency;
  next.vatMethod ||= before.vatMethod;
  // Direct VAT is the revenue times the rate of the tax industry group (Luật GTGT Điều 12 khoản 2): without the groups it cannot be chosen.
  if (
    next.vatMethod === 'direct' &&
    before.vatMethod !== 'direct' &&
    (await featureIsOff(tx, 'salesTaxLocations'))
  )
    throw new AccountingError(
      'ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS',
      'The direct method of VAT needs the tax industry groups: switch them on first.',
      'vatMethod',
    );
  // company.py:732 `set_reporting_currency`: with no parent company the reporting currency is the company's currency.
  next.reportingCurrency = next.defaultCurrency;
  next.country = (next.country ?? '').trim();
  next.companyName = (next.companyName ?? '').trim();
  // `validate_coa_input` (company.py 657 to 667): anything but "Existing Company" is "Standard Template". There is one company, so
  // "Existing Company" is not a choice (khai-bao.md) and the value is always the template one.
  next.createChartOfAccountsBasedOn = 'standardTemplate';
  await check(tx, before, next, context);
  const changed = diffFields(
    before as unknown as Record<string, unknown>,
    next as unknown as Record<string, unknown>,
    COMPANY_FIELDS,
  );
  const names = Object.keys(changed);
  if (!names.length) return { before, after: before };
  const values: Record<string, unknown> = {
    updatedById: context.userId,
    updatedAt: new Date(),
  };
  for (const name of names)
    values[name] = (next as unknown as Record<string, unknown>)[name];
  await tx.query
    .updateTable('companies')
    .set(values)
    .where('id', '=', 'main')
    .execute();
  forgetCompanyRow(tx);
  if (next.companyName !== before.companyName) {
    const roots = await tx.query
      .selectFrom('costCenters')
      .selectAll()
      .where('parentCostCenter', 'is', null)
      .where('name', '=', before.companyName)
      .execute<Record<string, unknown>>();
    for (const root of roots) {
      const renamed = { ...root, name: next.companyName };
      await tx.query
        .updateTable('costCenters')
        .set({
          name: next.companyName,
          searchText: searchTextOf(context.costCenterType, renamed),
          updatedAt: new Date(),
        })
        .where('id', '=', String(root.id))
        .execute();
    }
  }
  await context.audit?.record(tx, {
    category: 'admin',
    action: 'accounting.companyUpdate',
    objectType: 'accounting.company',
    objectId: 'main',
    objectLabel: next.companyName,
    changes: { fields: changed },
  });
  return { before, after: next };
}
