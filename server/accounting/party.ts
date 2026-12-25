import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';
import { assertNoBankAccountOf } from './banking.js';
import { customerOutstanding } from './credit-limit.js';
import { AccountingError } from './errors.js';
import { assertCurrency } from './fx.js';
import { DISCOUNT_TYPES } from './types.js';
import { flag, readAccount, readCompanyRow, text } from './records.js';

/**
 * The rules of the parties and of the payment terms (docs/design/accounting-fields/khai-bao.md: Customer, Customer Group,
 * Supplier, Supplier Group, Payment Term, Payment Terms Template, Price List), ported from ERPNext's own doctype classes. Each
 * comment names the ERPNext file and lines it follows. erp2 has one company, so a party's account table and credit limit table
 * hold at most one row each (ERPNext allows one per company) and `company` is no column.
 */

type PartyType = 'customer' | 'customerGroup' | 'supplier' | 'supplierGroup';

interface PartyKind {
  readonly type: PartyType;
  /** The side of the books its accounts are on: a customer's accounts are receivable, a supplier's payable. */
  readonly side: 'receivable' | 'payable';
  /** The field naming the party's group and the group table, when the party has one. */
  readonly group?: { readonly field: string; readonly table: string };
  /** The price list side its default must apply to (`validate_default_price_list_side`). */
  readonly priceSide?: 'selling' | 'buying';
  readonly creditLimits: boolean;
}

const KINDS: Readonly<Record<PartyType, PartyKind>> = {
  customer: {
    type: 'customer',
    side: 'receivable',
    group: { field: 'customerGroup', table: 'customerGroups' },
    priceSide: 'selling',
    creditLimits: true,
  },
  customerGroup: {
    type: 'customerGroup',
    side: 'receivable',
    priceSide: 'selling',
    creditLimits: true,
  },
  supplier: {
    type: 'supplier',
    side: 'payable',
    group: { field: 'supplierGroup', table: 'supplierGroups' },
    priceSide: 'buying',
    creditLimits: false,
  },
  supplierGroup: {
    type: 'supplierGroup',
    side: 'payable',
    creditLimits: false,
  },
};

const merged = (
  before: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
): Record<string, unknown> => ({ ...(before ?? {}), ...values });

async function companyCurrency(tx: DatabaseConnection): Promise<string> {
  return text((await readCompanyRow(tx)).defaultCurrency) ?? 'VND';
}

/** One row of `table` by id, with the columns named. */
async function rowOf(
  tx: DatabaseConnection,
  table: string,
  id: string,
  columns: readonly string[],
): Promise<Record<string, unknown> | undefined> {
  return tx.query
    .selectFrom(table)
    .select([...columns])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
}

/**
 * The header checks of a customer, supplier or group: the group is a leaf (customer.py 489 to 498, supplier.py 170 to 178),
 * the name is not a group's (customer.py 465 to 472, customer_group.py 39 to 43 and 90 to 95), the default price list applies
 * to the party's side (`validate_default_price_list_side`, price_list.py 152 to 158, called from customer.py 190,
 * customer_group.py 57, supplier.py 159), and a supplier's hold is tidied before saving (supplier.py 98 to 102).
 */
/** What a telephone number is typed with; an older number that is not stays until somebody changes that box. */
const PHONE = /^[\d\s+.\-()]*$/u;

function assertPhone(
  before: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
): void {
  const phone = text(values.phone);
  if (phone && phone !== text(before?.phone) && !PHONE.test(phone))
    throw new AccountingError(
      'ACCOUNTING_PARTY_PHONE',
      'A telephone number has digits, spaces and + . - ( ) only.',
      'phone',
    );
}

async function checkHeader(
  tx: DatabaseConnection,
  kind: PartyKind,
  before: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
): Promise<void> {
  assertPhone(before, values);
  const all = merged(before, values);
  if (kind.group) {
    const id = text(all[kind.group.field]);
    const group = id
      ? await rowOf(tx, kind.group.table, id, ['isGroup'])
      : undefined;
    if (group && flag(group.isGroup))
      throw new AccountingError(
        'ACCOUNTING_PARTY_GROUP_IS_GROUP',
        'Choose a group that is not a parent group.',
        kind.group.field,
      );
  }
  // A customer and a customer group may not share a name: ERPNext keys both by name (customer.py 465 to 472 on the
  // customer, customer_group.py 39 to 43 and 90 to 95 on the group); a rename is the edit that could break it.
  if (
    (kind.type === 'customer' || kind.type === 'customerGroup') &&
    ('name' in values || !before)
  ) {
    const other = kind.type === 'customer' ? 'customerGroups' : 'customers';
    const name = text(all.name);
    const clash = name
      ? await tx.query
          .selectFrom(other)
          .select(['id'])
          .where('name', '=', name)
          .executeTakeFirst<Record<string, unknown>>()
      : undefined;
    if (clash)
      throw new AccountingError(
        'ACCOUNTING_PARTY_NAME_IS_GROUP',
        kind.type === 'customer'
          ? 'A customer group has the same name; change the customer name.'
          : 'A customer has the same name; change the group name.',
        'name',
      );
  }
  // add-e4: the billing currency is a currency that exists (a Link to Currency), and the company bank account a customer pays into
  // is one of the company's own (customer.py 271 to 279; supplier.py has no check, its picker only lists company accounts).
  if (kind.type === 'customer' || kind.type === 'supplier') {
    const currency = text(all.defaultCurrency);
    if (currency && (!before || 'defaultCurrency' in values))
      await assertCurrency(tx, currency, 'defaultCurrency');
  }
  const bankAccount =
    kind.type === 'customer' ? text(all.defaultBankAccount) : null;
  if (bankAccount) {
    const bank = await rowOf(tx, 'bankAccounts', bankAccount, [
      'isCompanyAccount',
    ]);
    if (bank && !flag(bank.isCompanyAccount))
      throw new AccountingError(
        'ACCOUNTING_PARTY_BANK_ACCOUNT_NOT_COMPANY',
        'The bank account is not a company bank account.',
        'defaultBankAccount',
      );
  }
  const priceList = text(all.defaultPriceList);
  if (kind.priceSide && priceList) {
    const list = await rowOf(tx, 'priceLists', priceList, [kind.priceSide]);
    if (list && !flag(list[kind.priceSide]))
      throw new AccountingError(
        'ACCOUNTING_PRICE_LIST_SIDE',
        `The default price list is not applicable for ${kind.priceSide === 'selling' ? 'selling' : 'buying'}.`,
        'defaultPriceList',
        { side: kind.priceSide },
      );
  }
  if (kind.type === 'supplier') {
    // supplier.py 98 to 102: no hold, no release date; a hold with no type holds everything.
    if (!flag(all.onHold) && all.releaseDate) values.releaseDate = null;
    else if (flag(all.onHold) && !text(all.holdType)) values.holdType = 'all';
  }
}

/**
 * The account table: one row (one company), and in it accounts that exist, are ledger accounts, are in use and are of the
 * party's own account type (accounts/party.py 695 to 737, `validate_party_account_rows` and `validate_party_account_type`),
 * in the company's currency, the pair in one currency (party.py 669 to 692, customer.py 194 to 216, customer_group.py 60 to
 * 88, supplier.py 168, supplier_group.py 38 to 67). The picker's `root_type` filter is the browser's alone (customer.js 79 to
 * 100): the server does not check it, as ERPNext does not.
 */
async function checkAccounts(
  tx: DatabaseConnection,
  kind: PartyKind,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  if (rows.length > 1)
    throw new AccountingError(
      'ACCOUNTING_PARTY_ACCOUNT_DUPLICATE',
      'There can only be one account row for the company.',
      'lines.accounts.1',
    );
  const currency = await companyCurrency(tx);
  for (const [index, row] of rows.entries()) {
    const currencies: (string | null)[] = [];
    for (const name of ['account', 'advanceAccount'] as const) {
      const id = text(row[name]);
      if (!id) continue;
      const path = `lines.accounts.${index}.${name}`;
      const account = await readAccount(tx, id);
      // A missing account is the framework's REF_NOT_FOUND, raised after the rules.
      if (!account) continue;
      if (account.isGroup)
        throw new AccountingError(
          'ACCOUNTING_PARTY_ACCOUNT_INVALID',
          `${account.name} is a group account; choose a single account.`,
          path,
        );
      if (!account.active)
        throw new AccountingError(
          'ACCOUNTING_PARTY_ACCOUNT_INVALID',
          `${account.name} is disabled.`,
          path,
        );
      if (account.accountType !== kind.side)
        throw new AccountingError(
          'ACCOUNTING_PARTY_ACCOUNT_TYPE',
          `${account.name} must be a ${kind.side} account.`,
          path,
          { accountType: kind.side },
        );
      if (account.accountCurrency && account.accountCurrency !== currency)
        throw new AccountingError(
          'ACCOUNTING_PARTY_ACCOUNT_CURRENCY',
          `${account.name} is in ${account.accountCurrency}, not in the company's currency ${currency}.`,
          path,
        );
      currencies.push(account.accountCurrency);
    }
    const [first, second] = currencies;
    if (first && second && first !== second)
      throw new AccountingError(
        'ACCOUNTING_PARTY_ACCOUNT_CURRENCY',
        'The account and the advance account must be in the same currency.',
        `lines.accounts.${index}.advanceAccount`,
      );
  }
}

/**
 * The credit limit table: one row (customer.py 500 to 505, customer_group.py 52 to 56). That a new limit is not below what the
 * customer still owes (customer.py 507 to 538) is `checkLimitAgainstOutstanding`.
 */
function checkCreditLimits(rows: readonly Record<string, unknown>[]): void {
  if (rows.length > 1)
    throw new AccountingError(
      'ACCOUNTING_CREDIT_LIMIT_DUPLICATE',
      'A credit limit is already defined for the company.',
      'lines.creditLimits.1',
    );
}

/**
 * `validate_credit_limit_on_change` (customer.py 507 to 538): a customer already made whose limits change cannot be given a limit
 * below what it owes now (the outstanding amount of the ledger). A new customer, an edit that leaves the limits as they were, and a
 * limit of 0 (no limit) are not checked. A customer group has no such check.
 */
async function checkLimitAgainstOutstanding(
  tx: DatabaseConnection,
  customerId: string,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  const past = (
    await tx.query
      .selectFrom('customerCreditLimits')
      .select(['creditLimit'])
      .where('documentId', '=', customerId)
      .execute<Record<string, unknown>>()
  ).map((row) => Number(row.creditLimit ?? 0));
  const current = rows.map((row) => Number(row.creditLimit ?? 0));
  if (past.length === current.length && past.every((v, i) => v === current[i]))
    return;
  for (const [index, row] of rows.entries()) {
    const limit = Number(row.creditLimit ?? 0);
    if (!limit) continue;
    const outstanding = await customerOutstanding(tx, customerId);
    if (limit < outstanding)
      throw new AccountingError(
        'ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING',
        `The new credit limit is less than the customer's current outstanding amount; it has to be at least ${outstanding}.`,
        `lines.creditLimits.${index}.creditLimit`,
        { outstanding },
      );
  }
}

/**
 * party.py 674 to 690, `validate_party_accounts`: the billing currency is the company's or the currency of the party's account.
 * It reads the account rows being saved, or the stored ones when the write sent none (a change of the currency alone).
 */
async function checkBillingCurrency(
  tx: DatabaseConnection,
  kind: PartyKind,
  change: {
    readonly id?: string;
    readonly before?: Record<string, unknown>;
    readonly values: Record<string, unknown>;
    readonly lines: Record<string, Record<string, unknown>[]> | undefined;
  },
): Promise<void> {
  if (kind.type !== 'customer' && kind.type !== 'supplier') return;
  const billing = text(merged(change.before, change.values).defaultCurrency);
  if (!billing) return;
  const rows =
    change.lines?.accounts ??
    (change.id
      ? await tx.query
          .selectFrom(`${kind.type}Accounts`)
          .select(['account', 'advanceAccount'])
          .where('documentId', '=', change.id)
          .execute<Record<string, unknown>>()
      : []);
  const company = await companyCurrency(tx);
  for (const row of rows) {
    const account = text(row.account);
    const found = account ? await readAccount(tx, account) : undefined;
    if (!found) continue;
    const own = found.accountCurrency ?? company;
    if (billing !== own && billing !== company)
      throw new AccountingError(
        'ACCOUNTING_PARTY_BILLING_CURRENCY',
        "The billing currency must be the company's currency or the currency of the party account.",
        'defaultCurrency',
      );
  }
}

/** The rules of a customer, customer group, supplier or supplier group. */
export function partyRules(type: PartyType): DocumentRules {
  const kind = KINDS[type];
  return {
    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      await checkHeader(tx, kind, undefined, values);
    },
    beforeUpdate: async ({ tx }: DocumentRuleContext, { before, values }) => {
      await checkHeader(tx, kind, before, values);
    },
    lines: async ({ tx }: DocumentRuleContext, change) => {
      const { id, lines } = change;
      await checkBillingCurrency(tx, kind, change);
      if (lines?.accounts) await checkAccounts(tx, kind, lines.accounts);
      if (kind.creditLimits && lines?.creditLimits) {
        checkCreditLimits(lines.creditLimits);
        if (type === 'customer' && id)
          await checkLimitAgainstOutstanding(tx, id, lines.creditLimits);
      }
    },
    // A bank account names its party by a dynamic link, which Frappe's delete check follows (bank_account.json `party`).
    ...(type === 'customer' || type === 'supplier'
      ? {
          beforeRemove: async (
            { tx }: DocumentRuleContext,
            { id }: { readonly id: string },
          ) => {
            await assertNoBankAccountOf(tx, type, id);
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------- price lists

/** The tables that hold a price list as their default, by side (`get_doctype_using_as_default`, price_list.py 69 to 77). */
const PRICE_LIST_HOLDERS: Readonly<Record<'selling' | 'buying', string[]>> = {
  selling: ['customers', 'customerGroups'],
  buying: ['suppliers'],
};

/**
 * price_list.py 52 to 67: a list applies to buying or selling (`validate`, 52 to 55), and a side that a customer, a group or
 * a supplier names as its default cannot be switched off (`validate_side_not_used_as_default`).
 */
export function priceListRules(): DocumentRules {
  return {
    lines: async ({ tx }, { lines }) => {
      const rows = lines?.items;
      if (!rows) return;
      const seen = new Set<string>();
      const units = new Map<string, unknown>();
      for (const [index, row] of rows.entries()) {
        const item = text(row.item);
        if (!item) continue;
        // MH0a: a price with no unit is the price of the stock unit; one price for an item and unit.
        if (!text(row.uom)) {
          if (!units.has(item)) {
            const found = await tx.query
              .selectFrom('items')
              .select('uom')
              .where('id', '=', item)
              .executeTakeFirst<Record<string, unknown>>();
            units.set(item, found?.uom);
          }
          row.uom = units.get(item);
        }
        const key = `${item}|${text(row.uom) ?? ''}`;
        if (seen.has(key))
          throw new DocumentError(
            'DUPLICATE_LINE',
            'An item has one price for a unit.',
            `lines.items.${index}.item`,
          );
        seen.add(key);
      }
    },
    beforeCreate: async (_context, values) => {
      const selling = 'selling' in values ? values.selling : true;
      if (!flag(values.buying) && !flag(selling))
        throw new AccountingError(
          'ACCOUNTING_PRICE_LIST_NO_SIDE',
          'A price list must apply to buying or selling.',
          'selling',
        );
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      const next = {
        buying: 'buying' in values ? values.buying : before.buying,
        selling: 'selling' in values ? values.selling : before.selling,
      };
      if (!flag(next.buying) && !flag(next.selling))
        throw new AccountingError(
          'ACCOUNTING_PRICE_LIST_NO_SIDE',
          'A price list must apply to buying or selling.',
          'selling',
        );
      for (const side of ['selling', 'buying'] as const) {
        if (flag(next[side]) || !flag(before[side])) continue;
        for (const table of PRICE_LIST_HOLDERS[side]) {
          const used = await tx.query
            .selectFrom(table)
            .select(['id'])
            .where('defaultPriceList', '=', id)
            .executeTakeFirst<Record<string, unknown>>();
          if (used)
            throw new AccountingError(
              'ACCOUNTING_PRICE_LIST_SIDE_IN_USE',
              `The price list is the default of a ${table.replace(/s$/u, '')}, so it must stay applicable for ${side}.`,
              side,
              { side },
            );
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- payment terms

/** A name is the key of a payment term and of a template (autoname `field:payment_term_name` and `field:template_name`). */
async function assertNameFree(
  tx: DatabaseConnection,
  table: string,
  name: string | null,
  exceptId: string | undefined,
  reason:
    'ACCOUNTING_PAYMENT_TERM_NAME_TAKEN' | 'ACCOUNTING_TEMPLATE_NAME_TAKEN',
): Promise<void> {
  if (!name) return;
  let query = tx.query
    .selectFrom(table)
    .select(['id'])
    .where('name', '=', name);
  if (exceptId) query = query.where('id', '!=', exceptId);
  if (await query.executeTakeFirst<Record<string, unknown>>())
    throw new AccountingError(
      reason,
      `The name ${name} is already used.`,
      'name',
    );
}

/** `discount_validity` is mandatory when there is a discount (payment_term.json, `mandatory_depends_on: discount`). */
function assertDiscountValidity(
  row: Record<string, unknown>,
  path: string,
): void {
  if (Number(row.discount ?? 0) && (row.discountValidity ?? null) === null)
    throw new AccountingError(
      'ACCOUNTING_PAYMENT_TERM_DISCOUNT_VALIDITY',
      'Enter how long the discount holds.',
      path,
    );
}

export function paymentTermRules(): DocumentRules {
  const check = async (
    tx: DatabaseConnection,
    id: string | undefined,
    before: Record<string, unknown> | undefined,
    values: Record<string, unknown>,
  ) => {
    const all = merged(before, values);
    await assertNameFree(
      tx,
      'paymentTerms',
      text(all.name),
      id,
      'ACCOUNTING_PAYMENT_TERM_NAME_TAKEN',
    );
    assertDiscountValidity(all, 'discountValidity');
  };
  return {
    beforeCreate: async ({ tx }, values) => {
      await check(tx, undefined, undefined, values);
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      await check(tx, id, before, values);
    },
  };
}

/** The columns a template row copies from its term (payment_terms_template_detail.json `fetch_from`). */
const FETCHED = [
  'description',
  'invoicePortion',
  'dueDateBasedOn',
  'creditDays',
  'creditMonths',
  'modeOfPayment',
  'discountType',
  'discount',
  'discountValidityBasedOn',
  'discountValidity',
] as const;

/** The two columns of a row that follow the term on every save; the rest are fetched only into an empty cell. */
const ALWAYS_FETCHED: readonly string[] = ['description', 'modeOfPayment'];

/** Frappe's idea of "empty" for `fetch_if_empty`: nothing, a blank text, or 0. */
const isEmptyCell = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || Number(value) === 0;

/** The stored rows of a template, for a check on the flag alone. */
async function storedTerms(
  tx: DatabaseConnection,
  id: string,
): Promise<Record<string, unknown>[]> {
  return tx.query
    .selectFrom('paymentTermsTemplateDetails')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Record<string, unknown>>();
}

async function assertNotCompanyDefault(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  if (text((await readCompanyRow(tx)).paymentTerms) === id)
    throw new AccountingError(
      'ACCOUNTING_TEMPLATE_IS_COMPANY_DEFAULT',
      'The template is the default payment terms of the company.',
    );
}

/**
 * payment_terms_template.py: the table is required (the doctype's `reqd`) and its portions add to 100 (33 to 39), each row
 * names a term when allocation follows the terms (41 to 47) and no two rows repeat a term (48 to 56). A row takes its fields
 * from the term it names (`fetch_from`); credit days and months start at 0.
 */
export function paymentTermsTemplateRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      await assertNameFree(
        tx,
        'paymentTermsTemplates',
        text(values.name),
        undefined,
        'ACCOUNTING_TEMPLATE_NAME_TAKEN',
      );
    },
    beforeUpdate: async ({ tx }, { id, values }) => {
      if ('name' in values)
        await assertNameFree(
          tx,
          'paymentTermsTemplates',
          text(values.name),
          id,
          'ACCOUNTING_TEMPLATE_NAME_TAKEN',
        );
    },
    lines: async ({ tx }, { id, before, values, lines }) => {
      const given = lines?.terms;
      if ((!before && !given?.length) || (given && !given.length))
        throw new AccountingError(
          'ACCOUNTING_TEMPLATE_NO_TERMS',
          'A template needs at least one term.',
          'lines.terms',
        );
      const allocate = flag(
        'allocatePaymentBasedOnPaymentTerms' in values
          ? values.allocatePaymentBasedOnPaymentTerms
          : before?.allocatePaymentBasedOnPaymentTerms,
      );
      // The flag turned on with no rows sent: the stored rows are the ones checked.
      const rows = given ?? (id && allocate ? await storedTerms(tx, id) : []);
      for (const [index, row] of rows.entries()) {
        const termId = text(row.paymentTerm);
        if (given && termId) {
          const term = await tx.query
            .selectFrom('paymentTerms')
            .selectAll()
            .where('id', '=', termId)
            .executeTakeFirst<Record<string, unknown>>();
          // `fetch_from` takes the term's value on every save for the description and the mode of payment, and only into an
          // empty cell (nothing, or 0) for the rest (`fetch_if_empty` in payment_terms_template_detail.json): a share or a
          // day count the person changed in the row stays.
          if (term)
            for (const name of FETCHED)
              if (ALWAYS_FETCHED.includes(name) || isEmptyCell(row[name]))
                row[name] = term[name] ?? null;
        }
        if (given) {
          row.creditDays ??= 0;
          row.creditMonths ??= 0;
          row.discountType ??= DISCOUNT_TYPES[0];
          row.discountValidityBasedOn ??= 'daysAfterInvoiceDate';
          assertDiscountValidity(row, `lines.terms.${index}.discountValidity`);
        }
        if (allocate && !termId)
          throw new AccountingError(
            'ACCOUNTING_TEMPLATE_TERM_REQUIRED',
            `Row ${index + 1}: choose the payment term.`,
            `lines.terms.${index}.paymentTerm`,
          );
      }
      if (!given) return;
      const total = rows.reduce(
        (sum, row) => sum + Number(row.invoicePortion ?? 0),
        0,
      );
      if (Math.round(total * 100) !== 10000)
        throw new AccountingError(
          'ACCOUNTING_TEMPLATE_PORTION',
          'The combined invoice portion must equal 100%.',
          'lines.terms',
          { total: Math.round(total * 100) / 100 },
        );
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const key = JSON.stringify([
          row.paymentTerm ?? null,
          row.creditDays,
          row.creditMonths,
          row.dueDateBasedOn ?? null,
        ]);
        if (seen.has(key))
          throw new AccountingError(
            'ACCOUNTING_TEMPLATE_DUPLICATE_TERM',
            `The payment term at row ${index + 1} is possibly a duplicate.`,
            `lines.terms.${index}`,
          );
        seen.add(key);
      }
    },
    // The company's default template cannot go: company.json `payment_terms` names it.
    beforeRemove: async ({ tx }, { id }) => {
      await assertNotCompanyDefault(tx, id);
    },
  };
}
