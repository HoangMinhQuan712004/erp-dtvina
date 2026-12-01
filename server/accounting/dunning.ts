import type { DatabaseConnection } from '@nocobase/db';

import { catalog } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { interpolate } from '../notification-settings/content.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { todayOf } from './invoice-build.js';
import { numberOf, precisionOf, roundWith } from './posting-math.js';
import { readCompany } from './company.js';
import { getExchangeRate, missingRate } from './fx.js';
import { dateText, flag, readAccount, text } from './records.js';
import { readSettings } from './settings.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The dunning (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 1; ERPNext accounts/doctype/dunning, dunning_type,
 * dunning_letter_text, overdue_payment, and `sales_invoice/mapper.py:create_dunning`; tables in
 * `database/main/migrations/202611291600_accounting_dunning.ts`).
 *
 * - `dunningType` (a catalog) with its `dunningLetterText` lines; `dunning` (a document approved and cancelled) with its
 *   `overduePayments` lines, each the schedule row of a sales invoice that has fallen due.
 * - A dunning posts NOTHING (`dunning.py` has no GL code; its docstring says so): the interest and the fee reach the books when the
 *   customer pays, through a deduction of the payment entry with a negative amount, `dunning` naming the notice and `account` its
 *   income account (`get_payment_entry` of the payment entry, `validate_dunning_deductions`). {@link validateDunningDeductions} is the
 *   second, {@link updateDunningsLinkedToPayment} and {@link refreshDunningsOfInvoices} keep the status.
 * - The letter text is ERPNext's Jinja turned into `{{name}}` variables of the notification templates (decision 1 of the
 *   coordinator, 2026-11-28): the variables are the header fields of the dunning and `overduePayments` as a plain list.
 */

export const DUNNING_TYPE_TYPE = 'dunningType';
export const DUNNING_TYPE_COLLECTION = 'dunningTypes';
export const DUNNING_TYPE = 'dunning';
export const DUNNING_COLLECTION = 'dunnings';
export const DUNNING_LINES = 'overduePayments';
export const DUNNING_LINES_COLLECTION = 'overduePayments';
export const LETTER_LINES = 'dunningLetterText';
export const DUNNING_STATUSES = [
  'draft',
  'unresolved',
  'resolved',
  'cancelled',
] as const;

type Row = Record<string, unknown>;

/** A cell that holds text or a number, as text; anything else is empty. */
const idOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, fieldName, metadata);
};

// ---------------------------------------------------------------------------------------------------------------------
// The declarations

const T = 'accounting.dunningType';
const D = 'accounting.dunning';
const typeField = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${T}.fields.${name}` });
const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${D}.fields.${name}` });
const money = (name: string, extra: Partial<DocumentFieldDefinition> = {}) =>
  field(name, { type: 'decimal', digits: [21, 9], ...extra });

/** dunning_type.json, dunning_letter_text.json. `company` is not a column (one company); `name` is `dunning_type`. */
const dunningTypeDeclared = catalog(
  DUNNING_TYPE_TYPE,
  DUNNING_TYPE_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'LNN',
  {
    dunningFee: typeField('dunningFee', { type: 'decimal', digits: [21, 9] }),
    rateOfInterest: typeField('rateOfInterest', {
      type: 'decimal',
      digits: [21, 9],
    }),
    isDefault: typeField('isDefault', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    incomeAccount: typeField('incomeAccount', {
      type: 'catalog',
      catalog: 'account',
      filterable: true,
      pickWhere: { isGroup: false, rootType: 'income' },
    }),
    costCenter: typeField('costCenter', {
      type: 'catalog',
      catalog: 'costCenter',
      filterable: true,
      pickWhere: { isGroup: false },
    }),
  },
  [
    {
      key: LETTER_LINES,
      collection: 'dunningLetterTexts',
      title: `${T}.lines.dunningLetterText`,
      fields: {
        // dunning_letter_text.json `language`: a Link to Language (the list shows its name, `titleField`).
        language: typeField('language', {
          type: 'catalog',
          catalog: 'language',
          filterable: true,
          // Language is registered by the catalogs, after the accounting.
          late: true,
        }),
        isDefaultLanguage: typeField('isDefaultLanguage', {
          type: 'boolean',
          default: false,
        }),
        bodyText: typeField('bodyText', { type: 'text' }),
        closingText: typeField('closingText', { type: 'text' }),
      },
    },
  ],
);

export const DUNNING_TYPE_DECLARED: DocumentType =
  defineDocumentType(dunningTypeDeclared);

const catalogLink = (name: string, catalogKey: string, extra = {}) =>
  field(name, { type: 'catalog', catalog: catalogKey, filterable: true, ...extra });

/** dunning.json and overdue_payment.json: the stage-2 fields; `amended_from` and `spacer` are not made. */
export function createDunningType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: DUNNING_TYPE,
    collection: DUNNING_COLLECTION,
    kind: 'document',
    title: `${D}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // DUNN-.MM.-.YY.-: counted again each month.
    numbering: {
      pattern: 'NN-{MM}-{YY}-{####}',
      reset: 'month',
      dateField: 'postingDate',
    },
    fields: {
      customerName: field('customerName', { type: 'string', maxLength: 255 }),
      postingDate: field('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      dunningType: catalogLink('dunningType', DUNNING_TYPE_TYPE),
      dunningFee: money('dunningFee'),
      // dunning.json `language`: a Link to Language, as the letter text's.
      language: catalogLink('language', 'language', { late: true }),
      letterHead: field('letterHead', { type: 'string', maxLength: 140 }),
      bodyText: field('bodyText', { type: 'text' }),
      closingText: field('closingText', { type: 'text' }),
      postingTime: field('postingTime', { type: 'string', maxLength: 16 }),
      rateOfInterest: money('rateOfInterest'),
      addressDisplay: field('addressDisplay', { type: 'text' }),
      contactDisplay: field('contactDisplay', { type: 'text' }),
      contactMobile: field('contactMobile', { type: 'string', maxLength: 140 }),
      companyAddressDisplay: field('companyAddressDisplay', { type: 'text' }),
      contactEmail: field('contactEmail', { type: 'string', maxLength: 255 }),
      customer: catalogLink('customer', 'customer', {
        required: true,
        late: true,
      }),
      grandTotal: money('grandTotal'),
      dunningStatus: field('dunningStatus', {
        type: 'choice',
        options: DUNNING_STATUSES.map((value) => ({
          value,
          title: `${D}.options.dunningStatus.${value}`,
        })),
        filterable: true,
      }),
      supersededBy: field('supersededBy', { type: 'string', maxLength: 64 }),
      incomeAccount: catalogLink('incomeAccount', 'account', {
        pickWhere: { isGroup: false, rootType: 'income' },
      }),
      totalInterest: money('totalInterest'),
      totalOutstanding: money('totalOutstanding'),
      customerAddress: field('customerAddress', { type: 'string', maxLength: 140 }),
      contactPerson: field('contactPerson', { type: 'string', maxLength: 140 }),
      dunningAmount: money('dunningAmount'),
      costCenter: catalogLink('costCenter', 'costCenter', {
        pickWhere: { isGroup: false },
      }),
      companyAddress: field('companyAddress', { type: 'string', maxLength: 140 }),
      currency: field('currency', { type: 'string', maxLength: 8 }),
      conversionRate: money('conversionRate'),
      baseDunningAmount: money('baseDunningAmount'),
    },
    lines: [
      {
        key: DUNNING_LINES,
        collection: DUNNING_LINES_COLLECTION,
        title: `${D}.lines.overduePayments`,
        fields: {
          paymentTerm: catalogLink('paymentTerm', 'paymentTerm'),
          description: field('description', { type: 'text' }),
          dueDate: field('dueDate', { type: 'date' }),
          modeOfPayment: catalogLink('modeOfPayment', 'modeOfPayment'),
          invoicePortion: money('invoicePortion'),
          paymentAmount: money('paymentAmount'),
          outstanding: money('outstanding'),
          paidAmount: money('paidAmount'),
          discountedAmount: money('discountedAmount'),
          salesInvoice: field('salesInvoice', {
            type: 'string',
            maxLength: 64,
            required: true,
          }),
          paymentSchedule: field('paymentSchedule', {
            type: 'string',
            maxLength: 64,
          }),
          overdueDays: field('overdueDays', { type: 'integer' }),
          dunningLevel: field('dunningLevel', { type: 'integer' }),
          interest: money('interest'),
        },
      },
    ],
    onStep,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The figures of a payment schedule

export interface ScheduleRow {
  readonly id: string;
  readonly sort: number;
  readonly dueDate: string | null;
  readonly outstanding: number;
}

/**
 * `get_payment_schedule_outstanding` (dunning.py): payments that name no term are applied to the oldest rows first. What the rows
 * hold, less what the invoice still owes, was paid without naming a term; it is taken off the rows by due date then by position.
 */
export function scheduleOutstanding(
  rows: readonly ScheduleRow[],
  invoiceOutstanding: number,
): Map<string, number> {
  const left = new Map(rows.map((row) => [row.id, row.outstanding]));
  let unallocated = Math.max(
    [...left.values()].reduce((sum, value) => sum + value, 0) - invoiceOutstanding,
    0,
  );
  const ordered = [...rows].sort(
    (a, b) =>
      (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || a.sort - b.sort,
  );
  for (const row of ordered) {
    const paid = Math.min(left.get(row.id) ?? 0, unallocated);
    unallocated -= paid;
    left.set(row.id, (left.get(row.id) ?? 0) - paid);
  }
  return left;
}

interface InvoiceFacts {
  readonly id: string;
  readonly number: string | null;
  readonly customer: string | null;
  readonly currency: string | null;
  readonly status: string;
  readonly isReturn: boolean;
  readonly outstandingAmount: number;
  readonly schedule: readonly (ScheduleRow & {
    readonly paymentTerm: string | null;
    readonly description: string | null;
    readonly modeOfPayment: string | null;
    readonly paymentAmount: number;
    readonly invoicePortion: number;
  })[];
}

async function readInvoices(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, InvoiceFacts>> {
  const out = new Map<string, InvoiceFacts>();
  if (!ids.length) return out;
  const invoices = await tx.query
    .selectFrom('salesInvoices')
    .select([
      'id',
      'number',
      'customer',
      'currency',
      'status',
      'isReturn',
      'outstandingAmount',
    ])
    .where('id', 'in', [...ids])
    .execute<Row>();
  const schedule = await tx.query
    .selectFrom('salesInvoicePaymentSchedule')
    .selectAll()
    .where('documentId', 'in', [...ids])
    .orderBy('sort')
    .execute<Row>();
  for (const row of invoices) {
    const id = String(row.id);
    out.set(id, {
      id,
      number: text(row.number),
      customer: text(row.customer),
      currency: text(row.currency),
      status: String(row.status),
      isReturn: flag(row.isReturn),
      outstandingAmount: numberOf(row.outstandingAmount),
      schedule: schedule
        .filter((item) => String(item.documentId) === id)
        .map((item, index) => ({
          id: String(item.id),
          sort: item.sort === null ? index : Number(item.sort),
          dueDate: dateText(item.dueDate),
          outstanding: numberOf(item.outstanding),
          paymentTerm: text(item.paymentTerm),
          description: text(item.description),
          modeOfPayment: text(item.modeOfPayment),
          paymentAmount: numberOf(item.paymentAmount),
          invoicePortion: numberOf(item.invoicePortion),
        })),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// validate

interface Computed {
  readonly values: Row;
  readonly rows: Row[];
}

const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );

/** The notices already approved for each schedule row, other than `except`: `set_dunning_level` counts them. */
async function pastDunnings(
  tx: DatabaseConnection,
  scheduleIds: readonly string[],
  except: string | null,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!scheduleIds.length) return counts;
  const rows = await tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .select(['documentId', 'paymentSchedule'])
    .where('paymentSchedule', 'in', [...scheduleIds])
    .execute<Row>();
  const parents = [...new Set(rows.map((row) => String(row.documentId)))].filter(
    (id) => id !== except,
  );
  if (!parents.length) return counts;
  const approved = new Set(
    (
      await tx.query
        .selectFrom(DUNNING_COLLECTION)
        .select(['id'])
        .where('id', 'in', parents)
        .where('status', '=', 'approved')
        .execute<Row>()
    ).map((row) => String(row.id)),
  );
  for (const row of rows) {
    const parent = String(row.documentId);
    if (!approved.has(parent)) continue;
    const key = String(row.paymentSchedule);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * `validate` of the dunning (dunning.py:75): `validate_currency`, `set_dunning_fee`, `validate_overdue_payment_references`,
 * `validate_overdue_payments` (the interest), `validate_totals`, `set_party_details`, `set_dunning_level`. Written on the
 * fields a row takes from its schedule row (term, mode of payment, amount, portion, due date, description): ERPNext rejects a row that
 * differs from the schedule, erp2 puts the schedule's values in (the cells are read-only), as the other rules of the module do.
 */
export async function computeDunning(
  tx: DatabaseConnection,
  input: {
    readonly id: string | null;
    readonly header: Row;
    readonly rows: readonly Row[];
    readonly defaultOutstanding: boolean;
  },
): Promise<Computed> {
  const header = input.header;
  const company = await readCompany(tx);
  const settings = await readSettings(tx);
  const precision = precisionOf(text(header.currency) ?? company.defaultCurrency);
  const round = roundWith(settings.roundingMethod);
  const customer = text(header.customer);
  const postingDate = dateText(header.postingDate) ?? todayOf();
  // `validate_currency` (dunning.py:87): the company's currency by default, rate 1 for it; another currency takes the rate typed, else the
  // selling rate of the posting date, and a rate that is not above zero is refused.
  const currency = text(header.currency) ?? company.defaultCurrency;
  let conversionRate = 1;
  if (currency !== company.defaultCurrency) {
    conversionRate =
      numberOf(header.conversionRate) > 0
        ? numberOf(header.conversionRate)
        : await getExchangeRate(tx, currency, company.defaultCurrency, postingDate, 'forSelling');
    if (!(conversionRate > 0))
      throw missingRate(currency, company.defaultCurrency, 'conversionRate', 'Conversion Rate');
  }
  const values: Row = { currency, conversionRate };
  const invoices = await readInvoices(tx, [
    ...new Set(input.rows.map((row) => idOf(row.salesInvoice))),
  ]);

  // `set_dunning_fee`: the type's fee when the notice has none yet.
  const dunningTypeId = text(header.dunningType);
  let fee = header.dunningFee === null || header.dunningFee === undefined
    ? null
    : numberOf(header.dunningFee);
  if (dunningTypeId && fee === null) {
    const type = await tx.query
      .selectFrom(DUNNING_TYPE_COLLECTION)
      .select(['dunningFee'])
      .where('id', '=', dunningTypeId)
      .executeTakeFirst<Row>();
    fee = round(numberOf(type?.dunningFee), precision);
  }
  fee = fee ?? 0;
  values.dunningFee = fee;

  const rate = numberOf(header.rateOfInterest);
  const daily = rate / 100 / 365;
  const seenSchedules = new Set<string>();
  const perInvoice = new Map<string, number>();
  const scheduleLeft = new Map<string, Map<string, number>>();
  for (const invoice of invoices.values())
    scheduleLeft.set(
      invoice.id,
      scheduleOutstanding(invoice.schedule, invoice.outstandingAmount),
    );
  const rows: Row[] = [];
  for (const [index, source] of input.rows.entries()) {
    const at = (name: string) => `${DUNNING_LINES}.${index}.${name}`;
    const invoice = invoices.get(idOf(source.salesInvoice));
    if (!invoice || invoice.status !== 'approved' || invoice.isReturn)
      refuse(
        'ACCOUNTING_DUNNING_INVOICE',
        `Row ${index + 1}: choose an approved sales invoice that is not a return.`,
        at('salesInvoice'),
      );
    const bill = invoice as InvoiceFacts;
    if (bill.customer !== customer)
      refuse(
        'ACCOUNTING_DUNNING_INVOICE_MISMATCH',
        `Row ${index + 1}: the invoice ${bill.number ?? bill.id} must have the same customer as this notice.`,
        at('salesInvoice'),
      );
    if ((bill.currency ?? company.defaultCurrency) !== currency)
      refuse(
        'ACCOUNTING_DUNNING_CURRENCY',
        `Row ${index + 1}: the invoice ${bill.number ?? bill.id} must have the same currency as this notice.`,
        at('salesInvoice'),
      );
    const schedule = bill.schedule.find(
      (item) => item.id === idOf(source.paymentSchedule),
    );
    if (!schedule)
      refuse(
        'ACCOUNTING_DUNNING_SCHEDULE',
        `Row ${index + 1}: the payment schedule row must belong to the invoice.`,
        at('paymentSchedule'),
      );
    const term = schedule as InvoiceFacts['schedule'][number];
    if (seenSchedules.has(term.id))
      refuse(
        'ACCOUNTING_DUNNING_SCHEDULE_DUPLICATE',
        `Row ${index + 1}: the payment schedule row is already in this notice.`,
        at('paymentSchedule'),
      );
    seenSchedules.add(term.id);
    if (!term.dueDate || term.dueDate >= postingDate)
      refuse(
        'ACCOUNTING_DUNNING_NOT_OVERDUE',
        `Row ${index + 1}: the payment must be overdue on the posting date of the notice.`,
        at('dueDate'),
      );
    const left = scheduleLeft.get(bill.id)?.get(term.id) ?? 0;
    const asked =
      source.outstanding === null || source.outstanding === undefined
        ? input.defaultOutstanding
          ? left
          : 0
        : numberOf(source.outstanding);
    perInvoice.set(bill.id, (perInvoice.get(bill.id) ?? 0) + asked);
    if (
      round(asked, precision) <= 0 ||
      bill.outstandingAmount <= 0 ||
      round(asked, precision) > round(left, precision) ||
      round(perInvoice.get(bill.id) ?? 0, precision) >
        round(bill.outstandingAmount, precision)
    )
      refuse(
        'ACCOUNTING_DUNNING_OUTSTANDING',
        `Row ${index + 1}: the outstanding must be positive and cannot exceed what is still unpaid on the invoice or on the instalment.`,
        at('outstanding'),
        { outstanding: asked, unpaid: left },
      );
    const overdueDays = daysBetween(term.dueDate as string, postingDate) || 0;
    rows.push({
      ...source,
      paymentTerm: term.paymentTerm,
      description: term.description,
      dueDate: term.dueDate,
      modeOfPayment: term.modeOfPayment,
      invoicePortion: term.invoicePortion,
      paymentAmount: term.paymentAmount,
      outstanding: round(asked, precision),
      discountedAmount: numberOf(source.discountedAmount),
      salesInvoice: bill.id,
      paymentSchedule: term.id,
      overdueDays,
      // The interest of a row, rounded as the column holds it (the notice's totals add the rounded rows).
      interest: round(asked * daily * overdueDays, precision),
    });
  }
  // `set_dunning_level`.
  const past = await pastDunnings(
    tx,
    rows.map((row) => String(row.paymentSchedule)),
    input.id,
  );
  for (const row of rows)
    row.dunningLevel = (past.get(String(row.paymentSchedule)) ?? 0) + 1;

  // `validate_totals`.
  const totalOutstanding = round(
    rows.reduce((sum, row) => sum + numberOf(row.outstanding), 0),
    precision,
  );
  const totalInterest = round(
    rows.reduce((sum, row) => sum + numberOf(row.interest), 0),
    precision,
  );
  const dunningAmount = round(totalInterest + fee, precision);
  values.totalOutstanding = totalOutstanding;
  values.totalInterest = totalInterest;
  values.dunningAmount = dunningAmount;
  values.baseDunningAmount = round(dunningAmount * conversionRate, precisionOf(company.defaultCurrency));
  values.grandTotal = round(totalOutstanding + dunningAmount, precision);

  // `set_party_details`: the customer's own address and contact; erp2 has no Address and Contact doctypes.
  if (customer) {
    const party = await tx.query
      .selectFrom('customers')
      .selectAll()
      .where('id', '=', customer)
      .executeTakeFirst<Row>();
    if (party) {
      values.customerName = text(party.name);
      values.addressDisplay = text(party.address);
      values.contactEmail = text(party.email);
      values.contactMobile = text(party.phone);
    }
  }
  values.companyAddressDisplay = null;
  return { values, rows };
}

/**
 * `get_dunning_letter_text` (dunning.py:395): the line of the type in the notice's language, else the default one; its texts are
 * rendered with the notice's fields. Nothing is returned when the type has no letter at all (ERPNext only warns).
 */
export async function letterTextOf(
  tx: DatabaseConnection,
  header: Row,
  rows: readonly Row[],
): Promise<{ bodyText: string; closingText: string; language: string | null } | null> {
  const typeId = text(header.dunningType);
  if (!typeId) return null;
  const letters = await tx.query
    .selectFrom('dunningLetterTexts')
    .selectAll()
    .where('documentId', '=', typeId)
    .orderBy('sort')
    .execute<Row>();
  const language = text(header.language);
  const letter = language
    ? letters.find((row) => text(row.language) === language)
    : letters.find((row) => flag(row.isDefaultLanguage));
  if (!letter) return null;
  const invoices = await readInvoices(
    tx,
    rows.map((row) => String(row.salesInvoice)),
  );
  const list = rows
    .map(
      (row) =>
        `${invoices.get(idOf(row.salesInvoice))?.number ?? idOf(row.salesInvoice)} | ${dateText(row.dueDate) ?? ''} | ${numberOf(row.outstanding)} | ${numberOf(row.interest)}`,
    )
    .join('\n');
  const variables: Record<string, string> = { overduePayments: list };
  for (const [name, value] of Object.entries(header))
    if (value !== null && value !== undefined && typeof value !== 'object')
      variables[name] = idOf(value);
  return {
    bodyText: interpolate(text(letter.bodyText) ?? '', variables),
    closingText: interpolate(text(letter.closingText) ?? '', variables),
    language: text(letter.language),
  };
}

const storedRows = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

export interface DunningDeps {
  readonly database: () => DatabaseConnection;
}

/** The rules of the dunning (a document): `validate` on every save, and what the type's letter says. */
export function dunningRules(): DocumentRules {
  const system = (values: Row): void => {
    delete values.dunningStatus;
    delete values.supersededBy;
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
      const sentRows = change.lines?.[DUNNING_LINES];
      const rows =
        sentRows ?? (change.id ? await storedRows(context.tx, change.id) : []);
      if (!change.before && !change.values.postingDate)
        change.values.postingDate = todayOf();
      const header: Row = { ...(change.before ?? {}), ...change.values };
      // The type's rate and income account come with the type, as `set_dunning_type` of the form does; sent values win.
      if (change.values.dunningType && !change.before?.dunningType) {
        const type = await context.tx.query
          .selectFrom(DUNNING_TYPE_COLLECTION)
          .selectAll()
          .where('id', '=', idOf(change.values.dunningType))
          .executeTakeFirst<Row>();
        if (type) {
          for (const [name, source] of [
            ['rateOfInterest', 'rateOfInterest'],
            ['incomeAccount', 'incomeAccount'],
            ['costCenter', 'costCenter'],
            ['dunningFee', 'dunningFee'],
          ] as const)
            if (change.values[name] === undefined) {
              change.values[name] = type[source] ?? null;
              header[name] = type[source] ?? null;
            }
        }
      }
      const computed = await computeDunning(context.tx, {
        id: change.id ?? null,
        header,
        rows,
        defaultOutstanding: true,
      });
      for (const [name, value] of Object.entries(computed.values))
        if (context.type.fields[name]) change.values[name] = value;
      change.values.dunningStatus = 'draft';
      change.values.supersededBy = null;
      change.replaceLines(DUNNING_LINES, computed.rows);
      // The letter: made when the type or the language changed, or none was written.
      const typeChanged =
        change.values.dunningType !== undefined &&
        change.values.dunningType !== change.before?.dunningType;
      const languageChanged =
        change.values.language !== undefined &&
        change.values.language !== change.before?.language;
      if (
        header.dunningType &&
        (typeChanged || languageChanged || !text(header.bodyText)) &&
        change.values.bodyText === undefined
      ) {
        const letter = await letterTextOf(
          context.tx,
          { ...header, ...computed.values },
          computed.rows,
        );
        if (letter) {
          change.values.bodyText = letter.bodyText;
          change.values.closingText = letter.closingText;
          if (!text(header.language)) change.values.language = letter.language;
        }
      }
    },
  };
}

/** The rules of the dunning type: the letters, the accounts, and the one default. */
export function dunningTypeRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const rows = change.lines?.[LETTER_LINES];
      const header: Row = { ...(change.before ?? {}), ...change.values };
      if (rows) {
        // validate_languages, validate_is_default_language.
        const languages = rows.map((row) => text(row.language) ?? '');
        if (new Set(languages).size !== languages.length)
          refuse(
            'ACCOUNTING_DUNNING_LANGUAGE_DUPLICATE',
            'Duplicate languages found on the letter texts. Keep only one of them.',
            LETTER_LINES,
          );
        if (rows.filter((row) => flag(row.isDefaultLanguage)).length > 1)
          refuse(
            'ACCOUNTING_DUNNING_DEFAULT_LANGUAGE',
            'Only one letter text can be the default language.',
            LETTER_LINES,
          );
      }
      const income = text(header.incomeAccount);
      if (income) {
        const account = await readAccount(context.tx, income);
        if (
          !account ||
          !account.active ||
          account.isGroup ||
          account.rootType !== 'income'
        )
          refuse(
            'ACCOUNTING_DUNNING_INCOME_ACCOUNT',
            'The income account must be an active ledger account of the income kind, not a group.',
            'incomeAccount',
          );
      }
      const centre = text(header.costCenter);
      if (centre) {
        const row = await context.tx.query
          .selectFrom('costCenters')
          .select(['isGroup', 'active'])
          .where('id', '=', centre)
          .executeTakeFirst<Row>();
        if (!row || flag(row.isGroup) || !flag(row.active))
          refuse(
            'ACCOUNTING_DUNNING_COST_CENTER',
            'The cost center must be an enabled cost center that is not a group.',
            'costCenter',
          );
      }
      // set_default_dunning_type: the default is one.
      if (flag(header.isDefault)) {
        let query = context.tx.query
          .updateTable(DUNNING_TYPE_COLLECTION)
          .set({ isDefault: false })
          .where('isDefault', '=', true);
        if (change.id) query = query.where('id', '!=', change.id);
        await query.execute();
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The state of a notice

interface DunningRecord {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly dunningStatus: string;
  readonly supersededBy: string | null;
  readonly customer: string | null;
  readonly currency: string | null;
  readonly postingDate: string | null;
  readonly dunningAmount: number;
  readonly incomeAccount: string | null;
  readonly createdAt: unknown;
}

const recordOf = (row: Row): DunningRecord => ({
  id: String(row.id),
  number: text(row.number),
  status: String(row.status),
  dunningStatus: idOf(row.dunningStatus) || 'draft',
  supersededBy: text(row.supersededBy),
  customer: text(row.customer),
  currency: text(row.currency),
  postingDate: dateText(row.postingDate),
  dunningAmount: numberOf(row.dunningAmount),
  incomeAccount: text(row.incomeAccount),
  createdAt: row.createdAt,
});

async function readDunning(
  tx: DatabaseConnection,
  id: string,
): Promise<DunningRecord | undefined> {
  const row = await tx.query
    .selectFrom(DUNNING_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row ? recordOf(row) : undefined;
}

/** `get_paid_dunning_amount`: the interest and fee collected for a notice, by the deductions of approved receipts from its customer. */
export async function paidDunningAmount(
  tx: DatabaseConnection,
  dunning: DunningRecord,
): Promise<number> {
  const deductions = await tx.query
    .selectFrom('paymentEntryDeductions')
    .select(['documentId', 'account', 'amount'])
    .where('dunning', '=', dunning.id)
    .execute<Row>();
  const candidates = deductions.filter(
    (row) => numberOf(row.amount) < 0 && text(row.account) === dunning.incomeAccount,
  );
  if (!candidates.length) return 0;
  const payments = await tx.query
    .selectFrom('paymentEntries')
    .select(['id', 'status', 'paymentType', 'partyType', 'party'])
    .where('id', 'in', [...new Set(candidates.map((row) => String(row.documentId)))])
    .execute<Row>();
  const valid = new Set(
    payments
      .filter(
        (row) =>
          row.status === 'approved' &&
          row.paymentType === 'receive' &&
          row.partyType === 'customer' &&
          text(row.party) === dunning.customer,
      )
      .map((row) => String(row.id)),
  );
  return -candidates
    .filter((row) => valid.has(String(row.documentId)))
    .reduce((sum, row) => sum + numberOf(row.amount), 0);
}

/** `get_unpaid_base_dunning_amount`. */
export async function unpaidDunningAmount(
  tx: DatabaseConnection,
  dunning: DunningRecord,
  ignoreSuccessors = false,
): Promise<number> {
  if (!dunning.dunningAmount) return 0;
  const company = await readCompany(tx);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  const unpaid = round(
    dunning.dunningAmount - (await paidDunningAmount(tx, dunning)),
    precisionOf(company.defaultCurrency),
  );
  if (unpaid > 0 && !ignoreSuccessors && (await settledSuccessor(tx, dunning)))
    return 0;
  return unpaid;
}

/** The rows of a notice with what each still owes now (`get_unpaid_overdue_payments`): only those still owed. */
export async function unpaidOverduePayments(
  tx: DatabaseConnection,
  id: string,
): Promise<{ row: Row; outstanding: number }[]> {
  const rows = await storedRows(tx, id);
  const invoices = await readInvoices(
    tx,
    rows.map((row) => String(row.salesInvoice)),
  );
  const out: { row: Row; outstanding: number }[] = [];
  for (const row of rows) {
    const invoice = invoices.get(String(row.salesInvoice));
    if (!invoice) continue;
    const left = scheduleOutstanding(invoice.schedule, invoice.outstandingAmount);
    // get_current_outstanding: the least of the row, its instalment and the invoice.
    let outstanding = numberOf(row.outstanding);
    if (text(row.paymentSchedule))
      outstanding = Math.min(outstanding, left.get(String(row.paymentSchedule)) ?? 0);
    if (invoice.outstandingAmount <= 0 || outstanding <= 0) continue;
    out.push({ row, outstanding: Math.min(outstanding, invoice.outstandingAmount) });
  }
  return out;
}

/**
 * `get_settled_successor`: a later approved notice of the same customer that covers every instalment of this one and has been
 * paid in full, interest and fee included. Its number, or null.
 */
export async function settledSuccessor(
  tx: DatabaseConnection,
  dunning: DunningRecord,
): Promise<string | null> {
  if (dunning.status !== 'approved') return null;
  const mine = (await storedRows(tx, dunning.id)).map((row) =>
    idOf(row.paymentSchedule),
  );
  if (!mine.length || mine.some((id) => !id)) return null;
  const sharing = await tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .select(['documentId'])
    .where('paymentSchedule', 'in', mine)
    .execute<Row>();
  const ids = [...new Set(sharing.map((row) => String(row.documentId)))].filter(
    (id) => id !== dunning.id,
  );
  if (!ids.length) return null;
  const candidates = (
    await tx.query
      .selectFrom(DUNNING_COLLECTION)
      .selectAll()
      .where('id', 'in', ids)
      .where('status', '=', 'approved')
      .where('customer', '=', dunning.customer ?? '')
      .execute<Row>()
  )
    .map(recordOf)
    // posting_date >= and dunning_amount >=, then (posting_date > or created later).
    .filter(
      (other) =>
        (other.postingDate ?? '') >= (dunning.postingDate ?? '') &&
        other.dunningAmount >= dunning.dunningAmount &&
        ((other.postingDate ?? '') > (dunning.postingDate ?? '') ||
          String(other.createdAt) > String(dunning.createdAt)),
    );
  for (const other of candidates) {
    const theirs = new Set(
      (await storedRows(tx, other.id)).map((row) => String(row.paymentSchedule)),
    );
    if (!mine.every((id) => theirs.has(id))) continue;
    if ((await unpaidOverduePayments(tx, other.id)).length) continue;
    if ((await unpaidDunningAmount(tx, other, true)) <= 0) return other.number ?? other.id;
  }
  return null;
}

/**
 * `set_dunning_status`: a notice is resolved only once the invoiced sum AND its interest and fee are paid. A notice resolved by hand
 * has waived the interest: only an invoice that is owed again reopens it (`respectManualResolution`).
 */
export async function setDunningStatus(
  tx: DatabaseConnection,
  dunning: DunningRecord,
  hasOutstandingPayments: boolean,
  respectManualResolution = false,
): Promise<void> {
  if (
    respectManualResolution &&
    dunning.dunningStatus === 'resolved' &&
    !dunning.supersededBy &&
    !hasOutstandingPayments
  )
    return;
  const hasUnpaidAmount = (await unpaidDunningAmount(tx, dunning, true)) > 0;
  const supersededBy =
    hasUnpaidAmount && !hasOutstandingPayments
      ? await settledSuccessor(tx, dunning)
      : null;
  const next =
    hasOutstandingPayments || (hasUnpaidAmount && !supersededBy)
      ? 'unresolved'
      : 'resolved';
  if (dunning.dunningStatus !== next || dunning.supersededBy !== supersededBy)
    await tx.query
      .updateTable(DUNNING_COLLECTION)
      .set({ dunningStatus: next, supersededBy })
      .where('id', '=', dunning.id)
      .execute();
}

/** `get_related_dunnings`: the notices and every other notice that names an instalment of theirs. */
async function relatedDunnings(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .select(['paymentSchedule'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  const schedules = rows.map((row) => text(row.paymentSchedule)).filter(Boolean) as string[];
  if (!schedules.length) return [...ids];
  const others = await tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .select(['documentId'])
    .where('paymentSchedule', 'in', schedules)
    .execute<Row>();
  return [...new Set([...ids, ...others.map((row) => String(row.documentId))])];
}

/**
 * `update_linked_dunnings` (dunning.py): the outstanding amount of sales invoices changed, so the notices that name them are
 * read again. ERPNext picks the notices by the direction of the change; erp2 reads each again, which gives the same status.
 */
export async function refreshDunningsOfInvoices(
  tx: DatabaseConnection,
  invoiceIds: readonly string[],
): Promise<void> {
  if (!invoiceIds.length) return;
  const named = await tx.query
    .selectFrom(DUNNING_LINES_COLLECTION)
    .select(['documentId'])
    .where('salesInvoice', 'in', [...invoiceIds])
    .execute<Row>();
  if (!named.length) return;
  const ids = await relatedDunnings(tx, [
    ...new Set(named.map((row) => String(row.documentId))),
  ]);
  for (const id of ids) {
    const dunning = await readDunning(tx, id);
    if (!dunning || dunning.status !== 'approved') continue;
    if (!['unresolved', 'resolved'].includes(dunning.dunningStatus)) continue;
    const rows = await storedRows(tx, id);
    const invoices = await readInvoices(
      tx,
      rows.map((row) => String(row.salesInvoice)),
    );
    const has = rows.some((row) => {
      const invoice = invoices.get(String(row.salesInvoice));
      const schedule = invoice?.schedule.find(
        (item) => item.id === idOf(row.paymentSchedule),
      );
      return Boolean(invoice && invoice.outstandingAmount > 0 && (schedule?.outstanding ?? 0) > 0);
    });
    await setDunningStatus(tx, dunning, has, true);
  }
}

/** `update_dunnings_linked_to_payment`: the notices a payment entry's deductions name, and the ones sharing their instalments. */
export async function updateDunningsLinkedToPayment(
  tx: DatabaseConnection,
  paymentId: string,
): Promise<void> {
  const deductions = await tx.query
    .selectFrom('paymentEntryDeductions')
    .select(['dunning'])
    .where('documentId', '=', paymentId)
    .execute<Row>();
  const named = [
    ...new Set(deductions.map((row) => text(row.dunning)).filter(Boolean) as string[]),
  ];
  if (!named.length) return;
  for (const id of await relatedDunnings(tx, named)) {
    const dunning = await readDunning(tx, id);
    if (!dunning || dunning.status !== 'approved') continue;
    await setDunningStatus(
      tx,
      dunning,
      (await unpaidOverduePayments(tx, id)).length > 0,
      !named.includes(id),
    );
  }
}

/** `update_superseded_dunnings` (dunning.py): every unresolved notice with nothing left to pay is resolved. ERPNext never calls it. */
export async function resolveSettledDunnings(tx: DatabaseConnection): Promise<number> {
  const rows = await tx.query
    .selectFrom(DUNNING_COLLECTION)
    .selectAll()
    .where('status', '=', 'approved')
    .where('dunningStatus', '=', 'unresolved')
    .execute<Row>();
  let changed = 0;
  for (const row of rows) {
    const dunning = recordOf(row);
    if ((await unpaidOverduePayments(tx, dunning.id)).length) continue;
    await setDunningStatus(tx, dunning, false);
    changed += 1;
  }
  return changed;
}

/**
 * The approval's step (`before_submit`, `before_cancel`): the checks run again on what is stored (an invoice may have been paid
 * since the draft was saved); the fee needs an income account; an approved notice is `unresolved`, a cancelled one `cancelled`.
 */
export async function dunningOnStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string; readonly to: string },
): Promise<void> {
  if (step.transition === 'cancel') {
    await tx.query
      .updateTable(DUNNING_COLLECTION)
      .set({ dunningStatus: 'cancelled' })
      .where('id', '=', step.id)
      .execute();
    return;
  }
  if (
    step.to !== 'approved' ||
    (step.transition !== 'submit' && step.transition !== 'approve')
  )
    return;
  const row = await tx.query
    .selectFrom(DUNNING_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!row) return;
  await computeDunning(tx, {
    id: step.id,
    header: row,
    rows: await storedRows(tx, step.id),
    defaultOutstanding: false,
  });
  if (numberOf(row.dunningAmount) && !text(row.incomeAccount))
    refuse(
      'ACCOUNTING_DUNNING_INCOME_ACCOUNT_REQUIRED',
      'Income account is required to collect dunning fees or interest.',
      'incomeAccount',
    );
  await tx.query
    .updateTable(DUNNING_COLLECTION)
    .set({ dunningStatus: 'unresolved', supersededBy: null })
    .where('id', '=', step.id)
    .execute();
}

/** The "Resolve" button of the notice (dunning.js): the interest is waived; only an unresolved approved notice can be resolved. */
export async function resolveDunning(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const dunning = await readDunning(tx, id);
  if (!dunning) throw new Error(`The dunning ${id} does not exist.`);
  if (dunning.status !== 'approved' || dunning.dunningStatus !== 'unresolved')
    refuse(
      'ACCOUNTING_DUNNING_NOT_UNRESOLVED',
      'Only an approved notice that is unresolved can be resolved.',
    );
  await tx.query
    .updateTable(DUNNING_COLLECTION)
    .set({ dunningStatus: 'resolved', supersededBy: null })
    .where('id', '=', id)
    .execute();
}

// ---------------------------------------------------------------------------------------------------------------------
// From an invoice, and into a payment entry

/**
 * `create_dunning` (sales_invoice/mapper.py:602): the values and rows of a new notice for an overdue sales invoice, to be saved
 * through `/api/documents/dunning`. The type is the company's default one; rows are the schedule rows that are owed and due before
 * today; with one row the invoice's outstanding is the row's, with several the oldest are paid first.
 */
export async function dunningFromInvoice(
  tx: DatabaseConnection,
  invoiceId: string,
  today: string = todayOf(),
): Promise<{ values: Row; lines: { [DUNNING_LINES]: Row[] } }> {
  const invoices = await readInvoices(tx, [invoiceId]);
  const invoice = invoices.get(invoiceId);
  if (!invoice || invoice.status !== 'approved' || invoice.isReturn)
    refuse(
      'ACCOUNTING_DUNNING_INVOICE',
      'Choose an approved sales invoice that is not a return.',
      'salesInvoice',
    );
  const bill = invoice as InvoiceFacts;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const round = roundWith((await readSettings(tx)).roundingMethod);
  const left = scheduleOutstanding(bill.schedule, bill.outstandingAmount);
  const due = bill.schedule.filter(
    (item) => item.outstanding > 0 && item.dueDate && item.dueDate < today,
  );
  const rows: Row[] = [];
  for (const item of due) {
    const outstanding =
      bill.schedule.length === 1 ? bill.outstandingAmount : (left.get(item.id) ?? 0);
    if (round(outstanding, precision) <= 0) continue;
    rows.push({
      salesInvoice: bill.id,
      paymentSchedule: item.id,
      outstanding: round(outstanding, precision),
    });
  }
  if (!rows.length)
    refuse(
      'ACCOUNTING_DUNNING_NO_OVERDUE',
      'There are no overdue payments to include in this dunning.',
      'salesInvoice',
    );
  const type = await tx.query
    .selectFrom(DUNNING_TYPE_COLLECTION)
    .selectAll()
    .where('isDefault', '=', true)
    .executeTakeFirst<Row>();
  const values: Row = {
    customer: bill.customer,
    postingDate: today,
    currency: bill.currency ?? company.defaultCurrency,
  };
  if (type) {
    values.dunningType = String(type.id);
    values.rateOfInterest = numberOf(type.rateOfInterest);
    values.dunningFee = numberOf(type.dunningFee);
    values.incomeAccount = text(type.incomeAccount);
    values.costCenter = text(type.costCenter);
  }
  return { values, lines: { [DUNNING_LINES]: rows } };
}

/**
 * What `get_payment_entry` of the payment entry makes of a notice (`payment_entry.py:2979`): the references (what each overdue
 * instalment still owes now) and one deduction of minus the unpaid interest and fee against the notice's income account.
 */
export async function paymentEntryOfDunning(
  tx: DatabaseConnection,
  id: string,
): Promise<{
  values: Row;
  lines: { references: Row[]; deductions: Row[] };
}> {
  const dunning = await readDunning(tx, id);
  if (!dunning || dunning.status !== 'approved')
    refuse(
      'ACCOUNTING_DUNNING_DEDUCTION_NOT_APPROVED',
      'Approve the dunning first.',
    );
  const record = dunning as DunningRecord;
  const unpaid = await unpaidOverduePayments(tx, id);
  const invoices = await readInvoices(
    tx,
    unpaid.map((item) => String(item.row.salesInvoice)),
  );
  const references: Row[] = unpaid.map(({ row, outstanding }) => ({
    referenceDoctype: 'salesInvoice',
    referenceName: String(row.salesInvoice),
    paymentTerm: text(row.paymentTerm),
    dueDate: dateText(row.dueDate),
    totalAmount: outstanding,
    outstandingAmount: outstanding,
    allocatedAmount: outstanding,
    billNo: invoices.get(String(row.salesInvoice))?.number ?? null,
  }));
  const deductions: Row[] = [];
  const unpaidAmount = await unpaidDunningAmount(tx, record);
  const header = await tx.query
    .selectFrom(DUNNING_COLLECTION)
    .select(['costCenter'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (unpaidAmount > 0)
    deductions.push({
      account: record.incomeAccount,
      costCenter: text(header?.costCenter),
      amount: -unpaidAmount,
      description: 'Interest and/or dunning fee',
      dunning: id,
    });
  return {
    values: {
      paymentType: 'receive',
      partyType: 'customer',
      party: record.customer,
    },
    lines: { references, deductions },
  };
}

/**
 * `validate_dunning_deductions` (payment_entry.py:209): a deduction that names a notice must name an approved one, in a receipt from
 * its customer, against its income account, with a negative amount, and not one a later notice has already settled.
 */
export async function validateDunningDeductions(
  tx: DatabaseConnection,
  header: Row,
  deductions: readonly Row[],
  isNew: boolean,
): Promise<void> {
  for (const [index, row] of deductions.entries()) {
    const id = text(row.dunning);
    if (!id) continue;
    const at = (name: string) => `deductions.${index}.${name}`;
    const dunning = await readDunning(tx, id);
    if (!dunning || dunning.status !== 'approved')
      refuse(
        'ACCOUNTING_DUNNING_DEDUCTION_NOT_APPROVED',
        `Row ${index + 1}: the dunning must be approved.`,
        at('dunning'),
      );
    const notice = dunning as DunningRecord;
    if (header.paymentType !== 'receive' || header.partyType !== 'customer')
      refuse(
        'ACCOUNTING_DUNNING_DEDUCTION_RECEIVE_ONLY',
        `Row ${index + 1}: dunning charges need a receipt from a customer.`,
        at('dunning'),
      );
    if (text(header.party) !== notice.customer)
      refuse(
        'ACCOUNTING_DUNNING_DEDUCTION_CUSTOMER',
        `Row ${index + 1}: the dunning belongs to a different customer.`,
        at('dunning'),
      );
    if (text(row.account) !== notice.incomeAccount)
      refuse(
        'ACCOUNTING_DUNNING_DEDUCTION_ACCOUNT',
        `Row ${index + 1}: dunning charges must use the income account of the dunning.`,
        at('account'),
      );
    if (numberOf(row.amount) >= 0)
      refuse(
        'ACCOUNTING_DUNNING_DEDUCTION_NOT_NEGATIVE',
        `Row ${index + 1}: dunning charges must have a negative amount.`,
        at('amount'),
      );
    if (isNew) {
      const successor = await settledSuccessor(tx, notice);
      if (successor)
        refuse(
          'ACCOUNTING_DUNNING_DEDUCTION_SETTLED',
          `Row ${index + 1}: the dunning has already been settled through ${successor}.`,
          at('dunning'),
          { successor },
        );
    }
  }
}

/** The same checks again when the receipt is approved (ERPNext validates on submit): a notice may have been settled since the draft. */
export async function checkDunningDeductionsOfApproved(
  tx: DatabaseConnection,
  paymentId: string,
): Promise<void> {
  const deductions = await tx.query
    .selectFrom('paymentEntryDeductions')
    .selectAll()
    .where('documentId', '=', paymentId)
    .where('dunning', 'is not', null)
    .execute<Row>();
  if (!deductions.length) return;
  const header = await tx.query
    .selectFrom('paymentEntries')
    .selectAll()
    .where('id', '=', paymentId)
    .executeTakeFirst<Row>();
  if (header) await validateDunningDeductions(tx, header, deductions, false);
}
