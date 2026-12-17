import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { getExchangeRate } from './fx.js';
import { defineDocumentType } from '../documents/registry.js';
import { referenceDocumentName } from './payment-rules.js';
import type { DocumentRules } from '../documents/rules.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { todayOf } from './invoice-build.js';
import { numberOf, precisionOf, roundWith, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { dateText, flag, text, readAccount } from './records.js';
import { readSettings } from './settings.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The payment request (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 2; ERPNext accounts/doctype/payment_request and
 * payment_reference; tables in `database/main/migrations/202611291700_accounting_payment_request.ts`).
 *
 * - A payment request is a letter asking for payment of one invoice (or of some of its schedule rows). It posts NOTHING: money moves
 *   when the payment entry made from it is approved. Its `outstandingAmount` and `paymentRequestStatus` follow that payment entry
 *   ({@link updatePaymentRequestsOfPayment}), and a payment entry may not take more from it than it still has
 *   ({@link checkAllocationsAgainstRequests}).
 * - Only a sales invoice (type `inward`, we are paid) or a purchase invoice (`outward`, we pay) is a reference
 *   (`ALLOWED_DOCTYPES_FOR_PAYMENT_REQUEST`; Sales Order, Purchase Order, POS Invoice and Fees do not exist in erp2).
 * - No payment gateway: the gateway fields are not columns, the request never sends a link, it only asks.
 */

export const PAYMENT_REQUEST = 'paymentRequest';
export const PAYMENT_REQUEST_COLLECTION = 'paymentRequests';
export const PAYMENT_REFERENCE_LINES = 'paymentReference';
export const PAYMENT_SUBSCRIPTION_LINES = 'subscriptionPlans';
export const PAYMENT_REFERENCE_COLLECTION = 'paymentReferences';

export const PAYMENT_REQUEST_TYPES = ['inward', 'outward'] as const;
export const PAYMENT_REQUEST_STATUSES = [
  'draft',
  'requested',
  'initiated',
  'partiallyPaid',
  'paymentOrdered',
  'paid',
  'failed',
  'cancelled',
] as const;
export const PAYMENT_REQUEST_REFERENCE_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
] as const;
const PARTY_OF_REFERENCE: Readonly<Record<string, 'customer' | 'supplier'>> = {
  salesInvoice: 'customer',
  purchaseInvoice: 'supplier',
};
const INVOICE_TABLES: Readonly<
  Record<
    string,
    {
      table: string;
      schedule: string;
      party: string;
      account: string;
      partyTable: string;
    }
  >
> = {
  salesInvoice: {
    table: 'salesInvoices',
    schedule: 'salesInvoicePaymentSchedule',
    party: 'customer',
    account: 'debitTo',
    partyTable: 'customers',
  },
  purchaseInvoice: {
    table: 'purchaseInvoices',
    schedule: 'purchaseInvoicePaymentSchedule',
    party: 'supplier',
    account: 'creditTo',
    partyTable: 'suppliers',
  },
};

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, fieldName, metadata);
};

// ---------------------------------------------------------------------------------------------------------------------
// The declaration

const P = 'accounting.paymentRequest';
const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${P}.fields.${name}` });
const money = (name: string, extra: Partial<DocumentFieldDefinition> = {}) =>
  field(name, { type: 'decimal', digits: [21, 9], ...extra });
const link = (name: string, catalogKey: string, extra = {}) =>
  field(name, {
    type: 'catalog',
    catalog: catalogKey,
    filterable: true,
    ...extra,
  });
const choice = (name: string, values: readonly string[], extra = {}) =>
  field(name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${P}.options.${name}.${value}`,
    })),
    filterable: true,
    ...extra,
  });

/** payment_request.json and payment_reference.json: the stage-2 fields (see the migration for what is not made and why). */
export function createPaymentRequestType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: PAYMENT_REQUEST,
    collection: PAYMENT_REQUEST_COLLECTION,
    kind: 'document',
    title: `${P}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-PRQ-.YYYY.-
    numbering: {
      pattern: 'YCTT-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'transactionDate',
    },
    fields: {
      paymentRequestType: choice('paymentRequestType', PAYMENT_REQUEST_TYPES, {
        required: true,
        default: 'inward',
      }),
      transactionDate: field('transactionDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      modeOfPayment: link('modeOfPayment', 'modeOfPayment'),
      partyType: choice('partyType', ['customer', 'supplier']),
      party: field('party', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      referenceDoctype: choice(
        'referenceDoctype',
        PAYMENT_REQUEST_REFERENCE_TYPES,
        {
          required: true,
        },
      ),
      referenceName: field('referenceName', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      grandTotal: money('grandTotal', { required: true }),
      isSubscription: field('isSubscription', {
        type: 'boolean',
        default: false,
      }),
      currency: field('currency', { type: 'string', maxLength: 8 }),
      bankAccount: link('bankAccount', 'bankAccount'),
      bank: field('bank', { type: 'string', maxLength: 64 }),
      bankAccountNo: field('bankAccountNo', { type: 'string', maxLength: 64 }),
      account: field('account', { type: 'string', maxLength: 64 }),
      iban: field('iban', { type: 'string', maxLength: 64 }),
      branchCode: field('branchCode', { type: 'string', maxLength: 64 }),
      swiftNumber: field('swiftNumber', { type: 'string', maxLength: 64 }),
      costCenter: link('costCenter', 'costCenter', {
        pickWhere: { isGroup: false },
      }),
      project: link('project', 'project'),
      printFormat: field('printFormat', { type: 'string', maxLength: 140 }),
      emailTo: field('emailTo', { type: 'string', maxLength: 255 }),
      subject: field('subject', { type: 'string', maxLength: 255 }),
      paymentRequestStatus: choice(
        'paymentRequestStatus',
        PAYMENT_REQUEST_STATUSES,
      ),
      message: field('message', { type: 'text' }),
      muteEmail: field('muteEmail', { type: 'boolean', default: false }),
      paymentOrder: field('paymentOrder', { type: 'string', maxLength: 64 }),
      failedReason: field('failedReason', { type: 'string', maxLength: 255 }),
      outstandingAmount: money('outstandingAmount'),
      partyAccountCurrency: field('partyAccountCurrency', {
        type: 'string',
        maxLength: 8,
      }),
      partyName: field('partyName', { type: 'string', maxLength: 255 }),
      phoneNumber: field('phoneNumber', { type: 'string', maxLength: 64 }),
    },
    lines: [
      {
        key: PAYMENT_REFERENCE_LINES,
        collection: PAYMENT_REFERENCE_COLLECTION,
        title: `${P}.lines.paymentReference`,
        fields: {
          paymentTerm: link('paymentTerm', 'paymentTerm'),
          description: field('description', { type: 'text' }),
          dueDate: field('dueDate', { type: 'date' }),
          amount: money('amount'),
          currency: field('currency', { type: 'string', maxLength: 8 }),
          paymentSchedule: field('paymentSchedule', {
            type: 'string',
            maxLength: 64,
          }),
        },
      },
      // `subscription_plans` (B14): the plans of the subscription the invoice belongs to (`get_subscription_plans`).
      {
        key: PAYMENT_SUBSCRIPTION_LINES,
        collection: 'paymentRequestSubscriptionPlans',
        title: `${P}.lines.subscriptionPlans`,
        fields: {
          plan: link('plan', 'subscriptionPlan', { required: true }),
          qty: field('qty', { type: 'integer', required: true, min: 1 }),
        },
      },
    ],
    onStep,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The invoice a request is made against

interface ScheduleItem {
  readonly id: string;
  readonly sort: number;
  readonly paymentTerm: string | null;
  readonly description: string | null;
  readonly dueDate: string | null;
  readonly paymentAmount: number;
  readonly outstanding: number;
}

interface ReferenceFacts {
  readonly id: string;
  readonly type: string;
  readonly number: string | null;
  readonly status: string;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly partyAccount: string | null;
  readonly currency: string | null;
  /** What the invoice is owed in. */
  readonly partyAccountCurrency: string | null;
  readonly outstandingAmount: number;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly contactEmail: string | null;
  readonly schedule: readonly ScheduleItem[];
}

async function readReference(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<ReferenceFacts | null> {
  const spec = INVOICE_TABLES[type];
  if (!spec) return null;
  const row = await tx.query
    .selectFrom(spec.table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return null;
  const schedule = await tx.query
    .selectFrom(spec.schedule)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const party = text(row[spec.party]);
  const partyRow = party
    ? await tx.query
        .selectFrom(spec.partyTable)
        .select(['name'])
        .where('id', '=', party)
        .executeTakeFirst<Row>()
    : undefined;
  return {
    id,
    type,
    number: text(row.number),
    status: String(row.status),
    party,
    partyName: text(partyRow?.name),
    partyAccount: text(row[spec.account]),
    currency: text(row.currency),
    partyAccountCurrency: text(row.partyAccountCurrency),
    outstandingAmount: numberOf(row.outstandingAmount),
    costCenter: text(row.costCenter),
    project: text(row.project),
    contactEmail: text(row.contactEmail),
    schedule: schedule.map((item, index) => ({
      id: String(item.id),
      sort:
        item.sort === null || item.sort === undefined
          ? index
          : Number(item.sort),
      paymentTerm: text(item.paymentTerm),
      description: text(item.description),
      dueDate: dateText(item.dueDate),
      paymentAmount: numberOf(item.paymentAmount),
      outstanding: numberOf(item.outstanding),
    })),
  };
}

/** `get_amount`: what the invoice still owes, or 0 when it owes nothing (a negative outstanding is a credit, not a request). */
export async function requestableAmount(
  tx: DatabaseConnection,
  reference: ReferenceFacts,
): Promise<number> {
  const company = await readCompany(tx);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  const amount = round(
    reference.outstandingAmount,
    precisionOf(company.defaultCurrency),
  );
  return amount > 0 ? amount : 0;
}

/**
 * `get_existing_payment_request_amount`: what the approved requests of the invoice still ask. `except` leaves one request out (the
 * one being looked at, so a re-save does not count itself).
 */
export async function existingRequestAmount(
  tx: DatabaseConnection,
  referenceName: string,
  except?: string | null,
): Promise<number> {
  let query = tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .select(['id', 'outstandingAmount'])
    .where('referenceName', '=', referenceName)
    .where('status', '=', 'approved');
  if (except) query = query.where('id', '!=', except);
  const rows = await query.execute<Row>();
  return rows.reduce((sum, row) => sum + numberOf(row.outstandingAmount), 0);
}

/** `get_existing_payment_entry`: a payment entry (not cancelled) that has a row against the invoice. */
export async function paymentEntryOfReference(
  tx: DatabaseConnection,
  referenceName: string,
): Promise<string | null> {
  const rows = await tx.query
    .selectFrom('paymentEntryReferences')
    .select(['documentId'])
    .where('referenceName', '=', referenceName)
    .execute<Row>();
  if (!rows.length) return null;
  const entries = await tx.query
    .selectFrom('paymentEntries')
    .select(['id'])
    .where(
      'id',
      'in',
      rows.map((row) => String(row.documentId)),
    )
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  return entries.length ? String(entries[0].id) : null;
}

/** `get_existing_payment_references`: the schedule rows the live requests (not cancelled or failed) of the invoice already ask for. */
export async function requestedSchedules(
  tx: DatabaseConnection,
  referenceName: string,
  except?: string | null,
): Promise<Map<string, string>> {
  const requests = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .select(['id', 'paymentRequestStatus'])
    .where('referenceName', '=', referenceName)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  const live = requests
    .filter(
      (row) =>
        String(row.id) !== except &&
        !['cancelled', 'failed'].includes(String(row.paymentRequestStatus)),
    )
    .map((row) => String(row.id));
  const out = new Map<string, string>();
  if (!live.length) return out;
  const rows = await tx.query
    .selectFrom(PAYMENT_REFERENCE_COLLECTION)
    .select(['documentId', 'paymentSchedule'])
    .where('documentId', 'in', live)
    .execute<Row>();
  for (const row of rows)
    if (text(row.paymentSchedule))
      out.set(String(row.paymentSchedule), String(row.documentId));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// validate

const storedReferences = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom(PAYMENT_REFERENCE_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

/**
 * `validate` of payment_request.py, in its order: the reference document, its party, the bank account, the payment references and
 * the amount. Returns what the server fills (the party's name, the currency, the status of a new request).
 */
export async function validatePaymentRequest(
  tx: DatabaseConnection,
  input: {
    readonly id: string | null;
    readonly header: Row;
    readonly rows: readonly Row[];
    readonly isNew: boolean;
  },
): Promise<{ values: Row; rows: Row[] }> {
  const { header } = input;
  const values: Row = {};
  const type = text(header.referenceDoctype);
  const name = text(header.referenceName);
  if (!type || !name)
    refuse(
      'ACCOUNTING_PAYREQ_REFERENCE',
      'To create a Payment Request reference document is required.',
      'referenceName',
    );
  if (!type || !INVOICE_TABLES[type])
    refuse(
      'ACCOUNTING_PAYREQ_REFERENCE_TYPE',
      `Payment Requests cannot be created against: ${type ?? ''}`,
      'referenceDoctype',
    );
  const reference = await readReference(tx, type as string, name as string);
  if (!reference || reference.status === 'cancelled')
    refuse(
      'ACCOUNTING_PAYREQ_REFERENCE',
      'The invoice does not exist or is cancelled.',
      'referenceName',
    );
  const bill = reference as ReferenceFacts;
  // validate_party
  const partyType = text(header.partyType);
  if (partyType && partyType !== PARTY_OF_REFERENCE[bill.type])
    refuse(
      'ACCOUNTING_PAYREQ_PARTY_TYPE',
      `Party Type ${partyType} is not valid for this invoice.`,
      'partyType',
    );
  const party = text(header.party);
  if (party && party !== bill.party)
    refuse(
      'ACCOUNTING_PAYREQ_PARTY',
      `${party} is not the party of this invoice.`,
      'party',
    );
  // validate_bank_account
  const bankAccountId = text(header.bankAccount);
  if (bankAccountId) {
    const account = await tx.query
      .selectFrom('bankAccounts')
      .selectAll()
      .where('id', '=', bankAccountId)
      .executeTakeFirst<Row>();
    if (!account || !flag(account.active))
      refuse(
        'ACCOUNTING_PAYREQ_BANK_ACCOUNT',
        'The bank account is missing or disabled.',
        'bankAccount',
      );
    const bank = account as Row;
    if (
      !flag(bank.isCompanyAccount) &&
      (!partyType ||
        !party ||
        text(bank.partyType) !== partyType ||
        text(bank.party) !== party)
    )
      refuse(
        'ACCOUNTING_PAYREQ_BANK_ACCOUNT_PARTY',
        'The bank account does not belong to the party of the request.',
        'bankAccount',
      );
  }
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  // validate_against_payment_reference
  const rows: Row[] = input.rows.map((row) => ({ ...row }));
  const grandTotal = round(numberOf(header.grandTotal), precision);
  if (rows.length) {
    const expected = round(
      rows.reduce((sum, row) => sum + numberOf(row.amount), 0),
      precision,
    );
    if (expected !== grandTotal)
      refuse(
        'ACCOUNTING_PAYREQ_REFERENCE_TOTAL',
        'Grand Total must match sum of Payment References.',
        'grandTotal',
      );
    const own = new Set(bill.schedule.map((item) => item.id));
    const seen = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const id = text(row.paymentSchedule);
      if (!id) continue;
      if (seen.has(id))
        refuse(
          'ACCOUNTING_PAYREQ_SCHEDULE_DUPLICATE',
          'Duplicate Payment Schedule selected.',
          `lines.paymentReference.${index}.paymentSchedule`,
        );
      seen.add(id);
      if (!own.has(id))
        refuse(
          'ACCOUNTING_PAYREQ_SCHEDULE_OF_OTHER',
          'The payment schedule row does not belong to the invoice.',
          `lines.paymentReference.${index}.paymentSchedule`,
        );
      if (!text(row.currency)) row.currency = bill.currency;
    }
  }
  // validate_payment_request_amount
  if (grandTotal === 0)
    refuse(
      'ACCOUNTING_PAYREQ_AMOUNT_ZERO',
      'Grand Total cannot be zero.',
      'grandTotal',
    );
  const reachable = await requestableAmount(tx, bill);
  if (!reachable)
    refuse(
      'ACCOUNTING_PAYREQ_ENTRY_CREATED',
      'Payment Entry is already created.',
      'referenceName',
    );
  const existing = await existingRequestAmount(tx, name as string, input.id);
  if (round(existing + grandTotal, precision) > reachable)
    refuse(
      'ACCOUNTING_PAYREQ_AMOUNT_TOO_HIGH',
      'Total Payment Request amount cannot be greater than the invoice amount.',
      'grandTotal',
      { existing, requested: grandTotal, outstanding: reachable },
    );
  values.currency = bill.currency ?? company.defaultCurrency;
  values.partyAccountCurrency =
    bill.partyAccountCurrency ?? company.defaultCurrency;
  values.partyName = bill.partyName;
  if (!partyType) values.partyType = PARTY_OF_REFERENCE[bill.type];
  if (!party) values.party = bill.party;
  return { values, rows };
}

// ---------------------------------------------------------------------------------------------------------------------
// The rules

export function paymentRequestRules(): DocumentRules {
  const system = (values: Row): void => {
    // `status` of ERPNext: only the server moves it (submit, cancel, a payment entry).
    delete values.paymentRequestStatus;
    delete values.outstandingAmount;
  };
  return {
    beforeCreate: (_context, values) => {
      system(values);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      system(values);
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const sent = change.lines?.[PAYMENT_REFERENCE_LINES];
      const rows =
        sent ??
        (change.id ? await storedReferences(context.tx, change.id) : []);
      if (!change.before && !change.values.transactionDate)
        change.values.transactionDate = todayOf();
      const header: Row = { ...(change.before ?? {}), ...change.values };
      if (!change.before && !header.paymentRequestType)
        change.values.paymentRequestType = 'inward';
      const checked = await validatePaymentRequest(context.tx, {
        id: change.id ?? null,
        header,
        rows,
        isNew: !change.before,
      });
      for (const [name, value] of Object.entries(checked.values))
        if (context.type.fields[name] && change.values[name] === undefined)
          change.values[name] = value;
      change.values.currency = checked.values.currency;
      change.values.partyAccountCurrency = checked.values.partyAccountCurrency;
      change.values.partyName = checked.values.partyName;
      change.values.paymentRequestStatus = 'draft';
      change.values.outstandingAmount = null;
      change.replaceLines(PAYMENT_REFERENCE_LINES, checked.rows);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Steps

/**
 * `before_submit`, `on_cancel` (payment_request.py): approving sets the outstanding amount to what was requested and the status to
 * Initiated (we pay) or Requested (we are paid); cancelling is refused when a payment entry is already made for a paid request, and
 * then sets Cancelled.
 */
export async function paymentRequestOnStep(
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
  },
): Promise<void> {
  const row = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!row) return;
  if (step.transition === 'cancel') {
    // check_if_payment_entry_exists
    if (String(row.paymentRequestStatus) === 'paid') {
      const entry = await paymentEntryOfReference(
        tx,
        String(row.referenceName),
      );
      if (entry)
        refuse(
          'ACCOUNTING_PAYREQ_ENTRY_EXISTS',
          'Payment Entry already exists.',
        );
    }
    await tx.query
      .updateTable(PAYMENT_REQUEST_COLLECTION)
      .set({ paymentRequestStatus: 'cancelled' })
      .where('id', '=', step.id)
      .execute();
    return;
  }
  if (
    step.to !== 'approved' ||
    (step.transition !== 'submit' && step.transition !== 'approve')
  )
    return;
  // The request is checked again at the moment it is approved: the invoice may have been paid since it was saved.
  const references = await storedReferences(tx, step.id);
  await validatePaymentRequest(tx, {
    id: step.id,
    header: row,
    rows: references,
    isNew: false,
  });
  await tx.query
    .updateTable(PAYMENT_REQUEST_COLLECTION)
    .set({
      outstandingAmount: numberOf(row.grandTotal),
      paymentRequestStatus:
        String(row.paymentRequestType) === 'outward'
          ? 'initiated'
          : 'requested',
    })
    .where('id', '=', step.id)
    .execute();
}

// ---------------------------------------------------------------------------------------------------------------------
// The payment entry's side

/** `get_payment_request_status`. */
export function paymentRequestStatusOf(
  type: string,
  outstanding: number,
  requested: number,
): string {
  if (requested > 0 && outstanding >= requested)
    return type === 'outward' ? 'initiated' : 'requested';
  return outstanding <= 0 ? 'paid' : 'partiallyPaid';
}

/**
 * `validate_allocated_amount_as_per_payment_request` (payment_entry.py:469): a row that names a request may not allocate more than
 * the request still has to be paid. A request no row of which exists is refused here (ERPNext would fail with a key error).
 */
export async function checkAllocationsAgainstRequests(
  tx: DatabaseConnection,
  references: readonly Row[],
): Promise<void> {
  const names = [
    ...new Set(
      references
        .map((row) => text(row.paymentRequest))
        .filter(Boolean) as string[],
    ),
  ];
  if (!names.length) return;
  const requests = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .select(['id', 'outstandingAmount', 'status'])
    .where('id', 'in', names)
    .execute<Row>();
  const outstanding = new Map(
    requests.map((row) => [String(row.id), numberOf(row.outstandingAmount)]),
  );
  for (const [index, row] of references.entries()) {
    const id = text(row.paymentRequest);
    if (!id) continue;
    const path = `lines.references.${index}.paymentRequest`;
    if (!outstanding.has(id))
      refuse(
        'ACCOUNTING_PAYREQ_UNKNOWN',
        `The payment request ${id} does not exist.`,
        path,
      );
    if (numberOf(row.allocatedAmount) > (outstanding.get(id) as number))
      refuse(
        'ACCOUNTING_PAYREQ_ALLOCATION_TOO_HIGH',
        `Row ${index + 1}: Allocated Amount cannot be greater than Outstanding Amount of Payment Request ${id}.`,
        `lines.references.${index}.allocatedAmount`,
        { paymentRequest: id, outstanding: outstanding.get(id) },
      );
  }
}

/**
 * `update_payment_requests_as_per_pe_references` (payment_request.py:1405): when a payment entry is approved each request its rows
 * name loses what the row allocates, when it is cancelled it gets it back; the status follows. An approval that would take a request
 * below nothing is refused.
 */
export async function updatePaymentRequestsOfPayment(
  tx: DatabaseConnection,
  paymentId: string,
  cancel: boolean,
): Promise<void> {
  const references = await tx.query
    .selectFrom('paymentEntryReferences')
    .select(['paymentRequest', 'allocatedAmount'])
    .where('documentId', '=', paymentId)
    .execute<Row>();
  const named = references.filter((row) => text(row.paymentRequest));
  if (!named.length) return;
  const ids = [...new Set(named.map((row) => String(row.paymentRequest)))];
  const requests = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .select(['id', 'outstandingAmount', 'grandTotal', 'paymentRequestType'])
    .where('id', 'in', ids)
    .execute<Row>();
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  const state = new Map(
    requests.map((row) => [
      String(row.id),
      {
        outstanding: numberOf(row.outstandingAmount),
        requested: numberOf(row.grandTotal),
        type: String(row.paymentRequestType),
      },
    ]),
  );
  for (const row of named) {
    const id = String(row.paymentRequest);
    const current = state.get(id);
    if (!current) continue;
    const allocated = numberOf(row.allocatedAmount);
    current.outstanding = round(
      cancel
        ? current.outstanding + allocated
        : current.outstanding - allocated,
      precision,
    );
    if (!cancel && current.outstanding < 0)
      refuse(
        'ACCOUNTING_PAYREQ_OUTSTANDING_NEGATIVE',
        `The allocated amount is greater than the outstanding amount of Payment Request ${id}.`,
        undefined,
        { paymentRequest: id },
      );
  }
  for (const [id, current] of state)
    await tx.query
      .updateTable(PAYMENT_REQUEST_COLLECTION)
      .set({
        outstandingAmount: current.outstanding,
        paymentRequestStatus: paymentRequestStatusOf(
          current.type,
          current.outstanding,
          current.requested,
        ),
      })
      .where('id', '=', id)
      .execute();
}

// ---------------------------------------------------------------------------------------------------------------------
// From an invoice, and into a payment entry

export interface MakePaymentRequestInput {
  readonly referenceDoctype: string;
  readonly referenceName: string;
  /** Payment schedule rows of the invoice to ask for (`schedules` of `make_payment_request`); empty asks for what is owed. */
  readonly schedules?: readonly string[];
  readonly modeOfPayment?: string | null;
  readonly recipient?: string | null;
  readonly muteEmail?: boolean;
  readonly phoneNumber?: string | null;
  /**
   * The default subject and message, already in the viewer's language (the route renders `accounting.notices.paymentRequest.
   * defaultSubject` / `defaultMessage` through the notification templates). Without it the words are the plain English ones.
   */
  readonly words?: (facts: {
    readonly invoiceNumber: string;
    readonly partyName: string;
    readonly amount: number;
    readonly currency: string;
  }) => { readonly subject: string; readonly message: string };
}

/**
 * `make_payment_request` (payment_request.py:847): the values and rows of a new request for an invoice, to be saved through
 * `/api/documents/paymentRequest`. With `schedules` the amount is the sum of those rows (refused when a payment entry already
 * exists or a live request already asks for one of them); without, it is what the invoice owes less what live requests already ask.
 * A draft request of the invoice is returned in `draft` instead of a second one (ERPNext updates it).
 */
export async function makePaymentRequest(
  tx: DatabaseConnection,
  input: MakePaymentRequestInput,
  today: string = todayOf(),
): Promise<{
  values: Row;
  lines: {
    [PAYMENT_REFERENCE_LINES]: Row[];
    [PAYMENT_SUBSCRIPTION_LINES]: Row[];
  };
  draft: string | null;
}> {
  const reference = await readReference(
    tx,
    input.referenceDoctype,
    input.referenceName,
  );
  if (!INVOICE_TABLES[input.referenceDoctype])
    refuse(
      'ACCOUNTING_PAYREQ_REFERENCE_TYPE',
      `Payment Requests cannot be created against: ${input.referenceDoctype}`,
      'referenceDoctype',
    );
  if (!reference || reference.status === 'cancelled')
    refuse(
      'ACCOUNTING_PAYREQ_REFERENCE',
      'The invoice does not exist or is cancelled.',
      'referenceName',
    );
  const bill = reference as ReferenceFacts;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  const wanted = [...new Set(input.schedules ?? [])];
  const selected: ScheduleItem[] = [];
  for (const id of wanted) {
    const item = bill.schedule.find((candidate) => candidate.id === id);
    if (!item)
      refuse(
        'ACCOUNTING_PAYREQ_SCHEDULE_OF_OTHER',
        `Payment Schedule ${id} does not belong to this invoice.`,
        'schedules',
      );
    selected.push(item as ScheduleItem);
  }
  if (selected.length) {
    if (await paymentEntryOfReference(tx, bill.id))
      refuse(
        'ACCOUNTING_PAYREQ_SCHEDULE_AFTER_ENTRY',
        'Payment Schedule based Payment Requests cannot be created because a Payment Entry already exists for this document.',
        'schedules',
      );
    const taken = await requestedSchedules(tx, bill.id);
    const clash = selected.filter((item) => taken.has(item.id));
    if (clash.length)
      refuse(
        'ACCOUNTING_PAYREQ_SCHEDULE_REQUESTED',
        `The following payment schedule(s) already exist: ${clash
          .map(
            (item) =>
              `Payment Term: ${item.paymentTerm ?? ''}, Due Date: ${item.dueDate ?? ''}, Amount: ${item.paymentAmount} (already requested in ${taken.get(item.id)})`,
          )
          .join('; ')}`,
        'schedules',
        { schedules: clash.map((item) => item.id) },
      );
  }
  const hasEntry = Boolean(await paymentEntryOfReference(tx, bill.id));
  let grandTotal: number;
  if (selected.length && !hasEntry)
    grandTotal = round(
      selected.reduce((sum, item) => sum + item.paymentAmount, 0),
      precision,
    );
  else grandTotal = await requestableAmount(tx, bill);
  if (!grandTotal)
    refuse(
      'ACCOUNTING_PAYREQ_ENTRY_CREATED',
      'Payment Entry is already created.',
      'referenceName',
    );
  const existing = await existingRequestAmount(tx, bill.id);
  if (existing && !selected.length) {
    grandTotal = round(grandTotal - existing, precision);
    if (!grandTotal)
      refuse(
        'ACCOUNTING_PAYREQ_ALREADY_REQUESTED',
        'Payment Request is already created.',
        'referenceName',
      );
  }
  const drafts = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .select(['id'])
    .where('referenceName', '=', bill.id)
    .where('status', '=', 'draft')
    .execute<Row>();
  const rows: Row[] = selected.map((item) => ({
    paymentTerm: item.paymentTerm,
    paymentSchedule: item.id,
    description: item.description,
    dueDate: item.dueDate,
    amount: item.paymentAmount,
    currency: bill.currency,
  }));
  const partyType = PARTY_OF_REFERENCE[bill.type];
  // `get_subscription_plans`: the plans of the subscription the invoice was made by; `is_a_subscription` follows.
  const invoiceRow = await tx.query
    .selectFrom(INVOICE_TABLES[bill.type].table)
    .select(['subscription'])
    .where('id', '=', bill.id)
    .executeTakeFirst<Row>();
  const plans = invoiceRow?.subscription
    ? (
        await tx.query
          .selectFrom('subscriptionPlanDetails')
          .select(['plan', 'qty'])
          .where('documentId', '=', text(invoiceRow.subscription) ?? '')
          .orderBy('sort')
          .execute<Row>()
      ).map((row) => ({ plan: row.plan, qty: Number(row.qty) }))
    : [];
  const values: Row = {
    paymentRequestType: bill.type === 'purchaseInvoice' ? 'outward' : 'inward',
    transactionDate: today,
    modeOfPayment: input.modeOfPayment ?? null,
    partyType,
    party: bill.party,
    partyName: bill.partyName,
    referenceDoctype: bill.type,
    referenceName: bill.id,
    grandTotal,
    currency: bill.currency ?? company.defaultCurrency,
    partyAccountCurrency: bill.partyAccountCurrency ?? company.defaultCurrency,
    emailTo: input.recipient ?? bill.contactEmail ?? null,
    ...defaultWords(bill, grandTotal, input.words),
    costCenter: bill.costCenter,
    project: bill.project,
    muteEmail: Boolean(input.muteEmail),
    phoneNumber: input.phoneNumber ?? null,
    isSubscription: plans.length > 0,
  };
  return {
    values,
    lines: {
      [PAYMENT_REFERENCE_LINES]: rows,
      [PAYMENT_SUBSCRIPTION_LINES]: plans,
    },
    draft: drafts.length ? String(drafts[0].id) : null,
  };
}

function defaultWords(
  bill: ReferenceFacts,
  amount: number,
  words: MakePaymentRequestInput['words'],
): { subject: string; message: string } {
  if (words)
    return words({
      invoiceNumber: String(bill.number ?? bill.id),
      partyName: String(bill.partyName ?? ''),
      amount,
      currency: String(bill.currency ?? ''),
    });
  return {
    subject: `Payment Request for ${bill.number ?? bill.id}`,
    message: dummyMessage(bill, amount),
  };
}

/** `get_dummy_message`: the plain text of the letter (ERPNext's is an HTML template; erp2 sends plain text). */
function dummyMessage(bill: ReferenceFacts, amount: number): string {
  return `Payment request for ${bill.number ?? bill.id}: ${amount}${bill.currency ? ` ${bill.currency}` : ''}.`;
}

/**
 * `make_payment_entry` / `create_payment_entry(submit=False)` (payment_request.py:615): the values and rows of a payment entry for
 * an approved request, to be saved through `/api/documents/paymentEntry`. The reference's row names the request and its allocation
 * is capped by what the request still has to be paid (`_allocate_payment_request_to_pe_references`).
 */
export async function paymentEntryOfRequest(
  tx: DatabaseConnection,
  id: string,
  today: string = todayOf(),
): Promise<{ values: Row; lines: { references: Row[]; deductions: Row[] } }> {
  const request = await tx.query
    .selectFrom(PAYMENT_REQUEST_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!request || request.status !== 'approved')
    refuse(
      'ACCOUNTING_PAYREQ_NOT_APPROVED',
      'Approve the payment request first.',
    );
  const row = request as Row;
  const reference = await readReference(
    tx,
    String(row.referenceDoctype),
    String(row.referenceName),
  );
  if (!reference)
    return refuse('ACCOUNTING_PAYREQ_REFERENCE', 'The invoice does not exist.');
  const outstanding = numberOf(row.outstandingAmount);
  if (outstanding <= 0)
    refuse(
      'ACCOUNTING_PAYREQ_NOTHING_TO_PAY',
      'The payment request has nothing left to pay.',
    );
  const receive = String(row.paymentRequestType) === 'inward';
  const company = await readCompany(tx);
  const bank = await bankAccountFor(tx, text(row.modeOfPayment), company);
  const partyAccount = reference.partyAccount;
  const amount = Math.min(
    outstanding,
    Math.max(reference.outstandingAmount, 0),
  );
  const references: Row[] = [];
  let left = amount;
  const open = reference.schedule.filter((item) => item.outstanding > 0);
  if (open.length > 1)
    for (const item of open) {
      if (left <= 0) break;
      const allocated = Math.min(left, item.outstanding);
      left -= allocated;
      references.push(
        referenceRow(reference, id, outstanding, {
          paymentTerm: item.paymentTerm,
          dueDate: item.dueDate,
          total: item.paymentAmount,
          open: item.outstanding,
          allocated,
        }),
      );
    }
  else
    references.push(
      referenceRow(reference, id, outstanding, {
        paymentTerm: open[0]?.paymentTerm ?? null,
        dueDate: open[0]?.dueDate ?? null,
        total: reference.outstandingAmount,
        open: reference.outstandingAmount,
        allocated: amount,
      }),
    );
  // A debt in a foreign currency paid with the company's money: the money side is the debt at the rate of the day.
  const owedIn = reference.partyAccountCurrency ?? company.defaultCurrency;
  const bankLedger = bank ? await readAccount(tx, bank) : undefined;
  const bankIn = bankLedger?.accountCurrency ?? company.defaultCurrency;
  let money = amount;
  if (owedIn !== bankIn) {
    const rate = await getExchangeRate(
      tx,
      owedIn,
      company.defaultCurrency,
      today,
    );
    if (rate > 0)
      money = roundTo(amount * rate, precisionOf(company.defaultCurrency));
  }
  const values: Row = {
    partyCurrency: owedIn,
    paymentType: receive ? 'receive' : 'pay',
    postingDate: today,
    partyType: row.partyType ?? PARTY_OF_REFERENCE[reference.type],
    party: reference.party,
    modeOfPayment: text(row.modeOfPayment),
    paidFrom: receive ? partyAccount : bank,
    paidTo: receive ? bank : partyAccount,
    paidAmount: receive ? amount : money,
    receivedAmount: receive ? money : amount,
    chequeNo: text(row.number) ?? id,
    chequeDate: today,
    remarks: `Thanh toán theo ${referenceDocumentName(reference.type)}${reference.number ?? reference.id} qua yêu cầu thanh toán ${text(row.number) ?? id}`,
    costCenter: text(row.costCenter),
    project: text(row.project),
  };
  return { values, lines: { references, deductions: [] } };
}

function referenceRow(
  bill: ReferenceFacts,
  requestId: string,
  requestOutstanding: number,
  part: {
    paymentTerm: string | null;
    dueDate: string | null;
    total: number;
    open: number;
    allocated: number;
  },
): Row {
  return {
    referenceDoctype: bill.type,
    referenceName: bill.id,
    paymentTerm: part.paymentTerm,
    dueDate: part.dueDate,
    totalAmount: part.total,
    outstandingAmount: part.open,
    allocatedAmount: part.allocated,
    billNo: bill.number,
    paymentRequest: requestId,
    paymentRequestOutstanding: requestOutstanding,
  };
}

/** The bank or cash side: the mode of payment's account, else the company's default bank account, else its cash account. */
async function bankAccountFor(
  tx: DatabaseConnection,
  mode: string | null,
  company: Awaited<ReturnType<typeof readCompany>>,
): Promise<string | null> {
  if (mode) {
    const account = await tx.query
      .selectFrom('modeOfPaymentAccounts')
      .select(['defaultAccount'])
      .where('documentId', '=', mode)
      .executeTakeFirst<Row>();
    if (text(account?.defaultAccount)) return text(account?.defaultAccount);
  }
  return company.defaultBankAccount ?? company.defaultCashAccount ?? null;
}

/** A payment schedule row the invoice's "Payment request" may still ask for (the columns of the dialog `make_payment_request_with_schedule` draws). */
export interface AvailableSchedule {
  readonly id: string;
  readonly paymentTerm: string | null;
  readonly dueDate: string | null;
  readonly paymentAmount: number;
  readonly currency: string | null;
}

/**
 * `get_available_payment_schedules` (payment_request.py:1668): the invoice's payment schedule rows no live request asks for. None when the
 * invoice has no schedule, or when a payment entry already exists for it (then a request asks for what is owed, never for a row). Reading
 * it is not an action on the invoice: the route that offers it asks for create on the payment request, as `fromInvoice` does.
 */
export async function availablePaymentSchedules(
  tx: DatabaseConnection,
  referenceDoctype: string,
  referenceName: string,
): Promise<AvailableSchedule[]> {
  const bill = await readReference(tx, referenceDoctype, referenceName);
  if (!bill || bill.status === 'cancelled' || !bill.schedule.length) return [];
  if (await paymentEntryOfReference(tx, bill.id)) return [];
  const taken = await requestedSchedules(tx, bill.id);
  const open = bill.schedule.filter((item) => !taken.has(item.id));
  // The row keeps the id of the term; the dialog shows its name.
  const termIds = [
    ...new Set(
      open
        .map((item) => item.paymentTerm)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const names = new Map<string, string>();
  if (termIds.length) {
    const found = await tx.query
      .selectFrom('paymentTerms')
      .select(['id', 'name'])
      .where('id', 'in', termIds)
      .execute<{ id: string; name: string }>();
    for (const row of found) names.set(String(row.id), String(row.name));
  }
  return open.map((item) => ({
    id: item.id,
    paymentTerm: item.paymentTerm
      ? (names.get(item.paymentTerm) ?? item.paymentTerm)
      : null,
    dueDate: item.dueDate,
    paymentAmount: item.paymentAmount,
    currency: bill.currency,
  }));
}
