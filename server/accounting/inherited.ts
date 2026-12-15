import type { DatabaseConnection } from '@nocobase/db';

import { resolveItemDefaults, type ItemDefaultField } from './items.js';
import { flag, readCompanyRow, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * What an empty accounting cell of a party, an item or a group falls back to, so the form can say "Thừa hưởng từ nhóm hàng
 * Cà phê: 5111" in the empty box (item.js 8 to 26, the `vf_` fields of Item Default; accounts/party.py `get_party_account`,
 * `get_default_price_list`, `get_payment_terms_template`: the party's own value, then its group's, then the company's).
 * Read only: nothing here is stored, and nothing here decides what a document takes (the rules and the ledger do that).
 */

export const INHERITED_TYPES = [
  'customer',
  'customerGroup',
  'supplier',
  'supplierGroup',
  'item',
  'itemGroup',
] as const;
export type InheritedType = (typeof INHERITED_TYPES)[number];

/** Where a value comes from: the group (or the item group) named by `fromName`, or the company. */
export type InheritedFrom = 'group' | 'company';

export type InheritedHint =
  | {
      readonly kind: 'record';
      /** The catalog the value names, for a link to it. */
      readonly catalog: string;
      readonly id: string;
      /** The record as a person reads it: "131 Phải thu của khách hàng". */
      readonly text: string;
      readonly from: InheritedFrom;
      readonly fromName: string | null;
    }
  | {
      readonly kind: 'amount';
      readonly amount: string;
      readonly from: InheritedFrom;
      readonly fromName: string | null;
    };

export interface InheritedValues {
  /** By field: `accounts.account`, `creditLimits.creditLimit`, `itemDefaults.incomeAccount`, or a plain field of the form. */
  readonly fields: Readonly<Record<string, InheritedHint>>;
  /** The company writes advance payments to a separate party account (company.js), so the field is on the form. */
  readonly showAdvanceAccount: boolean;
  /** Accounts Settings `enable_overdue_billing_threshold`: the overdue limit is on the form. */
  readonly showOverdueThreshold: boolean;
}

interface PartyShape {
  readonly side: 'receivable' | 'payable';
  /** The table of the party's own row, and of its group's row (which is the party's own for a group). */
  readonly accounts: string;
  readonly credit?: string;
  readonly groupAccounts: string;
  readonly groupCredit?: string;
  readonly groupTable: string;
}

const PARTIES: Readonly<
  Record<
    'customer' | 'customerGroup' | 'supplier' | 'supplierGroup',
    PartyShape
  >
> = {
  customer: {
    side: 'receivable',
    accounts: 'customerAccounts',
    credit: 'customerCreditLimits',
    groupAccounts: 'customerGroupAccounts',
    groupCredit: 'customerGroupCreditLimits',
    groupTable: 'customerGroups',
  },
  customerGroup: {
    side: 'receivable',
    accounts: 'customerGroupAccounts',
    credit: 'customerGroupCreditLimits',
    groupAccounts: 'customerGroupAccounts',
    groupCredit: 'customerGroupCreditLimits',
    groupTable: 'customerGroups',
  },
  supplier: {
    side: 'payable',
    accounts: 'supplierAccounts',
    groupAccounts: 'supplierGroupAccounts',
    groupTable: 'supplierGroups',
  },
  supplierGroup: {
    side: 'payable',
    accounts: 'supplierGroupAccounts',
    groupAccounts: 'supplierGroupAccounts',
    groupTable: 'supplierGroups',
  },
};

async function firstRow(
  tx: DatabaseConnection,
  table: string,
  id: string,
  columns: readonly string[],
): Promise<Record<string, unknown> | undefined> {
  return tx.query
    .selectFrom(table)
    .select([...columns])
    .where('documentId', '=', id)
    .orderBy('sort')
    .executeTakeFirst<Record<string, unknown>>();
}

async function nameOf(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<string | null> {
  const row = await tx.query
    .selectFrom(table)
    .select(['name'])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  return text(row?.name);
}

/** A linked record as a person reads it: an account or a cost centre with its number first. */
async function recordText(
  tx: DatabaseConnection,
  catalog: string,
  id: string,
): Promise<string | null> {
  if (catalog === 'account' || catalog === 'costCenter') {
    const table = catalog === 'account' ? 'accounts' : 'costCenters';
    const number = catalog === 'account' ? 'accountNumber' : 'costCenterNumber';
    const row = await tx.query
      .selectFrom(table)
      .select(['name', number])
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return null;
    const code = text(row[number]);
    return code ? `${code} ${String(row.name)}` : String(row.name);
  }
  const table: Record<string, string> = {
    priceList: 'priceLists',
    supplier: 'suppliers',
    paymentTermsTemplate: 'paymentTermsTemplates',
  };
  return table[catalog] ? nameOf(tx, table[catalog], id) : null;
}

type Collector = Record<string, InheritedHint>;

async function addRecord(
  tx: DatabaseConnection,
  into: Collector,
  key: string,
  catalog: string,
  id: string | null,
  from: InheritedFrom,
  fromName: string | null,
): Promise<void> {
  if (!id) return;
  const label = await recordText(tx, catalog, id);
  if (label)
    into[key] = { kind: 'record', catalog, id, text: label, from, fromName };
}

function addAmount(
  into: Collector,
  key: string,
  value: unknown,
  from: InheritedFrom,
  fromName: string | null,
): void {
  const amount =
    typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  // 0 is "no limit", which is a value of its own, not an empty cell.
  if (amount !== '' && value !== null)
    into[key] = { kind: 'amount', amount, from, fromName };
}

/**
 * A customer, supplier or group: the account, the advance account, the credit limit, the payment terms and the price list its
 * empty cells take. `group` is the party's group (a group's own is its parent group); left out, only the company answers.
 */
async function partyInherited(
  tx: DatabaseConnection,
  type: keyof typeof PARTIES,
  group: string | null,
): Promise<Collector> {
  const shape = PARTIES[type];
  const company = await readCompanyRow(tx);
  const into: Collector = {};
  const groupName = group ? await nameOf(tx, shape.groupTable, group) : null;
  const groupRow = group
    ? await tx.query
        .selectFrom(shape.groupTable)
        .selectAll()
        .where('id', '=', group)
        .executeTakeFirst<Record<string, unknown>>()
    : undefined;
  const accounts = group
    ? await firstRow(tx, shape.groupAccounts, group, [
        'account',
        'advanceAccount',
      ])
    : undefined;
  const receivable = shape.side === 'receivable';
  const pick = async (
    key: string,
    catalog: string,
    ofGroup: unknown,
    ofCompany: unknown,
  ) => {
    const inGroup = text(ofGroup);
    if (inGroup)
      await addRecord(tx, into, key, catalog, inGroup, 'group', groupName);
    else
      await addRecord(tx, into, key, catalog, text(ofCompany), 'company', null);
  };
  await pick(
    'accounts.account',
    'account',
    accounts?.account,
    company[receivable ? 'defaultReceivableAccount' : 'defaultPayableAccount'],
  );
  await pick(
    'accounts.advanceAccount',
    'account',
    accounts?.advanceAccount,
    company[
      receivable ? 'defaultAdvanceReceivedAccount' : 'defaultAdvancePaidAccount'
    ],
  );
  await pick(
    'paymentTerms',
    'paymentTermsTemplate',
    groupRow?.paymentTerms,
    company.paymentTerms,
  );
  // A supplier's price list is a buying one; only the customer side and its group name a default.
  if (receivable && type !== 'customerGroup')
    await addRecord(
      tx,
      into,
      'defaultPriceList',
      'priceList',
      text(groupRow?.defaultPriceList),
      'group',
      groupName,
    );
  if (shape.groupCredit) {
    const limit = group
      ? await firstRow(tx, shape.groupCredit, group, [
          'creditLimit',
          'overdueBillingThreshold',
        ])
      : undefined;
    if (limit?.creditLimit !== undefined && limit.creditLimit !== null)
      addAmount(
        into,
        'creditLimits.creditLimit',
        limit.creditLimit,
        'group',
        groupName,
      );
    else
      addAmount(
        into,
        'creditLimits.creditLimit',
        company.creditLimit,
        'company',
        null,
      );
    if (
      limit?.overdueBillingThreshold !== undefined &&
      limit.overdueBillingThreshold !== null
    )
      addAmount(
        into,
        'creditLimits.overdueBillingThreshold',
        limit.overdueBillingThreshold,
        'group',
        groupName,
      );
  }
  return into;
}

const ITEM_CATALOG: Readonly<Record<ItemDefaultField, string>> = {
  defaultPriceList: 'priceList',
  defaultDiscountAccount: 'account',
  buyingCostCenter: 'costCenter',
  defaultSupplier: 'supplier',
  expenseAccount: 'account',
  sellingCostCenter: 'costCenter',
  incomeAccount: 'account',
  deferredRevenueAccount: 'account',
  deferredExpenseAccount: 'account',
  defaultInventoryAccount: 'account',
};

/**
 * An item (`group` is the item group it names: its row, then the company's) or an item group (`group` is ignored: its row falls
 * back to the company alone), the nine `vf_` values of Item Default (B19 added the two deferred accounts).
 */
async function itemInherited(
  tx: DatabaseConnection,
  type: 'item' | 'itemGroup',
  group: string | null,
): Promise<Collector> {
  const line = type === 'item' ? 'itemDefaults' : 'itemGroupDefaults';
  const found =
    type === 'item'
      ? await resolveItemDefaults(tx, group ? { itemGroup: group } : {})
      : await resolveItemDefaults(tx, {}, { inherited: true });
  const groupName = group ? await nameOf(tx, 'itemGroups', group) : null;
  const into: Collector = {};
  for (const [field, hint] of Object.entries(found)) {
    const catalog = ITEM_CATALOG[field as ItemDefaultField];
    await addRecord(
      tx,
      into,
      `${line}.${field}`,
      catalog,
      hint.value,
      hint.source === 'company' ? 'company' : 'group',
      hint.source === 'company' ? null : groupName,
    );
  }
  return into;
}

export async function readInherited(
  tx: DatabaseConnection,
  type: InheritedType,
  group: string | null,
): Promise<InheritedValues> {
  const company = await readCompanyRow(tx);
  const settings = await readSettings(tx);
  const fields =
    type === 'item' || type === 'itemGroup'
      ? await itemInherited(tx, type, group)
      : await partyInherited(tx, type, group);
  return {
    fields,
    showAdvanceAccount: flag(company.bookAdvancePaymentsInSeparatePartyAccount),
    showOverdueThreshold: settings.enableOverdueBillingThreshold,
  };
}
