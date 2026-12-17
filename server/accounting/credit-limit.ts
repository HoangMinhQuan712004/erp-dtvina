import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from './errors.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { dateText, flag, text } from './records.js';

/**
 * The credit limit and the overdue limit of a customer (docs/design/accounting-fields/hoa-don.md 2.7, khai-bao.md "Customer Credit
 * Limit"), ported from `selling/doctype/customer/customer.py`:
 *
 * - `get_credit_limit` (981-1013): the limit is the customer's own row, else the customer group's row, else the company's
 *   `credit_limit`; 0 is no limit. erp2 has one company, so a customer or a group has at most one row.
 * - `get_customer_outstanding` (830-857): Σ debit − Σ credit of the live general ledger entries of the customer. ERPNext adds the
 *   sales orders not yet billed and the delivery notes not yet billed (:858): erp2 has neither in stage 1, so that part is left out
 *   (the column `bypass_credit_limit_check`, which only concerns the sales order, is not made either).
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
  const group = await groupOf(tx, customerId);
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

/** `get_customer_outstanding` without the sales orders and delivery notes erp2 does not have yet. */
export async function customerOutstanding(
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
