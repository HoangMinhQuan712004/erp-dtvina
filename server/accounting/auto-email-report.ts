import { randomUUID } from 'node:crypto';

import ExcelJS from 'exceljs';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { diffFields, type AuditService } from '../audit/service.js';
import { addDays, addMonths, firstDayOfMonth, weekday } from './date-math.js';
import {
  addressesOf,
  EMAIL_ATTACHMENTS_MAX_BYTES,
  isAddress,
  type AccountingMailAttachment,
  type AccountingMailer,
} from './accounting-mail.js';
import { AccountingError } from './errors.js';
import { companyToday } from './company-today.js';
import type {
  ReportExporter,
  ReportExportRequest,
  ReportKey,
} from './reports/export.js';
import type { OutColumn, OutRow, OutSource } from './reports/output/model.js';
import { asString, dateText, flag, text } from './records.js';
import { defaultOptions } from './reports/output/model.js';
import {
  PrintTooLarge,
  writeCsv,
  writeSheet,
} from './reports/output/writers.js';

/**
 * Auto Email Report (frappe/email/doctype/auto_email_report/auto_email_report.py and `.json`; docs in
 * `.agents/rules/accounting.md`, "Email báo cáo tự động"). A saved choice of one report, its filters, who gets it, in which
 * format and how often; the scheduled sweep (`send_daily`, `send_monthly`) and "Gửi ngay" (`send_now`) send it through the
 * mail path the application has (the notification service, email channel).
 */

export const AUTO_EMAIL_FREQUENCIES = [
  'daily',
  'weekdays',
  'weekly',
  'monthly',
] as const;
export const AUTO_EMAIL_FORMATS = ['html', 'xlsx', 'csv', 'pdf'] as const;
export const AUTO_EMAIL_PERIODS = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
] as const;
export const AUTO_EMAIL_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
/** `validate_report_count`: Frappe's default `max_auto_email_report_per_user`. */
export const AUTO_EMAIL_MAX_PER_USER = 20;

/**
 * The date filters of each report: the two `from_date_field` and `to_date_field` may pick from them (the Date filters of the
 * report in Frappe). A report with one date or none has no dynamic range, as Frappe needs both fields.
 */
export const REPORT_DATE_FIELDS: Readonly<
  Record<ReportKey, readonly string[]>
> = {
  generalLedger: ['from', 'to'],
  partyLedger: ['from', 'to'],
  trialBalance: ['from', 'to'],
  agingDetail: [],
  agingSummary: [],
  taxStatement: ['from', 'to'],
  ledgerCheck: ['from', 'to'],
  balanceSheet: ['periodStartDate', 'periodEndDate'],
  profitAndLoss: ['periodStartDate', 'periodEndDate'],
  cashFlow: ['periodStartDate', 'periodEndDate'],
  tt99b01: ['periodStartDate', 'periodEndDate'],
  tt99b02: ['periodStartDate', 'periodEndDate'],
  tt99b03: ['periodStartDate', 'periodEndDate'],
  tt99b01klt: ['periodStartDate', 'periodEndDate'],
  tt99b02klt: ['periodStartDate', 'periodEndDate'],
  tt99b03klt: ['periodStartDate', 'periodEndDate'],
  // An interim statement is of a quarter the person chose: no date of the send replaces it.
  tt99b01a: [],
  tt99b02a: [],
  tt99b03a: [],
  tt99b01b: [],
  tt99b02b: [],
  tt99b03b: [],
  tt133b01a: ['periodStartDate', 'periodEndDate'],
  tt133b01b: ['periodStartDate', 'periodEndDate'],
  tt133b01klt: ['periodStartDate', 'periodEndDate'],
  tt133b01sn: ['periodStartDate', 'periodEndDate'],
  tt133b02: ['periodStartDate', 'periodEndDate'],
  tt133b02sn: ['periodStartDate', 'periodEndDate'],
  tt133b03: ['periodStartDate', 'periodEndDate'],
  tt133b09dnn: [],
  tt133b09dnnklt: [],
  tt133b09dnsn: [],
  tt99b09dn: [],
  tt99b09dnklt: [],
  tt99b09a: [],
  grossNet: ['periodStartDate', 'periodEndDate'],
  financialStatement: ['periodStartDate', 'periodEndDate'],
  dayBook: ['from', 'to'],
  voucherBalance: ['from', 'to'],
  invalidEntries: ['from', 'to'],
  partySummary: ['from', 'to'],
  profitability: ['from', 'to'],
  dimensionBalance: ['from', 'to'],
  foreignPartyBook: ['from', 'to'],
  foreignPaymentBook: ['from', 'to'],
  ratios: [],
  vatReturn: [],
  budgetVariance: [],
  bankReconciliation: [],
  assetRegister: [],
  assetDepreciationLedger: ['from', 'to'],
  assetBalances: ['from', 'to'],
};

export interface AutoEmailReportView {
  id: string;
  name: string;
  report: string;
  userId: string;
  enabled: boolean;
  sendIfData: boolean;
  filters: Record<string, unknown>;
  fromDateField: string | null;
  toDateField: string | null;
  dynamicDatePeriod: string | null;
  useFirstDayOfPeriod: boolean;
  emailTo: string;
  frequency: string;
  dayOfWeek: string;
  format: string;
  description: string | null;
  lastSentOn: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutoEmailReportInput {
  report?: string;
  userId?: string;
  enabled?: boolean;
  sendIfData?: boolean;
  filters?: Record<string, unknown> | null;
  fromDateField?: string | null;
  toDateField?: string | null;
  dynamicDatePeriod?: string | null;
  useFirstDayOfPeriod?: boolean;
  emailTo?: string;
  frequency?: string;
  dayOfWeek?: string;
  format?: string;
  description?: string | null;
}

const FIELDS = [
  'report',
  'userId',
  'enabled',
  'sendIfData',
  'filters',
  'fromDateField',
  'toDateField',
  'dynamicDatePeriod',
  'useFirstDayOfPeriod',
  'emailTo',
  'frequency',
  'dayOfWeek',
  'format',
  'description',
] as const;

// ---------------------------------------------------------------------------------------------------------------------
// Dates

const todayOf = (now: Date): string => companyToday(now);

/** `prepare_dynamic_filters` (auto_repeat... auto_email_report.py:277): the two dates a dynamic period gives, from `today`. */
export function dynamicRange(
  period: string,
  useFirstDay: boolean,
  today: string,
): { from: string; to: string } {
  const to = today;
  if (useFirstDay) {
    switch (period) {
      case 'daily':
        return { from: addDays(to, -1), to };
      case 'weekly': {
        // `get_first_day_of_week`: the week starts on Monday here (the company's week).
        const back = weekday(to);
        return { from: addDays(to, -back), to };
      }
      case 'monthly':
        return { from: firstDayOfMonth(to), to };
      case 'quarterly': {
        const month = Number(to.slice(5, 7));
        const start = Math.floor((month - 1) / 3) * 3 + 1;
        return {
          from: `${to.slice(0, 5)}${String(start).padStart(2, '0')}-01`,
          to,
        };
      }
      case 'halfYearly':
        // frappe's `get_half_year_start` returns 1 July of NEXT year in the second half (a slip); the intent is this year's.
        return {
          from: `${to.slice(0, 4)}-${Number(to.slice(5, 7)) <= 6 ? '01' : '07'}-01`,
          to,
        };
      default:
        return { from: `${to.slice(0, 4)}-01-01`, to };
    }
  }
  switch (period) {
    case 'daily':
      return { from: addDays(to, -1), to };
    case 'weekly':
      return { from: addDays(to, -7), to };
    case 'monthly':
      return { from: addMonths(to, -1), to };
    case 'quarterly':
      return { from: addMonths(to, -3), to };
    case 'halfYearly':
      return { from: addMonths(to, -6), to };
    default:
      return { from: addMonths(to, -12), to };
  }
}

/** The filters a send uses: the saved ones, with the dates of the dynamic period when it is set (`dynamic_date_filters_set`). */
export function filtersFor(
  row: Pick<
    AutoEmailReportView,
    | 'filters'
    | 'fromDateField'
    | 'toDateField'
    | 'dynamicDatePeriod'
    | 'useFirstDayOfPeriod'
  >,
  today: string,
): Record<string, unknown> {
  const filters = { ...row.filters };
  if (row.dynamicDatePeriod && row.fromDateField && row.toDateField) {
    const range = dynamicRange(
      row.dynamicDatePeriod,
      row.useFirstDayOfPeriod,
      today,
    );
    filters[row.fromDateField] = range.from;
    filters[row.toDateField] = range.to;
  }
  return filters;
}

/** `process_auto_email_report`: whether a row of this frequency is due on `today` (the sweep runs once a day). */
export function dueToday(
  row: Pick<AutoEmailReportView, 'frequency' | 'dayOfWeek'>,
  today: string,
): boolean {
  const day = weekday(today); // Python's weekday(): Monday 0
  switch (row.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return day < 5;
    case 'weekly':
      return (
        AUTO_EMAIL_DAYS.indexOf(
          row.dayOfWeek as (typeof AUTO_EMAIL_DAYS)[number],
        ) === day
      );
    case 'monthly':
      // `send_monthly` is the scheduler's monthly event: the first day of the month.
      return today.endsWith('-01');
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The message

const esc = (value: string): string =>
  value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');

const NUMBER = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });
function cellText(value: unknown, column: OutColumn): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number')
    return column.type === 'percent'
      ? `${NUMBER.format(value)}%`
      : NUMBER.format(value);
  const raw = typeof value === 'string' ? value : '';
  if (column.type === 'date' && /^\d{4}-\d{2}-\d{2}$/u.test(raw))
    return `${raw.slice(8, 10)}/${raw.slice(5, 7)}/${raw.slice(0, 4)}`;
  return raw;
}

/** `templates/emails/auto_email_report.html`: the title, the description, the date, the table, and who to ask. */
export function reportHtml(input: {
  title: string;
  description: string | null;
  when: string;
  source: OutSource | null;
  rows: readonly OutRow[];
}): string {
  const columns = (input.source?.columns ?? []).filter(
    (column) => !column.hidden,
  );
  const head = columns.length
    ? `<thead><tr><th>#</th>${columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>`
    : '';
  const body = columns.length
    ? `<tbody>${input.rows
        .map(
          (row, index) =>
            `<tr${row.kind && row.kind !== 'row' ? ' style="font-weight:bold"' : ''}><td>${index + 1}</td>${columns
              .map((column) => {
                const numeric =
                  column.type === 'money' ||
                  column.type === 'number' ||
                  column.type === 'percent';
                const indent =
                  column.tree || column === columns[0]
                    ? (row.indent ?? 0) * 12
                    : 0;
                return `<td style="${numeric ? 'text-align:right;' : ''}${indent ? `padding-left:${indent}px;` : ''}">${esc(
                  cellText(row.cells[column.key], column),
                )}</td>`;
              })
              .join('')}</tr>`,
        )
        .join('')}</tbody>`
    : '';
  return (
    `<div style="font-family:Arial,sans-serif;font-size:13px">` +
    `<h2>${esc(input.title)}</h2>` +
    (input.description ? `<p>${esc(input.description)}</p>` : '') +
    `<p style="color:#666">${esc(input.when)}</p>` +
    (columns.length
      ? `<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse">${head}${body}</table>`
      : '') +
    `</div>`
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The service

export interface AutoEmailReportDeps {
  readonly connection: () => DatabaseConnection;
  readonly exporter: () => ReportExporter;
  readonly mailer: () => AccountingMailer;
  readonly audit?: () => AuditService | undefined;
  /** The checked filters of the report (the same refusals as the screen's export); throws a message when they are not valid. */
  readonly checkFilters: (
    report: ReportKey,
    filters: Record<string, unknown>,
  ) => string | null;
  readonly reportKeys: readonly string[];
  readonly now?: () => Date;
  /** The drive disk the attached files live on (`.agents/rules/notifications.md`, "Email attachments (patched)"). */
  readonly files?: () => AutoEmailFiles;
  /** The report's table printed to PDF (`ExcelService.reportPdf`). */
  readonly pdf?: (
    source: OutSource,
    orientation: 'portrait' | 'landscape',
  ) => Promise<Uint8Array>;
}

/** The part of a drive disk the Auto Email Report uses. */
export interface AutoEmailFiles {
  put(key: string, contents: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
  listAll(
    prefix: string,
    options: { recursive: boolean; paginationToken?: string },
  ): Promise<{
    paginationToken?: string | undefined;
    /** Files and directories (a recursive listing has only files). */
    objects: Iterable<unknown>;
  }>;
}

export interface ReportFile {
  readonly fileName: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

/** Where the files of sent emails are kept, and for how many days. */
export const AUTO_EMAIL_FILE_PREFIX = 'auto-email-report/';
export const AUTO_EMAIL_FILE_KEEP_DAYS = 7;

/** A file larger than the mail path carries is refused here, once, instead of failing at the mail server. */
function fileChecked(file: ReportFile): ReportFile {
  if (file.bytes.byteLength > EMAIL_ATTACHMENTS_MAX_BYTES)
    throw new AccountingError(
      'ACCOUNTING_AER_FILE_TOO_LARGE',
      'The report file is larger than an email carries.',
    );
  return file;
}

/** The export request of a row for today: a PDF is built with the print's own source (letter head), the others as a workbook. */
function requestOf(
  row: AutoEmailReportView,
  today: string,
): ReportExportRequest {
  return {
    report: row.report as ReportKey,
    filters: filtersFor(row, today),
    format: row.format === 'pdf' ? 'pdf' : 'xlsx',
  };
}

export interface AutoEmailCaller {
  readonly userId: string;
  readonly email?: string | null;
  /** May see and change every row (the accounting settings right); the others their own. */
  readonly all: boolean;
}

type Row = Record<string, unknown>;

function parseFilters(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(typeof raw === 'string' ? raw : '');
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function autoEmailView(row: Row): AutoEmailReportView {
  return {
    id: String(row.id),
    name: String(row.name),
    report: String(row.report),
    userId: String(row.userId),
    enabled: flag(row.enabled),
    sendIfData: flag(row.sendIfData),
    filters: parseFilters(row.filters),
    fromDateField: text(row.fromDateField),
    toDateField: text(row.toDateField),
    dynamicDatePeriod: text(row.dynamicDatePeriod),
    useFirstDayOfPeriod: flag(row.useFirstDayOfPeriod),
    emailTo: asString(row.emailTo),
    frequency: String(row.frequency),
    dayOfWeek: asString(row.dayOfWeek, 'monday'),
    format: String(row.format),
    description: text(row.description),
    lastSentOn: dateText(row.lastSentOn),
    createdAt: new Date(row.createdAt as string | Date).toISOString(),
    updatedAt: new Date(row.updatedAt as string | Date).toISOString(),
  };
}

export type SendResult =
  | { sent: true; queued: string[] }
  | { sent: false; reason: 'noData' | 'notConfigured' | 'switchedOff' };

export class AutoEmailReportService {
  constructor(private readonly deps: AutoEmailReportDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async list(
    caller: AutoEmailCaller,
    filter: { report?: string } = {},
  ): Promise<AutoEmailReportView[]> {
    let query = this.deps
      .connection()
      .query.selectFrom('autoEmailReports')
      .selectAll();
    if (!caller.all) query = query.where('userId', '=', caller.userId);
    if (filter.report) query = query.where('report', '=', filter.report);
    const rows = await query.orderBy('name', 'asc').execute<Row>();
    return rows.map(autoEmailView);
  }

  async get(
    caller: AutoEmailCaller,
    id: string,
  ): Promise<AutoEmailReportView | null> {
    const row = await this.deps
      .connection()
      .query.selectFrom('autoEmailReports')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!row) return null;
    const view = autoEmailView(row);
    return caller.all || view.userId === caller.userId ? view : null;
  }

  /** `validate` (auto_email_report.py:79 to 135) and `autoname`. */
  private async check(
    tx: DatabaseConnection,
    next: AutoEmailReportView,
    inserting: boolean,
  ): Promise<void> {
    const invalid = (
      reason: ConstructorParameters<typeof AccountingError>[0],
      message: string,
      field?: string,
    ) => new AccountingError(reason, message, field);
    if (!this.deps.reportKeys.includes(next.report))
      throw invalid(
        'ACCOUNTING_AER_REPORT',
        'This report cannot be emailed.',
        'report',
      );
    // validate_emails: one address on each line, every one valid.
    const addresses = addressesOf(next.emailTo);
    if (!addresses.length)
      throw invalid(
        'ACCOUNTING_AER_EMAIL_INVALID',
        'Enter at least one email address.',
        'emailTo',
      );
    for (const address of addresses)
      if (!isAddress(address))
        throw invalid(
          'ACCOUNTING_AER_EMAIL_INVALID',
          `${address} is not a valid email address.`,
          'emailTo',
        );
    // validate_report_count
    const enabled = await tx.query
      .selectFrom('autoEmailReports')
      .select(['id'])
      .where('userId', '=', next.userId)
      .where('enabled', '=', true)
      .execute<{ id: string }>();
    const others = enabled.filter((row) => row.id !== next.id).length;
    if (next.enabled && others + 1 > AUTO_EMAIL_MAX_PER_USER)
      throw invalid(
        'ACCOUNTING_AER_LIMIT',
        `Only ${AUTO_EMAIL_MAX_PER_USER} emailed reports are allowed per user.`,
      );
    void inserting;
    // The dynamic dates name two Date filters of the report.
    const dates = REPORT_DATE_FIELDS[next.report as ReportKey] ?? [];
    for (const field of [next.fromDateField, next.toDateField])
      if (field && !dates.includes(field))
        throw invalid(
          'ACCOUNTING_AER_DATE_FIELD',
          `${field} is not a date filter of this report.`,
          'fromDateField',
        );
    if (next.dynamicDatePeriod && (!next.fromDateField || !next.toDateField))
      throw invalid(
        'ACCOUNTING_AER_DATE_FIELD',
        'Choose the two date filters the period sets.',
        'fromDateField',
      );
    // validate_mandatory_fields: the saved filters are the ones the report asks for.
    const message = this.deps.checkFilters(
      next.report as ReportKey,
      filtersFor(next, todayOf(this.now())),
    );
    if (message) throw invalid('ACCOUNTING_AER_FILTERS', message, 'filters');
  }

  /** `autoname`: the report's name, with a number when the name is taken. */
  private async nameFor(tx: DatabaseConnection, base: string): Promise<string> {
    const taken = new Set(
      (
        await tx.query
          .selectFrom('autoEmailReports')
          .select(['name'])
          .where('name', 'like', `${base}%`)
          .execute<{ name: string }>()
      ).map((row) => row.name),
    );
    if (!taken.has(base)) return base;
    let n = 1;
    while (taken.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
  }

  async save(
    caller: AutoEmailCaller,
    input: AutoEmailReportInput,
    id?: string,
    reportTitle?: string,
  ): Promise<AutoEmailReportView> {
    const connection = this.deps.connection();
    return connection.transaction(async (tx) => {
      const before = id
        ? await tx.query
            .selectFrom('autoEmailReports')
            .selectAll()
            .where('id', '=', id)
            .executeTakeFirst<Row>()
        : undefined;
      if (id && !before)
        throw new AccountingError(
          'ACCOUNTING_AER_NOT_FOUND',
          'This email report does not exist.',
        );
      const previous = before ? autoEmailView(before) : undefined;
      if (previous && !caller.all && previous.userId !== caller.userId)
        throw new AccountingError(
          'ACCOUNTING_AER_NOT_FOUND',
          'This email report does not exist.',
        );
      const base: AutoEmailReportView = previous ?? {
        id: randomUUID(),
        name: '',
        report: '',
        userId: caller.userId,
        enabled: true,
        sendIfData: true,
        filters: {},
        fromDateField: null,
        toDateField: null,
        dynamicDatePeriod: null,
        useFirstDayOfPeriod: false,
        emailTo: caller.email ?? '',
        frequency: 'daily',
        dayOfWeek: 'monday',
        format: 'html',
        description: null,
        lastSentOn: null,
        createdAt: '',
        updatedAt: '',
      };
      const next: AutoEmailReportView = { ...base };
      for (const field of FIELDS) {
        if (!(field in input)) continue;
        const value = (input as Record<string, unknown>)[field];
        (next as unknown as Record<string, unknown>)[field] =
          field === 'filters'
            ? parseFilters(value)
            : typeof value === 'string'
              ? value.trim() || null
              : value;
      }
      if (!caller.all) next.userId = previous?.userId ?? caller.userId;
      // `use_first_day_of_period` only matters with a period other than Daily (depends_on).
      if (next.dynamicDatePeriod === null) next.useFirstDayOfPeriod = false;
      next.emailTo = addressesOf(next.emailTo).join('\n');
      await this.check(tx, next, !previous);
      if (!previous)
        next.name = await this.nameFor(tx, reportTitle?.trim() || next.report);
      const now = new Date();
      const values: Row = {
        name: next.name,
        report: next.report,
        userId: next.userId,
        enabled: next.enabled,
        sendIfData: next.sendIfData,
        filters: JSON.stringify(next.filters),
        fromDateField: next.fromDateField,
        toDateField: next.toDateField,
        dynamicDatePeriod: next.dynamicDatePeriod,
        useFirstDayOfPeriod: next.useFirstDayOfPeriod,
        emailTo: next.emailTo,
        frequency: next.frequency,
        dayOfWeek: next.dayOfWeek,
        format: next.format,
        description: next.description,
        updatedById: caller.userId,
        updatedAt: now,
      };
      if (previous)
        await tx.query
          .updateTable('autoEmailReports')
          .set(values)
          .where('id', '=', next.id)
          .execute();
      else
        await tx.query
          .insertInto('autoEmailReports')
          .values({
            id: next.id,
            ...values,
            createdById: caller.userId,
            createdAt: now,
          })
          .execute();
      const changes = diffFields(
        (previous ?? {}) as unknown as Record<string, unknown>,
        next as unknown as Record<string, unknown>,
        FIELDS,
      );
      if (Object.keys(changes).length)
        await this.deps.audit?.()?.record(tx, {
          category: 'admin',
          action: previous
            ? 'accounting.autoEmailReportUpdate'
            : 'accounting.autoEmailReportCreate',
          objectType: 'accounting.autoEmailReport',
          objectId: next.id,
          objectLabel: next.name,
          changes: { fields: changes },
        });
      return {
        ...next,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
    });
  }

  async remove(caller: AutoEmailCaller, id: string): Promise<boolean> {
    const row = await this.get(caller, id);
    if (!row) return false;
    await this.deps.connection().transaction(async (tx) => {
      await tx.query
        .deleteFrom('autoEmailReports')
        .where('id', '=', id)
        .execute();
      await this.deps.audit?.()?.record(tx, {
        category: 'admin',
        action: 'accounting.autoEmailReportDelete',
        objectType: 'accounting.autoEmailReport',
        objectId: id,
        objectLabel: row.name,
        changes: { fields: {} },
      });
    });
    return true;
  }

  /**
   * `get_report_content` and `send` (auto_email_report.py:164 and 279-307): the report's table for the filters of today, nothing
   * sent when it is empty and `sendIfData` is on, otherwise one email to every address. The HTML format carries the table in the
   * message; the other formats carry the title, the description and the date, and the report as a file attached
   * (`attachments = [{"fname": self.get_file_name(), "fcontent": data}]`). The file is kept on the drive and the message refers
   * to it (`ERP patch` of the notification providers: the queue holds the reference, a retry sends the same file); the sweep
   * deletes it after `AUTO_EMAIL_FILE_KEEP_DAYS` days.
   */
  async send(row: AutoEmailReportView, locale?: string): Promise<SendResult> {
    const mailer = this.deps.mailer();
    const refused = await mailer.canEmail('autoEmailReport');
    if (refused) return { sent: false, reason: refused };
    const t = await mailer.translator(locale);
    const today = todayOf(this.now());
    const source = await this.deps.exporter().source(requestOf(row, today), t);
    const rows: OutRow[] = [];
    for await (const line of source.rows()) rows.push(line);
    if (!rows.length && row.sendIfData)
      return { sent: false, reason: 'noData' };
    const when = `${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`;
    const html = reportHtml({
      title: row.name,
      description: row.description,
      when,
      source: row.format === 'html' ? source : null,
      rows,
    });
    const stored =
      row.format === 'html'
        ? null
        : await this.store(row, await this.fileOf(row, source, rows, today));
    try {
      const result = await mailer.emailReport({
        key: `${row.id}:${today}:${randomUUID()}`,
        referenceId: row.id,
        to: addressesOf(row.emailTo),
        subject: row.name,
        html,
        text: [row.name, row.description ?? '', when]
          .filter(Boolean)
          .join('\n'),
        ...(stored ? { attachments: [stored.ref] } : {}),
      });
      if ('refused' in result) {
        await this.drop(stored?.ref.file.key);
        return { sent: false, reason: result.refused };
      }
      return { sent: true, queued: result.queued };
    } catch (error) {
      await this.drop(stored?.ref.file.key);
      throw error;
    }
  }

  /**
   * `download` (auto_email_report.py:178 and `auto_email_report.js` "Download"): the report for today's filters as a file in the
   * saved format, the same file `send` attaches.
   */
  async download(
    row: AutoEmailReportView,
    locale?: string,
  ): Promise<ReportFile> {
    const t = await this.deps.mailer().translator(locale);
    const today = todayOf(this.now());
    const source = await this.deps.exporter().source(requestOf(row, today), t);
    const rows: OutRow[] = [];
    for await (const line of source.rows()) rows.push(line);
    return this.fileOf(row, source, rows, today);
  }

  /**
   * `get_report_content` and `get_file_name` (auto_email_report.py:164-230 and 238): the report in the saved format. XLSX and CSV
   * are the report's table, PDF the print of the report (`get_pdf`, landscape past 8 columns, the serial column counted), HTML
   * the message's table. The name is the report's with spaces and slashes turned to hyphens.
   */
  private async fileOf(
    row: AutoEmailReportView,
    origin: OutSource,
    rows: readonly OutRow[],
    today: string,
  ): Promise<ReportFile> {
    // The rows already read: a ledger is not read twice.
    const source: OutSource = {
      ...origin,
      async *rows() {
        yield* rows;
      },
    };
    const base = origin.title.replace(/ /gu, '-').replace(/[\\/\p{Cc}]/gu, '-');
    const tick = async () => undefined;
    if (row.format === 'csv') {
      let out = '';
      await writeCsv(
        (chunk) => void (out += chunk),
        source,
        defaultOptions('csv'),
        tick,
      );
      return fileChecked({
        fileName: `${base}.csv`,
        contentType: 'text/csv; charset=utf-8',
        bytes: Buffer.from(`\uFEFF${out}`),
      });
    }
    if (row.format === 'html') {
      return fileChecked({
        fileName: `${base}.html`,
        contentType: 'text/html; charset=utf-8',
        bytes: Buffer.from(
          reportHtml({
            title: row.name,
            description: row.description,
            when: today,
            source,
            rows,
          }),
        ),
      });
    }
    if (row.format === 'pdf') {
      const pdf = this.deps.pdf;
      if (!pdf)
        throw new AccountingError(
          'ACCOUNTING_AER_FILE_TOO_LARGE',
          'The PDF converter is not available.',
        );
      const visible = origin.columns.filter((column) => !column.hidden).length;
      let bytes: Uint8Array;
      try {
        bytes = await pdf(source, visible + 1 > 8 ? 'landscape' : 'portrait');
      } catch (error) {
        if (error instanceof PrintTooLarge)
          throw new AccountingError(
            'ACCOUNTING_AER_FILE_TOO_LARGE',
            `A PDF holds at most ${error.max} lines; choose Excel or narrow the filters.`,
          );
        throw error;
      }
      return fileChecked({
        fileName: `${base}.pdf`,
        contentType: 'application/pdf',
        bytes,
      });
    }
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(
      source.title.slice(0, 31).replace(/[\\/?*[\]:]/gu, ' ') || 'Report',
    );
    await writeSheet(sheet, source, defaultOptions('xlsx'), tick, false);
    return fileChecked({
      fileName: `${base}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes: new Uint8Array(await workbook.xlsx.writeBuffer()),
    });
  }

  /** Puts the file on the drive and returns the reference the message carries. */
  private async store(
    row: AutoEmailReportView,
    file: ReportFile,
  ): Promise<{ ref: AccountingMailAttachment }> {
    const files = this.deps.files?.();
    if (!files)
      throw new AccountingError(
        'ACCOUNTING_AER_FILE_TOO_LARGE',
        'The file storage is not available.',
      );
    const key = `${AUTO_EMAIL_FILE_PREFIX}${row.id}/${randomUUID()}`;
    await files.put(key, file.bytes);
    return {
      ref: {
        filename: file.fileName,
        contentType: file.contentType.split(';')[0],
        size: file.bytes.byteLength,
        file: { key },
      },
    };
  }

  private async drop(key: string | undefined): Promise<void> {
    if (key)
      await this.deps
        .files?.()
        .delete(key)
        .catch(() => undefined);
  }

  /**
   * The files the sent emails refer to are kept `AUTO_EMAIL_FILE_KEEP_DAYS` days (a Delivery may be retried for a while), then
   * deleted. Returns how many.
   */
  async pruneFiles(): Promise<number> {
    const files = this.deps.files?.();
    if (!files) return 0;
    const limit = this.now().getTime() - AUTO_EMAIL_FILE_KEEP_DAYS * 86_400_000;
    let removed = 0;
    let token: string | undefined;
    do {
      const page = await files.listAll(AUTO_EMAIL_FILE_PREFIX, {
        recursive: true,
        ...(token ? { paginationToken: token } : {}),
      });
      for (const entry of page.objects) {
        const object = entry as {
          key: string;
          isFile: boolean;
          getMetaData(): Promise<{ lastModified: Date }>;
        };
        if (!object.isFile) continue;
        const meta = await object.getMetaData();
        if (meta.lastModified.getTime() >= limit) continue;
        await files.delete(object.key);
        removed += 1;
      }
      token = page.paginationToken;
    } while (token);
    return removed;
  }

  /**
   * The sweep of the daily job (`send_daily`, `send_monthly`): every enabled row due today whose `lastSentOn` is not today is
   * claimed with one update (a row two processes both find goes to one of them), then sent; a failure is logged and the next
   * row carries on (`process_auto_email_report` catches and logs).
   */
  async sweep(
    log?: (message: string, error: unknown) => void,
  ): Promise<{ sent: number; failed: number }> {
    const today = todayOf(this.now());
    const connection = this.deps.connection();
    const rows = (
      await connection.query
        .selectFrom('autoEmailReports')
        .selectAll()
        .where('enabled', '=', true)
        .execute<Row>()
    ).map(autoEmailView);
    let sent = 0;
    let failed = 0;
    for (const row of rows) {
      if (!dueToday(row, today) || row.lastSentOn === today) continue;
      const claimed = await connection.query
        .updateTable('autoEmailReports')
        .set({ lastSentOn: today })
        .where('id', '=', row.id)
        .where((eb) =>
          eb.or([eb('lastSentOn', 'is', null), eb('lastSentOn', '<', today)]),
        )
        .execute();
      if (!claimed.updatedCount) continue;
      try {
        const result = await this.send(row);
        if (result.sent) sent += 1;
      } catch (error) {
        failed += 1;
        log?.(`Failed to send ${row.name} Auto Email Report`, error);
      }
    }
    await this.pruneFiles().catch((error: unknown) =>
      log?.('Failed to delete old Auto Email Report files', error),
    );
    return { sent, failed };
  }
}

export const autoEmailReportServiceToken: ServiceToken<AutoEmailReportService> =
  createServiceToken<AutoEmailReportService>('erp2.accounting.autoEmailReport');
