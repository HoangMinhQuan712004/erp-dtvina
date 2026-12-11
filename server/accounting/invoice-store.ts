import type { DatabaseConnection } from '@nocobase/db';

import {
  INVOICE_LINE_KEYS,
  type InvoiceLineKey,
  type InvoiceSpec,
} from './invoice-types.js';
import { dateText, flag, text } from './records.js';

/**
 * What the invoice rules read: the stored lines of an invoice, the party with its group, the catalog rows the rules copy from
 * (a tax template, a payment terms template, an item tax template) and the sums over other invoices (the returns of one). Every
 * read goes through the `tx` it is given (`.agents/rules/documents.md`).
 */

export type Row = Record<string, unknown>;
export type InvoiceLines = Record<InvoiceLineKey, Row[]>;

/** The lines of an invoice as stored, in order. */
export async function storedLines(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<InvoiceLines> {
  const lines = {} as InvoiceLines;
  for (const key of INVOICE_LINE_KEYS)
    lines[key] = await tx.query
      .selectFrom(spec.lineTables[key])
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .orderBy('id')
      .execute<Row>();
  return lines;
}

/** One invoice as stored, or undefined. */
export async function storedInvoice(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(spec.collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

export interface PartyRow {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly isFrozen: boolean;
  readonly onHold: boolean;
  readonly holdType: string | null;
  readonly releaseDate: string | null;
  readonly groupId: string | null;
  readonly taxId: string | null;
  readonly address: string | null;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly territory: string | null;
  readonly defaultPriceList: string | null;
  readonly paymentTerms: string | null;
  /** add-e4: the billing currency of the party (`default_currency`). */
  readonly defaultCurrency: string | null;
  /** F87: the party's language (`customer.language`, `supplier.language`), which the invoice takes for its print. */
  readonly language: string | null;
}

/** The customer or supplier, with the group it belongs to. */
export async function readParty(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<PartyRow | undefined> {
  const row = await tx.query
    .selectFrom(spec.partyTable)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return undefined;
  return {
    id,
    name: text(row.name) ?? id,
    active: flag(row.active),
    isFrozen: flag(row.isFrozen),
    onHold: flag(row.onHold),
    holdType: text(row.holdType),
    releaseDate: dateText(row.releaseDate),
    groupId: text(
      spec.kind === 'sales' ? row.customerGroup : row.supplierGroup,
    ),
    taxId: text(row.taxId),
    address: text(row.address),
    contactName: text(row.contactName),
    phone: text(row.phone),
    email: text(row.email),
    territory: text(row.territory),
    defaultPriceList: text(row.defaultPriceList),
    paymentTerms: text(row.paymentTerms),
    defaultCurrency: text(row.defaultCurrency),
    language: text(row.language),
  };
}

/** The group's own columns the invoice falls back to: its account, its payment terms and, for customers, its price list. */
export async function readPartyGroup(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<
  | {
      readonly account: string | null;
      readonly paymentTerms: string | null;
      readonly defaultPriceList: string | null;
    }
  | undefined
> {
  const row = await tx.query
    .selectFrom(spec.partyGroupTable)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return undefined;
  const account = await tx.query
    .selectFrom(spec.partyGroupAccountsTable)
    .select(['account'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  return {
    account: text(account?.account),
    paymentTerms: text(row.paymentTerms),
    defaultPriceList: text(row.defaultPriceList),
  };
}

/** The party's own receivable or payable account (the first row of its accounts, the company being one). */
export async function readPartyAccount(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<string | null> {
  const row = await tx.query
    .selectFrom(spec.partyAccountsTable)
    .select(['account'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  return text(row?.account);
}

/**
 * `get_party_advance_account` (party.py:567): the advance account of the party's own row, else its group's row, else null (the
 * company's default is the caller's to add).
 */
export async function readPartyAdvanceAccount(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
  groupId: string | null,
): Promise<string | null> {
  const own = await tx.query
    .selectFrom(spec.partyAccountsTable)
    .select(['advanceAccount'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  if (text(own?.advanceAccount)) return text(own?.advanceAccount);
  if (!groupId) return null;
  const group = await tx.query
    .selectFrom(spec.partyGroupAccountsTable)
    .select(['advanceAccount'])
    .where('documentId', '=', groupId)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  return text(group?.advanceAccount);
}

/** The rows of a payment terms template, in order, with what each term holds. */
export async function readTermsTemplate(
  tx: DatabaseConnection,
  id: string,
): Promise<{ readonly active: boolean; readonly rows: Row[] } | undefined> {
  const head = await tx.query
    .selectFrom('paymentTermsTemplates')
    .select(['id', 'active'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head) return undefined;
  const rows = await tx.query
    .selectFrom('paymentTermsTemplateDetails')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return { active: flag(head.active), rows };
}

/** The rows of a sales or purchase taxes and charges template. */
export async function readTaxTemplate(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<{ readonly active: boolean; readonly rows: Row[] } | undefined> {
  const table =
    spec.kind === 'sales'
      ? 'salesTaxesAndChargesTemplates'
      : 'purchaseTaxesAndChargesTemplates';
  const lines =
    spec.kind === 'sales' ? 'salesTaxesAndCharges' : 'purchaseTaxesAndCharges';
  const head = await tx.query
    .selectFrom(table)
    .select(['id', 'active'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head) return undefined;
  const rows = await tx.query
    .selectFrom(lines)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return { active: flag(head.active), rows };
}

/** An item tax template: whether it is in use and the tax rows it holds. */
export async function readItemTaxTemplate(
  tx: DatabaseConnection,
  id: string,
): Promise<
  | {
      readonly active: boolean;
      readonly vatKind: string | null;
      readonly rows: readonly {
        readonly taxType: string;
        readonly taxRate: number | null;
        readonly notApplicable: boolean;
      }[];
    }
  | undefined
> {
  const head = await tx.query
    .selectFrom('itemTaxTemplates')
    .select(['id', 'active', 'vatKind'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head) return undefined;
  const rows = await tx.query
    .selectFrom('itemTaxTemplateDetails')
    .select(['taxType', 'taxRate', 'notApplicable'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return {
    active: flag(head.active),
    vatKind: text(head.vatKind),
    rows: rows.map((row) => ({
      taxType: String(row.taxType),
      taxRate:
        row.taxRate === null || row.taxRate === undefined
          ? null
          : Number(row.taxRate),
      notApplicable: flag(row.notApplicable),
    })),
  };
}

/**
 * The item tax template an item takes on a day (`get_item_tax_template`): the row of the item, else of its group, with the
 * latest `validFrom` not after the day (a row with none counts as the oldest).
 */
export async function defaultItemTaxTemplate(
  tx: DatabaseConnection,
  item: { readonly id: string; readonly itemGroup: string | null },
  day: string,
): Promise<string | null> {
  const pick = async (table: string, id: string): Promise<string | null> => {
    const rows = await tx.query
      .selectFrom(table)
      .select(['itemTaxTemplate', 'validFrom'])
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    let best: { template: string; from: string } | null = null;
    for (const row of rows) {
      const template = text(row.itemTaxTemplate);
      const from = dateText(row.validFrom) ?? '0000-00-00';
      if (!template || from > day) continue;
      if (!best || from > best.from) best = { template, from };
    }
    return best?.template ?? null;
  };
  const own = await pick('itemTaxRows', item.id);
  if (own) return own;
  return item.itemGroup ? pick('itemGroupTaxRows', item.itemGroup) : null;
}

/** The approved returns made against an invoice, other than `exceptId`. */
export async function approvedReturns(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  against: string,
  exceptId: string | null,
): Promise<Row[]> {
  let query = tx.query
    .selectFrom(spec.collection)
    .selectAll()
    .where('returnAgainst', '=', against)
    .where('isReturn', '=', true)
    .where('status', '=', 'approved');
  if (exceptId) query = query.where('id', '!=', exceptId);
  return query.execute<Row>();
}

/** Whether an approved return names the invoice (the status "Credit Note Issued"). */
export async function hasApprovedReturn(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<boolean> {
  const row = await tx.query
    .selectFrom(spec.collection)
    .select(['id'])
    .where('returnAgainst', '=', id)
    .where('isReturn', '=', true)
    .where('status', '=', 'approved')
    .executeTakeFirst<Row>();
  return Boolean(row);
}
