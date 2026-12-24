import type { DatabaseConnection } from '@nocobase/db';

import { catalog, choice, field } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller } from '../documents/service.js';
import {
  addDays,
  addMonths,
  dateDiff,
  monthDiff,
  weekday,
} from './date-math.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { isAddress, addressesOf } from './accounting-mail.js';
import { todayOf } from './invoice-build.js';
import { dateText, flag, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Auto repeat (Frappe `automation/doctype/auto_repeat/auto_repeat.py`; docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md
 * 4; tables in `database/main/migrations/202611292000_accounting_auto_repeat.ts`). A record holds the schedule and one source
 * document; the daily job (auto-repeat-service.ts) makes a copy of the source each period.
 *
 * Which documents repeat is ERPNext's `allow_auto_repeat = 1`: the journal entry and the payment entry. Invoices that recur go through
 * the subscription (decision 2 of the coordinator, 2026-11-28, which replaces the spec's proposal to repeat invoices).
 *
 * The date arithmetic below is a line-for-line port of `get_next_schedule_date`, `get_days`, `get_offset_for_weekly_frequency`,
 * `get_next_weekday` and `get_auto_repeat_schedule`; `validate` is `validate` in the order Frappe runs it.
 */

export const AUTO_REPEAT = 'autoRepeat';
export const AUTO_REPEAT_COLLECTION = 'autoRepeats';
export const AUTO_REPEAT_DAYS = 'repeatOnDays';
export const AUTO_REPEAT_ASSIGNEES = 'assignee';

export const REPEAT_FREQUENCIES = [
  'daily',
  'weekly',
  'fortnightly',
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
] as const;
export type RepeatFrequency = (typeof REPEAT_FREQUENCIES)[number];
export const REPEAT_WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
export const REPEAT_STATUSES = ['active', 'disabled', 'completed'] as const;

/** `allow_auto_repeat = 1`: the document types a record may repeat. */
export const REPEATABLE_TYPES = ['journalEntry', 'paymentEntry'] as const;

/** `month_map` and `day_map`. */
const MONTHS: Partial<Record<RepeatFrequency, number>> = {
  monthly: 1,
  quarterly: 3,
  halfYearly: 6,
  yearly: 12,
};

/** `Please find attached {{ doc.doctype }} #{{ doc.name }}`: the default of the message field. */
export const DEFAULT_MESSAGE =
  'Please find attached {{ doc.doctype }} #{{ doc.name }}';

// ---------------------------------------------------------------------------------------------------------------------
// The schedule

export interface RepeatSchedule {
  readonly frequency: RepeatFrequency;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly repeatOnDay: number | null;
  readonly repeatOnLastDay: boolean;
  /** The week days of a weekly repeat, as the child rows name them. */
  readonly repeatOnDays: readonly string[];
}

/** `get_next_weekday`: the first of `weekdays` after the current day, going round the week. */
function nextWeekday(current: number, weekdays: readonly string[]): string {
  const week: readonly string[] = REPEAT_WEEKDAYS;
  const order =
    current > 0
      ? [...week.slice(current + 1), ...week.slice(0, current)]
      : week.slice(1);
  return order.find((day) => weekdays.includes(day)) ?? '';
}

/** `get_offset_for_weekly_frequency`. */
function weeklyOffset(schedule: RepeatSchedule, scheduleDate: string): number {
  if (!schedule.repeatOnDays.length) return 7;
  const week: readonly string[] = REPEAT_WEEKDAYS;
  const current = weekday(scheduleDate);
  if (
    schedule.repeatOnDays.length > 1 ||
    !schedule.repeatOnDays.includes(week[current])
  ) {
    const next = week.indexOf(nextWeekday(current, schedule.repeatOnDays));
    return (7 + Math.max(next, 0) - current) % 7;
  }
  return 7;
}

/** `get_days`. */
function daysOf(schedule: RepeatSchedule, scheduleDate: string): number {
  if (schedule.frequency === 'weekly') return weeklyOffset(schedule, scheduleDate);
  if (schedule.frequency === 'fortnightly') return 14;
  return 1;
}

/**
 * `get_next_schedule_date(schedule_date, for_full_schedule)`. `full` returns the date right after `scheduleDate`; otherwise the first
 * such date that is not before `today`, and `scheduleDate` itself when that is after the end date.
 */
export function nextScheduleDate(
  schedule: RepeatSchedule,
  scheduleDate: string,
  today: string,
  full = false,
): string {
  const step = MONTHS[schedule.frequency] ?? 0;
  let monthCount = step
    ? step + monthDiff(scheduleDate, schedule.startDate) - 1
    : 0;
  let dayCount: number | null = 0;
  let next: string;
  if (monthCount) {
    dayCount = schedule.repeatOnLastDay ? 31 : schedule.repeatOnDay || null;
    next = addMonths(schedule.startDate, monthCount, dayCount);
  } else {
    next = addDays(scheduleDate, daysOf(schedule, scheduleDate));
  }
  if (!full) {
    // Never forever: a monthly schedule cannot be a thousand years behind.
    for (let guard = 0; next < today && guard < 50_000; guard += 1) {
      if (monthCount) {
        monthCount += step;
        next = addMonths(schedule.startDate, monthCount, dayCount);
      } else next = addDays(next, daysOf(schedule, next));
    }
    if (schedule.endDate && next > schedule.endDate) next = scheduleDate;
  }
  return next;
}

/** `get_auto_repeat_schedule`: every date a repeat with an end date will make a document on, or the next one without it. */
export function repeatSchedule(
  schedule: RepeatSchedule,
  today: string,
): string[] {
  if (!schedule.endDate)
    return [nextScheduleDate(schedule, schedule.startDate, today)];
  const dates: string[] = [];
  let next = nextScheduleDate(schedule, schedule.startDate, today, true);
  while (next <= schedule.endDate && dates.length < 1000) {
    dates.push(next);
    next = nextScheduleDate(schedule, next, today, true);
  }
  return dates;
}

/** `is_completed`. */
export const isCompleted = (endDate: string | null, today: string): boolean =>
  !!endDate && endDate < today;

/** `update_status`. */
export function statusOf(
  disabled: boolean,
  endDate: string | null,
  today: string,
): (typeof REPEAT_STATUSES)[number] {
  if (disabled) return 'disabled';
  return isCompleted(endDate, today) ? 'completed' : 'active';
}

// ---------------------------------------------------------------------------------------------------------------------
// The declaration

const T = 'accounting.autoRepeat';
const own = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${T}.fields.${name}` });
const choose = (
  name: string,
  values: readonly string[],
  extra: { default?: string; required?: boolean } = {},
): DocumentFieldDefinition => ({
  ...choice(name, values, extra),
  title: `${T}.fields.${name}`,
  options: values.map((value) => ({
    value,
    title: `${T}.options.${name}.${value}`,
  })),
});

const declared = catalog(
  AUTO_REPEAT,
  AUTO_REPEAT_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  'AUT-AR-',
  {
    referenceDoctype: choose('referenceDoctype', REPEATABLE_TYPES),
    referenceDocument: own('referenceDocument', {
      type: 'string',
      maxLength: 64,
      required: true,
      filterable: true,
      dynamicLink: {
        typeField: 'referenceDoctype',
        targets: REPEATABLE_TYPES,
      },
    }),
    startDate: own('startDate', {
      type: 'date',
      required: true,
      filterable: true,
    }),
    endDate: own('endDate', { type: 'date', filterable: true }),
    disabled: own('disabled', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    frequency: choose('frequency', REPEAT_FREQUENCIES),
    repeatOnDay: own('repeatOnDay', { type: 'integer' }),
    nextScheduleDate: own('nextScheduleDate', {
      type: 'date',
      filterable: true,
    }),
    notifyByEmail: own('notifyByEmail', { type: 'boolean', default: false }),
    recipients: own('recipients', { type: 'text', maxLength: 2000 }),
    template: own('template', { type: 'string', maxLength: 140 }),
    subject: own('subject', { type: 'string', maxLength: 255 }),
    message: own('message', { type: 'text', maxLength: 5000 }),
    printFormat: own('printFormat', { type: 'string', maxLength: 140 }),
    repeatStatus: choose('repeatStatus', REPEAT_STATUSES, {
      default: 'active',
      required: false,
    }),
    repeatOnLastDay: own('repeatOnLastDay', {
      type: 'boolean',
      default: false,
    }),
    submitOnCreation: own('submitOnCreation', {
      type: 'boolean',
      default: false,
    }),
    attachPrint: own('attachPrint', { type: 'boolean', default: true }),
    // `generate_separate_documents_for_each_assignee`: one document for each person of `assignee`, instead of one for all of them.
    generateSeparateDocumentsForEachAssignee: own(
      'generateSeparateDocumentsForEachAssignee',
      { type: 'boolean', default: false },
    ),
    lastError: own('lastError', { type: 'text', maxLength: 5000 }),
  },
  [
    {
      key: AUTO_REPEAT_DAYS,
      collection: 'autoRepeatDays',
      title: `${T}.lines.repeatOnDays`,
      fields: {
        day: choose('day', REPEAT_WEEKDAYS, { required: true }),
      },
    },
    {
      // `assignee` (Table MultiSelect of `Auto Repeat User`): the people each repeated document is given to (Assign To).
      key: AUTO_REPEAT_ASSIGNEES,
      collection: 'autoRepeatAssignees',
      title: `${T}.lines.assignee`,
      fields: {
        user: own('assigneeUser', {
          type: 'string',
          maxLength: 64,
          required: true,
          ref: 'user',
        }),
      },
    },
  ],
);

/** `name` is the code (`AUT-AR-00001`), so a client need not send one. */
export const AUTO_REPEAT_DECLARED: DocumentType = defineDocumentType({
  ...declared,
  fields: {
    ...declared.fields,
    name: field('name', {
      type: 'string',
      searchable: true,
      filterable: true,
    }),
  },
});

// ---------------------------------------------------------------------------------------------------------------------
// The rules

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
): never => {
  throw new AccountingError(reason, message, fieldName);
};

/** What the rules need of the application: the permission to change the source document. */
export interface AutoRepeatRulesDeps {
  readonly mayChange: (caller: DocumentCaller, typeKey: string) => Promise<boolean>;
  readonly collectionOf: (typeKey: string) => string | undefined;
  /** `frappe.in_test`: the start date is not moved to today. */
  readonly inTest: boolean;
  readonly today?: () => string;
}

/** The source document's `auto_repeat` column, or undefined when the document does not exist. */
async function sourceLink(
  tx: DatabaseConnection,
  collection: string,
  id: string,
): Promise<{ autoRepeat: string | null } | undefined> {
  const row = await tx.query
    .selectFrom(collection)
    .select(['autoRepeat'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row ? { autoRepeat: text(row.autoRepeat) } : undefined;
}

export function autoRepeatRules(deps: AutoRepeatRulesDeps): DocumentRules {
  const clock = deps.today ?? (() => todayOf());
  return {
    lines: async (context, change) => {
      const before = change.before ?? {};
      const merged: Row = { ...before, ...change.values };
      const today = clock();
      const startRaw = dateText(merged.startDate);
      const frequency = text(merged.frequency) as RepeatFrequency | null;
      const referenceDoctype = text(merged.referenceDoctype);
      const reference = text(merged.referenceDocument);
      const disabled = flag(merged.disabled);
      if (!frequency || !startRaw || !referenceDoctype || !reference) return;
      // before_insert: a start date in the past is moved to today (not under test).
      const start =
        !change.id && !deps.inTest && startRaw < today ? today : startRaw;
      const end = dateText(merged.endDate);
      // update_status, then validate_reference_doctype (allow_auto_repeat).
      const status = statusOf(disabled, end, today);
      if (!(REPEATABLE_TYPES as readonly string[]).includes(referenceDoctype))
        refuse(
          'ACCOUNTING_AR_DOCTYPE',
          `Enable Allow Auto Repeat for the doctype ${referenceDoctype}.`,
          'referenceDoctype',
        );
      // validate_reference_permission: the person may change the document.
      const collection = deps.collectionOf(referenceDoctype);
      const source = collection
        ? await sourceLink(context.tx, collection, reference)
        : undefined;
      if (!source || !(await deps.mayChange(context.caller, referenceDoctype)))
        return refuse(
          'ACCOUNTING_AR_REFERENCE',
          `You may not repeat ${reference}: it does not exist or you may not change it.`,
          'referenceDocument',
        );
      // validate_dates.
      if (end) {
        if (end < start)
          refuse(
            'ACCOUNTING_AR_END_BEFORE_START',
            'End Date cannot be before Start Date.',
            'endDate',
          );
        if (end === today)
          refuse('ACCOUNTING_AR_END_TODAY', 'End Date cannot be today.', 'endDate');
        if (end === start)
          refuse(
            'ACCOUNTING_AR_END_START_SAME',
            'End Date should not be same as Start Date.',
            'endDate',
          );
      }
      // validate_email_id.
      if (flag(merged.notifyByEmail)) {
        const list = addressesOf(text(merged.recipients));
        if (!list.length)
          refuse(
            'ACCOUNTING_AR_RECIPIENTS_MISSING',
            "'Recipients' not specified.",
            'recipients',
          );
        const bad = list.find((item) => !isAddress(item));
        if (bad)
          refuse(
            'ACCOUNTING_AR_RECIPIENT_INVALID',
            `${bad} is an invalid email address in 'Recipients'.`,
            'recipients',
          );
      }
      const repeatDay = merged.repeatOnDay;
      if (
        repeatDay !== null &&
        repeatDay !== undefined &&
        (Number(repeatDay) < 1 || Number(repeatDay) > 31)
      )
        refuse(
          'ACCOUNTING_AR_REPEAT_DAY',
          'The day of the month must be from 1 to 31.',
          'repeatOnDay',
        );
      // validate_auto_repeat_days: a week day listed twice.
      const stored = change.lines
        ? change.lines[AUTO_REPEAT_DAYS]
        : change.id
          ? await context.tx.query
              .selectFrom('autoRepeatDays')
              .select(['day'])
              .where('documentId', '=', change.id)
              .execute<Row>()
          : [];
      const days = (stored ?? []).map((row) => String(row.day));
      const repeated = days.filter((day, index) => days.indexOf(day) !== index);
      if (repeated.length)
        refuse(
          'ACCOUNTING_AR_DAY_REPEATED',
          `Auto Repeat Day ${[...new Set(repeated)].join(', ')} has been repeated.`,
          `lines.${AUTO_REPEAT_DAYS}`,
        );
      // set_dates.
      const schedule: RepeatSchedule = {
        frequency,
        startDate: start,
        endDate: end,
        repeatOnDay: repeatDay === null || repeatDay === undefined ? null : Number(repeatDay),
        repeatOnLastDay: flag(merged.repeatOnLastDay),
        repeatOnDays: days,
      };
      let next: string | null = null;
      if (!disabled) {
        next = nextScheduleDate(schedule, start, today);
        if (end && end < next)
          refuse(
            'ACCOUNTING_AR_NEXT_AFTER_END',
            'The Next Scheduled Date cannot be later than the End Date.',
            'endDate',
          );
      }
      // update_auto_repeat_id: a document already on another auto repeat (a repeated copy, or one a live record names) is refused.
      if (source.autoRepeat && source.autoRepeat !== change.id)
        refuse(
          'ACCOUNTING_AR_ALREADY_REPEATING',
          `The ${reference} is already on auto repeat ${source.autoRepeat}.`,
          'referenceDocument',
        );
      const others = await context.tx.query
        .selectFrom(AUTO_REPEAT_COLLECTION)
        .select(['id', 'code'])
        .where('referenceDoctype', '=', referenceDoctype)
        .where('referenceDocument', '=', reference)
        .where('disabled', '=', false)
        .where('repeatStatus', '!=', 'completed')
        .execute<Row>();
      const other = others.find((row) => row.id !== change.id);
      if (other && !disabled && status !== 'completed')
        refuse(
          'ACCOUNTING_AR_ALREADY_REPEATING',
          `The ${reference} is already on auto repeat ${text(other.code) ?? text(other.id)}.`,
          'referenceDocument',
        );
      Object.assign(change.values, {
        startDate: start,
        repeatStatus: status,
        nextScheduleDate: next,
        message: text(merged.message) ?? DEFAULT_MESSAGE,
      });
      // unlink_if_applicable: a completed or disabled repeat lets go of its document; a live one holds it.
      if (collection && change.id)
        await context.tx.query
          .updateTable(collection)
          .set({
            autoRepeat: status === 'completed' || disabled ? null : change.id,
          })
          .where('id', '=', reference)
          .execute();
    },
    // `update_auto_repeat_id` on a new record: the rule above has no id yet on a create, so the source names its repeat here.
    afterCreate: async ({ tx }, { id }) => {
      const row = await tx.query
        .selectFrom(AUTO_REPEAT_COLLECTION)
        .select(['referenceDoctype', 'referenceDocument', 'repeatStatus', 'disabled'])
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      if (!row || flag(row.disabled) || row.repeatStatus === 'completed') return;
      const collection = deps.collectionOf(String(row.referenceDoctype));
      if (!collection) return;
      await tx.query
        .updateTable(collection)
        .set({ autoRepeat: id })
        .where('id', '=', String(row.referenceDocument))
        .execute();
    },
    // on_trash: the document is free again.
    beforeRemove: async (context, target) => {
      const reference = text(target.before.referenceDocument);
      const collection = deps.collectionOf(String(target.before.referenceDoctype));
      if (collection && reference)
        await context.tx.query
          .updateTable(collection)
          .set({ autoRepeat: null })
          .where('id', '=', reference)
          .where('autoRepeat', '=', target.id)
          .execute();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The copy (`make_new_document`, `update_doc`)

/**
 * The fields ERPNext does not copy (`no_copy`) of the two documents, in erp2's names. `user_remark` and `remarks` are in the doctype's
 * list too, but `update_doc` copies them back by name, so they are not here.
 */
export const NO_COPY_HEADER: Readonly<Record<string, readonly string[]>> = {
  journalEntry: [
    'title',
    'chequeNo',
    'chequeDate',
    'totalDebit',
    'totalCredit',
    'difference',
    'totalAmountCurrency',
    'totalAmount',
    'totalAmountInWords',
    'clearanceDate',
    'remark',
    'payToRecdFrom',
    'paymentOrder',
    'autoRepeat',
    'fromTemplate',
    'isSystemGenerated',
    // erp2's own: an entry that reverses another is not copied as a reversal.
    'reversalOf',
  ],
  paymentEntry: [
    'clearanceDate',
    'paymentOrder',
    'paymentOrderStatus',
    'autoRepeat',
    'bookAdvancePaymentsInSeparatePartyAccount',
    'reconcileOnAdvancePaymentDate',
    'paymentTermDiscountsCalculated',
  ],
};
export const NO_COPY_LINES: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  journalEntry: {
    accounts: [
      'debit',
      'credit',
      'referenceType',
      'referenceName',
      'referenceDueDate',
      'isAdvance',
      'userRemark',
      'againstAccount',
      'referenceDetailNo',
      'advanceVoucherType',
      'advanceVoucherNo',
    ],
  },
  paymentEntry: {
    references: ['billNo', 'paymentTermDiscount'],
    deductions: ['dunning'],
  },
};

/** The framework's typed form of a stored row: dates as text, booleans as booleans, numbers as numbers. */
export function typedValues(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Row,
): Row {
  const out: Row = {};
  for (const [name, definition] of Object.entries(fields)) {
    const value = row[name];
    if (value === undefined || value === null) continue;
    if (definition.type === 'date') out[name] = dateText(value);
    else if (definition.type === 'boolean') out[name] = flag(value);
    else if (definition.type === 'decimal' || definition.type === 'integer')
      out[name] = Number(value);
    else out[name] = value;
  }
  return out;
}

/**
 * `update_doc`: the copy of `source` for the schedule date `scheduleDate`: every field but the `no_copy` ones, every required date set
 * to the schedule date (`posting date = next_schedule_date`), the auto repeat named on it, and the doctype's own `on_recurring`
 * (a payment entry takes the source's number as its reference number and today as its reference date).
 */
export function copyOf(
  type: DocumentType,
  source: { values: Row; lines: Record<string, Row[]> },
  repeatId: string,
  scheduleDate: string,
  today: string,
): { values: Row; lines: Record<string, { values: Row }[]> } {
  const skip = new Set(NO_COPY_HEADER[type.key] ?? []);
  const values: Row = {};
  for (const [name, value] of Object.entries(source.values)) {
    if (skip.has(name) || !(name in type.fields) || type.fields[name].figure)
      continue;
    values[name] = value;
  }
  for (const [name, definition] of Object.entries(type.fields))
    if (definition.type === 'date' && definition.required)
      values[name] = scheduleDate;
  // `posting_date` is a required Date in both documents (erp2 checks it in the rules, so the field is not marked required).
  if ('postingDate' in type.fields) values.postingDate = scheduleDate;
  if ('autoRepeat' in type.fields) values.autoRepeat = repeatId;
  if (type.key === 'paymentEntry') {
    // on_recurring (payment_entry.py): reference_no = reference_doc.name; reference_date = nowdate().
    values.chequeNo = source.values.number ?? null;
    values.chequeDate = today;
  }
  const lines: Record<string, { values: Row }[]> = {};
  for (const line of type.lines) {
    const drop = new Set(NO_COPY_LINES[type.key]?.[line.key] ?? []);
    lines[line.key] = (source.lines[line.key] ?? []).map((row) => ({
      values: Object.fromEntries(
        Object.entries(row).filter(
          ([name]) =>
            name in line.fields &&
            !drop.has(name) &&
            !line.fields[name].figure,
        ),
      ),
    }));
  }
  return { values, lines };
}

/** The `{{ doc.field }}` variables ERPNext renders with Jinja, filled from the new document's header (no other Jinja is run). */
export function renderDocText(
  template: string,
  doc: Readonly<Record<string, unknown>>,
): string {
  return template.replace(/\{\{\s*doc\.(\w+)\s*\}\}/gu, (_all, name: string) => {
    const value = doc[name];
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';
  });
}

export const daysBetweenDates = dateDiff;
