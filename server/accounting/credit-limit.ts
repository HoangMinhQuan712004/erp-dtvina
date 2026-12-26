import type { DatabaseConnection } from '@nocobase/db';
import { isShortEntry } from '../features/short-entry.js';
import type { Knex } from 'knex';

import { AccountingError } from './errors.js';
import { DocumentError } from '../documents/values.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { dateText, flag, text } from './records.js';

/**
 * The credit limit and the overdue limit of a customer (docs/design/accounting-fields/hoa-don.md 2.7, khai-bao.md "Customer Credit
 * Limit"), ported from `selling/doctype/customer/customer.py`:
 *
 * - `get_credit_limit` (981-1013): the limit is the customer's own row, else the customer group's row, else the company's
 *   `credit_limit`; 0 is no limit. erp2 has one company, so a customer or a group has at most one row.
 * - `get_customer_outstanding` (customer.py `get_customer_outstanding`): Σ debit − Σ credit of the live general ledger entries of the
 *   customer, plus the approved sales orders not yet billed and the delivery notes not made from an order and not yet billed
 *   (Bán hàng dot 0, docs/design/ban-hang-fields/dot-0-nen.md 5). `bypass_credit_limit_check` of the credit limit row counts only
 *   what an order has delivered and not billed (`get_sales_order_outstanding(delivered_only=True)`).
 * - `check_credit_limit` (624-685): over the limit is refused, unless the person holds Accounts Settings `credit_controller`.
 *   ERPNext lets the controller through; with no controller set it asks the person to contact an administrator, which is the same
 *   refusal here.
 * - `check_overdue_billing_threshold` (711-740), when Accounts Settings turn `enable_overdue_billing_threshold` on: the customer's
 *   overdue amount over its threshold (customer row, else group row) is refused unless the person holds
 *   `role_allowed_to_bypass_overdue_billing`.
 *
 * Reads go through the transaction they are given; ledger sums use the physical table names (`ledger-sql.ts`).
 */

const CUSTOMER_LIMITS = 'customerCreditLimits';
const GROUP_LIMITS = 'customerGroupCreditLimits';

interface LimitRow {
  creditLimit: number;
  overdueBillingThreshold: number;
}

async function limitRow(
  tx: DatabaseConnection,
  table: string,
  documentId: string,
): Promise<LimitRow | undefined> {
  const row = await tx.query
    .selectFrom(table)
    .select(['creditLimit', 'overdueBillingThreshold'])
    .where('documentId', '=', documentId)
    .executeTakeFirst<Record<string, unknown>>();
  return row
    ? {
        creditLimit: numberOf(row.creditLimit),
        overdueBillingThreshold: numberOf(row.overdueBillingThreshold),
      }
    : undefined;
}

async function groupOf(
  tx: DatabaseConnection,
  customerId: string,
): Promise<string | null> {
  const row = await tx.query
    .selectFrom('customers')
    .select(['customerGroup'])
    .where('id', '=', customerId)
    .executeTakeFirst<Record<string, unknown>>();
  return row ? text(row.customerGroup) : null;
}

/** `get_credit_limit`: the customer's row, the group's, the company's; 0 when none of them sets one. */
export async function creditLimitOf(
  tx: DatabaseConnection,
  customerId: string,
): Promise<number> {
  const own = await limitRow(tx, CUSTOMER_LIMITS, customerId);
  if (own?.creditLimit) return own.creditLimit;
  return inheritedCreditLimit(tx, await groupOf(tx, customerId));
}

/** The limit a customer of this group has when their own row sets none: the group's, else the company's; 0 is no limit. */
export async function inheritedCreditLimit(
  tx: DatabaseConnection,
  group: string | null,
): Promise<number> {
  if (group) {
    const row = await limitRow(tx, GROUP_LIMITS, group);
    if (row?.creditLimit) return row.creditLimit;
  }
  const company = await tx.query
    .selectFrom('companies')
    .select(['creditLimit'])
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  return numberOf(company?.creditLimit);
}

/** The overdue threshold: the customer's row, else the group's (`get_overdue_billing_threshold`). */
export async function overdueThresholdOf(
  tx: DatabaseConnection,
  customerId: string,
): Promise<number> {
  const own = await limitRow(tx, CUSTOMER_LIMITS, customerId);
  if (own?.overdueBillingThreshold) return own.overdueBillingThreshold;
  const group = await groupOf(tx, customerId);
  if (!group) return 0;
  return (
    (await limitRow(tx, GROUP_LIMITS, group))?.overdueBillingThreshold ?? 0
  );
}

/** What the general ledger says the customer owes: Σ debit − Σ credit of the live entries of the customer. */
export async function ledgerOutstanding(
  tx: DatabaseConnection,
  customerId: string,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const row = await knex(GL_TABLE)
    .where({ party_type: 'customer', party: customerId, is_cancelled: false })
    .sum({ debit: 'debit', credit: 'credit' })
    .first();
  return numberOf(row?.debit) - numberOf(row?.credit);
}

/** An order or a delivery note counts from Đã duyệt on and not once it is closed (docstatus 1 and status not Closed). */
const OUTSTANDING_STATUSES = ['approved', 'active', 'paused', 'completed'];

/**
 * `bypass_credit_limit_check` of the customer's own credit limit row: the box is on the customer's rows only (dot-0-nen.md 5), so a
 * limit taken from the group never bypasses.
 */
export async function bypassesOrderCheck(
  tx: DatabaseConnection,
  customerId: string,
): Promise<boolean> {
  const own = await tx.query
    .selectFrom(CUSTOMER_LIMITS)
    .select(['creditLimit', 'bypassCreditLimitCheck'])
    .where('documentId', '=', customerId)
    .executeTakeFirst<Record<string, unknown>>();
  return (
    !!own && numberOf(own.creditLimit) > 0 && flag(own.bypassCreditLimitCheck)
  );
}

/** The document being approved: its own share is not counted against itself. */
export interface OutstandingExclusion {
  readonly type: 'salesOrder' | 'deliveryNote';
  readonly id: string;
}

/**
 * `get_sales_order_outstanding`: the approved orders not closed and not fully billed owe `grandTotal × (100 − billed) ÷ 100`; with the
 * bypass only what they delivered beyond what they billed (`delivered_only`: the share billed ahead of delivery is already in the
 * ledger). The share is read from the order's own two percentages, weighed by money as the order weighs them; ERPNext clips each line at
 * zero, which needs the lines of the order (Bán hàng dot 1).
 */
async function orderOutstanding(
  tx: DatabaseConnection,
  customerId: string,
  deliveredOnly: boolean,
  exclude: OutstandingExclusion | undefined,
): Promise<number> {
  const rows = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'baseGrandTotal', 'progressDelivered', 'progressInvoiced'])
    .where('customer', '=', customerId)
    .where('status', 'in', OUTSTANDING_STATUSES)
    .where('progressInvoiced', '<', 100)
    .execute<Record<string, unknown>>();
  let total = 0;
  for (const row of rows) {
    if (exclude?.type === 'salesOrder' && exclude.id === String(row.id))
      continue;
    const grand = numberOf(row.baseGrandTotal);
    const billed = numberOf(row.progressInvoiced);
    const share = deliveredOnly
      ? Math.max(numberOf(row.progressDelivered) - billed, 0)
      : 100 - billed;
    total += (grand * share) / 100;
  }
  return total;
}

/**
 * The delivery notes made from no order that are not billed yet (customer.py: `against_sales_order` empty): `grandTotal × (100 −
 * billed) ÷ 100`. A return is not one (it lowers what the ledger says when it is billed back).
 */
async function deliveryOutstanding(
  tx: DatabaseConnection,
  customerId: string,
  exclude: OutstandingExclusion | undefined,
): Promise<number> {
  const rows = await tx.query
    .selectFrom('deliveryNotes')
    .select([
      'id',
      'baseGrandTotal',
      'progressInvoiced',
      'salesOrder',
      'isReturn',
    ])
    .where('customer', '=', customerId)
    .where('status', 'in', OUTSTANDING_STATUSES)
    .where('progressInvoiced', '<', 100)
    .execute<Record<string, unknown>>();
  let total = 0;
  for (const row of rows) {
    if (flag(row.isReturn) || text(row.salesOrder)) continue;
    if (exclude?.type === 'deliveryNote' && exclude.id === String(row.id))
      continue;
    total +=
      (numberOf(row.baseGrandTotal) * (100 - numberOf(row.progressInvoiced))) /
      100;
  }
  return total;
}

/**
 * `get_customer_outstanding`: the ledger, plus the orders not billed, plus the deliveries not billed and not made from an order. With
 * Kế toán off the ledger is still written underneath, so the receivables report of Bán hàng reads the same number.
 */
export async function customerOutstanding(
  tx: DatabaseConnection,
  customerId: string,
  options: { readonly exclude?: OutstandingExclusion } = {},
): Promise<number> {
  const ledger = await ledgerOutstanding(tx, customerId);
  const orders = await orderOutstanding(
    tx,
    customerId,
    await bypassesOrderCheck(tx, customerId),
    options.exclude,
  );
  const deliveries = await deliveryOutstanding(tx, customerId, options.exclude);
  // Given out to the dong (or the company currency's smallest unit): shares of orders leave fractions.
  const company = await readCompany(tx);
  return roundTo(
    ledger + orders + deliveries,
    precisionOf(company.defaultCurrency),
  );
}

/**
 * `check_credit_limit` for a document that adds `addAmount` to what the customer owes (an order, a delivery note): over the limit is
 * refused with `SALES_CREDIT_LIMIT_EXCEEDED` (409) unless the person holds the role of Accounts Settings `credit_controller`
 * (`isCreditController`). No limit, or 0, is no limit. Bán hàng dot 1 to 3 call it when they approve; dot 0 only has the figures.
 */
export async function checkCreditLimit(
  tx: DatabaseConnection,
  customerId: string,
  addAmount: number,
  options: {
    readonly isCreditController: boolean;
    readonly exclude?: OutstandingExclusion;
    readonly precision?: number;
    /** The check of a flow's last step: who may be asked to approve past it, by name. */
    readonly approvalNames?: string;
  },
): Promise<void> {
  const limit = await creditLimitOf(tx, customerId);
  if (!limit || options.isCreditController) return;
  const outstanding = roundTo(
    (await customerOutstanding(
      tx,
      customerId,
      options.exclude ? { exclude: options.exclude } : {},
    )) + addAmount,
    options.precision ?? 2,
  );
  if (outstanding > limit) {
    const name =
      text(
        (
          await tx.query
            .selectFrom('customers')
            .select(['name'])
            .where('id', '=', customerId)
            .executeTakeFirst<Record<string, unknown>>()
        )?.name,
      ) ?? customerId;
    throw new DocumentError(
      'SALES_CREDIT_LIMIT_EXCEEDED',
      `Credit limit has been crossed for customer ${name} (${outstanding}/${limit}).`,
      'customer',
      undefined,
      {
        customer: customerId,
        customerName: name,
        outstanding,
        limit,
        // Picks the words `…_manager`: with the short forms the level "Quản lý" of Bán hàng confirms, not a role.
        ...(options.approvalNames !== undefined
          ? { context: 'approval', names: options.approvalNames }
          : (await isShortEntry(tx))
            ? { context: 'manager' }
            : {}),
      },
    );
  }
}

/**
 * `get_customer_overdue_amount`: what the customer owes past the due date, over its approved sales invoices that still owe
 * something. An invoice with a payment schedule owes past due what its rows already due add up to, less what was paid (the
 * ledger pays the earliest rows first), but never more than it still owes; one with no schedule (a return, an opening invoice)
 * owes all of it once its due date has passed (`get_overdue_portion`).
 */
export async function customerOverdueAmount(
  tx: DatabaseConnection,
  customerId: string,
  today: string,
): Promise<number> {
  const invoices = await tx.query
    .selectFrom('salesInvoices')
    .select([
      'id',
      'dueDate',
      'baseGrandTotal',
      'outstandingAmount',
      'conversionRate',
      'partyAccountCurrency',
    ])
    .where('customer', '=', customerId)
    .where('status', '=', 'approved')
    .where('outstandingAmount', '>', 0)
    .execute<Record<string, unknown>>();
  const companyCurrency = (await readCompany(tx)).defaultCurrency;
  let overdue = 0;
  for (const invoice of invoices) {
    // What is owed in a foreign currency, at the rate the invoice was booked at.
    const owedIn = text(invoice.partyAccountCurrency);
    const outstanding =
      numberOf(invoice.outstandingAmount) *
      (owedIn && owedIn !== companyCurrency
        ? numberOf(invoice.conversionRate) || 1
        : 1);
    const rows = await tx.query
      .selectFrom('salesInvoicePaymentSchedule')
      .select(['dueDate', 'basePaymentAmount'])
      .where('documentId', '=', String(invoice.id))
      .execute<Record<string, unknown>>();
    const pastDue = rows.filter((row) => {
      const due = dateText(row.dueDate);
      return due !== null && due < today;
    });
    if (!rows.length) {
      const due = dateText(invoice.dueDate);
      if (due !== null && due < today) overdue += outstanding;
      continue;
    }
    if (!pastDue.length) continue;
    const payable = pastDue.reduce(
      (sum, row) => sum + numberOf(row.basePaymentAmount),
      0,
    );
    const paid = numberOf(invoice.baseGrandTotal) - outstanding;
    overdue += Math.min(Math.max(payable - paid, 0), outstanding);
  }
  return overdue;
}

/** What `check_credit_limit` finds: the amount against the limit when the limit is crossed, else nothing. */
export interface CreditCrossing {
  readonly customer: string;
  readonly outstanding: number;
  readonly limit: number;
}

/**
 * The crossing of the credit limit, if there is one (the test of `check_credit_limit`: `credit_limit > 0 and outstanding >
 * credit_limit`, the outstanding rounded to the currency). `extraAmount` is what the document being written would add: the
 * warning on save counts the grand total of the draft, the check at approval counts nothing because the entries of the invoice
 * are already in the ledger.
 */
export async function creditCrossing(
  tx: DatabaseConnection,
  customerId: string,
  precision: number,
  extraAmount = 0,
): Promise<CreditCrossing | null> {
  const limit = await creditLimitOf(tx, customerId);
  if (!limit) return null;
  let outstanding = await customerOutstanding(tx, customerId);
  if (extraAmount > 0) outstanding += extraAmount;
  outstanding = roundTo(outstanding, precision);
  return limit > 0 && outstanding > limit
    ? { customer: customerId, outstanding, limit }
    : null;
}

export function creditLimitError(
  name: string,
  crossing: CreditCrossing,
  shortEntry = false,
): AccountingError {
  return new AccountingError(
    'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
    `Credit limit has been crossed for customer ${name} (${crossing.outstanding}/${crossing.limit}).`,
    'customer',
    {
      customer: crossing.customer,
      customerName: name,
      outstanding: crossing.outstanding,
      limit: crossing.limit,
      // The sentence says by how much.
      excess: Math.round((crossing.outstanding - crossing.limit) * 100) / 100,
      ...(shortEntry ? { context: 'manager' } : {}),
    },
  );
}

export interface OverdueCrossing {
  readonly overdue: number;
  readonly threshold: number;
}

/** The crossing of the overdue limit: the setting is on, the customer has a threshold and owes more than it past due. */
export async function overdueCrossing(
  tx: DatabaseConnection,
  customerId: string,
  today: string,
  enabled: boolean,
): Promise<OverdueCrossing | null> {
  if (!enabled) return null;
  const threshold = await overdueThresholdOf(tx, customerId);
  if (!threshold) return null;
  const overdue = await customerOverdueAmount(tx, customerId, today);
  return overdue > threshold ? { overdue, threshold } : null;
}

export function overdueLimitError(
  name: string,
  customerId: string,
  crossing: OverdueCrossing,
): AccountingError {
  return new AccountingError(
    'ACCOUNTING_OVERDUE_LIMIT_EXCEEDED',
    `Overdue Limit crossed for customer ${name}. Overdue amount ${crossing.overdue} exceeds the allowed limit ${crossing.threshold}.`,
    'customer',
    {
      customer: customerId,
      customerName: name,
      overdue: crossing.overdue,
      threshold: crossing.threshold,
    },
  );
}

/** What a sales invoice is held to when it is approved: not a return, not an opening invoice (sales_invoice.py:494-497). */
export const isCreditChecked = (invoice: Record<string, unknown>): boolean =>
  !flag(invoice.isReturn) && !flag(invoice.isOpening);
