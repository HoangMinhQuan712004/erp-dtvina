import type { DatabaseConnection } from '@nocobase/db';
import {
  AccountingCalcError,
  buildPaymentSchedule,
  calculateInvoice,
  validatePaymentScheduleAmount,
  validatePaymentScheduleDates,
  validatePaymentTermsTemplate,
  type CalculatedScheduleRow,
  type InvoiceAdvanceInput,
  type InvoiceCalculation,
  type InvoiceInput,
  type InvoiceItemInput,
  type InvoiceTaxInput,
  type ItemTaxTemplateRow,
  type PaymentTermInput,
} from '@erp2/accounting-calc';

import type { CompanyView } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { assertCurrency, getExchangeRate, missingRate, sideOf } from './fx.js';
import { applyImport, assertNoImportVatRow } from './import-purchase.js';
import { calcReason } from './invoice-errors.js';
import { dueDateFinding } from './invoice-due-date.js';
import {
  approvedReturns,
  defaultItemTaxTemplate,
  readItemTaxTemplate,
  readParty,
  readPartyAccount,
  readPartyGroup,
  readTaxTemplate,
  readTermsTemplate,
  storedInvoice,
  type InvoiceLines,
  type PartyRow,
  type Row,
} from './invoice-store.js';
import { INVOICE_LINE_KEYS, type InvoiceSpec } from './invoice-types.js';
import { resolveItemDefaults, type ResolvedItemDefaults } from './items.js';
import {
  applyDeferredRow,
  deferredSideOf,
  readStoredDeferredRows,
} from './deferred-invoice-rules.js';
import { applySalesAssetRow } from './asset-sale.js';
import { itemTaxRowsOf, withItemTaxRows } from '../purchasing/money.js';
import {
  applyPurchaseAssetRow,
  checkPurchaseReturn,
} from './asset-purchase.js';
import { timeNow } from '../stock/voucher-common.js';
import { moneyInWords } from './money-words.js';
import { openJournalLines } from './journal-advances.js';
import { advanceEntries, unallocatedOf } from './payments.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import {
  accountNumbered,
  dateText,
  flag,
  outputVatAccount,
  readAccount,
  text,
  type AccountRow,
} from './records.js';
import type { SettingsView } from './settings.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import {
  checkTermsFor,
  readTerms,
  renderTerms,
  termsApplicable,
} from './terms.js';

/**
 * The checks and the derived fields of a sales or a purchase invoice as it is saved (docs/design/accounting-fields/hoa-don.md,
 * 2.1): the order of ERPNext's `validate`, written once for both invoices and read through an `InvoiceSpec`. The money is
 * `calculateInvoice` and the schedule `buildPaymentSchedule` of `@erp2/accounting-calc`; this file reads the catalogs they need,
 * fills what the person left empty, checks what is left against the rules, and hands back the header values and every line table
 * as they are to be stored.
 */

export interface InvoiceContext {
  readonly tx: DatabaseConnection;
  readonly spec: InvoiceSpec;
  readonly company: CompanyView;
  readonly settings: SettingsView;
  /** `YYYY-MM-DD` in the company's calendar. */
  readonly today: string;
  /** The invoice being saved; null for a new one. */
  readonly id: string | null;
  /** The approval step the invoice is in (`draft` for a new one). */
  readonly lifecycle: string;
  /**
   * The person saving holds the credit controller role (Accounts Settings): a due date beyond what the payment terms allow is then
   * only a note (`validate_due_date_with_template`, accounts/party.py:810). False when nobody is saving (the system's own writes).
   */
  readonly creditController?: boolean;
  /** `save`: the person's write; `post`: the check again at the moment of approval, which must not refuse what was saved. */
  readonly mode: 'save' | 'post';
  /**
   * Kế toán is off (dot-0-nen.md 2.6): nobody sees an account, so a tax row takes its template's account, else the company's
   * deductible input VAT, and a missing fiscal year is opened on the way (`openYear`).
   */
  readonly booksOff?: boolean;
  readonly openYear?: (tx: DatabaseConnection, day: string) => Promise<void>;
}

export interface InvoiceCheckInput {
  /** The header as it will be: stored values with what the write sent on top. */
  readonly header: Row;
  /** The lines the write sent, else those stored; a table with no rows is `[]`. */
  readonly lines: InvoiceLines;
  /** The write sent a payment schedule: keep its rows; false: build it again from the terms. */
  readonly keepSchedule: boolean;
  /** The write sent no tax rows and changed the template: copy the template again. */
  readonly refreshTaxes: boolean;
  /** The write itself carried a due date: only a date somebody typed is held against the payment terms. */
  readonly dueDateSent?: boolean;
}

export interface InvoiceCheckOutcome {
  /** The header columns the server derives, to merge into the write's values. */
  readonly values: Row;
  /** Every line table, as it is to be stored. */
  readonly lines: InvoiceLines;
  readonly calculation: InvoiceCalculation;
}

/** One refusal of the invoice rules: `ACCOUNTING_SI_<name>` for a sales invoice, `ACCOUNTING_PI_<name>` for a purchase invoice. */
function refuse(
  ctx: InvoiceContext,
  name: string,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new AccountingError(
    `ACCOUNTING_${ctx.spec.prefix}_${name}` as AccountingErrorReason,
    message,
    field,
    metadata,
  );
}

const cell = (line: string, index: number, field: string): string =>
  `lines.${line}.${index}.${field}`;

/** The refusal an `AccountingCalcError` of the package becomes, naming the cell it is about. */
function fromCalc(ctx: InvoiceContext, error: AccountingCalcError): never {
  const row = error.row === null ? null : error.row - 1;
  let field: string | undefined;
  switch (error.code) {
    case 'TAX_ROW_REFERENCE_FIRST_ROW':
    case 'TAX_ROW_REFERENCE_FORWARD':
    case 'TAX_ROW_REFERENCE_MISSING':
    case 'TAX_ROW_REFERENCE_NOT_ALLOWED':
      field = row === null ? 'taxes' : cell('taxes', row, 'rowId');
      break;
    case 'INCLUSIVE_TAX_ACTUAL':
    case 'INCLUSIVE_TAX_PREVIOUS_ROW':
    case 'INCLUSIVE_TAX_VALUATION':
      field =
        row === null ? 'taxes' : cell('taxes', row, 'includedInPrintRate');
      break;
    case 'DISCOUNT_EXCEEDS_TOTAL':
      field =
        row === null ? 'discountAmount' : cell('items', row, 'discountAmount');
      break;
    case 'ADVANCE_EXCEEDS_TOTAL':
      field = 'advances';
      break;
    case 'CONVERSION_RATE_REQUIRED':
      field = 'conversionRate';
      break;
    case 'PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE':
      field =
        row === null
          ? 'paymentSchedule'
          : cell('paymentSchedule', row, 'dueDate');
      break;
    case 'PAYMENT_SCHEDULE_DISCOUNT_DATE':
      field =
        row === null
          ? 'paymentSchedule'
          : cell('paymentSchedule', row, 'discountDate');
      break;
    case 'PAYMENT_TERMS_PORTION_TOTAL':
      field = 'paymentTermsTemplate';
      break;
    default:
      field = undefined;
  }
  throw new AccountingError(
    calcReason(ctx.spec.prefix, error.code),
    error.message,
    field,
  );
}

const MEMO_KEY = 'erp2.accounting.invoiceMemo';

interface MemoStore {
  readonly accounts: Map<string, AccountRow | undefined>;
  readonly items: Map<string, Row | undefined>;
  readonly uoms: Map<string, boolean>;
  readonly defaults: Map<string, Promise<ResolvedItemDefaults>>;
  readonly templates: Map<string, Promise<string | null>>;
  readonly fiscalYears: Map<string, Promise<Row | undefined>>;
}

/**
 * The rows of the catalogs a check reads, kept for the request: a submit checks the invoice twice, and each check read the
 * same accounts, item defaults, item tax templates and fiscal year (perf-server.md, "Đợt 4"). Nothing in a check writes a
 * catalog, so the second check sees what the first read. Outside a request (a job) each check has its own store.
 */
function memoStore(): MemoStore {
  const fresh = (): MemoStore => ({
    accounts: new Map(),
    items: new Map(),
    uoms: new Map(),
    defaults: new Map(),
    templates: new Map(),
    fiscalYears: new Map(),
  });
  const request = requestTelemetryStore.getStore();
  if (!request) return fresh();
  request.memo ??= new Map();
  let store = request.memo.get(MEMO_KEY) as MemoStore | undefined;
  if (!store) {
    store = fresh();
    request.memo.set(MEMO_KEY, store);
  }
  return store;
}

/** Reads a catalog row once per request (see {@link memoStore}); each read goes through the check's own transaction. */
class Memo {
  private readonly accounts: MemoStore['accounts'];
  private readonly items: MemoStore['items'];
  private readonly uoms: MemoStore['uoms'];
  private readonly defaults: MemoStore['defaults'];
  private readonly templates: MemoStore['templates'];
  private readonly fiscalYears: MemoStore['fiscalYears'];
  constructor(private readonly tx: DatabaseConnection) {
    const store = memoStore();
    this.accounts = store.accounts;
    this.items = store.items;
    this.uoms = store.uoms;
    this.defaults = store.defaults;
    this.templates = store.templates;
    this.fiscalYears = store.fiscalYears;
  }

  /** The fiscal year that holds a day, read once per day. */
  fiscalYear(day: string): Promise<Row | undefined> {
    let known = this.fiscalYears.get(day);
    if (!known) {
      known = this.tx.query
        .selectFrom('fiscalYears')
        .select(['id'])
        .where('yearStartDate', '<=', day)
        .where('yearEndDate', '>=', day)
        .executeTakeFirst<Row>();
      // A failed read is not kept.
      known.catch(() => this.fiscalYears.delete(day));
      this.fiscalYears.set(day, known);
    }
    return known;
  }

  async account(id: string): Promise<AccountRow | undefined> {
    if (!this.accounts.has(id))
      this.accounts.set(id, await readAccount(this.tx, id));
    return this.accounts.get(id);
  }

  async item(id: string): Promise<Row | undefined> {
    if (!this.items.has(id))
      this.items.set(
        id,
        await this.tx.query
          .selectFrom('items')
          .selectAll()
          .where('id', '=', id)
          .executeTakeFirst<Row>(),
      );
    return this.items.get(id);
  }

  /** The defaults of an item (own row, group, company), read once per item for the whole check. */
  itemDefaults(
    itemId: string,
    company: CompanyView,
  ): Promise<ResolvedItemDefaults> {
    let known = this.defaults.get(itemId);
    if (!known) {
      known = resolveItemDefaults(
        this.tx,
        { item: itemId },
        // The view holds every column the fallback reads, under the same names.
        { company: company as unknown as Record<string, unknown> },
      );
      this.defaults.set(itemId, known);
    }
    return known;
  }

  /** The item tax template an item takes on a day, read once per item and day for the whole check. */
  itemTaxTemplate(
    item: { readonly id: string; readonly itemGroup: string | null },
    day: string,
  ): Promise<string | null> {
    const key = `${item.id}|${day}`;
    let known = this.templates.get(key);
    if (!known) {
      known = defaultItemTaxTemplate(this.tx, item, day);
      this.templates.set(key, known);
    }
    return known;
  }

  async wholeNumberUom(id: string): Promise<boolean> {
    if (!this.uoms.has(id)) {
      const row = await this.tx.query
        .selectFrom('uoms')
        .select(['wholeNumber'])
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      this.uoms.set(id, flag(row?.wholeNumber));
    }
    return this.uoms.get(id) ?? false;
  }
}

const hasValue = (value: unknown): boolean =>
  value !== null && value !== undefined && value !== '';

/** The fields a person can type on an item row, kept as typed. Everything else on the row is derived. */
const optionalNumber = (value: unknown): number | undefined =>
  hasValue(value) ? numberOf(value) : undefined;

/**
 * F87, the terms and conditions of an invoice. A template that is named must be in use and apply to the module
 * (`validate_terms_and_conditions`, selling_controller.py:57, buying_controller.py:53). A new draft that names none takes the company's
 * (`default_selling_terms`, `default_buying_terms`) and, with no text of its own, the text of the template (`onload` of the two
 * controllers, which fills `terms` through `set_missing_terms`, accounts_controller.py:709).
 */
async function applyTerms(
  ctx: InvoiceContext,
  header: Row,
  set: (name: string, value: unknown) => void,
): Promise<void> {
  const { tx, spec, company } = ctx;
  const module = spec.kind === 'sales' ? 'selling' : 'buying';
  if (ctx.mode === 'save' && text(header.tcName))
    await checkTermsFor(tx, String(header.tcName), module);
  if (ctx.id !== null || text(header.terms)) return;
  if (!text(header.tcName)) {
    const standard =
      spec.kind === 'sales'
        ? company.defaultSellingTerms
        : company.defaultBuyingTerms;
    if (!standard) return;
    set('tcName', standard);
  }
  const row = await readTerms(tx, String(header.tcName));
  if (row && termsApplicable(row, module) && row.terms)
    set('terms', renderTerms(row.terms, header));
}

/**
 * The whole check: fills, validates and computes. Throws an `AccountingError` for the first rule that fails, in the order of
 * hoa-don.md 2.1.
 */
export async function checkInvoice(
  ctx: InvoiceContext,
  input: InvoiceCheckInput,
): Promise<InvoiceCheckOutcome> {
  const { spec, tx, company, settings } = ctx;
  const memo = new Memo(tx);
  const header = { ...input.header };
  const values: Row = {};
  const set = (name: string, value: unknown): void => {
    header[name] = value;
    values[name] = value;
  };
  // The invoice's own currency is settled once the party account is known (below); until then it is the company's.
  const companyCurrency = company.defaultCurrency;
  let currency = companyCurrency;
  let precision = precisionOf(currency);
  let basePrecision = precision;
  let conversionRate = 1;

  // ---- The flags ------------------------------------------------------------------------------------------------------
  const isReturn = flag(header.isReturn);
  const isDebitNote = spec.kind === 'sales' && flag(header.isDebitNote);
  if (isReturn && isDebitNote)
    refuse(
      ctx,
      'DEBIT_NOTE_AND_RETURN',
      'An invoice cannot be both a return and a debit note.',
      'isDebitNote',
    );
  const isOpening = flag(header.isOpening);
  // A new sales invoice starts with the template and the series of the last invoice that has them (mock hoa-don-*: "1" and "C26TNP"
  // filled on the draft), so the person types them once a year, not on every invoice. A box that was filled is left alone.
  if (
    spec.kind === 'sales' &&
    ctx.mode === 'save' &&
    ctx.id === null &&
    !isReturn &&
    !text(header.einvoiceTemplateCode) &&
    !text(header.einvoiceSeries) &&
    !text(header.einvoiceNumber)
  ) {
    const last = await tx.query
      .selectFrom(spec.collection)
      .select(['einvoiceTemplateCode', 'einvoiceSeries'])
      .where('einvoiceSeries', 'is not', null)
      .where('einvoiceTemplateCode', 'is not', null)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst<{
        einvoiceTemplateCode: string | null;
        einvoiceSeries: string | null;
      }>();
    if (last?.einvoiceTemplateCode && last.einvoiceSeries) {
      set('einvoiceTemplateCode', last.einvoiceTemplateCode);
      set('einvoiceSeries', last.einvoiceSeries);
      if (!text(header.einvoiceKind)) set('einvoiceKind', 'original');
    }
  }
  // Paying at once: a purchase's `isPaid`, a sale's `isPos` ("Thu tiền luôn"); a return takes no payment at the counter.
  const isPaid =
    spec.kind === 'purchase'
      ? flag(header.isPaid)
      : flag(header.isPos) && !isReturn;
  const postingDate = dateText(header.postingDate) ?? ctx.today;
  set('postingDate', postingDate);
  if (!text(header.postingTime)) set('postingTime', timeNow());

  // ---- 2.1 step 3, 10: the party ---------------------------------------------------------------------------------------
  const partyId = text(header[spec.party]);
  if (!partyId)
    refuse(ctx, 'PARTY_REQUIRED', 'The party is required.', spec.party);
  const party = await readParty(tx, spec, partyId);
  if (!party)
    refuse(ctx, 'PARTY_REQUIRED', 'The party does not exist.', spec.party);
  checkPartyUsable(ctx, party, isReturn);
  const group = party.groupId
    ? await readPartyGroup(tx, spec, party.groupId)
    : undefined;

  // The party's own words on the invoice (what the form shows read-only).
  set(spec.kind === 'sales' ? 'customerName' : 'supplierName', party.name);
  set('taxId', party.taxId);
  set(spec.kind === 'sales' ? 'customerGroup' : 'supplierGroup', party.groupId);
  if (spec.kind === 'sales') {
    set('addressDisplay', party.address);
    set('contactDisplay', party.contactName);
    set('contactMobile', party.phone);
    set('contactEmail', party.email);
    set('territory', party.territory);
    set('companyTaxId', company.taxId);
    // Bán hàng dot 0: how the invoice writes tax is taken when it is made, from the company's VAT method, and never changes after
    // (`direct` writes no tax line). A copy starts empty (`noCopy`) and is taken again.
    if (!text(header.taxMode))
      set('taxMode', company.vatMethod === 'direct' ? 'plain' : 'vat');
  } else {
    set('companyTaxId', company.taxId);
  }
  // F87: a letter head left empty is the company's (`set_default_letter_head`, accounts_controller.py:425).
  // The company's own is read first; when it has none, the "Mặc định" letter head of In ấn for documents (owner order 2026-12-15).
  if (!text(header.letterHead)) {
    const letterHead =
      company.defaultLetterHead ??
      (
        await tx.query
          .selectFrom('letterHeads')
          .select(['id'])
          .where('letterHeadFor', '=', 'docType')
          .where('isDefault', '=', true)
          .where('active', '=', true)
          .limit(1)
          .executeTakeFirst<{ id: string }>()
      )?.id;
    if (letterHead) set('letterHead', letterHead);
  }
  await applyTerms(ctx, header, set);
  const priceListField = spec.priceListField;
  if (!text(header[priceListField]))
    set(
      priceListField,
      party.defaultPriceList ?? group?.defaultPriceList ?? null,
    );

  // ---- 2.1 step 4: the fiscal year ---------------------------------------------------------------------------------------
  if (ctx.booksOff) await ctx.openYear?.(tx, postingDate);
  const fiscalYear = await memo.fiscalYear(postingDate);
  if (!fiscalYear)
    refuse(
      ctx,
      'NO_FISCAL_YEAR',
      `No fiscal year contains ${postingDate}.`,
      'postingDate',
    );

  // ---- 2.1 step 3, 13: the receivable or payable account ----------------------------------------------------------------
  let partyAccountId = text(header[spec.accountField]);
  if (!partyAccountId) {
    partyAccountId =
      (await readPartyAccount(tx, spec, party.id)) ??
      group?.account ??
      (spec.kind === 'sales'
        ? company.defaultReceivableAccount
        : company.defaultPayableAccount) ??
      null;
    set(spec.accountField, partyAccountId);
  }
  if (!partyAccountId)
    refuse(
      ctx,
      'ACCOUNT_REQUIRED',
      'The receivable or payable account is required.',
      spec.accountField,
    );
  const partyAccount = await memo.account(partyAccountId);
  if (
    !partyAccount ||
    partyAccount.isGroup ||
    !partyAccount.active ||
    partyAccount.accountType !== spec.accountType ||
    partyAccount.reportType !== 'balanceSheet'
  )
    refuse(
      ctx,
      'ACCOUNT_INVALID',
      `The account must be a balance sheet ledger account of type ${spec.accountType}.`,
      spec.accountField,
    );
  // The invoice's currency (ERPNext `set_missing_values`: the currency typed, else the party account's, else the company's) and its
  // rate (`get_exchange_rate` of the day: selling for a sales invoice, buying for a purchase invoice; a rate typed stays).
  const ledgerCurrency = partyAccount.accountCurrency ?? companyCurrency;
  let returned: Row | undefined;
  if (isReturn && !text(header.currency) && text(header.returnAgainst))
    returned =
      (await storedInvoice(tx, spec, String(header.returnAgainst))) ??
      undefined;
  // `get_party_details`: the party's billing currency (party.py 147) comes before the party account's.
  currency =
    text(header.currency) ??
    text(returned?.currency) ??
    party.defaultCurrency ??
    (ledgerCurrency !== companyCurrency ? ledgerCurrency : companyCurrency);
  await assertCurrency(tx, currency, 'currency');
  precision = precisionOf(currency);
  basePrecision = precisionOf(companyCurrency);
  const side = sideOf(spec.kind);
  if (currency === companyCurrency) conversionRate = 1;
  else {
    const typed = numberOf(header.conversionRate);
    conversionRate =
      typed > 0
        ? typed
        : await getExchangeRate(
            tx,
            currency,
            companyCurrency,
            postingDate,
            side,
          );
    if (!(conversionRate > 0))
      throw missingRate(currency, companyCurrency, 'conversionRate');
  }
  set('currency', currency);
  set('conversionRate', conversionRate);
  set('priceListCurrency', currency);
  set('plcConversionRate', 1);
  // An account declared in another currency takes invoices of that currency only. On one kept in the company's currency the
  // debt is in the invoice's (docs/design/ngoai-te.md, decision 1); `partyAccountCurrency` is the currency of the debt.
  if (
    !isOpening &&
    ledgerCurrency !== currency &&
    ledgerCurrency !== companyCurrency
  )
    refuse(
      ctx,
      'ACCOUNT_INVALID',
      `The account is in ${ledgerCurrency}; the invoice is in ${currency}.`,
      spec.accountField,
    );
  const partyAccountCurrency =
    ledgerCurrency !== companyCurrency ? ledgerCurrency : currency;
  set('partyAccountCurrency', partyAccountCurrency);

  // ---- 2.1 step 3: the cost centre ---------------------------------------------------------------------------------------
  if (!text(header.costCenter)) set('costCenter', company.costCenter);

  // ---- 2.1 step 2: the items ----------------------------------------------------------------------------------------------
  const sentItems = input.lines.items;
  if (!sentItems.length)
    refuse(ctx, 'ITEMS_REQUIRED', 'The invoice has no items.', 'items');
  const itemTemplates: Record<string, readonly ItemTaxTemplateRow[]> = {};
  const loadItemTemplate = async (id: string, index: number): Promise<void> => {
    if (itemTemplates[id]) return;
    const template = await readItemTaxTemplate(tx, id);
    if (!template || !template.active)
      refuse(
        ctx,
        'TAX_TEMPLATE_DISABLED',
        `The item tax template ${id} is not in use.`,
        cell('items', index, 'itemTaxTemplate'),
      );
    // On a sale, a template kept on the deductible VAT account stands for the output VAT, as on the sales order.
    itemTemplates[id] = await itemTaxRowsOf(tx, id, spec.kind);
  };
  const items: Row[] = [];
  const deferredSide = deferredSideOf(spec.kind);
  // A stop date is fixed once the invoice is approved; a draft may still be edited freely. The stored rows also tell a row that
  // was deferred and no longer is (`clear_stale_deferred_fields`).
  const storedDeferred = await readStoredDeferredRows(tx, deferredSide, ctx.id);
  const itemAccounts = new Set<string>();
  const accountNames = new Set<string>();
  // Bán hàng dot 4 (dot-4-tra-hang.md 5.2): under Circular 99 what a return or a reduction of price takes off the revenue is TK 521 "Các
  // khoản giảm trừ doanh thu" (TT99 TK 521 b, 59646-1-20251573-157499.txt:1265-1270); Circular 133 has no 521 and takes it off 511.
  const deductionAccount =
    spec.kind === 'sales' && isReturn && company.framework === 'tt99'
      ? await salesDeductionAccount(tx)
      : null;
  for (const [index, sent] of sentItems.entries()) {
    const row: Row = { ...sent };
    const itemId = text(row.itemCode);
    const item = itemId ? await memo.item(itemId) : undefined;
    if (itemId && !item)
      refuse(
        ctx,
        'ITEM_REQUIRED',
        `The item ${itemId} does not exist.`,
        cell('items', index, 'itemCode'),
      );
    if (!itemId && !text(row.itemName))
      refuse(
        ctx,
        'ITEM_REQUIRED',
        'Name an item or give the row a name.',
        cell('items', index, 'itemCode'),
      );
    if (item) {
      if (!text(row.itemName)) row.itemName = text(item.name);
      row.itemGroup = text(item.itemGroup);
      if (!text(row.uom)) row.uom = text(item.uom);
      if (!text(row.stockUom)) row.stockUom = text(item.uom);
      if (!text(row.description)) row.description = text(item.description);
    }
    if (!hasValue(row.conversionFactor) || !numberOf(row.conversionFactor))
      row.conversionFactor = 1;
    if (!text(row.stockUom)) row.stockUom = text(row.uom);
    const qty = numberOf(row.qty);
    if (!qty && !isReturn && !isDebitNote)
      refuse(
        ctx,
        'QTY_ZERO',
        `Row ${index + 1}: the quantity cannot be zero.`,
        cell('items', index, 'qty'),
      );
    const uom = text(row.uom);
    if (uom && !Number.isInteger(qty) && (await memo.wholeNumberUom(uom)))
      refuse(
        ctx,
        'QTY_NOT_WHOLE',
        `Row ${index + 1}: the quantity must be a whole number in ${uom}.`,
        cell('items', index, 'qty'),
      );
    // B20-3: a fixed-asset row. A purchase row books to the account of the category (capital work in progress or the fixed asset);
    // a sales row names the card it sells and books to the company's disposal account.
    if (spec.kind === 'purchase') {
      const assetAccount = await applyPurchaseAssetRow({
        tx,
        row,
        item,
        booksOff: ctx.booksOff,
      });
      if (assetAccount) row[spec.itemAccountField] = assetAccount;
    } else
      await applySalesAssetRow({
        tx,
        row,
        index,
        item,
        isReturn,
        returnAgainst: text(header.returnAgainst),
        postingDate,
        updateOwn: false,
      });
    // The account of the row: income (sales) or expense (purchase), the item's, its group's, the company's.
    let accountId = text(row[spec.itemAccountField]);
    if (!accountId && itemId) {
      const defaults = await memo.itemDefaults(itemId, company);
      accountId = defaults[spec.itemAccountField]?.value ?? null;
    }
    if (!accountId)
      accountId =
        (spec.kind === 'sales'
          ? company.defaultIncomeAccount
          : company.defaultExpenseAccount) ?? null;
    if (!accountId)
      refuse(
        ctx,
        'ITEM_ACCOUNT_REQUIRED',
        `Row ${index + 1}: the ${spec.kind === 'sales' ? 'income' : 'expense'} account is required.`,
        cell('items', index, spec.itemAccountField),
      );
    if (deductionAccount && !flag(row.isFixedAsset))
      accountId = deductionAccount;
    const account = await memo.account(accountId);
    if (!account || account.isGroup || !account.active)
      refuse(
        ctx,
        'ITEM_ACCOUNT_INVALID',
        `Row ${index + 1}: the account must be a ledger account in use.`,
        cell('items', index, spec.itemAccountField),
      );
    if (accountId === partyAccountId)
      refuse(
        ctx,
        'ACCOUNT_SAME_AS_ITEM',
        `Row ${index + 1}: the receivable or payable account cannot be the account of an item.`,
        cell('items', index, spec.itemAccountField),
      );
    row[spec.itemAccountField] = accountId;
    itemAccounts.add(accountId);
    accountNames.add(account.name);
    // The cost centre of the row: its own, the invoice's, the item's, the company's.
    if (!text(row.costCenter)) {
      let centre = text(header.costCenter);
      if (!centre && itemId) {
        const defaults = await memo.itemDefaults(itemId, company);
        centre =
          defaults[
            spec.kind === 'sales' ? 'sellingCostCenter' : 'buyingCostCenter'
          ]?.value ?? null;
      }
      row.costCenter = centre ?? company.costCenter;
    }
    if (!text(row.costCenter))
      refuse(
        ctx,
        'COST_CENTER_REQUIRED',
        `Row ${index + 1}: the cost centre is required.`,
        cell('items', index, 'costCenter'),
      );
    // The item tax template: the row's own, else the item's when Accounts Settings say so.
    let template = text(row.itemTaxTemplate);
    if (!template && settings.addTaxesFromItemTaxTemplate && item)
      template = await memo.itemTaxTemplate(
        { id: String(item.id), itemGroup: text(item.itemGroup) },
        postingDate,
      );
    row.itemTaxTemplate = template;
    if (template) await loadItemTemplate(template, index);
    // No ceiling on a line's discount: the owner dropped the item's "Chiết khấu tối đa" (selling_controller.py:364) on 2026-12-21.
    // B19, 3.1: the deferred part of the row (the flag, the holding account and the service dates).
    await applyDeferredRow({
      tx,
      side: deferredSide,
      row,
      index,
      item,
      defaults: itemId ? await memo.itemDefaults(itemId, company) : {},
      companyDefault:
        (spec.kind === 'sales'
          ? company.defaultDeferredRevenueAccount
          : company.defaultDeferredExpenseAccount) ?? null,
      postingDate,
      stored: storedDeferred,
      stopLocked: ctx.lifecycle !== 'draft',
      accountOk: async (id) => {
        const found = await memo.account(id);
        return !!found && !found.isGroup && !!found.active;
      },
    });
    items.push(row);
  }

  // A return of imported goods is one too (docs/design/nhap-khau.md, 4, C): it takes no VAT of the goods either.
  if (spec.kind === 'purchase' && isReturn && text(header.returnAgainst)) {
    const source = await storedInvoice(tx, spec, String(header.returnAgainst));
    if (source && flag(source.isImport)) set('isImport', true);
  }

  // ---- 2.1 step 6: the tax rows ---------------------------------------------------------------------------------------
  let taxes = input.refreshTaxes
    ? []
    : input.lines.taxes.map((row) => ({ ...row }));
  const templateId = text(header.taxesAndCharges);
  if (!taxes.length && templateId) {
    const template = await readTaxTemplate(tx, spec, templateId);
    if (!template || !template.active)
      refuse(
        ctx,
        'TAX_TEMPLATE_DISABLED',
        'The taxes and charges template is not in use.',
        'taxesAndCharges',
      );
    taxes = template.rows.map((row) => ({
      chargeType: row.chargeType,
      rowId: row.rowId ?? null,
      accountHead: row.accountHead,
      costCenter: row.costCenter,
      project: row.project ?? null,
      description: row.description,
      includedInPrintRate: flag(row.includedInPrintRate),
      rate: row.rate ?? null,
      taxAmount: row.taxAmount ?? null,
      ...(spec.kind === 'purchase'
        ? {
            category: row.category ?? 'total',
            addDeductTax: row.addDeductTax ?? 'add',
            // [25] of the 01/GTGT: the template's flag follows its row (ERPNext copies every column of the template row).
            vatDeductible:
              row.vatDeductible === undefined ? true : flag(row.vatDeductible),
          }
        : {}),
    }));
  }
  // A sales return written without tax rows takes those of the invoice it returns (ERPNext `make_sales_return` copies them):
  // without them the customer's debt would come down by the goods and keep their VAT.
  if (
    !taxes.length &&
    !templateId &&
    isReturn &&
    spec.kind === 'sales' &&
    text(header.returnAgainst)
  )
    taxes = await returnedTaxes(
      tx,
      String(header.returnAgainst),
      input.lines.items,
    );
  if (ctx.booksOff && taxes.some((row) => !text(row.accountHead))) {
    const template = templateId
      ? await readTaxTemplate(tx, spec, templateId)
      : undefined;
    for (const [index, row] of taxes.entries()) {
      if (text(row.accountHead)) continue;
      const from =
        template?.rows.find((one) => one.description === row.description) ??
        template?.rows[index];
      row.accountHead =
        from?.accountHead ??
        (spec.kind === 'sales'
          ? await outputVatAccount(tx)
          : company.importVatDeductibleAccount);
      // Not the account's name, which the fallback below would copy: nobody here reads an account.
      if (!text(row.description)) row.description = 'Thuế GTGT';
    }
  }
  // A line whose item tax template names an account the invoice has no row for gets that row at 0 %, so the line's own rate
  // applies (ERPNext `append_taxes_from_item_tax_template`). A return keeps the rows of what it returns, an opening invoice has
  // none, and the VAT of imported goods is not on the supplier's invoice.
  if (
    !isOpening &&
    !(isReturn && text(header.returnAgainst)) &&
    !(spec.kind === 'purchase' && flag(header.isImport))
  )
    taxes = await withItemTaxRows(tx, items, taxes, async () => [], spec.kind);
  for (const [index, row] of taxes.entries()) {
    const head = text(row.accountHead);
    const account = head ? await memo.account(head) : undefined;
    if (!account || account.isGroup || !account.active)
      refuse(
        ctx,
        'TAX_ACCOUNT_INVALID',
        `Tax row ${index + 1}: the account must be a ledger account in use.`,
        cell('taxes', index, 'accountHead'),
      );
    if (spec.kind === 'purchase' && flag(header.isImport))
      assertNoImportVatRow(account.accountNumber, index);
    if (!text(row.costCenter)) row.costCenter = text(header.costCenter);
    row.accountCurrency = text(row.accountCurrency) ?? currency;
    if (!text(row.description)) row.description = account.name;
  }

  // ---- The returned invoice (2.1 step 5, 8, 11) ----------------------------------------------------------------------------
  const original = isReturn
    ? await checkReturn(ctx, header, items, partyAccountId, memo)
    : null;
  // B20-3 `validate_asset_return`: a purchase return of an invoice whose cards are approved is refused.
  if (isReturn && spec.kind === 'purchase')
    await checkPurchaseReturn(tx, text(header.returnAgainst));

  // ---- 2.1 step 7: the money ----------------------------------------------------------------------------------------------
  const advances = isReturn
    ? []
    : input.lines.advances
        .filter((row) => numberOf(row.allocatedAmount) !== 0)
        .map((row) => ({ ...row }));
  for (const [index, row] of advances.entries())
    if (!text(row.referenceType) || !text(row.referenceName))
      refuse(
        ctx,
        'ADVANCE_REFERENCE_REQUIRED',
        `Advance row ${index + 1}: name the payment or journal entry it comes from.`,
        cell('advances', index, 'referenceName'),
      );

  const previousReturnDiscount =
    isReturn && original
      ? (await approvedReturns(tx, spec, String(original.id), ctx.id)).reduce(
          (sum, row) => sum + numberOf(row.discountAmount),
          0,
        )
      : 0;
  const itemInputs: InvoiceItemInput[] = items.map((row, index) => ({
    key: String(index + 1),
    qty: numberOf(row.qty),
    conversionFactor: numberOf(row.conversionFactor) || 1,
    priceListRate: optionalNumber(row.priceListRate),
    marginType:
      (text(row.marginType) as 'percentage' | 'amount' | null) ?? null,
    marginRateOrAmount: optionalNumber(row.marginRateOrAmount),
    discountPercentage: optionalNumber(row.discountPercentage),
    discountAmount: optionalNumber(row.discountAmount),
    rate: optionalNumber(row.rate),
    itemTaxTemplate: text(row.itemTaxTemplate),
  }));
  const taxInputs: InvoiceTaxInput[] = taxes.map((row) => ({
    chargeType: (text(row.chargeType) ??
      'onNetTotal') as InvoiceTaxInput['chargeType'],
    rowId: hasValue(row.rowId) ? Number(row.rowId) : null,
    accountHead: String(row.accountHead),
    description: text(row.description) ?? undefined,
    includedInPrintRate: flag(row.includedInPrintRate),
    rate: hasValue(row.rate) ? numberOf(row.rate) : null,
    taxAmount: numberOf(row.taxAmount),
    category: (text(row.category) as InvoiceTaxInput['category']) ?? undefined,
    addDeductTax:
      (text(row.addDeductTax) as InvoiceTaxInput['addDeductTax']) ?? undefined,
    setByItemTaxTemplate: flag(row.setByItemTaxTemplate),
    // The short purchase form keeps the rate beside an amount typed from the supplier's paper.
    keepsRate:
      spec.kind === 'purchase' &&
      text(row.chargeType) === 'actual' &&
      numberOf(row.rate) !== 0,
  }));
  const advanceInputs: InvoiceAdvanceInput[] = advances.map((row) => ({
    allocatedAmount: numberOf(row.allocatedAmount),
  }));
  const updateForSelf = flag(header.updateOutstandingForSelf ?? true);
  const calculate = (extra: Partial<InvoiceInput>): InvoiceCalculation => {
    try {
      return calculateInvoice(
        {
          kind: spec.kind,
          items: itemInputs,
          taxes: taxInputs,
          itemTaxTemplates: itemTemplates,
          currency,
          companyCurrency,
          conversionRate,
          isReturn,
          isDebitNote,
          returnAgainst: original ? String(original.id) : null,
          updateOutstandingForSelf: updateForSelf,
          applyDiscountOn:
            (text(header.applyDiscountOn) as InvoiceInput['applyDiscountOn']) ??
            'grandTotal',
          additionalDiscountPercentage: numberOf(
            header.additionalDiscountPercentage,
          ),
          discountAmount: numberOf(header.discountAmount),
          previousReturnDiscountAmount: previousReturnDiscount,
          isCashOrNonTradeDiscount: flag(header.isCashOrNonTradeDiscount),
          disableRoundedTotal: flag(header.disableRoundedTotal),
          advances: advanceInputs,
          partyAccountCurrency: text(header.partyAccountCurrency) ?? currency,
          ...extra,
        },
        {
          precision: { currency: precision, base: basePrecision, float: 3 },
          roundingMethod: settings.roundingMethod,
          roundRowWiseTax: settings.roundRowWiseTax,
          validate: true,
        },
      );
    } catch (error) {
      if (error instanceof AccountingCalcError) fromCalc(ctx, error);
      throw error;
    }
  };

  // Goods that come back take with them their share of the discount typed or counted on the invoice: all of it once the whole
  // invoice is back. A reduction of price (`returnKind: 'discount'`) is the amount typed and takes none.
  const given = numberOf(original?.discountAmount);
  // Sales only: a purchase return of goods already takes the invoice's net rate, the discount in it (purchasing/invoice-return.ts).
  if (
    spec.kind === 'sales' &&
    isReturn &&
    original &&
    given > 0 &&
    header.returnKind !== 'discount'
  ) {
    set('applyDiscountOn', text(original.applyDiscountOn) ?? 'grandTotal');
    set('additionalDiscountPercentage', 0);
    set('discountAmount', 0);
    const goods = Math.abs(
      calculate({ previousReturnDiscountAmount: 0 }).total,
    );
    const earlier = (
      await approvedReturns(tx, spec, String(original.id), ctx.id)
    ).filter((row) => row.returnKind !== 'discount');
    const sum = (name: string) =>
      earlier.reduce((total, row) => total + Math.abs(numberOf(row[name])), 0);
    const left = Math.max(given - sum('discountAmount'), 0);
    const whole = numberOf(original.total);
    const share =
      sum('total') + goods >= whole - 1e-6
        ? left
        : Math.min(roundTo((given * goods) / whole, precision), left);
    set('discountAmount', share ? -share : 0);
  }

  // `additional_discount_account` is mandatory when the discount is booked (Selling Settings `enable_discount_accounting`) and the invoice has a
  // discount amount (selling_settings.py:195-225, `mandatory_depends_on: eval: doc.discount_amount`). The flag "cash or non-trade
  // discount" alone asks for nothing at the cell: with no account the discount entry is simply not made and the entries
  // meet "debit and credit are not equal" when posted (sales_invoice gl_composer.py:100-114).
  if (
    spec.kind === 'sales' &&
    settings.enableDiscountAccounting &&
    numberOf(header.discountAmount) &&
    !text(header.additionalDiscountAccount)
  )
    refuse(
      ctx,
      'DISCOUNT_ACCOUNT_REQUIRED',
      'With discount accounting on, a discount needs the account it is booked to.',
      'additionalDiscountAccount',
    );

  // The purchase invoice: write-off and paying at once (pi:422, :597).
  let writeOff = spec.kind === 'purchase' ? numberOf(header.writeOffAmount) : 0;
  // Take the advances of the party by itself (`allocate_advances_automatically`, `set_advances`): the approved payments with
  // something unallocated, oldest first, each as much as the invoice still owes (B7a).
  if (
    ctx.mode === 'save' &&
    flag(header.allocateAdvancesAutomatically) &&
    !isReturn &&
    !isPaid
  ) {
    advances.length = 0;
    advanceInputs.length = 0;
    const base = calculate({ writeOffAmount: writeOff, paidAmount: 0 });
    let left =
      roundTo(base.roundedTotal || base.grandTotal, precision) - writeOff;
    for (const entry of await advanceEntries(
      tx,
      spec,
      party.id,
      partyAccountId,
      {
        onlyAllocated: flag(header.onlyIncludeAllocatedPayments),
        currency: text(header.partyAccountCurrency),
        orders: [
          ...new Set(
            sentItems.flatMap(
              (item) =>
                text(
                  spec.kind === 'sales' ? item.salesOrder : item.purchaseOrder,
                ) ?? [],
            ),
          ),
        ],
      },
    )) {
      if (left <= 0) break;
      const allocated = Math.min(entry.unallocatedAmount, left);
      left = roundTo(left - allocated, precision);
      advances.push({
        referenceType: entry.referenceType,
        referenceName: entry.id,
        ...(entry.referenceRow ? { referenceRow: entry.referenceRow } : {}),
        remarks: entry.remarks,
        advanceAmount: entry.unallocatedAmount,
        allocatedAmount: allocated,
      });
      advanceInputs.push({ allocatedAmount: allocated });
    }
  }
  // The advances named are approved payments of this party, and no payment gives more than it has left.
  if (ctx.mode === 'save') {
    const named = advances.filter(
      (row) => row.referenceType === 'paymentEntry',
    );
    const found = await unallocatedOf(
      tx,
      named.map((row) => String(row.referenceName)),
    );
    const taken = new Map<string, number>();
    for (const [index, row] of advances.entries()) {
      if (row.referenceType !== 'paymentEntry') continue;
      const name = String(row.referenceName);
      const payment = found.get(name);
      if (
        !payment ||
        payment.status !== 'approved' ||
        payment.postingStatus !== 'posted'
      )
        refuse(
          ctx,
          'ADVANCE_NOT_AVAILABLE',
          `Advance row ${index + 1}: the payment ${name} is not an approved payment.`,
          cell('advances', index, 'referenceName'),
        );
      if (payment.partyType !== spec.party || payment.party !== party.id)
        refuse(
          ctx,
          'ADVANCE_PARTY_MISMATCH',
          `Advance row ${index + 1}: the payment ${name} is another party's.`,
          cell('advances', index, 'referenceName'),
        );
      const paid = text(
        spec.kind === 'sales'
          ? payment.paidFromAccountCurrency
          : payment.paidToAccountCurrency,
      );
      const owed = text(header.partyAccountCurrency);
      if (paid && owed && paid !== owed)
        refuse(
          ctx,
          'ADVANCE_CURRENCY',
          `Advance row ${index + 1}: the payment ${name} is in ${paid}, the invoice in ${owed}.`,
          cell('advances', index, 'referenceName'),
        );
      // A row taken from what was paid for an order holds as much as that row of the payment, not what is unallocated.
      const orderRow = text(row.referenceRow);
      const key = orderRow ? `${name}|${orderRow}` : name;
      const sum = (taken.get(key) ?? 0) + numberOf(row.allocatedAmount);
      taken.set(key, sum);
      const left = orderRow
        ? numberOf(
            (
              await tx.query
                .selectFrom('paymentEntryReferences')
                .select(['allocatedAmount'])
                .where('id', '=', orderRow)
                .where('documentId', '=', name)
                .where(
                  'referenceDoctype',
                  '=',
                  spec.kind === 'sales' ? 'salesOrder' : 'purchaseOrder',
                )
                .executeTakeFirst<Row>()
            )?.allocatedAmount,
          )
        : numberOf(payment.unallocatedAmount);
      row.advanceAmount = left;
      if (sum > left + 1e-9)
        refuse(
          ctx,
          'ADVANCE_EXCEEDS_UNALLOCATED',
          `Advance row ${index + 1}: only ${left} of the payment ${name} is left to take.`,
          cell('advances', index, 'allocatedAmount'),
          { unallocated: left },
        );
    }
  }
  // The lines of journal entries marked as an advance: still open on this party's account, no more taken than they hold.
  if (
    ctx.mode === 'save' &&
    advances.some((row) => row.referenceType === 'journalEntry')
  ) {
    const open = await openJournalLines(tx, {
      partyType: spec.party,
      party: party.id,
      account: partyAccountId,
      advanceOnly: true,
      currency: text(header.partyAccountCurrency),
    });
    const taken = new Map<string, number>();
    for (const [index, row] of advances.entries()) {
      if (row.referenceType !== 'journalEntry') continue;
      const line = open.find(
        (item) =>
          item.entryId === String(row.referenceName) &&
          item.lineId === text(row.referenceRow),
      );
      if (!line)
        refuse(
          ctx,
          'ADVANCE_NOT_AVAILABLE',
          `Advance row ${index + 1}: the journal entry ${String(row.referenceName)} has no open advance line ${text(row.referenceRow) ?? ''} of this party.`,
          cell('advances', index, 'referenceName'),
        );
      const sum = (taken.get(line.lineId) ?? 0) + numberOf(row.allocatedAmount);
      taken.set(line.lineId, sum);
      row.advanceAmount = line.amount;
      if (sum > line.amount + 1e-9)
        refuse(
          ctx,
          'ADVANCE_EXCEEDS_UNALLOCATED',
          `Advance row ${index + 1}: only ${line.amount} of the journal entry line is left to take.`,
          cell('advances', index, 'allocatedAmount'),
          { unallocated: line.amount },
        );
    }
  }
  let calc = calculate({ writeOffAmount: writeOff, paidAmount: 0 });
  let paid = 0;
  if (spec.kind === 'purchase' || isPaid) {
    if (writeOff && !text(header.writeOffAccount))
      set('writeOffAccount', company.writeOffAccount);
    if (writeOff && !text(header.writeOffAccount))
      refuse(
        ctx,
        'WRITE_OFF_ACCOUNT_REQUIRED',
        'The write-off account is required.',
        'writeOffAccount',
      );
    if (writeOff && !text(header.writeOffCostCenter))
      set('writeOffCostCenter', text(header.costCenter));
    if (isPaid) {
      let cash = text(header.cashBankAccount);
      const source = text(header.paymentSource);
      if (source === 'cash') cash = company.defaultCashAccount;
      else if (source) {
        const bank = await tx.query
          .selectFrom('bankAccounts')
          .select(['companyAccount'])
          .where('id', '=', source)
          .executeTakeFirst<{ companyAccount: string | null }>();
        cash = text(bank?.companyAccount) ?? company.defaultBankAccount;
      }
      if (!cash)
        cash = company.defaultCashAccount ?? company.defaultBankAccount ?? null;
      if (!cash)
        refuse(
          ctx,
          'PAID_ACCOUNT_REQUIRED',
          'Paying at once needs the cash or bank account.',
          'cashBankAccount',
        );
      set('cashBankAccount', cash);
      const account = await memo.account(cash);
      if (
        !account ||
        account.isGroup ||
        !account.active ||
        !['cash', 'bank'].includes(account.accountType ?? '')
      )
        refuse(
          ctx,
          'PAID_ACCOUNT_REQUIRED',
          'The account must be a cash or bank ledger account.',
          'cashBankAccount',
        );
      const payable =
        (calc.roundedTotal || calc.grandTotal) - calc.totalAdvance - writeOff;
      paid =
        hasValue(header.paidAmount) && numberOf(header.paidAmount)
          ? numberOf(header.paidAmount)
          : roundTo(Math.max(0, payable), precision);
      if (
        paid + writeOff >
        roundTo(calc.roundedTotal || calc.grandTotal, precision) + 1e-9
      )
        refuse(
          ctx,
          'PAID_AMOUNT_EXCEEDS',
          'The paid amount and the write-off cannot exceed the invoice total.',
          'paidAmount',
        );
      calc = calculate({ writeOffAmount: writeOff, paidAmount: paid });
    } else {
      set('cashBankAccount', null);
      set('modeOfPayment', header.modeOfPayment ?? null);
    }
    // The dong of what is paid at once and written off, at the invoice's rate. When the two close the invoice they take
    // its whole dong total, so rounding leaves nothing behind.
    const inDong = (value: number) =>
      roundTo(value * conversionRate, basePrecision);
    const baseWriteOff = inDong(writeOff);
    const closes =
      paid > 0 &&
      Math.abs(paid + writeOff - (calc.roundedTotal || calc.grandTotal)) < 1e-9;
    set('paidAmount', paid);
    set(
      'basePaidAmount',
      closes
        ? roundTo(
            (calc.baseRoundedTotal || calc.baseGrandTotal) - baseWriteOff,
            basePrecision,
          )
        : inDong(paid),
    );
    if (spec.kind === 'purchase') {
      set('writeOffAmount', writeOff);
      set('baseWriteOffAmount', baseWriteOff);
      writeOff = numberOf(header.writeOffAmount);
    }
  }
  // A sale that is not paid at once keeps no payment row (a box switched off leaves nothing behind).
  if (spec.kind === 'sales' && !isPaid) {
    set('cashBankAccount', null);
    set('paymentSource', null);
    set('paidAmount', 0);
    set('basePaidAmount', 0);
  }
  if (!isReturn && calc.baseGrandTotal < 0)
    refuse(
      ctx,
      'NEGATIVE_TOTAL',
      'The grand total of an invoice that is not a return cannot be negative.',
      'grandTotal',
    );

  // ---- Return: the outstanding of the original (acc:199-245) -----------------------------------------------------------------
  if (isReturn && original && !isPaid) {
    const owed = numberOf(original.outstandingAmount);
    const value = Math.abs(calc.roundedTotal || calc.grandTotal);
    if (!updateForSelf && value > owed) {
      set('updateOutstandingForSelf', true);
      calc = calculate({
        updateOutstandingForSelf: true,
        writeOffAmount: writeOff,
        paidAmount: paid,
      });
    }
  }

  // ---- 2.1 step 9 and 2.3: the payment schedule -------------------------------------------------------------------------------
  const noSchedule = isReturn || isOpening || isPaid;
  if (noSchedule) {
    set('paymentTermsTemplate', null);
  } else if (!text(header.paymentTermsTemplate) && !input.keepSchedule) {
    set(
      'paymentTermsTemplate',
      party.paymentTerms ?? group?.paymentTerms ?? company.paymentTerms ?? null,
    );
  }
  let schedule: CalculatedScheduleRow[];
  const billDate = spec.kind === 'purchase' ? dateText(header.billDate) : null;
  const dateBasis = billDate ?? postingDate;
  let terms: PaymentTermInput[] = [];
  const termsId = text(header.paymentTermsTemplate);
  if (!noSchedule && termsId && !input.keepSchedule) {
    const template = await readTermsTemplate(tx, termsId);
    if (!template || !template.active)
      refuse(
        ctx,
        'TAX_TEMPLATE_DISABLED',
        'The payment terms template is not in use.',
        'paymentTermsTemplate',
      );
    terms = template.rows.map((row): PaymentTermInput => ({
      paymentTerm: text(row.paymentTerm),
      description: text(row.description),
      invoicePortion: numberOf(row.invoicePortion),
      discountType: text(row.discountType) as PaymentTermInput['discountType'],
      discount: numberOf(row.discount),
      modeOfPayment: text(row.modeOfPayment),
      dueDateBasedOn: text(
        row.dueDateBasedOn,
      ) as PaymentTermInput['dueDateBasedOn'],
      creditDays: numberOf(row.creditDays),
      creditMonths: numberOf(row.creditMonths),
      discountValidityBasedOn: text(
        row.discountValidityBasedOn,
      ) as PaymentTermInput['discountValidityBasedOn'],
      discountValidity: numberOf(row.discountValidity),
    }));
    try {
      validatePaymentTermsTemplate(terms, settings.roundingMethod);
    } catch (error) {
      if (error instanceof AccountingCalcError) fromCalc(ctx, error);
      throw error;
    }
  }
  const typedRows = input.keepSchedule ? input.lines.paymentSchedule : [];
  // `validate_due_date` (accounts_controller.py:791) is run on the due date as it stands before the schedule is built: the latest due
  // date of the rows the invoice already has (`set_due_date`), else the one typed. A template then builds rows that never break it, so
  // only a typed date or edited rows can. It is skipped with the schedule's amount check by `ignore_default_payment_terms_template`.
  let typedDueDate: string | null = null;
  if (
    ctx.mode === 'save' &&
    !noSchedule &&
    !flag(header.ignoreDefaultPaymentTermsTemplate)
  ) {
    const rowDates = typedRows
      .map((row) => dateText(row.dueDate))
      .filter((date): date is string => Boolean(date));
    const asked = rowDates.length
      ? rowDates.reduce((a, b) => (a > b ? a : b))
      : input.dueDateSent
        ? dateText(header.dueDate)
        : null;
    if (asked) {
      if (!rowDates.length) typedDueDate = asked;
      const template = termsId
        ? await readTermsTemplate(tx, termsId)
        : undefined;
      const finding = dueDateFinding({
        dueDate: asked,
        basis: dateBasis,
        templateRows: template ? template.rows : null,
      });
      if (finding?.kind === 'beforePosting')
        refuse(
          ctx,
          'DUE_DATE_BEFORE_POSTING',
          `The due date cannot be before ${spec.kind === 'purchase' ? 'the supplier invoice date' : 'the posting date'}.`,
          'dueDate',
        );
      // The credit controller is told, not stopped (the note is read back by `GET .../warnings`).
      if (finding?.kind === 'beyondTerms' && !ctx.creditController)
        refuse(
          ctx,
          'DUE_DATE_BEYOND_TERMS',
          `The due date cannot be after ${finding.allowedDate}.`,
          'dueDate',
          { allowedDate: finding.allowedDate, daysOver: finding.days },
        );
    }
  }
  try {
    const built = buildPaymentSchedule(
      {
        kind: spec.kind,
        totals: {
          grandTotal: calc.grandTotal,
          baseGrandTotal: calc.baseGrandTotal,
          roundedTotal: calc.roundedTotal,
          baseRoundedTotal: calc.baseRoundedTotal,
          totalAdvance: calc.totalAdvance,
          conversionRate: calc.conversionRate,
          currency: calc.currency,
          writeOffAmount: writeOff,
          baseWriteOffAmount: roundTo(writeOff * conversionRate, basePrecision),
        },
        postingDate,
        billDate,
        dueDate: dateText(header.dueDate),
        terms,
        rows: typedRows.map((row) => ({
          paymentTerm: text(row.paymentTerm),
          description: text(row.description),
          invoicePortion: hasValue(row.invoicePortion)
            ? numberOf(row.invoicePortion)
            : null,
          paymentAmount: numberOf(row.paymentAmount),
          modeOfPayment: text(row.modeOfPayment),
          dueDate: dateText(row.dueDate),
          discountDate: dateText(row.discountDate),
          discountType: text(
            row.discountType,
          ) as PaymentTermInput['discountType'],
          discount: numberOf(row.discount),
          dueDateBasedOn: text(
            row.dueDateBasedOn,
          ) as PaymentTermInput['dueDateBasedOn'],
          creditDays: numberOf(row.creditDays),
          creditMonths: numberOf(row.creditMonths),
          discountValidityBasedOn: text(
            row.discountValidityBasedOn,
          ) as PaymentTermInput['discountValidityBasedOn'],
          discountValidity: numberOf(row.discountValidity),
          paidAmount: numberOf(row.paidAmount),
          discountedAmount: numberOf(row.discountedAmount),
        })),
        isReturn,
        isOpening,
        isPaid,
        companyCurrency,
        partyAccountCurrency: text(header.partyAccountCurrency) ?? currency,
        keepSettled: ctx.lifecycle === 'approved',
        absorbRoundingInLastRow: true,
      },
      {
        precision: { currency: precision, float: 3 },
        roundingMethod: settings.roundingMethod,
      },
    );
    schedule = [...built.rows];
    if (schedule.length && !flag(header.ignoreDefaultPaymentTermsTemplate)) {
      validatePaymentScheduleDates(schedule);
      validatePaymentScheduleAmount(
        schedule,
        built.amountToPay,
        built.baseAmountToPay,
        {
          precision: { currency: precision, float: 3 },
          roundingMethod: settings.roundingMethod,
        },
      );
    }
    set('dueDate', built.dueDate ?? dateText(header.dueDate) ?? dateBasis);
    // The date somebody typed is the invoice's own when the credit controller took it past the terms (ERPNext keeps the typed
    // `due_date` while it builds the rows from the template; the rows are what the ledger ages by).
    if (typedDueDate && built.dueDate && typedDueDate > built.dueDate)
      set('dueDate', typedDueDate);
  } catch (error) {
    if (error instanceof AccountingCalcError) fromCalc(ctx, error);
    throw error;
  }
  const due = dateText(header.dueDate);
  if (
    !noSchedule &&
    due &&
    due < dateBasis &&
    !flag(header.ignoreDefaultPaymentTermsTemplate)
  )
    refuse(
      ctx,
      'DUE_DATE_BEFORE_POSTING',
      'The due date cannot be before the date of the invoice.',
      'dueDate',
    );
  for (const [index, row] of schedule.entries())
    if (row.dueDate && row.dueDate < dateBasis)
      refuse(
        ctx,
        'PAYMENT_SCHEDULE_DUE_BEFORE_DATE',
        `Schedule row ${index + 1}: the due date cannot be before the date of the invoice.`,
        cell('paymentSchedule', index, 'dueDate'),
      );

  // ---- The purchase side: hold and the supplier's own number ---------------------------------------------------------------
  if (spec.kind === 'purchase')
    await checkPurchase(
      ctx,
      header,
      set,
      isReturn,
      party,
      fiscalYear.id as string,
    );

  // ---- Write everything derived back -------------------------------------------------------------------------------------------
  Object.assign(
    values,
    totalsOf(spec, calc, {
      isDebitNote,
      currency,
      againstAccounts: [...accountNames].join(', '),
      advances: calc.totalAdvance,
    }),
  );
  header.outstandingAmount = calc.outstandingAmount;
  set('paymentStatus', 'draft');
  const outItems = items.map((row, index) =>
    itemRowOf(row, calc.items[index], spec, currency),
  );
  if (spec.kind === 'purchase')
    await applyImport({
      tx,
      header,
      items: outItems,
      company,
      currency,
      mode: ctx.mode,
      set,
    });
  const outTaxes = taxes.map((row, index) => taxRowOf(row, calc.taxes[index]));
  const outDetails = calc.itemWiseTaxDetails.map((detail) => ({
    itemRow: String(detail.itemRow),
    taxRow: String(detail.taxRow),
    rate: detail.rate,
    amount: detail.amount,
    taxableAmount: detail.taxableAmount,
  }));
  return {
    values,
    lines: {
      items: outItems,
      taxes: outTaxes,
      advances,
      paymentSchedule: schedule.map(scheduleRowOf),
      itemWiseTaxDetails: outDetails,
    },
    calculation: calc,
  };
}

/** The tax rows of the invoice a sales return returns; a fixed amount comes back in the share of the goods returned. */
async function returnedTaxes(
  tx: DatabaseConnection,
  against: string,
  rows: readonly Row[],
): Promise<Row[]> {
  const original = await tx.query
    .selectFrom('salesInvoices')
    .select(['netTotal'])
    .where('id', '=', against)
    .executeTakeFirst<Row>();
  const net = Math.abs(numberOf(original?.netTotal));
  const returned = Math.abs(
    rows.reduce((sum, row) => sum + numberOf(row.qty) * numberOf(row.rate), 0),
  );
  const share = net ? Math.min(returned / net, 1) : 0;
  const taxes = await tx.query
    .selectFrom('salesInvoiceTaxes')
    .selectAll()
    .where('documentId', '=', against)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  return taxes.map((row) => ({
    chargeType: row.chargeType,
    rowId: row.rowId ?? null,
    accountHead: row.accountHead,
    costCenter: row.costCenter,
    project: row.project ?? null,
    description: row.description,
    includedInPrintRate: flag(row.includedInPrintRate),
    rate: row.rate ?? null,
    taxAmount:
      row.chargeType === 'actual' ? -numberOf(row.taxAmount) * share : null,
  }));
}

/** The party must be in use, and not blocked (accounts/party.py:918; selling_controller.py:586 for a customer). */
function checkPartyUsable(
  ctx: InvoiceContext,
  party: PartyRow,
  isReturn: boolean,
): void {
  if (!party.active)
    refuse(
      ctx,
      'PARTY_DISABLED',
      `${party.name} is not in use.`,
      ctx.spec.party,
    );
  if (ctx.mode === 'post') return;
  if (party.isFrozen)
    refuse(ctx, 'PARTY_BLOCKED', `${party.name} is frozen.`, ctx.spec.party);
  if (isReturn) return;
  const held =
    party.onHold &&
    (ctx.spec.kind === 'sales' ||
      party.holdType === 'all' ||
      party.holdType === 'invoices') &&
    (!party.releaseDate || ctx.today < party.releaseDate);
  if (held)
    refuse(ctx, 'PARTY_BLOCKED', `${party.name} is on hold.`, ctx.spec.party);
}

/** `validate_return` (sales_and_purchase_return.py:23) and the account of the original (accounts_controller.py:617). */
async function checkReturn(
  ctx: InvoiceContext,
  header: Row,
  items: Row[],
  partyAccountId: string,
  memo: Memo,
): Promise<Row | null> {
  const { spec, tx } = ctx;
  for (const [index, row] of items.entries())
    if (numberOf(row.qty) > 0)
      refuse(
        ctx,
        'RETURN_QTY_POSITIVE',
        `Row ${index + 1}: the quantity of a return must be negative.`,
        cell('items', index, 'qty'),
      );
  const againstId = text(header.returnAgainst);
  if (!againstId) return null;
  const original = await storedInvoice(tx, spec, againstId);
  if (!original)
    refuse(
      ctx,
      'RETURN_AGAINST_NOT_FOUND',
      'The invoice to return does not exist.',
      'returnAgainst',
    );
  if (original.status !== 'approved')
    refuse(
      ctx,
      'RETURN_AGAINST_NOT_APPROVED',
      'Only an approved invoice can be returned.',
      'returnAgainst',
    );
  if (flag(original.isReturn))
    refuse(
      ctx,
      'RETURN_AGAINST_IS_RETURN',
      'A return cannot be made against another return.',
      'returnAgainst',
    );
  if (text(original[spec.party]) !== text(header[spec.party]))
    refuse(
      ctx,
      'RETURN_PARTY_MISMATCH',
      'The return must be for the same party as the invoice it returns.',
      spec.party,
    );
  const day = dateText(header.postingDate) ?? ctx.today;
  if (
    dateText(original.postingDate) &&
    day < (dateText(original.postingDate) as string)
  )
    refuse(
      ctx,
      'RETURN_DATE_BEFORE_ORIGINAL',
      'The return cannot be dated before the invoice it returns.',
      'postingDate',
    );
  if (text(original[spec.accountField]) !== partyAccountId)
    refuse(
      ctx,
      'RETURN_ACCOUNT_MISMATCH',
      'The return must use the same receivable or payable account as the invoice it returns.',
      spec.accountField,
    );
  // `validate_returned_items`: each row names a row of the original, and the quantity returned in all stays within what was sold.
  const originalRows = await tx.query
    .selectFrom(spec.lineTables.items)
    .selectAll()
    .where('documentId', '=', againstId)
    .orderBy('sort')
    .execute<Row>();
  const returned = new Map<string, number>();
  // Bán hàng dot 4: a return of kind `discount` lowers the price and brings no goods back, so it counts no quantity and is held to what
  // the row is worth instead (`checkSalesReturn`, sales/invoice-chain.ts).
  const discountOnly =
    spec.kind === 'sales' && text(header.returnKind) === 'discount';
  for (const earlier of await approvedReturns(tx, spec, againstId, ctx.id)) {
    if (text(earlier.returnKind) === 'discount') continue;
    const rows = await tx.query
      .selectFrom(spec.lineTables.items)
      .select(['itemCode', spec.sourceItemField, 'qty'])
      .where('documentId', '=', String(earlier.id))
      .execute<Row>();
    for (const row of rows) {
      const key = text(row[spec.sourceItemField]);
      if (key) returned.set(key, (returned.get(key) ?? 0) + numberOf(row.qty));
    }
  }
  const now = new Map<string, number>();
  for (const [index, row] of items.entries()) {
    const code = text(row.itemCode);
    let source = text(row[spec.sourceItemField]);
    const match = originalRows.find((candidate) =>
      source
        ? String(candidate.id) === source
        : text(candidate.itemCode) === code,
    );
    if (!match || (code && text(match.itemCode) !== code))
      refuse(
        ctx,
        'RETURN_ITEM_NOT_FOUND',
        `Row ${index + 1}: the item is not on the invoice it returns.`,
        cell('items', index, 'itemCode'),
      );
    source = String(match.id);
    row[spec.sourceItemField] = source;
    if (discountOnly) continue;
    const total = (now.get(source) ?? 0) + numberOf(row.qty);
    now.set(source, total);
    const sold = numberOf(match.qty);
    if (-(total + (returned.get(source) ?? 0)) > sold + 1e-9)
      refuse(
        ctx,
        'RETURN_QTY_EXCEEDED',
        `Row ${index + 1}: cannot return more than ${sold} of ${code ?? 'the item'}.`,
        cell('items', index, 'qty'),
      );
    if (hasValue(row.rate) && numberOf(row.rate) > numberOf(match.rate) + 1e-9)
      refuse(
        ctx,
        'RETURN_RATE_EXCEEDED',
        `Row ${index + 1}: the rate cannot be higher than ${numberOf(match.rate)} of the invoice it returns.`,
        cell('items', index, 'rate'),
      );
  }
  void memo;
  return original;
}

/** The purchase invoice's own checks: the supplier's number once per year, and a hold (pi:395, :418, :911). */
async function checkPurchase(
  ctx: InvoiceContext,
  header: Row,
  set: (name: string, value: unknown) => void,
  isReturn: boolean,
  party: PartyRow,
  fiscalYearId: string,
): Promise<void> {
  const { tx, spec, settings } = ctx;
  const billNo = text(header.billNo);
  if (
    ctx.mode === 'save' &&
    settings.checkSupplierInvoiceUniqueness &&
    billNo &&
    !isReturn
  ) {
    const year = await tx.query
      .selectFrom('fiscalYears')
      .select(['yearStartDate', 'yearEndDate'])
      .where('id', '=', fiscalYearId)
      .executeTakeFirst<Row>();
    let query = tx.query
      .selectFrom(spec.collection)
      .select(['id'])
      .where('supplier', '=', party.id)
      .where('billNo', '=', billNo)
      .where('status', '!=', 'cancelled')
      .where('isReturn', '=', false);
    if (ctx.id) query = query.where('id', '!=', ctx.id);
    if (year) {
      query = query
        .where('postingDate', '>=', dateText(year.yearStartDate) as string)
        .where('postingDate', '<=', dateText(year.yearEndDate) as string);
    }
    if (await query.executeTakeFirst<Row>())
      refuse(
        ctx,
        'BILL_NO_DUPLICATE',
        `The supplier's invoice ${billNo} was already entered this year.`,
        'billNo',
      );
  }
  if (ctx.mode === 'post') return;
  if (!flag(header.onHold)) {
    set('releaseDate', null);
    set('holdComment', null);
    return;
  }
  if (isReturn)
    refuse(ctx, 'HOLD_RETURN', 'A return cannot be put on hold.', 'onHold');
  if (ctx.lifecycle !== 'approved')
    refuse(
      ctx,
      'HOLD_NOT_APPROVED',
      'An invoice can be put on hold once it is approved.',
      'onHold',
    );
  const release = dateText(header.releaseDate);
  if (release && release <= ctx.today)
    refuse(
      ctx,
      'HOLD_RELEASE_DATE',
      'The release date must be after today.',
      'releaseDate',
    );
}

/** The header columns `calculateInvoice` produced, under the names the table has them. */
function totalsOf(
  spec: InvoiceSpec,
  calc: InvoiceCalculation,
  extra: {
    readonly isDebitNote: boolean;
    readonly currency: string;
    readonly againstAccounts: string;
    readonly advances: number;
  },
): Row {
  const printed = calc.roundedTotal || calc.grandTotal;
  const basePrinted = calc.baseRoundedTotal || calc.baseGrandTotal;
  const out: Row = {
    totalQty: calc.totalQty,
    total: calc.total,
    baseTotal: calc.baseTotal,
    netTotal: calc.netTotal,
    baseNetTotal: calc.baseNetTotal,
    totalTaxesAndCharges: calc.totalTaxesAndCharges,
    baseTotalTaxesAndCharges: calc.baseTotalTaxesAndCharges,
    applyDiscountOn: calc.applyDiscountOn,
    additionalDiscountPercentage: calc.additionalDiscountPercentage,
    discountAmount: calc.discountAmount,
    baseDiscountAmount: calc.baseDiscountAmount,
    grandTotal: calc.grandTotal,
    baseGrandTotal: calc.baseGrandTotal,
    roundingAdjustment: calc.roundingAdjustment,
    baseRoundingAdjustment: calc.baseRoundingAdjustment,
    roundedTotal: calc.roundedTotal,
    baseRoundedTotal: calc.baseRoundedTotal,
    totalAdvance: calc.totalAdvance,
    outstandingAmount: calc.outstandingAmount,
    inWords: moneyInWords(Math.abs(printed), extra.currency),
    baseInWords: moneyInWords(Math.abs(basePrinted), extra.currency),
    otherChargesCalculation: otherChargesText(calc),
    [spec.kind === 'sales' ? 'againstIncomeAccount' : 'againstExpenseAccount']:
      extra.againstAccounts,
  };
  if (spec.kind === 'purchase') {
    out.taxesAndChargesAdded = calc.taxesAndChargesAdded;
    out.baseTaxesAndChargesAdded = calc.baseTaxesAndChargesAdded;
    out.taxesAndChargesDeducted = calc.taxesAndChargesDeducted;
    out.baseTaxesAndChargesDeducted = calc.baseTaxesAndChargesDeducted;
  }
  return out;
}

/** `other_charges_calculation`: the tax of each item row, for display (taxes_and_totals.py `set_other_charges_calculation`). */
function otherChargesText(calc: InvoiceCalculation): string {
  if (!calc.itemWiseTaxDetails.length) return '';
  const lines = calc.itemWiseTaxDetails.map(
    (detail) =>
      `${detail.itemRow}/${detail.taxRow}: ${detail.taxableAmount} x ${detail.rate} = ${detail.amount}`,
  );
  return lines.join('\n');
}

function itemRowOf(
  row: Row,
  calc: InvoiceCalculation['items'][number],
  spec: InvoiceSpec,
  currency: string,
): Row {
  void currency;
  void spec;
  return {
    ...row,
    qty: calc.qty,
    stockQty: calc.stockQty,
    conversionFactor: calc.conversionFactor,
    priceListRate: calc.priceListRate,
    basePriceListRate: calc.basePriceListRate,
    marginType: calc.marginType,
    marginRateOrAmount: calc.marginRateOrAmount,
    rateWithMargin: calc.rateWithMargin,
    baseRateWithMargin: calc.baseRateWithMargin,
    discountPercentage: calc.discountPercentage,
    discountAmount: calc.discountAmount,
    rate: calc.rate,
    amount: calc.amount,
    baseRate: calc.baseRate,
    baseAmount: calc.baseAmount,
    netRate: calc.netRate,
    netAmount: calc.netAmount,
    baseNetRate: calc.baseNetRate,
    baseNetAmount: calc.baseNetAmount,
    distributedDiscountAmount: calc.distributedDiscountAmount,
    // A rate per box of 18 has no exact rate per piece; a stored figure keeps 9 decimals.
    stockUomRate: calc.conversionFactor
      ? roundTo(calc.rate / calc.conversionFactor, 9)
      : calc.rate,
    itemTaxTemplate: calc.itemTaxTemplate,
    itemTaxRate: JSON.stringify(calc.itemTaxRate),
  };
}

function taxRowOf(row: Row, calc: InvoiceCalculation['taxes'][number]): Row {
  return {
    ...row,
    description: calc.description || row.description,
    rate: calc.rate,
    taxAmount: calc.taxAmount,
    baseTaxAmount: calc.baseTaxAmount,
    taxAmountAfterDiscountAmount: calc.taxAmountAfterDiscountAmount,
    baseTaxAmountAfterDiscountAmount: calc.baseTaxAmountAfterDiscountAmount,
    total: calc.total,
    baseTotal: calc.baseTotal,
    netAmount: calc.netAmount,
    baseNetAmount: calc.baseNetAmount,
    ...(calc.category ? { category: calc.category } : {}),
    ...(calc.addDeductTax ? { addDeductTax: calc.addDeductTax } : {}),
  };
}

function scheduleRowOf(row: CalculatedScheduleRow): Row {
  return {
    paymentTerm: row.paymentTerm ?? null,
    description: row.description ?? null,
    dueDate: row.dueDate,
    invoicePortion: row.invoicePortion ?? null,
    paymentAmount: row.paymentAmount,
    modeOfPayment: row.modeOfPayment ?? null,
    paidAmount: row.paidAmount ?? 0,
    discountedAmount: row.discountedAmount ?? 0,
    outstanding: row.outstanding,
    discountDate: row.discountDate,
    discountType: row.discountType ?? null,
    discount: row.discount ?? null,
    basePaymentAmount: row.basePaymentAmount,
    baseOutstanding: row.baseOutstanding,
    basePaidAmount: row.basePaidAmount ?? 0,
    dueDateBasedOn: row.dueDateBasedOn ?? null,
    creditDays: row.creditDays ?? null,
    creditMonths: row.creditMonths ?? null,
    discountValidityBasedOn: row.discountValidityBasedOn ?? null,
    discountValidity: row.discountValidity ?? null,
  };
}

export { INVOICE_LINE_KEYS };

/** TK 521 of the chart, when it is a ledger account in use (a company that deleted or disabled it books to the row's income account). */
async function salesDeductionAccount(
  tx: DatabaseConnection,
): Promise<string | null> {
  const found = await accountNumbered(tx, '521');
  return found && !found.isGroup && found.active ? found.id : null;
}
