import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { advanceRateBooking } from './advance-rate.js';
import { readCompany } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { checkInvoice, type InvoiceContext } from './invoice-rules.js';
import { storedLines, type InvoiceLines, type Row } from './invoice-store.js';
import {
  INVOICE_LINE_KEYS,
  type InvoiceLineKey,
  type InvoiceSpec,
} from './invoice-types.js';
import { numberOf, roundTo, precisionOf } from './posting-math.js';
import type {
  PostingBuildContext,
  PostingLine,
  PostingPlan,
} from './posting-types.js';
import { withTransaction } from './fx-lines.js';
import { importTaxPostingLines } from './import-purchase.js';
import { dimensionCarrier } from './dimension-values.js';
import { dateText, flag, text } from './records.js';
import { deferredSideOf, rowBooksDeferred } from './deferred-invoice-rules.js';
import { assetSaleLines } from './asset-sale.js';
import { readSettings } from './settings.js';
import { readTerms } from './terms.js';
import { bankCurrency } from './debt-currency.js';
import {
  fillGoods,
  invoiceRights,
  markSurplus,
  SERVER_HEADER,
  draftingAdjustment,
  type InvoiceRights,
} from '../purchasing/invoice-chain.js';
import type { PurchasingDeps } from '../purchasing/shared.js';
import {
  checkSalesChain,
  fillSalesChain,
  SERVER_HEAD as SALES_SERVER_HEAD,
} from '../sales/invoice-chain.js';
import { fillTaxAndLocation } from '../sales/tax-location.js';
import type { SalesDeps } from '../sales/shared.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import {
  buyingListWarning,
  isBuyingList,
  prepareBuyingList,
} from '../purchasing/buying-list.js';
import {
  goodsLines,
  goodsMoney,
  reduceTaxLines,
  rowGoods,
  splitDebt,
  type RowGoods,
} from '../purchasing/invoice-goods.js';
import {
  fillInvoiceReturn,
  givesGoodsBack,
  returnInvoiceLines,
} from '../purchasing/invoice-return.js';
import { DocumentError } from '../documents/values.js';

/** The active bank account of a ledger account that is kept in `currency`. */
async function bankAccountIn(
  tx: DatabaseConnection,
  ledger: string,
  currency: string,
  companyCurrency: string,
): Promise<string | null> {
  const rows = await tx.query
    .selectFrom('bankAccounts')
    .select(['id'])
    .where('companyAccount', '=', ledger)
    .where('active', '=', true)
    .execute<{ id: unknown }>();
  for (const row of rows) {
    const own = await bankCurrency(tx, String(row.id), companyCurrency);
    if (own?.currency === currency) return String(row.id);
  }
  return null;
}

/** `YYYY-MM-DD` of today in the company's calendar. */
export const todayOf = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: NUMBERING_TIME_ZONE }).format(
    now,
  );

/**
 * A value as the framework's typed rows carry it: dates as `YYYY-MM-DD`, booleans as booleans, numbers as numbers. A stored row
 * comes back from the database as the dialect hands it (a `Date`, `1`, a numeric string), and the rules hand rows back to the
 * framework, which types them again and refuses what it does not know.
 */
function typedRow(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Row,
): Row {
  const out: Row = {};
  for (const [name, definition] of Object.entries(fields)) {
    const value = row[name];
    if (value === undefined) continue;
    if (value === null) out[name] = null;
    else if (definition.type === 'date') out[name] = dateText(value);
    else if (definition.type === 'boolean') out[name] = flag(value);
    else if (definition.type === 'decimal' || definition.type === 'integer')
      out[name] = numberOf(value);
    else out[name] = value;
  }
  return out;
}

/** The invoice the posting path hands the builder, its line tables typed. */
function typedLines(type: DocumentType, lines: InvoiceLines): InvoiceLines {
  const out = {} as InvoiceLines;
  for (const key of INVOICE_LINE_KEYS) {
    const definition = type.lines.find((line) => line.key === key);
    // The row's own id stays: it is the `voucher_detail_no` of the ledger lines the row makes.
    out[key] = (lines[key] ?? []).map((row) =>
      definition
        ? {
            ...typedRow(definition.fields, row),
            ...(row.id === undefined ? {} : { id: row.id }),
          }
        : row,
    );
  }
  return out;
}

const headerOf = (type: DocumentType, record: Row): Row => ({
  ...record,
  ...typedRow(type.fields, record),
});

/**
 * The rules of an invoice type for `DocumentService.useRules`: the check and the derived fields on every save. `prepare` reads
 * the company and the settings before the transaction (SQLite does not read through the root connection inside it).
 */
export function invoiceRules(
  spec: InvoiceSpec,
  deps: {
    readonly database: DatabaseManager;
    /** Whether the user holds the role (the credit controller of Accounts Settings). */
    readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
    /** Copies the files of one record onto another inside a transaction (the record attachments' `copyAll`). */
    readonly copyFiles?: (
      tx: DatabaseConnection,
      from: { readonly type: string; readonly id: string },
      to: {
        readonly type: string;
        readonly id: string;
        readonly label?: string;
      },
      userId: string,
    ) => Promise<number>;
    /** Whether Kế toán is off, and the fiscal year that then opens by itself (`InvoiceContext.booksOff`). */
    readonly booksOff?: () => Promise<boolean>;
    readonly openYear?: (tx: DatabaseConnection, day: string) => Promise<void>;
    /** Purchase invoices: what joins them to orders and receipts. */
    readonly goods?: PurchasingDeps;
    /** Sales invoices: what joins them to orders and delivery notes (Bán hàng dot 3). */
    readonly salesChain?: SalesDeps;
  },
): DocumentRules {
  const goods = spec.kind === 'purchase' ? deps.goods : undefined;
  const chain = spec.kind === 'sales' ? deps.salesChain : undefined;
  /**
   * `copy_terms_and_conditions_attachments` (utilities/transaction_base.py:51, run from `on_change` of a real save): the record has
   * a name, `tc_name` is set and has changed, and the template says to copy its attachments.
   */
  const copyTermsFiles = async (
    tx: DatabaseConnection,
    userId: string,
    id: string,
    tcName: string | null | undefined,
  ): Promise<void> => {
    if (!tcName || !deps.copyFiles) return;
    const terms = await readTerms(tx, tcName);
    if (!terms?.copyAttachmentsToTransaction) return;
    const row = await tx.query
      .selectFrom(spec.collection)
      .select(['number'])
      .where('id', '=', id)
      .executeTakeFirst<{ number: string | null }>();
    await deps.copyFiles(
      tx,
      { type: 'termsAndConditions', id: tcName },
      { type: spec.type, id, ...(row?.number ? { label: row.number } : {}) },
      userId,
    );
  };
  return {
    afterCreate: async (context, created) => {
      const row = await context.tx.query
        .selectFrom(spec.collection)
        .select(['tcName'])
        .where('id', '=', created.id)
        .executeTakeFirst<{ tcName: string | null }>();
      await copyTermsFiles(
        context.tx,
        context.caller.userId,
        created.id,
        text(row?.tcName),
      );
    },
    afterUpdate: async (context, { id, before, values }) => {
      const named = text(values.tcName);
      if (named === text(before.tcName)) return;
      await copyTermsFiles(context.tx, context.caller.userId, id, named);
    },
    prepare: async (caller) => {
      const connection = deps.database.connection();
      const settings = await readSettings(connection);
      return {
        company: await readCompany(connection),
        settings,
        creditController:
          settings.creditController && caller.userId
            ? await deps.holdsRole(caller.userId, settings.creditController)
            : false,
        booksOff: (await deps.booksOff?.()) ?? false,
        rights: goods ? await invoiceRights(goods, caller.userId) : null,
        overrideRate:
          chain && caller.userId
            ? await holdsOverrideRate(chain, caller.userId)
            : false,
        identity: (await goods?.identityLevel?.(caller)) ?? 'edit',
      };
    },
    // The columns only the server fills never come from the client.
    beforeCreate: (_context, values) => {
      if (goods) for (const name of SERVER_HEADER) delete values[name];
      if (chain) for (const name of SALES_SERVER_HEAD) delete values[name];
      delete values.paymentStatus;
      delete values.outstandingAmount;
      delete values.postingStatus;
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      if (goods) for (const name of SERVER_HEADER) delete values[name];
      if (chain) for (const name of SALES_SERVER_HEAD) delete values[name];
      delete values.paymentStatus;
      delete values.outstandingAmount;
      delete values.postingStatus;
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const prepared = context.prepared as Pick<
        InvoiceContext,
        'company' | 'settings' | 'creditController' | 'booksOff'
      > & {
        readonly rights: InvoiceRights | null;
        readonly overrideRate: boolean;
        readonly identity: 'edit' | 'view' | 'hidden';
      };
      const stored = change.id
        ? typedLines(
            context.type,
            await storedLines(context.tx, spec, change.id),
          )
        : emptyLines();
      const sent = change.lines;
      const lines = {} as InvoiceLines;
      for (const key of INVOICE_LINE_KEYS)
        lines[key] = sent?.[key] ?? stored[key];
      const header = {
        ...typedRow(context.type.fields, change.before ?? {}),
        ...change.values,
      };
      // A return of goods takes everything from the invoice it returns (purchasing/invoice-return.ts).
      const goodsBack =
        goods !== undefined &&
        flag(header.isReturn) &&
        !flag(header.isSupplierAdjustment) &&
        !draftingAdjustment.getStore() &&
        Boolean(text(header.returnAgainst)) &&
        (await givesGoodsBack(context.tx, String(header.returnAgainst)));
      if (goodsBack) {
        if ((await goods.closed(context.tx)).has('purchaseReturns'))
          throw new DocumentError(
            'PURCHASING_RETURN_OFF',
            'Returns are switched off.',
          );
        const filled = await fillInvoiceReturn(
          context.tx,
          header,
          lines,
          change.id ?? null,
          sent?.taxes !== undefined,
        );
        for (const [name, value] of Object.entries(filled))
          change.values[name] = value;
      } else if (goods && prepared.rights) {
        // The rules of a bảng kê thu mua, and the kind of a saved document staying as it was (before the order and receipt rules).
        const buying = await prepareBuyingList(context.tx, goods, {
          userId: context.caller.userId,
          header,
          lines,
          before: change.before,
          typed: new Set(Object.keys(change.values)),
          identity: prepared.identity,
        });
        for (const [name, value] of Object.entries(buying))
          change.values[name] = value;
        const filled = await fillGoods(
          context.tx,
          goods,
          prepared.rights,
          header,
          lines,
        );
        for (const [name, value] of Object.entries(filled))
          change.values[name] = value;
      }
      if (chain) {
        // Bán hàng dot 3: the order and the note the rows name give the customer, the currency and the goods' warehouse.
        const filled = await fillSalesChain(
          context.tx,
          chain,
          header,
          lines.items,
        );
        for (const [name, value] of Object.entries(filled))
          change.values[name] = value;
        // Bán hàng dot 6: the head office when no location is chosen, the item's tax industry group on a line that has none.
        for (const [name, value] of Object.entries(
          await fillTaxAndLocation(
            context.tx,
            header,
            lines.items,
            await chain.closed(context.tx),
          ),
        ))
          change.values[name] = value;
      }
      const before: Row | undefined = change.before;
      const lifecycle = text(before?.status) ?? 'draft';
      const taxesTemplate = change.values.taxesAndCharges;
      const outcome = await checkInvoice(
        {
          tx: context.tx,
          spec,
          company: prepared.company,
          settings: prepared.settings,
          creditController: prepared.creditController,
          booksOff: prepared.booksOff,
          openYear: deps.openYear,
          today: todayOf(),
          id: change.id ?? null,
          lifecycle,
          mode: 'save',
        },
        {
          header,
          lines,
          keepSchedule: sent?.paymentSchedule !== undefined,
          dueDateSent: change.values.dueDate !== undefined,
          refreshTaxes:
            sent?.taxes === undefined &&
            change.before !== undefined &&
            taxesTemplate !== undefined &&
            taxesTemplate !== change.before?.taxesAndCharges,
        },
      );
      if (chain)
        // The warnings (`SalesInvoiceWarning`) are shown by the screen from the same rules (`sales/invoiceWarnings`); a save never stops on them.
        await checkSalesChain(context.tx, chain, {
          header: { ...header, ...outcome.values },
          rows: outcome.lines.items,
          taxes: outcome.lines.taxes,
          id: change.id ?? null,
          overrideRate: prepared.overrideRate,
        });
      if (goods && prepared.rights && !goodsBack)
        await markSurplus(
          context.tx,
          prepared.rights,
          header,
          outcome.lines.items,
        );
      for (const [name, value] of Object.entries(outcome.values))
        if (context.type.fields[name]) change.values[name] = value;
      if (goods && isBuyingList(header)) {
        // Cash from 5,000,000 with what that seller was bought from that day: a reminder, never a refusal.
        const account = text(outcome.values.cashBankAccount);
        const kind = account
          ? (
              await context.tx.query
                .selectFrom('accounts')
                .select(['accountType'])
                .where('id', '=', account)
                .executeTakeFirst<{ accountType: string | null }>()
            )?.accountType
          : null;
        change.values.cashWarning =
          flag(outcome.values.isPaid ?? header.isPaid) && kind === 'cash'
            ? await buyingListWarning(context.tx, {
                id: change.id ?? null,
                supplier: text(header.supplier),
                idNumber: text(header.sellerIdNumber),
                date:
                  dateText(outcome.values.postingDate ?? header.postingDate) ??
                  todayOf(),
                amount: numberOf(
                  outcome.values.baseRoundedTotal ||
                    outcome.values.baseGrandTotal,
                ),
              })
            : false;
      }
      for (const key of INVOICE_LINE_KEYS) {
        const definition = context.type.lines.find((line) => line.key === key);
        if (!definition) continue;
        change.replaceLines(
          key,
          outcome.lines[key].map((row) => keepDeclared(definition.fields, row)),
        );
      }
    },
  };
}

const emptyLines = (): InvoiceLines =>
  Object.fromEntries(
    INVOICE_LINE_KEYS.map((key) => [key, []]),
  ) as unknown as InvoiceLines;

/** Whether the person holds the role that may bill at another price than the order's (Thiết lập bán hàng, `overrideRateRole`). */
async function holdsOverrideRate(
  deps: SalesDeps,
  userId: string,
): Promise<boolean> {
  const selling = await readSettingsGroup(deps.connection(), 'selling');
  const role = text(selling.overrideRateRole);
  return role ? deps.holdsRole(userId, role) : false;
}

/** Only the fields the line table declares, with a value. */
function keepDeclared(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Row,
): Row {
  const out: Row = {};
  for (const [name, value] of Object.entries(row))
    if (fields[name] && value !== undefined) out[name] = value;
  return out;
}

/** What posting needs besides the saved invoice; read once per voucher. */
async function postingContext(
  context: PostingBuildContext,
  spec: InvoiceSpec,
  type: DocumentType,
): Promise<{
  readonly header: Row;
  readonly lines: InvoiceLines;
  readonly company: Awaited<ReturnType<typeof readCompany>>;
  readonly settings: Awaited<ReturnType<typeof readSettings>>;
}> {
  const company = await readCompany(context.connection);
  const settings = await readSettings(context.connection);
  const header = headerOf(type, context.record);
  const lines = typedLines(type, context.lines as unknown as InvoiceLines);
  // The invoice is checked again at the moment of approval (ERPNext runs `validate` on submit): what was saved must still hold.
  await checkInvoice(
    {
      tx: context.connection,
      spec,
      company,
      settings,
      today: todayOf(),
      id: text(context.record.id),
      lifecycle: 'approved',
      mode: 'post',
    },
    { header, lines, keepSchedule: true, refreshTaxes: false },
  );
  return { header, lines, company, settings };
}

/**
 * Hooks the later steps plug into: the credit limit is B8's; the advances an invoice takes and the payments it lets go of when
 * it is cancelled are the payment entry's (`payments.ts`, registered by `providers/payments.ts`).
 */
export interface InvoicePostingHooks {
  /**
   * Purchase invoices, after the checks and before the entries: joins the lines to what was received and, at the moment of
   * approval, keeps what the entries are built from (`purchasing/capture.ts`). Changes `header` and `lines` in place.
   */
  captureGoods?(
    context: PostingBuildContext,
    header: Row,
    lines: InvoiceLines,
    spec: InvoiceSpec,
  ): Promise<void>;
  /**
   * Before the lines are read: the hook may change the rows of the invoice in place, and what it stores on them (B20-3: the cost and the
   * value left of a card that is sold, after its schedule was planned again up to the day of the sale).
   */
  prepareLines?(
    context: PostingBuildContext,
    spec: InvoiceSpec,
  ): Promise<void> | void;
  /**
   * Lines appended after the invoice's own, in company currency (the cost of the goods a sales invoice took out of the warehouse,
   * `sales/invoice-stock.ts`).
   */
  extraLines?(
    context: PostingBuildContext,
    spec: InvoiceSpec,
  ): Promise<readonly PostingLine[]> | readonly PostingLine[];
  /** Before the entries are built: refuse by throwing an `AccountingError` (the credit limit of a sales invoice, accounting.md 2.7). */
  beforePost?(
    context: PostingBuildContext,
    invoice: Row,
    spec: InvoiceSpec,
  ): Promise<void> | void;
  /**
   * After the invoice was approved and posted, in the same transaction: it takes the advances its rows name, and a sales invoice
   * is held to the credit limit of its customer (ERPNext checks after `make_gl_entries`, sales_invoice.py:483-497, so the
   * outstanding amount already holds this invoice). A refusal rolls the approval back. `step` says who approved it.
   */
  afterPost?(
    tx: DatabaseConnection,
    invoice: Row,
    spec: InvoiceSpec,
    step?: InvoiceStepContext,
  ): Promise<void> | void;
  /** After the invoice was cancelled and its entries reversed, in the same transaction: the payments allocated to it let go. */
  afterCancel?(
    tx: DatabaseConnection,
    invoice: Row,
    spec: InvoiceSpec,
    step?: InvoiceStepContext,
  ): Promise<void> | void;
}

const hooks = new Set<InvoicePostingHooks>();

/** The hooks registered, for `afterStepOf` (invoices.ts), which runs the ones that come after the entries. */
export const invoicePostingHooks = (): readonly InvoicePostingHooks[] => [
  ...hooks,
];

/** What a hook after the posting is told about the step: the person who took it and what the gate read about them. */
export interface InvoiceStepContext {
  readonly actorId: string | null;
  readonly plan: PostingPlan | undefined;
}

/** Registers a hook of the posting of invoices; the returned function removes it. */
export function useInvoicePostingHooks(hook: InvoicePostingHooks): () => void {
  hooks.add(hook);
  return () => {
    hooks.delete(hook);
  };
}

/**
 * `SalesInvoiceGLComposer.compose` (sales_invoice/services/gl_composer.py:22) and `PurchaseInvoiceGLComposer.compose`
 * (purchase_invoice/services/gl_composer.py:19), in the order hoa-don.md 3.1 and 3.2 give. A negative amount (a return) is the
 * path's to put on the other side. Zero amounts are not written.
 */
export async function buildInvoiceLines(
  spec: InvoiceSpec,
  type: DocumentType,
  context: PostingBuildContext,
): Promise<PostingLine[]> {
  for (const hook of hooks) await hook.prepareLines?.(context, spec);
  const { header, lines, company, settings } = await postingContext(
    context,
    spec,
    type,
  );
  for (const hook of hooks) await hook.beforePost?.(context, header, spec);
  const sales = spec.kind === 'sales';
  if (!sales)
    for (const hook of hooks)
      await hook.captureGoods?.(context, header, lines, spec);
  // A return of goods has all its figures kept: nothing is worked out from its lines.
  if (!sales && text(header.returnBooking))
    return returnInvoiceLines(context.connection, header);
  const out: PostingLine[] = [];
  const voucherId = String(header.id);
  const partyId = text(header[spec.party]);
  const partyAccount = text(header[spec.accountField]) as string;
  const centre = text(header.costCenter);
  // B11: the project and the dimensions each ledger line takes from the head, or from its row (`get_gl_dict`).
  const carry = await dimensionCarrier(context.connection, header);
  const remarks = text(header.remarks);
  const isReturn = flag(header.isReturn);
  const against = text(header.returnAgainst);
  const own = !isReturn || !against || flag(header.updateOutstandingForSelf);
  const precision = precisionOf(company.defaultCurrency);
  const money = (value: unknown): number => roundTo(numberOf(value), precision);
  // B17: the voucher's own currency. Every ledger line carries it with the rate and the amount in it (`set_transaction_currency_and_rate`
  // in the gl composers); the party line also carries the amount in the party account's currency (the grand total when that account
  // is in the invoice's currency, else the base amount).
  const currency = text(header.currency) ?? company.defaultCurrency;
  const docPrecision = precisionOf(currency);
  const docMoney = (value: unknown): number =>
    roundTo(numberOf(value), docPrecision);
  const partyCurrency = text(header.partyAccountCurrency) ?? currency;
  const inTransaction = (debitSide: boolean, amount: number): PostingLine => ({
    account: '',
    ...(debitSide
      ? { debitInTransactionCurrency: amount }
      : { creditInTransactionCurrency: amount }),
  });
  const inParty = (debitSide: boolean, amount: number): Partial<PostingLine> =>
    partyCurrency === currency
      ? debitSide
        ? { debitInAccountCurrency: amount }
        : { creditInAccountCurrency: amount }
      : {};
  const doc = (debitSide: boolean, amount: number): Partial<PostingLine> => {
    const { account: _account, ...rest } = inTransaction(debitSide, amount);
    return rest;
  };
  // The debit side of a sales invoice is the credit side of a purchase invoice.
  const owed = (amount: number) =>
    sales ? { debit: amount } : { credit: amount };
  const earned = (amount: number) =>
    sales ? { credit: amount } : { debit: amount };
  const settle = {
    partyType: spec.party,
    party: partyId,
    againstVoucherType: own ? spec.type : spec.type,
    againstVoucher: own ? voucherId : against,
  } as const;

  // 1. The receivable or payable: the rounded total when it was rounded, else the grand total.
  const rounding = money(header.baseRoundingAdjustment);
  const total = rounding
    ? money(header.baseRoundedTotal)
    : money(header.baseGrandTotal);
  const docTotal = rounding
    ? docMoney(header.roundedTotal)
    : docMoney(header.grandTotal);
  // Money paid in advance is booked at its own rate (TT99, TT133; `advance-rate.ts`): the line is split, one for each advance and
  // one for the rest, and the item rows below take the difference.
  const advanced = await advanceRateBooking(
    context.connection,
    spec,
    header,
    lines,
  );
  // What a return takes beyond the debt depends on what was owed the day it was posted: kept, so a repost reads the same.
  if (
    advanced?.returned !== undefined &&
    header.status === 'approved' &&
    (header.advanceRateReturned === null ||
      header.advanceRateReturned === undefined)
  )
    await context.connection.query
      .updateTable(spec.collection)
      .set({ advanceRateReturned: advanced.returned })
      .where('id', '=', voucherId)
      .execute();
  const shareOf = (row: Row): number =>
    advanced?.shares.get(String(row.id)) ?? 0;
  const advanceRates = new Map<PostingLine, number>();
  const partyLine = (base: number, amount: number): PostingLine => ({
    account: partyAccount,
    ...owed(base),
    ...inParty(sales, amount),
    ...doc(sales, amount),
    ...settle,
    costCenter: centre,
    ...carry(),
    remarks,
  });
  if (total && advanced?.parts.length) {
    for (const part of advanced.parts) {
      const line = {
        ...partyLine(part.base, part.amount),
        voucherDetailNo: part.rowId,
      };
      advanceRates.set(line, part.rate);
      out.push(line);
    }
    if (advanced.rest.amount)
      out.push(partyLine(advanced.rest.base, advanced.rest.amount));
  } else if (total)
    out.push(partyLine(money(total + (advanced?.difference ?? 0)), docTotal));
  const partyLines = [...out];
  // Invoices that join the goods (docs/design/mua-hang-fields/dot-2): each row's debit comes from what was captured.
  const captured = !sales && flag(header.goodsCaptured);
  const goodsOf: RowGoods[] = [];
  const goodsContext = captured
    ? await goodsMoney(context.connection, company, header)
    : null;

  // 2 (sales) / 4 (purchase). The tax rows.
  // With discount accounting the sales invoice books the discount to its own account, so income and tax keep the amounts before the
  // additional discount (`TaxService.get_amount_and_base_amount` / `get_tax_amounts`, accounts/services/taxes.py:142-170).
  const discounting = sales && settings.enableDiscountAccounting;
  const additionalAccount = text(header.additionalDiscountAccount);
  const bookDiscount =
    discounting &&
    Boolean(numberOf(header.discountAmount)) &&
    Boolean(additionalAccount);
  const taxLines: PostingLine[] = [];
  for (const row of lines.taxes) {
    // ERPNext decides on the amount after the discount, then books the amount `get_tax_amounts` hands back.
    if (!money(row.baseTaxAmountAfterDiscountAmount)) continue;
    const amount =
      bookDiscount && text(header.applyDiscountOn) === 'grandTotal'
        ? money(row.baseTaxAmount)
        : money(row.baseTaxAmountAfterDiscountAmount);
    if (!amount) continue;
    if (!sales && text(row.category) === 'valuation') continue;
    const deduct = !sales && text(row.addDeductTax) === 'deduct';
    const docAmount =
      bookDiscount && text(header.applyDiscountOn) === 'grandTotal'
        ? docMoney(row.taxAmount)
        : docMoney(row.taxAmountAfterDiscountAmount);
    taxLines.push({
      account: String(row.accountHead),
      ...(deduct ? { credit: amount } : earned(amount)),
      ...doc(deduct ? false : !sales, docAmount),
      costCenter: text(row.costCenter) ?? centre,
      ...carry(row, 'head'),
      remarks,
    });
  }
  // 4 (sales) / 2 (purchase). One line for each item row with an amount.
  const itemLines: PostingLine[] = [];
  // Whether the additional discount was shared over the rows (`__has_distributed_discount_set`): when it was not, the income is the
  // amount of the row before any discount of the invoice.
  const distributed = lines.items.some((row) =>
    Boolean(numberOf(row.distributedDiscountAmount)),
  );
  const conversion = numberOf(header.conversionRate) || 1;
  // B19, 3.2: a deferred row of an invoice that is not a return books to its holding account (3387, 242) until a deferral run moves
  // it (`item.deferred_revenue_account if item.enable_deferred_revenue and not doc.is_return else item.income_account`,
  // sales_invoice/services/gl_composer.py:122; the purchase composer is the same with the expense side).
  const deferredSide = deferredSideOf(spec.kind);
  const bookingAccount = (row: Record<string, unknown>): string =>
    String(
      rowBooksDeferred(deferredSide, row, isReturn)
        ? row[deferredSide.accountField]
        : row[spec.itemAccountField],
    );
  for (const row of lines.items) {
    // B20-3: a row that sells (or takes back) a card books the card's own entries, not income (sales_invoice gl_composer.py:368).
    if (sales && flag(row.isFixedAsset) && text(row.asset)) {
      itemLines.push(
        ...(await assetSaleLines({
          tx: context.connection,
          row: {
            ...row,
            baseNetAmount: money(numberOf(row.baseNetAmount) + shareOf(row)),
          },
          isReturn,
          remarks,
          dimensions: (item) => {
            const picked = carry(item, 'rowOrHead');
            return { project: picked.project, dimensions: picked.dimensions };
          },
        })),
      );
      continue;
    }
    const atInvoiceRate = bookDiscount
      ? distributed
        ? money(
            numberOf(row.baseNetAmount) +
              roundTo(
                numberOf(row.distributedDiscountAmount) * conversion,
                precision,
              ),
          )
        : money(row.baseAmount)
      : money(row.baseNetAmount);
    const amount = money(atInvoiceRate + shareOf(row));
    if (goodsContext) {
      const goods = rowGoods(
        goodsContext,
        header,
        row,
        bookingAccount(row),
        amount,
      );
      goodsOf.push(goods);
      itemLines.push(
        ...goodsLines(goods.goods, goodsContext, {
          financeBook: text(row.financeBook),
          costCenter: text(row.costCenter) ?? centre,
          voucherDetailNo: text(row.id),
          ...carry(row, 'rowOrHead'),
          remarks,
        }),
      );
      continue;
    }
    if (!amount) continue;
    const docAmount = bookDiscount
      ? distributed
        ? docMoney(
            numberOf(row.netAmount) + numberOf(row.distributedDiscountAmount),
          )
        : docMoney(row.amount)
      : docMoney(row.netAmount);
    itemLines.push({
      account: bookingAccount(row),
      ...earned(amount),
      ...doc(!sales, docAmount),
      financeBook: text(row.financeBook),
      costCenter: text(row.costCenter) ?? centre,
      voucherDetailNo: text(row.id),
      ...carry(row, 'rowOrHead'),
      remarks,
    });
  }
  if (goodsContext)
    reduceTaxLines(
      taxLines,
      goodsOf.flatMap((row) => row.taxAway),
      precision,
      goodsContext.rate,
      docPrecision,
    );
  // The order of the two composers: sales taxes then income, purchase expense then taxes.
  if (sales) out.push(...taxLines, ...itemLines);
  else out.push(...itemLines);
  // Imported goods (docs/design/nhap-khau.md, 4): the taxes of the declaration, owed to the State, not to the supplier. Apart
  // from the loop above: a free sample has no amount but still has tax.
  if (!sales && flag(header.isImport) && !isReturn && !flag(header.isOpening))
    for (const [index, row] of lines.items.entries())
      out.push(
        ...(await importTaxPostingLines({
          tx: context.connection,
          company,
          row,
          index,
          goodsAccount: bookingAccount(row),
          costEntered: captured,
          shared: {
            costCenter: text(row.costCenter) ?? centre,
            voucherDetailNo: text(row.id),
            financeBook: text(row.financeBook),
            ...carry(row, 'rowOrHead'),
            remarks,
          },
        })),
      );

  // The exchange gain or loss of a return against an invoice paid in advance (`advance-rate.ts`): a credit is a gain.
  if (advanced?.exchange) {
    const gain = sales === advanced.exchange > 0;
    const account =
      (gain ? company.exchangeGainAccount : company.exchangeLossAccount) ??
      company.exchangeGainLossAccount;
    if (!account)
      throw new AccountingError(
        'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
        'Set the exchange gain and loss accounts in the company.',
      );
    out.push({
      account,
      ...earned(advanced.exchange),
      ...doc(!sales, 0),
      costCenter: centre ?? company.costCenter,
      ...carry(),
      remarks,
    });
  }

  // 6 (sales) / 3 (purchase). Precision lost when the net total is multiplied by the exchange rate: nothing in one currency.
  const loss = money(
    numberOf(header.baseNetTotal) -
      numberOf(header.netTotal) * (numberOf(header.conversionRate) || 1),
  );
  if (loss) {
    const account = roundOffAccount(spec, company, flag(header.isOpening));
    out.push({
      account,
      ...(sales ? { debit: loss } : { credit: loss }),
      // The precision lost lives in the company's currency only.
      ...doc(sales, 0),
      costCenter: roundOffCenter(company, header),
      ...carry(),
      remarks,
    });
  }
  if (!sales) out.push(...taxLines);

  // 7 (sales). The discounts: Nợ the discount account of a row / Có its income account, the discount of the whole invoice Nợ its
  // account (`make_discount_gl_entries`, sales_invoice/services/gl_composer.py:89-115). A cash or non-trade discount is booked even
  // with the setting off, because only the receivable was reduced by it.
  if (sales) {
    if (discounting)
      for (const row of lines.items) {
        const account = text(row.discountAccount);
        if (!numberOf(row.discountAmount) || !account) continue;
        const amount = money(
          numberOf(row.discountAmount) * numberOf(row.qty) * conversion,
        );
        if (!amount) continue;
        const rowCentre = text(row.costCenter) ?? centre;
        const docDiscount = docMoney(
          numberOf(row.discountAmount) * numberOf(row.qty),
        );
        out.push(
          {
            account,
            debit: amount,
            ...doc(true, docDiscount),
            costCenter: rowCentre,
            voucherDetailNo: text(row.id),
            ...carry(row, 'row'),
            remarks,
          },
          {
            account: bookingAccount(row),
            credit: amount,
            ...doc(false, docDiscount),
            costCenter: rowCentre,
            voucherDetailNo: text(row.id),
            ...carry(row, 'rowOrHead'),
            remarks,
          },
        );
      }
    if (
      (discounting || flag(header.isCashOrNonTradeDiscount)) &&
      additionalAccount &&
      numberOf(header.discountAmount)
    ) {
      const amount = money(header.baseDiscountAmount);
      if (amount)
        out.push({
          account: additionalAccount,
          debit: amount,
          ...doc(true, docMoney(header.discountAmount)),
          costCenter: centre,
          ...carry(),
          remarks,
        });
    }
  }

  if (captured)
    splitDebt(out, partyLines, goodsOf, partyCurrency === currency, precision);

  // 7 (purchase). Paying at once: Nợ phải trả / Có tiền. (sales) Thu tiền luôn: Nợ tiền / Có phải thu, the same row the other way.
  if (
    (sales
      ? flag(header.isPos) && !flag(header.isReturn)
      : flag(header.isPaid)) &&
    text(header.cashBankAccount) &&
    money(header.basePaidAmount)
  ) {
    const paid = money(header.basePaidAmount);
    const docPaid = docMoney(header.paidAmount);
    // Paid out of a bank account kept in the invoice's currency: the money's line is in it and names that account
    // (one ledger account takes one bank account of each currency).
    const own =
      currency === company.defaultCurrency
        ? null
        : await bankAccountIn(
            context.connection,
            String(header.cashBankAccount),
            currency,
            company.defaultCurrency,
          );
    out.push(
      {
        account: partyAccount,
        ...(sales ? { credit: paid } : { debit: paid }),
        ...inParty(!sales, docPaid),
        ...doc(!sales, docPaid),
        partyType: spec.party,
        party: partyId,
        againstVoucherType: spec.type,
        againstVoucher: voucherId,
        costCenter: centre,
        ...carry(),
        remarks,
      },
      {
        account: String(header.cashBankAccount),
        ...(sales ? { debit: paid } : { credit: paid }),
        ...doc(sales, docPaid),
        ...(own
          ? {
              accountCurrency: currency,
              ...(sales
                ? { debitInAccountCurrency: docPaid }
                : { creditInAccountCurrency: docPaid }),
              bankAccount: own,
            }
          : {}),
        costCenter: centre,
        ...carry(),
        remarks,
      },
    );
  }
  // 8 (purchase). Writing off: Nợ phải trả / Có tài khoản xoá nợ.
  if (
    !sales &&
    text(header.writeOffAccount) &&
    money(header.baseWriteOffAmount)
  ) {
    const written = money(header.baseWriteOffAmount);
    const docWritten = docMoney(header.writeOffAmount);
    out.push(
      {
        account: partyAccount,
        debit: written,
        ...inParty(true, docWritten),
        ...doc(true, docWritten),
        partyType: spec.party,
        party: partyId,
        againstVoucherType: spec.type,
        againstVoucher: voucherId,
        costCenter: centre,
        ...carry(),
        remarks,
      },
      {
        account: String(header.writeOffAccount),
        credit: written,
        ...doc(false, docWritten),
        costCenter: text(header.writeOffCostCenter) ?? centre,
        ...carry(),
        remarks,
      },
    );
  }

  // 13 (sales) / 9 (purchase). What rounding the total added or took.
  if (rounding) {
    out.push({
      account: roundOffAccount(spec, company, flag(header.isOpening)),
      ...(sales ? { credit: rounding } : { debit: rounding }),
      ...doc(!sales, docMoney(header.roundingAdjustment)),
      costCenter: roundOffCenter(company, header),
      ...carry(),
      remarks,
    });
  }
  const extra: PostingLine[] = [];
  for (const hook of hooks)
    extra.push(...((await hook.extraLines?.(context, spec)) ?? []));
  return [
    ...out.map((line) =>
      withTransaction(
        // Every line of the debt carries its currency, on an account kept in the company's too (docs/design/ngoai-te.md, 1).
        line.account === partyAccount && line.party
          ? { ...line, accountCurrency: partyCurrency }
          : line,
        currency,
        advanceRates.get(line) ?? conversion,
        docPrecision,
      ),
    ),
    ...extra,
  ];
}

function roundOffAccount(
  spec: InvoiceSpec,
  company: Awaited<ReturnType<typeof readCompany>>,
  opening: boolean,
): string {
  const account = opening
    ? company.roundOffForOpening
    : company.roundOffAccount;
  if (!account)
    throw new AccountingError(
      `ACCOUNTING_${spec.prefix}_${opening ? 'ROUND_OFF_OPENING_REQUIRED' : 'ROUND_OFF_ACCOUNT_REQUIRED'}` as AccountingErrorReason,
      opening
        ? 'The company needs a round-off account for opening entries.'
        : 'The company needs a round-off account.',
    );
  return account;
}

function roundOffCenter(
  company: Awaited<ReturnType<typeof readCompany>>,
  header: Row,
): string | null {
  return flag(header.useCompanyRoundoffCostCenter)
    ? (company.roundOffCostCenter ?? text(header.costCenter))
    : text(header.costCenter);
}

export type { InvoiceLineKey };
export type { DatabaseConnection };
