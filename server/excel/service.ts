import type { Closed } from '../features/closed.js';
import type {
  ReportExporter,
  ReportExportRequest,
} from '../accounting/reports/export.js';
import { assetReportTitle } from '../assets/reports-excel.js';
import { stockReportTitle } from '../stock/reports-excel.js';
import {
  defaultOptions,
  type OutOptions,
  type OutSource,
} from '../accounting/reports/output/model.js';
import {
  buildLogoXlsx,
  buildPrintWorkbook,
  PrintTooLarge,
  writeCsv,
  writeXlsx,
} from '../accounting/reports/output/writers.js';
import { isDrawn } from '../accounting/reports/fx-book-sheet.js';
import {
  payablesTitle,
  type PayablesExportRequest,
} from '../purchasing/payables-export.js';
import {
  receivablesTitle,
  type ReceivablesExportRequest,
} from '../sales/receivables-export.js';
import {
  purchaseReportTitle,
  type PurchaseReportExportRequest,
} from '../purchasing/buying-reports-export.js';
import {
  returnsTitle,
  type ReturnsExportRequest,
} from '../purchasing/return-export.js';
import {
  salesReturnsTitle,
  type SalesReturnsExportRequest,
} from '../sales/return-export.js';
import { createHash, randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';

import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type {
  Authorization,
  AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import ExcelJS from 'exceljs';

import {
  withAuditOrigin,
  type AuditGroupVisibility,
  type AuditQuery,
  type AuditService,
} from '../audit/service.js';
import {
  EDITABLE_STATUSES,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import {
  coerce,
  DocumentError,
  type DocumentWriteHooks,
  MAX_SCAN,
  type DocumentCaller,
  type DocumentFilterCondition,
  type DocumentRecord,
  type DocumentRefs,
  type DocumentService,
} from '../documents/service.js';
import { refusalWords } from '../documents/refusal-words.js';
import { normalizeSearch } from '../documents/search.js';
import type { NumberingService } from '../numbering/service.js';
import type { OrganizationService } from '../organization/service.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import {
  receiptCall,
  replayReceipt,
  runReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import { displayColumns, editColumns, type Titles } from './layout.js';
import {
  comparable,
  numberFormat,
  parseCell,
  plainCell,
  textOf,
  toCell,
  type ExcelColumn,
  type ExcelWords,
} from './values.js';

/**
 * Excel export and import (docs/design/permissions.md, "Xuất Excel" and "Nhập Excel"; build-plan.md, phase 12;
 * `.agents/rules/import-export.md`). Every read and write goes through the document service with the person's own
 * authorization, so the file holds exactly what they see and an import writes exactly what they could write by hand.
 */

export const EXCEL_SETTINGS = {
  id: 'erp.excel',
  actions: ['read', 'undo', 'update'],
} as const;

/** The default of "Mặc định tối đa 5.000 dòng mỗi lần; quản trị chỉnh được". */
export const DEFAULT_MAX_ROWS = 5000;
/** What an administrator may set it to. */
export const MAX_ROWS_LIMIT = 50_000;
/** The `typeKey` of an export of the audit trail. */
export const AUDIT_EXPORT = '@audit';
/** The `typeKey` of an export of an accounting report (`server/accounting/reports/export.ts`). */
export const REPORT_EXPORT = '@report';
/**
 * The `typeKey` of an export of a receivable report of Bán hàng (aging, customer ledger, customer summary). It is built by the
 * same table builder as an accounting report, but it must stay visible while Kế toán is off, which hides `@report`.
 */
export const SALES_REPORT_EXPORT = '@salesReports';
/** The reports of Bán hàng that may be exported, read under `sales.reports`. */
export const SALES_REPORT_KEYS = [
  'agingDetail',
  'agingSummary',
  'partyLedger',
  'partySummary',
] as const;
/** The `typeKey` of an export of a stock report (`server/stock/reports-excel.ts`, K3). */
export const STOCK_REPORT_EXPORT = '@stock-report';
/** The `typeKey` of an export of an equipment report (`server/assets/reports-excel.ts`, TS0). */
export const ASSET_REPORT_EXPORT = '@asset-report';

/** What an equipment report's export carries: the screen's filters, the words' language and the file (Excel, or PDF through the converter). */
export interface AssetExportRequest {
  readonly report: 'byLocation' | 'maintenanceDue';
  readonly filters: Record<string, string>;
  readonly language: 'vi' | 'en' | 'zh';
  readonly format: 'xlsx' | 'pdf';
}
/** The `typeKey` of the payables of Mua hàng (`server/purchasing/payables-export.ts`). */
export const PAYABLES_EXPORT = '@payables';
/** The `typeKey` of the receivables of Bán hàng (`server/sales/receivables-export.ts`). */
export const RECEIVABLES_EXPORT = '@receivables';
/** The `typeKey` of the returns of Mua hàng (`server/purchasing/return-export.ts`). */
export const RETURNS_EXPORT = '@purchaseReturns';
/** The `typeKey` of the returns of Bán hàng (`server/sales/return-export.ts`). */
export const SALES_RETURNS_EXPORT = '@salesReturns';
/** The `typeKey` of the reports of Mua hàng (`server/purchasing/buying-reports-export.ts`). */
export const PURCHASE_REPORT_EXPORT = '@purchaseReports';

/** What a stock report's export carries: the screen's filters and the ids the caller's view scope reaches (read when it is queued). */
export interface StockExportRequest {
  readonly report:
    | 'ledger'
    | 'balance'
    | 'book'
    | 'summary'
    | 'comparison'
    | 'variants'
    | 'batchBalance'
    | 'quality';
  readonly filters: Record<string, string>;
  readonly language: 'vi' | 'en' | 'zh';
  readonly reach: {
    readonly items: readonly string[] | null;
    readonly warehouses: readonly string[] | null;
  };
}
/** A PDF of a report holds at most this many lines (LibreOffice lays out each of them). */
const PDF_ROWS_MAX = 10_000;
/** A preview nobody confirmed is removed after a day; files of finished tasks after this many days. */
const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;
export const FILE_TTL_DAYS = 7;
/** How often a running task writes its progress. */
const PROGRESS_EVERY_MS = 700;

export type ExcelTaskKind = 'export' | 'import';
export type ExcelTaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'previewed'
  | 'undoing'
  | 'undone';

export type ExcelErrorReason =
  | 'TASK_NOT_FOUND'
  | 'ACTION_DENIED'
  | 'FILE_UNREADABLE'
  | 'FILE_LAYOUT'
  | 'FILE_EMPTY'
  | 'TOO_MANY_ROWS'
  | 'PDF_UNAVAILABLE'
  | 'FILE_TOO_LARGE'
  | 'NOT_PREVIEWED'
  | 'NOTHING_TO_IMPORT'
  | 'NOT_UNDOABLE'
  | 'FILE_GONE'
  | 'KEY_SCOPE_NOT_SUPPORTED'
  | 'INVALID_SETTING'
  | 'PREVIEW_EXPIRED';

/** An update's record changed since the preview: refused before anything is written. */
class ChangedSincePreview extends Error {}

export class ExcelError extends Error {
  constructor(
    readonly reason: ExcelErrorReason,
    message: string,
    readonly metadata?: Readonly<Record<string, string>>,
  ) {
    super(message);
    this.name = 'ExcelError';
  }
}

/** Why a row of an import is not imported, or a record not undone; the client and the error file name each one. */
export type ImportProblem =
  | 'MISSING_KEY'
  | 'DUPLICATE_IN_FILE'
  | 'DUPLICATE_KEY'
  | 'KEY_NOT_VISIBLE'
  | 'NOT_UPDATABLE'
  | 'NOT_EDITABLE'
  | 'TURNED_OFF'
  | 'CREATE_DENIED'
  | 'REQUIRED'
  | 'INVALID'
  | 'NOT_A_NUMBER'
  | 'NOT_A_WHOLE_NUMBER'
  | 'NOT_A_DATE'
  | 'NOT_A_DATETIME'
  | 'NOT_YES_NO'
  | 'TOO_LONG'
  | 'REF_NOT_FOUND'
  | 'UNIT_NOT_ALLOWED'
  | 'LINE_FAILED'
  | 'CHANGED_SINCE_PREVIEW'
  | 'REJECTED';

export type UndoProblem =
  | 'EDITED_SINCE'
  | 'DELETE_DENIED'
  | 'NOT_DRAFT'
  | 'SUBMITTED'
  | 'NOT_FOUND'
  | 'HAS_DESCENDANTS'
  | 'REJECTED';

export interface ExcelTask {
  readonly id: string;
  readonly kind: ExcelTaskKind;
  /** An import's number, "lần nhập #12"; null until it runs, and for exports. */
  readonly seq: number | null;
  readonly typeKey: string;
  readonly status: ExcelTaskStatus;
  readonly userId: string;
  readonly userName: string | null;
  readonly fileName: string | null;
  /** The written export, or the uploaded import file, can be downloaded. */
  readonly hasFile: boolean;
  readonly hasErrors: boolean;
  readonly total: number | null;
  readonly processed: number;
  readonly counts: Readonly<Record<string, number>>;
  /** Export: `mode`, `forEdit`. Import: `submitAfter`, `ignored` (columns of the file the import does not take). */
  readonly options: Readonly<Record<string, unknown>>;
  readonly message: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly undoneAt: string | null;
  readonly undoneById: string | null;
}

export interface PlanChange {
  readonly field: string;
  readonly before: unknown;
  readonly after: unknown;
}

export interface PlanLine {
  /** 1-based, as "Dòng 2". */
  readonly index: number;
  readonly kind: 'added' | 'changed' | 'removed';
  readonly changes: readonly PlanChange[];
}

export interface PlanProblem {
  /** The Excel row, as the person sees it in their file. */
  readonly row: number;
  readonly column?: string;
  readonly code: ImportProblem;
  readonly value?: string;
}

export type PlanOutcome = 'created' | 'updated' | 'unchanged' | 'failed';

/** One record of an import: a catalog row, or the rows of one reference number. */
export interface PlanItem {
  readonly index: number;
  readonly key: string | null;
  readonly rows: readonly number[];
  outcome: PlanOutcome;
  readonly recordId?: string;
  /** The number or code of the record it updates. */
  readonly label?: string;
  readonly changes: readonly PlanChange[];
  readonly lines?: readonly PlanLine[];
  errors: PlanProblem[];
}

interface PlanWrite {
  readonly values: Record<string, unknown>;
  readonly code?: string;
  readonly number?: string;
  readonly referenceNo?: string;
  readonly unitId?: string;
  /** The whole first line table as it should be, or undefined to leave the lines alone. */
  readonly lines?: Record<string, unknown>[];
  /** What the fields and lines were at the preview, for the record of the import and its undo. */
  readonly before?: Record<string, unknown>;
  readonly beforeLines?: Record<string, unknown>[];
  /** `updatedAt` of the record at the preview: a later one means it changed before the import ran. */
  readonly stamp?: string;
}

/** The longest a preview spends writing rows on trial. */
const TRIAL_BUDGET_MS = 5000;

/** Marks a parent that is another row of the same file, by its code. */
const IN_FILE = '@file:';

function inFileParent(
  type: DocumentType,
  item: StoredPlanItem,
): string | undefined {
  const value = type.tree
    ? item.write?.values[type.tree.parentField]
    : undefined;
  return typeof value === 'string' && value.startsWith(IN_FILE)
    ? value.slice(IN_FILE.length)
    : undefined;
}

/** The words another row of the file can name this one by. */
function refsOf(item: StoredPlanItem): string[] {
  return [item.key ?? '', textOf(item.write?.values.name)].filter(Boolean);
}

function refused(item: StoredPlanItem, problem: PlanProblem): StoredPlanItem {
  const { write: _write, lines: _lines, ...kept } = item;
  return { ...kept, outcome: 'failed', changes: [], errors: [problem] };
}

/** A child whose parent row of the file is itself not going in has no parent. */
function refuseOrphans(type: DocumentType, items: StoredPlanItem[]): void {
  if (!type.tree) return;
  for (let again = true; again;) {
    again = false;
    const going = new Set(
      items.flatMap((item) => (item.outcome === 'failed' ? [] : refsOf(item))),
    );
    for (const [at, item] of items.entries()) {
      const parent = inFileParent(type, item);
      if (!parent || item.outcome === 'failed' || going.has(parent)) continue;
      items[at] = refused(item, {
        row: item.rows[0],
        column: type.tree.parentField,
        code: 'REF_NOT_FOUND',
        value: parent,
      });
      again = true;
    }
  }
}

function parentsFirst(
  type: DocumentType,
  items: readonly StoredPlanItem[],
): StoredPlanItem[] {
  if (!type.tree) return [...items];
  const byRef = new Map(
    items.flatMap((item) => refsOf(item).map((ref) => [ref, item] as const)),
  );
  const out: StoredPlanItem[] = [];
  const seen = new Set<StoredPlanItem>();
  const place = (item: StoredPlanItem): void => {
    if (seen.has(item)) return;
    seen.add(item);
    const code = inFileParent(type, item);
    const parent = code ? byRef.get(code) : undefined;
    if (parent) place(parent);
    out.push(item);
  };
  items.forEach(place);
  return out;
}

/** Thrown at the end of a trial write so that its transaction rolls back. */
class TrialWrite extends Error {}

/** Why the server refused a planned record, in the codes of the preview and the error file. */
function refusalOf(
  type: DocumentType,
  item: PlanItem,
  error: unknown,
  locale: string,
  columns: readonly ExcelColumn[],
): PlanProblem {
  const field = error instanceof DocumentError ? error.field : undefined;
  return {
    row: item.rows[0],
    ...(error instanceof DocumentError && error.field
      ? { column: error.field }
      : {}),
    code:
      error instanceof DocumentError
        ? error.reason === 'NOT_EDITABLE'
          ? type.kind === 'catalog'
            ? 'TURNED_OFF'
            : 'NOT_EDITABLE'
          : error.reason === 'UNIT_NOT_ALLOWED'
            ? 'UNIT_NOT_ALLOWED'
            : 'REJECTED'
        : 'REJECTED',
    value:
      error instanceof Error
        ? refusalWords(
            error,
            locale,
            columns.find((column) => column.field === field)?.title,
          ).slice(0, 200)
        : undefined,
  };
}

interface StoredPlanItem extends PlanItem {
  readonly write?: PlanWrite;
}

interface StoredPlan {
  readonly typeKey: string;
  readonly columns: readonly ExcelColumn[];
  readonly line?: string;
  readonly items: StoredPlanItem[];
  /** How a person reads each id the changes hold: a catalog record's code and name, a unit's or a user's name. */
  readonly names?: Readonly<Record<string, string>>;
  /** Rows written once on trial, and rows left to the import because the trial ran out of time. */
  readonly tried?: number;
  readonly untried?: number;
  /** The cells of every data row by Excel row, for the error file. */
  readonly cells: Record<string, unknown[]>;
}

interface StoredIdentity {
  readonly principal: { readonly type: string; readonly id: string };
  readonly subjects?: readonly { readonly type: string; readonly id: string }[];
}

/** Who a task runs for: their identity as the request had it, their name, and their language. */
export interface ExcelActor {
  readonly authz: AuthorizationContext;
  readonly userId: string;
  readonly userName?: string;
  readonly account?: string;
}

export interface ExportRequest {
  /** `rows`: the ids picked; `page`: the page as shown; `all`: every match of the filter. */
  readonly mode: 'rows' | 'page' | 'all';
  readonly ids?: readonly string[];
  readonly filter?: readonly DocumentFilterCondition[];
  readonly sort?: readonly string[];
  readonly q?: string;
  readonly offset?: number;
  readonly limit?: number;
  /** The columns of the table, in order, with their titles. */
  readonly columns?: readonly {
    readonly field: string;
    readonly title?: string;
  }[];
  /** "Xuất để sửa": the import template's layout, with the data. */
  readonly forEdit?: boolean;
  readonly titles?: Titles;
  /** The type's title for the file name and the sheet. */
  readonly typeTitle?: string;
  readonly locale?: string;
}

export interface AuditExportRequest {
  readonly query: AuditQuery;
  readonly columns: readonly {
    readonly field: string;
    readonly title: string;
  }[];
  /** Words of codes (actions, categories, modules, results, sources) as the page shows them. */
  readonly labels?: Readonly<Record<string, string>>;
  readonly locale?: string;
}

export type Translate = (
  key: string,
  variables?: Record<string, string>,
) => string;

export interface ExcelNotice {
  readonly task: ExcelTask;
  readonly typeTitle: string;
  /** The translation key of the type's title, for a notice that has no title of its own. */
  readonly typeTitleKey?: string;
}

export interface ExcelDependencies {
  /** What is switched off. */
  readonly closed?: () => Promise<Closed>;
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly authorization: () => Authorization | undefined;
  readonly audit: () => AuditService | undefined;
  readonly users: () => UserAdministrationService | undefined;
  readonly organization: () => OrganizationService;
  readonly numbering: () => NumberingService | undefined;
  /** Writes the accounting reports (B9); without it a report export fails. */
  readonly reports?: () => ReportExporter | undefined;
  /** Builds the workbook of a stock report (K3); without it a stock report export fails. */
  /** Writes the payables of Mua hàng as `caller` sees them. */
  readonly payables?: (
    request: PayablesExportRequest,
    caller: DocumentCaller,
  ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>;
  /** Writes the receivables of Bán hàng as `caller` sees them. */
  readonly receivables?: (
    request: ReceivablesExportRequest,
    caller: DocumentCaller,
  ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>;
  /** Writes the returns of Mua hàng as `caller` sees them. */
  readonly returns?: (
    request: ReturnsExportRequest,
    caller: DocumentCaller,
  ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>;
  /** Writes the returns of Bán hàng as `caller` sees them. */
  readonly salesReturns?: (
    request: SalesReturnsExportRequest,
    caller: DocumentCaller,
  ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>;
  /** Writes a report of Mua hàng (open orders, history, analysis...) as `caller` sees it. */
  readonly purchaseReport?: (
    request: PurchaseReportExportRequest,
    caller: DocumentCaller,
  ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>;
  readonly stockReport?: (
    request: StockExportRequest,
    money: boolean,
  ) => Promise<{
    readonly bytes: Uint8Array;
    readonly name: string;
    readonly rows: number;
  }>;
  /** An equipment report as a workbook (no amount; right with Kế toán on or off). */
  readonly assetReport?: (request: AssetExportRequest) => Promise<{
    readonly bytes: Uint8Array;
    readonly name: string;
    readonly rows: number;
  }>;
  /** A report built as a workbook, turned into a PDF (LibreOffice, `server/print/renderer.ts`); without it a PDF fails. */
  readonly toPdf?: (bytes: Uint8Array) => Promise<Uint8Array>;
  /** The drive disk the files live on. */
  readonly disk: () => {
    put(key: string, contents: string | Uint8Array): Promise<void>;
    putStream(key: string, contents: NodeJS.ReadableStream): Promise<void>;
    getStream(key: string): Promise<NodeJS.ReadableStream>;
    getBytes(key: string): Promise<Uint8Array>;
    delete(key: string): Promise<void>;
    exists(key: string): Promise<boolean>;
  };
  readonly translator: (locale: string) => Promise<Translate>;
  /** Queues a task to run in the background (the jobs service); runs it at once without one. */
  readonly dispatch: (taskId: string) => Promise<void>;
  readonly notify?: (notice: ExcelNotice) => Promise<void>;
  readonly defaultLocale: string;
  readonly logger?: {
    warn(bindings: object, message: string): void;
    error(bindings: object, message: string): void;
  };
}

const LOCALES = ['vi-VN', 'en-US', 'zh-CN'];

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(textOf(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const json = <T>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string')
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  return value as T;
};

/** Plain JSON for the plan and the stored options: dates as ISO text. */
const plain = (value: unknown): unknown =>
  value instanceof Date ? value.toISOString() : value;

const keyText = (value: unknown) => {
  const text = plainCell(value);
  if (text === undefined || text === null) return '';
  return (
    text instanceof Date ? text.toISOString().slice(0, 10) : textOf(text)
  ).trim();
};

const safeName = (text: string) =>
  text
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- control characters are exactly what a file name must not hold.
    .replace(/[\\/:*?"<>|\u0000-\u001f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 80) || 'export';

const stamp = (date: Date) => {
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${local.getUTCFullYear()}${p(local.getUTCMonth() + 1)}${p(local.getUTCDate())}-${p(local.getUTCHours())}${p(local.getUTCMinutes())}`;
};

/** Called once an import of the type finished (B15: the statement import sets the closing balance and runs the bank rules). */
export type ImportListener = (
  taskId: string,
  counts: Record<string, number>,
) => Promise<void>;

export class ExcelService {
  constructor(private readonly deps: ExcelDependencies) {}

  /** The `typeKey`s of tasks that are not there while something is switched off (.agents/rules/features.md). */
  private async hiddenTypes(): Promise<string[]> {
    const off = await this.deps.closed?.();
    if (!off?.keys.length) return [];
    return [
      ...off.types,
      ...(off.has('accounting') ? [REPORT_EXPORT] : []),
      ...(off.has('stock') ? [STOCK_REPORT_EXPORT] : []),
      ...(off.has('fixedAssets') ? [ASSET_REPORT_EXPORT] : []),
    ];
  }

  /** The accounting reports' table builder, for the Auto Email Report (`accounting/auto-email-report.ts`). */
  reportExporter(): ReportExporter | undefined {
    return this.deps.reports?.();
  }

  /**
   * A report's table printed to PDF, as the report screen's PDF export does (the same workbook and converter); the Auto Email
   * Report attaches it. `PrintTooLarge` past `PDF_ROWS_MAX` lines.
   */
  async reportPdf(
    source: OutSource,
    orientation: 'portrait' | 'landscape',
  ): Promise<Uint8Array> {
    if (!this.deps.toPdf)
      throw new ExcelError(
        'PDF_UNAVAILABLE',
        'The PDF converter is not available.',
      );
    const built =
      isDrawn(source) && source.company
        ? await source.draw(source.company, PDF_ROWS_MAX)
        : await buildPrintWorkbook(
            source,
            { ...defaultOptions('pdf'), orientation },
            { company: '', printedAt: printedAt(new Date()) },
            PDF_ROWS_MAX,
          );
    return this.deps.toPdf(built.bytes);
  }

  private readonly importListeners = new Map<string, ImportListener[]>();
  private readonly undoByCancel = new Set<string>();

  /** B15: runs `listener` after each import of `typeKey` completes, before the notice. Returns the way to remove it. */
  useImportListener(typeKey: string, listener: ImportListener): () => void {
    const list = this.importListeners.get(typeKey) ?? [];
    list.push(listener);
    this.importListeners.set(typeKey, list);
    return () => {
      const at = list.indexOf(listener);
      if (at >= 0) list.splice(at, 1);
    };
  }

  /**
   * B15: the records an import of this type created are approved the moment they are made (the bank transactions of a statement),
   * so its undo cancels them where it would delete a draft. A cancel the lifecycle refuses is reported as `REJECTED`.
   */
  undoesByCancel(typeKey: string): () => void {
    this.undoByCancel.add(typeKey);
    return () => void this.undoByCancel.delete(typeKey);
  }

  private get connection() {
    return this.deps.database.connection();
  }

  // ---------------------------------------------------------------- tasks

  private toTask(row: Record<string, unknown>): ExcelTask {
    const options = json<Record<string, unknown>>(row.options, {});
    // The identity and the request a task runs with stay on the server.
    const {
      identity: _identity,
      request: _request,
      titles: _titles,
      labels: _labels,
      ...shown
    } = options;
    return {
      id: String(row.id),
      kind: row.kind as ExcelTaskKind,
      seq: row.seq === null || row.seq === undefined ? null : Number(row.seq),
      typeKey: String(row.typeKey),
      status: row.status as ExcelTaskStatus,
      userId: String(row.userId),
      userName: (row.userName as string | null) ?? null,
      fileName: (row.fileName as string | null) ?? null,
      hasFile: !!row.fileKey,
      hasErrors: !!row.errorFileKey,
      total:
        row.total === null || row.total === undefined
          ? null
          : Number(row.total),
      processed: Number(row.processed ?? 0),
      counts: json<Record<string, number>>(row.counts, {}),
      options: shown,
      message: (row.message as string | null) ?? null,
      createdAt: iso(row.createdAt) ?? new Date(0).toISOString(),
      startedAt: iso(row.startedAt),
      finishedAt: iso(row.finishedAt),
      undoneAt: iso(row.undoneAt),
      undoneById: (row.undoneById as string | null) ?? null,
    };
  }

  private async row(
    id: string,
    connection: DatabaseConnection = this.connection,
  ): Promise<Record<string, unknown> | undefined> {
    const rows = await connection.query
      .selectFrom('excelTasks')
      .selectAll()
      .where('id', '=', id)
      .execute<Record<string, unknown>>();
    const found = rows[0];
    if (found && (await this.hiddenTypes()).includes(String(found.typeKey)))
      return undefined;
    return found;
  }

  private async patch(
    id: string,
    values: Record<string, unknown>,
  ): Promise<void> {
    await this.connection.query
      .updateTable('excelTasks')
      .set(
        Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            key,
            value !== null &&
            typeof value === 'object' &&
            !(value instanceof Date)
              ? JSON.stringify(value)
              : value,
          ]),
        ),
      )
      .where('id', '=', id)
      .execute();
  }

  /** One task, for the person who ran it or someone who reads every task; 404 otherwise. */
  async get(
    id: string,
    viewer: { userId: string; readsAll: boolean },
  ): Promise<ExcelTask> {
    const row = await this.row(id);
    if (!row || (!viewer.readsAll && row.userId !== viewer.userId))
      throw new ExcelError('TASK_NOT_FOUND', `There is no task ${id}.`);
    return this.toTask(row);
  }

  /** The history: the person's own tasks, or everyone's for a reader of all; newest first. */
  async list(
    query: {
      readonly kind?: ExcelTaskKind;
      readonly typeKey?: string;
      readonly userId?: string;
      readonly limit?: number;
      readonly offset?: number;
    },
    viewer: { userId: string; readsAll: boolean },
  ): Promise<{ items: ExcelTask[]; total: number }> {
    let statement = this.connection.query.selectFrom('excelTasks');
    // A preview nobody confirmed is not history.
    statement = statement.where('status', '!=', 'previewed');
    if (!viewer.readsAll)
      statement = statement.where('userId', '=', viewer.userId);
    else if (query.userId)
      statement = statement.where('userId', '=', query.userId);
    if (query.kind) statement = statement.where('kind', '=', query.kind);
    if (query.typeKey)
      statement = statement.where('typeKey', '=', query.typeKey);
    const hidden = await this.hiddenTypes();
    if (hidden.length) statement = statement.where('typeKey', 'not in', hidden);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
    const rows = await statement
      .selectAll()
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      .offset(Math.max(query.offset ?? 0, 0))
      .execute<Record<string, unknown>>();
    const counted = await statement
      .select((eb) => [eb.fn.countAll().as('count')])
      .execute<{ count: number | string }>();
    return {
      items: rows.map((row) => this.toTask(row)),
      total: Number(counted[0]?.count ?? 0),
    };
  }

  private identityOf(actor: ExcelActor): StoredIdentity {
    const identity = actor.authz.identity;
    // A scoped API key narrows every check by functions that cannot be kept for the background run.
    if (identity.keyScope)
      throw new ExcelError(
        'KEY_SCOPE_NOT_SUPPORTED',
        'Exports and imports run in the background and need a session or an unscoped key.',
      );
    return {
      principal: { type: identity.principal.type, id: identity.principal.id },
      ...(identity.subjects
        ? {
            subjects: identity.subjects.map((item) => ({
              type: item.type,
              id: item.id,
            })),
          }
        : {}),
    };
  }

  /** The person a task runs for, rebuilt from the identity kept with it; their grants are read again now. */
  private actorOf(row: Record<string, unknown>): ExcelActor {
    const options = json<{ identity?: StoredIdentity; account?: string }>(
      row.options,
      {},
    );
    const authorization = this.deps.authorization();
    if (!authorization || !options.identity)
      throw new Error('The task has no identity to run with.');
    return {
      authz: authorization.for({
        principal: { ...options.identity.principal },
        ...(options.identity.subjects
          ? { subjects: [...options.identity.subjects] }
          : {}),
      }),
      userId: String(row.userId),
      ...(row.userName ? { userName: textOf(row.userName) } : {}),
      ...(options.account ? { account: options.account } : {}),
    };
  }

  /** Runs `work` as the person: their name on every audit row, their grants read once per task. */
  private as<T>(actor: ExcelActor, work: () => Promise<T>): Promise<T> {
    return requestTelemetryStore.run(
      {
        caller: () => ({
          userId: actor.userId,
          ...(actor.userName ? { userName: actor.userName } : {}),
          ...(actor.account ? { account: actor.account } : {}),
        }),
        requestId: randomUUID(),
      },
      work,
    );
  }

  private caller(actor: ExcelActor): DocumentCaller {
    return { authz: actor.authz, userId: actor.userId };
  }

  private locale(value: string | undefined): string {
    return value && LOCALES.includes(value) ? value : this.deps.defaultLocale;
  }

  private async words(
    locale: string,
  ): Promise<{ t: Translate; words: ExcelWords }> {
    const t = await this.deps.translator(locale);
    return {
      t,
      words: {
        yes: t('excel.values.yes'),
        no: t('excel.values.no'),
        status: (status) => t(`excel.status.${status}`),
      },
    };
  }

  // ---------------------------------------------------------------- settings

  async maxRows(): Promise<number> {
    const rows = await this.connection.query
      .selectFrom('excelSettings')
      .select(['value'])
      .where('key', '=', 'maxImportRows')
      .execute<{ value: unknown }>();
    const value = Number(json<unknown>(rows[0]?.value, DEFAULT_MAX_ROWS));
    return Number.isSafeInteger(value) && value > 0 ? value : DEFAULT_MAX_ROWS;
  }

  async settings(): Promise<{ maxImportRows: number; fileDays: number }> {
    return { maxImportRows: await this.maxRows(), fileDays: FILE_TTL_DAYS };
  }

  async saveSettings(
    input: { readonly maxImportRows: number },
    actor: { userId: string },
  ): Promise<{ maxImportRows: number; fileDays: number }> {
    const value = input.maxImportRows;
    if (!Number.isSafeInteger(value) || value < 1 || value > MAX_ROWS_LIMIT)
      throw new ExcelError(
        'INVALID_SETTING',
        `maxImportRows must be a whole number from 1 to ${MAX_ROWS_LIMIT}.`,
      );
    const before = await this.maxRows();
    await this.connection.transaction(async (tx) => {
      await tx.query
        .deleteFrom('excelSettings')
        .where('key', '=', 'maxImportRows')
        .execute();
      await tx.query
        .insertInto('excelSettings')
        .values({
          key: 'maxImportRows',
          value: JSON.stringify(value),
          updatedById: actor.userId,
          updatedAt: new Date(),
        })
        .execute();
      if (before !== value)
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'excel.settingsUpdate',
          objectType: 'excel.settings',
          objectId: 'maxImportRows',
          changes: { fields: { maxImportRows: { from: before, to: value } } },
        });
    });
    return this.settings();
  }

  // ---------------------------------------------------------------- files

  /** The file of a task to download: the export, the uploaded import, or the error file. */
  async file(
    id: string,
    which: 'file' | 'errors',
    viewer: { userId: string; readsAll: boolean },
  ): Promise<{ key: string; fileName: string }> {
    const row = await this.row(id);
    if (!row || (!viewer.readsAll && row.userId !== viewer.userId))
      throw new ExcelError('TASK_NOT_FOUND', `There is no task ${id}.`);
    const key = (which === 'file' ? row.fileKey : row.errorFileKey) as
      string | null;
    if (!key || !(await this.deps.disk().exists(key)))
      throw new ExcelError('FILE_GONE', 'The file is no longer kept.');
    const name = textOf(row.fileName) || 'export.xlsx';
    // The key on the default disk, not an open stream: the route answers Range and conditional requests from it
    // (`server/shared/file-transfer.ts`).
    return {
      key,
      fileName:
        which === 'errors' ? name.replace(/(\.xlsx)?$/u, '-errors.xlsx') : name,
    };
  }

  /**
   * Removes previews nobody confirmed after a day, and the files of tasks older than {@link FILE_TTL_DAYS} (the task
   * stays in the history, its download says the file is gone). Run by the hourly sweep.
   */
  async sweep(now = new Date()): Promise<{ previews: number; files: number }> {
    const previews = await this.connection.query
      .selectFrom('excelTasks')
      .select(['id', 'fileKey', 'planKey', 'errorFileKey'])
      .where('status', '=', 'previewed')
      .where('createdAt', '<', new Date(now.getTime() - PREVIEW_TTL_MS))
      .limit(500)
      .execute<Record<string, string | null>>();
    for (const row of previews) {
      await this.removeFiles([row.fileKey, row.planKey, row.errorFileKey]);
      await this.connection.query
        .deleteFrom('excelTasks')
        .where('id', '=', String(row.id))
        .execute();
    }
    const old = await this.connection.query
      .selectFrom('excelTasks')
      .select(['id', 'fileKey', 'planKey', 'errorFileKey'])
      .where('status', 'in', ['completed', 'failed', 'undone'])
      .where(
        'createdAt',
        '<',
        new Date(now.getTime() - FILE_TTL_DAYS * 24 * 60 * 60 * 1000),
      )
      .where((eb) =>
        eb.or([
          eb('fileKey', 'is not', null),
          eb('errorFileKey', 'is not', null),
        ]),
      )
      .limit(500)
      .execute<Record<string, string | null>>();
    for (const row of old) {
      // An import's plan stays: undo reads the records it wrote, not the plan.
      await this.removeFiles([row.fileKey, row.errorFileKey]);
      await this.patch(String(row.id), { fileKey: null, errorFileKey: null });
    }
    return { previews: previews.length, files: old.length };
  }

  private async removeFiles(keys: readonly (string | null | undefined)[]) {
    for (const key of keys)
      if (key)
        await this.deps
          .disk()
          .delete(key)
          .catch(() => undefined);
  }

  // ---------------------------------------------------------------- export

  private async createTask(
    kind: ExcelTaskKind,
    typeKey: string,
    actor: ExcelActor,
    values: {
      status: ExcelTaskStatus;
      fileName?: string;
      options: Record<string, unknown>;
      total?: number | null;
      /** An import's id, chosen before its files were stored under it, and those files. */
      id?: string;
      fileKey?: string;
      planKey?: string;
      errorFileKey?: string | null;
      counts?: Record<string, number>;
    },
    connection: DatabaseConnection = this.connection,
  ): Promise<string> {
    const id = values.id ?? randomUUID();
    await connection.query
      .insertInto('excelTasks')
      .values({
        id,
        kind,
        seq: null,
        typeKey,
        status: values.status,
        userId: actor.userId,
        userName: actor.userName ?? null,
        fileName: values.fileName ?? null,
        fileKey: values.fileKey ?? null,
        errorFileKey: values.errorFileKey ?? null,
        planKey: values.planKey ?? null,
        options: JSON.stringify({
          ...values.options,
          identity: this.identityOf(actor),
          ...(actor.account ? { account: actor.account } : {}),
        }),
        total: values.total ?? null,
        processed: 0,
        counts: JSON.stringify(values.counts ?? {}),
        message: null,
        createdAt: new Date(),
        startedAt: null,
        finishedAt: null,
        undoneAt: null,
        undoneById: null,
      })
      .execute();
    return id;
  }

  /**
   * "Xuất Excel" of a list (permissions.md, item 5): checks the `export` action, then queues the task. The file is
   * written in the background, page by page, so a large export grows memory by one page.
   */
  async startExport(
    actor: ExcelActor,
    typeKey: string,
    request: ExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    const documents = this.deps.documents();
    const type = documents.type(typeKey);
    await this.assertAction(actor, type, 'export');
    // "Xuất để sửa" is the import template with data: its columns are the ones the person may import, so it needs
    // `import` as the template does (the menu offers it only then).
    if (request.forEdit) await this.assertAction(actor, type, 'import');
    // After the actions were checked, which a replay needs as much as the first click; one click queues one export.
    const call = receiptCall(receipt, {
      operation: `excel.export:${type.key}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      // The first request committed the task; its hand-over may not have.
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    if ((await documents.viewScope(this.caller(actor), type)) === false)
      throw new ExcelError('ACTION_DENIED', `You may not view ${type.key}.`);
    // The list's own checks, now: a filter, sort or search the person may not use (a field of a hidden information
    // group, an unknown field) is refused as the list refuses it, before anything is queued, not as a failed task
    // later. Its count, when not capped, is the export's total, so the progress has a bar from the start.
    const probe =
      request.mode === 'rows'
        ? undefined
        : await documents.list(this.caller(actor), type.key, {
            ...(request.filter?.length ? { filter: request.filter } : {}),
            ...(request.sort?.length ? { sort: request.sort } : {}),
            ...(request.q ? { q: request.q } : {}),
            limit: 1,
            count: true,
          });
    const total =
      request.mode === 'rows'
        ? (request.ids?.length ?? 0)
        : probe?.total !== undefined && !probe.totalCapped
          ? request.mode === 'page'
            ? Math.max(
                0,
                Math.min(
                  request.limit ?? 20,
                  probe.total - (request.offset ?? 0),
                ),
              )
            : probe.total
          : null;
    const now = new Date();
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        type.key,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(request.typeTitle ?? type.key)}-${stamp(now)}.xlsx`,
          options: {
            mode: request.mode,
            forEdit: !!request.forEdit,
            request: { ...request, locale: this.locale(request.locale) },
          },
          total,
        },
        connection,
      ),
    );
  }

  /**
   * Writes a task (`write` returns its id) under the caller's receipt, then hands it to the jobs service, once: a
   * replay, or a race lost to the same key, answers the task the first request queued, and hands it over only when
   * that request's hand-over failed ({@link ensureDispatched}). The answer is the task as it was written, read in the
   * same transaction.
   */
  private async queueTask(
    call: ReceiptCall | undefined,
    write: (connection: DatabaseConnection) => Promise<string>,
  ): Promise<ExcelTask> {
    const task = await runReceipt(this.connection, call, async (connection) => {
      const id = await write(connection);
      return this.toTask((await this.row(id, connection))!);
    });
    await this.ensureDispatched(task.id);
    return task;
  }

  /**
   * Hands a waiting task (queued, or an undo) to the jobs service unless it has been: after the commit of the request
   * that wrote it, and again for a request answered from its receipt, which finds it still unclaimed only when the
   * first hand-over failed. `dispatchedAt` is claimed by a conditional update before the hand-over and released when
   * the hand-over throws, so two requests never queue a task twice and a failed one leaves it to the next retry.
   * A crash between the claim and the hand-over leaves the task waiting, as a crash before the hand-over always did.
   */
  private async ensureDispatched(id: string): Promise<void> {
    const claimed = await this.connection.query
      .updateTable('excelTasks')
      .set({ dispatchedAt: new Date() })
      .where('id', '=', id)
      .where('dispatchedAt', 'is', null)
      .where('status', 'in', ['queued', 'undoing'])
      .execute();
    if ((claimed.updatedCount ?? 1) === 0) return;
    try {
      await this.deps.dispatch(id);
    } catch (error) {
      await this.connection.query
        .updateTable('excelTasks')
        .set({ dispatchedAt: null })
        .where('id', '=', id)
        .execute();
      throw error;
    }
  }

  /** "Xuất Excel" of the audit trail: the filter of the list, every match, in the background. */
  async startAuditExport(
    actor: ExcelActor,
    request: AuditExportRequest,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'audit.events' },
      action: 'export',
    });
    const now = new Date();
    const id = await this.createTask('export', AUDIT_EXPORT, actor, {
      status: 'queued',
      fileName: `audit-${stamp(now)}.xlsx`,
      options: {
        mode: 'all',
        forEdit: false,
        request: {
          ...request,
          query: {
            ...request.query,
            ...(request.query.from ? { from: iso(request.query.from) } : {}),
            ...(request.query.to ? { to: iso(request.query.to) } : {}),
          },
          locale: this.locale(request.locale),
        },
      },
    });
    await this.ensureDispatched(id);
    return this.toTask((await this.row(id))!);
  }

  /** "Xuất Excel" of an accounting report: the filters of the screen, every row, in the background. */
  async startReportExport(
    actor: ExcelActor,
    request: ReportExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'accounting.reports' },
      action: 'view',
    });
    // One click queues one export, as a list's export does.
    const call = receiptCall(receipt, {
      operation: `excel.export:${REPORT_EXPORT}:${request.report}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const now = new Date();
    const locale = this.locale(request.locale);
    const { t } = await this.words(locale);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        REPORT_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(t(`accountingReports.reports.${request.report}`))}-${stamp(now)}.${request.format === 'csv' ? 'csv' : request.format === 'pdf' ? 'pdf' : 'xlsx'}`,
          options: {
            mode: 'all',
            forEdit: false,
            typeTitle: t(`accountingReports.reports.${request.report}`),
            request: { ...request, locale },
          },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of a receivable report of Bán hàng: the same builder, under `sales.reports`, customers only. */
  async startSalesReportExport(
    actor: ExcelActor,
    request: ReportExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'sales.reports' },
      action: 'view',
    });
    if (!(SALES_REPORT_KEYS as readonly string[]).includes(request.report))
      throw new ExcelError(
        'ACTION_DENIED',
        'This report is not one of Bán hàng.',
      );
    await this.assertExportOf(actor, [
      'salesInvoice',
      'salesOrder',
      'deliveryNote',
    ]);
    if (!(await this.deps.documents().seesMoney(this.caller(actor), 'price')))
      throw new ExcelError(
        'ACTION_DENIED',
        'You may not read the money of this report.',
      );
    const call = receiptCall(receipt, {
      operation: `excel.export:${SALES_REPORT_EXPORT}:${request.report}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const now = new Date();
    const locale = this.locale(request.locale);
    const { t } = await this.words(locale);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        SALES_REPORT_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(t(`accountingReports.reports.${request.report}`))}-${stamp(now)}.${request.format === 'csv' ? 'csv' : request.format === 'pdf' ? 'pdf' : 'xlsx'}`,
          options: {
            mode: 'all',
            forEdit: false,
            typeTitle: t(`accountingReports.reports.${request.report}`),
            request: { ...request, locale },
          },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of the payables, in the background like every export. */
  async startPayablesExport(
    actor: ExcelActor,
    request: PayablesExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'purchasing.reports' },
      action: 'view',
    });
    await this.assertExportOf(actor, ['purchaseInvoice']);
    if (!(await this.deps.documents().seesMoney(this.caller(actor), 'cost')))
      throw new ExcelError(
        'ACTION_DENIED',
        'You may not read the money of this report.',
      );
    const call = receiptCall(receipt, {
      operation: `excel.export:${PAYABLES_EXPORT}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = payablesTitle(request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        PAYABLES_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: { mode: 'all', forEdit: false, typeTitle: title, request },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of the receivables, in the background like every export. */
  async startReceivablesExport(
    actor: ExcelActor,
    request: ReceivablesExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'sales.reports' },
      action: 'view',
    });
    await this.assertExportOf(actor, ['salesInvoice']);
    if (!(await this.deps.documents().seesMoney(this.caller(actor), 'price')))
      throw new ExcelError(
        'ACTION_DENIED',
        'You may not read the money of this report.',
      );
    const call = receiptCall(receipt, {
      operation: `excel.export:${RECEIVABLES_EXPORT}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = receivablesTitle(request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        RECEIVABLES_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: { mode: 'all', forEdit: false, typeTitle: title, request },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of the returns of Mua hàng, in the background like every export. */
  async startReturnsExport(
    actor: ExcelActor,
    request: ReturnsExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await this.assertExportOf(actor, ['purchaseReceipt', 'purchaseInvoice']);
    const call = receiptCall(receipt, {
      operation: `excel.export:${RETURNS_EXPORT}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = returnsTitle(request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        RETURNS_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: { mode: 'all', forEdit: false, typeTitle: title, request },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of the returns of Bán hàng, in the background like every export. */
  async startSalesReturnsExport(
    actor: ExcelActor,
    request: SalesReturnsExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await this.assertExportOf(actor, ['deliveryNote', 'salesInvoice']);
    const call = receiptCall(receipt, {
      operation: `excel.export:${SALES_RETURNS_EXPORT}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = salesReturnsTitle(request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        SALES_RETURNS_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: { mode: 'all', forEdit: false, typeTitle: title, request },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of a report of Mua hàng, in the background like every export. */
  async startPurchaseReportExport(
    actor: ExcelActor,
    request: PurchaseReportExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'purchasing.reports' },
      action: 'view',
    });
    await this.assertExportOf(actor, [
      'purchaseOrder',
      'purchaseReceipt',
      'purchaseInvoice',
    ]);
    if (!(await this.deps.documents().seesMoney(this.caller(actor), 'cost')))
      throw new ExcelError(
        'ACTION_DENIED',
        'You may not read the money of this report.',
      );
    const call = receiptCall(receipt, {
      operation: `excel.export:${PURCHASE_REPORT_EXPORT}:${request.report}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = purchaseReportTitle(request);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        PURCHASE_REPORT_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: { mode: 'all', forEdit: false, typeTitle: title, request },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" of a stock report: the filters of the screen, in the background like every export. */
  async startStockExport(
    actor: ExcelActor,
    request: StockExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require(
      request.report === 'quality'
        ? // The quality summary is read as the view of the check, as on its screen.
          {
            resource: { type: 'composite', id: 'doc.qualityInspection' },
            action: 'view',
          }
        : {
            resource: {
              type: 'settings',
              id:
                request.report === 'comparison'
                  ? 'stock.comparison'
                  : 'stock.ledger',
            },
            action: 'read',
          },
    );
    await this.assertExportOf(actor, [
      request.report === 'quality' ? 'qualityInspection' : 'item',
    ]);
    const call = receiptCall(receipt, {
      operation: `excel.export:${STOCK_REPORT_EXPORT}:${request.report}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = stockReportTitle(request.report, request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        STOCK_REPORT_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.xlsx`,
          options: {
            mode: 'all',
            forEdit: false,
            typeTitle: title,
            request,
          },
        },
        connection,
      ),
    );
  }

  /** "Xuất Excel" or "In" (PDF) of an equipment report: the filters of the screen, in the background like every export. */
  async startAssetExport(
    actor: ExcelActor,
    request: AssetExportRequest,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    await actor.authz.require({
      resource: { type: 'settings', id: 'assets.reports' },
      action: 'view',
    });
    await this.assertExportOf(actor, ['asset']);
    const call = receiptCall(receipt, {
      operation: `excel.export:${ASSET_REPORT_EXPORT}:${request.report}:${request.format}`,
      input: request,
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(prior.data.id);
      return prior.data;
    }
    const title = assetReportTitle(request.report, request.language);
    return this.queueTask(call, async (connection) =>
      this.createTask(
        'export',
        ASSET_REPORT_EXPORT,
        actor,
        {
          status: 'queued',
          fileName: `${safeName(title)}-${stamp(new Date())}.${request.format}`,
          options: {
            mode: 'all',
            forEdit: false,
            typeTitle: title,
            request,
          },
        },
        connection,
      ),
    );
  }

  /**
   * The columns of an accounting report's table for the filters of a screen ("Pick columns" of ERPNext's print view). Builds
   * the table the way an export does and gives its titles; no row is written.
   */
  async reportColumns(
    actor: ExcelActor,
    request: ReportExportRequest,
    permission = 'accounting.reports',
  ): Promise<{
    readonly title: string;
    readonly tree: boolean;
    readonly columns: readonly { key: string; label: string }[];
  }> {
    await actor.authz.require({
      resource: { type: 'settings', id: permission },
      action: 'view',
    });
    if (
      permission === 'sales.reports' &&
      !(SALES_REPORT_KEYS as readonly string[]).includes(request.report)
    )
      throw new ExcelError(
        'ACTION_DENIED',
        'This report is not one of Bán hàng.',
      );
    const exporter = this.deps.reports?.();
    if (!exporter) throw new Error('The accounting reports are not available.');
    const { t } = await this.words(this.locale(request.locale));
    const source = await exporter.source(request, t);
    return {
      title: source.title,
      tree: source.tree,
      columns: source.columns
        .filter((column) => !column.hidden)
        .map((column) => ({ key: column.key, label: column.label })),
    };
  }

  /** A report has no export right of its own: it needs the one of a type it tells about. */
  private async assertExportOf(
    actor: ExcelActor,
    keys: readonly string[],
  ): Promise<void> {
    const documents = this.deps.documents();
    for (const key of keys) {
      const type = documents.type(key);
      const decision = await actor.authz.authorize({
        resource: { type: 'composite', id: type.compositeId },
        action: 'export',
      });
      if (decision.effect !== 'deny') return;
    }
    throw new ExcelError(
      'ACTION_DENIED',
      `You may not export ${keys.join(' or ')}.`,
    );
  }

  private async assertAction(
    actor: ExcelActor,
    type: DocumentType,
    action: string,
  ) {
    const decision = await actor.authz.authorize({
      resource: { type: 'composite', id: type.compositeId },
      action,
    });
    if (decision.effect === 'deny')
      throw new ExcelError(
        'ACTION_DENIED',
        `You may not ${action} ${type.key}.`,
      );
  }

  /** Runs a queued task: an export, an import, or an undo. Called by the job; safe to call again after a crash. */
  async run(
    id: string,
    progress?: (percent: number) => Promise<void>,
  ): Promise<void> {
    const row = await this.row(id);
    if (!row) return;
    const status = row.status as ExcelTaskStatus;
    if (status !== 'queued' && status !== 'running' && status !== 'undoing')
      return;
    const actor = this.actorOf(row);
    try {
      await this.as(actor, async () => {
        if (row.kind === 'export') await this.runExport(row, actor, progress);
        else if (status === 'undoing') await this.runUndo(row, actor, progress);
        else await this.runImport(row, actor, progress);
      });
    } catch (error) {
      this.deps.logger?.error(
        { taskId: id, error: (error as Error).message },
        'excel task failed',
      );
      await this.patch(id, {
        status: status === 'undoing' ? 'completed' : 'failed',
        message: String((error as Error).message ?? error).slice(0, 1000),
        finishedAt: new Date(),
      });
      await this.notifyFinished(id);
    }
  }

  private progress(
    id: string,
    total: () => number | null,
    report?: (percent: number) => Promise<void>,
  ) {
    let last = 0;
    return async (processed: number, force = false) => {
      // Called after every page (export) and every record (import, undo). On SQLite the driver is synchronous, so a
      // task that only awaits queries never lets the event loop take another request: a 100 000-row export held
      // every request for its whole minute. Yielding here bounds the wait to one page or one record.
      await yieldToEventLoop();
      const now = Date.now();
      if (!force && now - last < PROGRESS_EVERY_MS) return;
      last = now;
      await this.patch(id, { processed });
      const all = total();
      if (report && all)
        await report(Math.min(99, Math.floor((processed / all) * 100))).catch(
          () => undefined,
        );
    };
  }

  private async runExport(
    row: Record<string, unknown>,
    actor: ExcelActor,
    report?: (percent: number) => Promise<void>,
  ): Promise<void> {
    const id = String(row.id);
    const options = json<{ request: ExportRequest & AuditExportRequest }>(
      row.options,
      {
        request: { mode: 'all' } as ExportRequest & AuditExportRequest,
      },
    );
    const request = options.request;
    if (row.typeKey === STOCK_REPORT_EXPORT) {
      await this.runStockReport(
        row,
        id,
        actor,
        request as unknown as StockExportRequest,
      );
      return;
    }
    if (row.typeKey === ASSET_REPORT_EXPORT) {
      await this.runAssetReport(
        row,
        id,
        actor,
        request as unknown as AssetExportRequest,
      );
      return;
    }
    if (row.typeKey === PAYABLES_EXPORT) {
      await this.runPayables(
        row,
        id,
        actor,
        request as unknown as PayablesExportRequest,
      );
      return;
    }
    if (row.typeKey === RECEIVABLES_EXPORT) {
      await this.runReceivables(
        row,
        id,
        actor,
        request as unknown as ReceivablesExportRequest,
      );
      return;
    }
    if (row.typeKey === PURCHASE_REPORT_EXPORT) {
      await this.runPurchaseReport(
        row,
        id,
        actor,
        request as unknown as PurchaseReportExportRequest,
      );
      return;
    }
    if (row.typeKey === RETURNS_EXPORT) {
      await this.runReturns(
        row,
        id,
        actor,
        request as unknown as ReturnsExportRequest,
        this.deps.returns,
      );
      return;
    }
    if (row.typeKey === SALES_RETURNS_EXPORT) {
      await this.runReturns(
        row,
        id,
        actor,
        request as unknown as SalesReturnsExportRequest,
        this.deps.salesReturns,
      );
      return;
    }
    const isReport = row.typeKey === REPORT_EXPORT;
    if (isReport || row.typeKey === SALES_REPORT_EXPORT) {
      await this.runReport(
        row,
        id,
        actor,
        request as unknown as ReportExportRequest,
        report,
        isReport ? 'accounting.reports' : 'sales.reports',
      );
      return;
    }
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const key = `excel/exports/${id}.xlsx`;
    const stream = new PassThrough();
    const upload = this.deps.disk().putStream(key, stream);
    // A write that fails while the workbook is still being produced would be an unhandled rejection (it is awaited
    // only afterwards) and end the process; the later await still throws it.
    upload.catch(() => undefined);
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream,
      useStyles: true,
      useSharedStrings: false,
    });
    let rows: number;
    try {
      rows =
        row.typeKey === AUDIT_EXPORT
          ? await this.writeAudit(workbook, id, actor, request, report)
          : await this.writeDocuments(
              workbook,
              id,
              String(row.typeKey),
              actor,
              request,
              report,
            );
      await workbook.commit();
    } catch (error) {
      stream.destroy(error as Error);
      await upload.catch(() => undefined);
      await this.removeFiles([key]);
      throw error;
    }
    await upload;
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: row.typeKey === AUDIT_EXPORT ? 'audit.export' : 'excel.export',
        objectType:
          row.typeKey === AUDIT_EXPORT ? 'audit.events' : String(row.typeKey),
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: {
          details: {
            mode: request.mode,
            forEdit: !!request.forEdit,
            rows,
            ...(request.filter?.length ? { filter: request.filter } : {}),
            ...(request.q ? { q: request.q } : {}),
          },
        },
      });
    await this.notifyFinished(id);
  }

  /** Header rows of a sheet: a hidden row of field keys (what an import reads), the titles, and the guidance. */
  private writeHeader(
    sheet: ExcelJS.Worksheet,
    columns: readonly ExcelColumn[],
    edit: boolean,
    t: Translate,
    words: ExcelWords,
  ) {
    sheet.columns = columns.map((column) => ({
      key: column.key,
      width: Math.min(
        Math.max(column.title.length + 4, column.kind === 'text' ? 40 : 14),
        60,
      ),
      ...(numberFormat(column)
        ? { style: { numFmt: numberFormat(column) } }
        : {}),
    }));
    if (edit) {
      const keys = sheet.addRow(columns.map((column) => column.key));
      keys.hidden = true;
      keys.commit?.();
    }
    const titles = sheet.addRow(
      columns.map((column) =>
        edit && column.required ? `${column.title} *` : column.title,
      ),
    );
    titles.font = { bold: true };
    titles.commit?.();
    if (edit) {
      const guide = sheet.addRow(
        columns.map((column) => this.guidance(column, t, words)),
      );
      guide.font = { italic: true, color: { argb: 'FF6B7280' } };
      guide.alignment = { wrapText: true, vertical: 'top' };
      guide.commit?.();
    }
  }

  /** The guidance under a column: required or not, then the form a value takes. */
  private guidance(
    column: ExcelColumn,
    t: Translate,
    words: ExcelWords,
  ): string {
    const need = column.isKey
      ? t(
          column.field === 'code'
            ? 'excel.guide.code'
            : 'excel.guide.reference',
        )
      : column.required
        ? t('excel.guide.required')
        : t('excel.guide.optional');
    const form = column.ref
      ? t(column.ref === 'unit' ? 'excel.guide.unit' : 'excel.guide.user')
      : column.catalog
        ? t('excel.guide.catalog')
        : column.options
          ? t('excel.guide.choice', {
              values: column.options
                .map((value) => column.labels?.[value] ?? value)
                .join(', '),
            })
          : column.kind === 'boolean'
            ? t('excel.guide.boolean', { yes: words.yes, no: words.no })
            : column.kind === 'date'
              ? t('excel.guide.date')
              : column.kind === 'datetime'
                ? t('excel.guide.datetime')
                : column.kind === 'integer'
                  ? t('excel.guide.integer')
                  : column.kind === 'decimal'
                    ? t('excel.guide.decimal')
                    : column.maxLength
                      ? t('excel.guide.text', { max: String(column.maxLength) })
                      : t('excel.guide.textFree');
    return `${need}. ${form}`;
  }

  /**
   * Lists on the columns with fixed values of an editable sheet: "Có / Không", or a choice field's values
   * (permissions.md, "Trường có giá trị cố định").
   */
  private addLists(
    sheet: ExcelJS.Worksheet,
    columns: readonly ExcelColumn[],
    words: ExcelWords,
    firstRow: number,
  ) {
    const validations = (
      sheet as unknown as {
        dataValidations?: {
          add(range: string, value: ExcelJS.DataValidation): void;
        };
      }
    ).dataValidations;
    if (!validations) return;
    columns.forEach((column, index) => {
      const list =
        column.kind === 'boolean'
          ? [words.yes, words.no]
          : column.options?.map((value) => column.labels?.[value] ?? value);
      // Excel's inline list is split at commas and holds 255 characters; a longer one would break the file.
      if (
        !list ||
        list.some((item) => item.includes(',')) ||
        list.join(',').length > 253
      )
        return;
      const letter = columnLetter(index + 1);
      validations.add(`${letter}${firstRow}:${letter}${firstRow + 100_000}`, {
        type: 'list',
        allowBlank: true,
        formulae: [`"${list.join(',')}"`],
      });
    });
  }

  private async writeDocuments(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    id: string,
    typeKey: string,
    actor: ExcelActor,
    request: ExportRequest,
    report?: (percent: number) => Promise<void>,
  ): Promise<number> {
    const documents = this.deps.documents();
    const caller = this.caller(actor);
    const type = documents.type(typeKey);
    // The person's grants are read again now: an export allowed when queued may be refused when it runs.
    await this.assertAction(actor, type, 'export');
    const { t, words } = await this.words(this.locale(request.locale));
    const titles = request.titles ?? {};
    let columns: ExcelColumn[];
    if (request.forEdit) {
      const access = await documents.fieldAccess(caller, typeKey);
      columns = editColumns(type, access.writable, access.lineFields, titles, {
        manualNumber: await this.manualNumber(type),
        keyTitle: t(
          type.kind === 'catalog'
            ? 'excel.columns.code'
            : 'excel.columns.referenceNo',
        ),
        numberTitle: t('excel.columns.number'),
        unitTitle: t('excel.columns.unitId'),
      });
    } else {
      const description = await documents.describe(caller, typeKey);
      columns = displayColumns(
        type,
        description.fields,
        request.columns ?? [],
        titles,
      );
    }
    const sheet = workbook.addWorksheet(
      safeName(request.typeTitle ?? type.key).slice(0, 31),
      frozen(request.forEdit ? 3 : 1),
    );
    this.writeHeader(sheet, columns, !!request.forEdit, t, words);
    if (request.forEdit) this.addLists(sheet, columns, words, 4);
    const usernames = new Map<string, string>();
    const names =
      (refs: DocumentRefs) => (ref: 'user' | 'unit', value: string) => {
        if (request.forEdit)
          return ref === 'user' ? (usernames.get(value) ?? value) : value;
        return (
          (ref === 'user' ? refs.users[value] : refs.units[value]) ?? value
        );
      };
    /** A catalog record as a cell: its code where the file is edited and imported again, else its name. */
    const catalogNames =
      (refs: DocumentRefs) => (catalog: string, value: string) => {
        const label = refs.catalogs[catalog]?.[value];
        return (
          (request.forEdit ? label?.code : (label?.name ?? label?.code)) ??
          value
        );
      };
    const lineKey = request.forEdit
      ? columns.find((column) => column.line)?.line
      : undefined;
    let written = 0;
    const tick = this.progress(
      id,
      () => (request.mode === 'rows' ? (request.ids?.length ?? null) : null),
      report,
    );
    // One style object per column, given to every cell of it: exceljs keys the styles it has seen by object, so the
    // style of a cell is looked up instead of rendered and compared again for each of the 100 000 x columns cells.
    const styles = columns.map((column) => {
      const numFmt = numberFormat(column);
      return numFmt ? { numFmt } : {};
    });
    /** A header cell; a type's "Hoàn thành" may be read by one of its fields (`completedBy`). */
    const headerCell = (
      column: ExcelColumn,
      item: Readonly<Record<string, unknown>>,
      name: Parameters<typeof toCell>[3],
      catalogName: Parameters<typeof toCell>[4],
    ) => {
      const by = type.completedBy?.field;
      const value = by ? item[by] : undefined;
      return column.kind === 'status' &&
        item.status === 'completed' &&
        typeof value === 'string' &&
        type.completedBy?.titles[value]
        ? t(`excel.completed.${type.key}.${value}`)
        : toCell(column, item[column.field], words, name, catalogName);
    };
    const addRow = (values: unknown[]) => {
      const row = sheet.addRow(values);
      row.eachCell((cell, at) => {
        cell.style = styles[at - 1]!;
      });
      row.commit();
    };
    const writePage = async (
      items: readonly DocumentRecord[],
      refs: DocumentRefs,
    ) => {
      // Lets the read of the next page reach the database before this one is written: writing is synchronous, so
      // without it that read would only be sent once the whole page was done.
      await yieldToEventLoop();
      if (request.forEdit) await this.loadUsernames(items, columns, usernames);
      const lines =
        lineKey && items.length
          ? await documents.process.readLines(
              this.connection,
              type,
              items.map((item) => String(item.id)),
            )
          : undefined;
      const name = names(refs);
      const catalogName = catalogNames(refs);
      // The page's refs name what the records hold, not what their lines do.
      const lineName =
        lines && columns.some((column) => column.line && column.catalog)
          ? catalogNames(
              await documents.refsFor(
                typeKey,
                items.map((item) => ({
                  lines: lines.get(String(item.id)) ?? {},
                })),
              ),
            )
          : catalogName;
      for (const item of items) {
        const own = lines?.get(String(item.id))?.[lineKey!] ?? [];
        if (request.forEdit && lineKey && own.length)
          own.forEach((line, index) => {
            const values = columns.map((column) =>
              column.line
                ? toCell(column, line[column.field], words, name, lineName)
                : index === 0 || column.isKey
                  ? headerCell(column, item, name, catalogName)
                  : null,
            );
            addRow(values);
          });
        else
          addRow(
            columns.map((column) =>
              column.line ? null : headerCell(column, item, name, catalogName),
            ),
          );
        written += 1;
      }
      await tick(written);
    };
    const base = {
      ...(request.filter ? { filter: request.filter } : {}),
      ...(request.sort?.length ? { sort: request.sort } : {}),
      ...(request.q ? { q: request.q } : {}),
    };
    // Pages by id, the next one read while this one is written (on PostgreSQL the read waits on the database while
    // the file is being built; SQLite's driver is synchronous, so there it changes nothing).
    const byIds = async (ids: readonly string[]) => {
      const read = (at: number) => {
        const pending = documents.list(
          caller,
          typeKey,
          { ...base, ids: ids.slice(at, at + 200), limit: 200 },
          { scan: true },
        );
        // Awaited below; this keeps a failure while the previous page is written from going unhandled.
        pending.catch(() => undefined);
        return pending;
      };
      let next = ids.length ? read(0) : undefined;
      for (let at = 0; next; at += 200) {
        const page = await next;
        next = at + 200 < ids.length ? read(at + 200) : undefined;
        await writePage(page.items, page.refs);
      }
    };
    if (request.mode === 'rows') {
      await byIds([...new Set(request.ids ?? [])]);
    } else if (request.mode === 'page') {
      const page = await documents.list(caller, typeKey, {
        ...base,
        limit: Math.min(request.limit ?? 20, 200),
        offset: request.offset ?? 0,
      });
      await writePage(page.items, page.refs);
    } else if (request.q && !request.sort?.length)
      // A ranked search builds its order page by page: read it by offset.
      for (let offset = 0; ; offset += MAX_SCAN) {
        const page = await documents.list(
          caller,
          typeKey,
          { ...base, limit: MAX_SCAN, offset },
          { scan: true },
        );
        await writePage(page.items, page.refs);
        if (page.items.length < MAX_SCAN) break;
      }
    else {
      // Every id in order once, then the rows by id a page at a time: reading by offset sorted the whole table again
      // for every page (60 s for 100 000 rows on SQLite, each page holding the event loop for up to 0.9 s).
      const ids = (
        await documents.list(caller, typeKey, base, { idsOnly: true })
      ).items.map((item) => String(item.id));
      await tick(0);
      // 200 ids a read: `list` takes no more (an OR of 1 000 ids is past SQLite's expression depth).
      await byIds(ids);
    }
    sheet.commit();
    await tick(written, true);
    return written;
  }

  /** Usernames (else emails) of the people an editable export names, read once per page. */
  private async loadUsernames(
    items: readonly DocumentRecord[],
    columns: readonly ExcelColumn[],
    known: Map<string, string>,
  ) {
    const users = this.deps.users();
    if (!users) return;
    const ids = new Set<string>();
    for (const column of columns)
      if (column.ref === 'user' && !column.line)
        for (const item of items) {
          const value = item[column.field];
          if (typeof value === 'string' && value && !known.has(value))
            ids.add(value);
        }
    const list = [...ids];
    for (let at = 0; at < list.length; at += 100) {
      const page = await users.list({
        userIds: list.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items)
        known.set(user.id, user.username || user.email);
    }
  }

  /** A stock report as a workbook (K3). The permission is read again when the task runs; the reach is the one read when it was queued. */
  private async runStockReport(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: StockExportRequest,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const build = this.deps.stockReport;
    if (!build) throw new Error('The stock reports are not available.');
    await actor.authz.require({
      resource: {
        type: 'settings',
        id:
          request.report === 'comparison' ? 'stock.comparison' : 'stock.ledger',
      },
      action: 'read',
    });
    const key = `excel/exports/${id}.xlsx`;
    let rows: number;
    try {
      const money = await this.deps
        .documents()
        .seesMoney(this.caller(actor), 'cost');
      const file = await build(request, money);
      rows = file.rows;
      await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType: 'stock.reports',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: {
          details: { report: request.report, rows, filters: request.filters },
        },
      });
    await this.notifyFinished(id);
  }

  /** An equipment report as a workbook, or as a PDF of it. The permission is read again when the task runs. */
  private async runAssetReport(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: AssetExportRequest,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const build = this.deps.assetReport;
    if (!build) throw new Error('The equipment reports are not available.');
    await actor.authz.require({
      resource: { type: 'settings', id: 'assets.reports' },
      action: 'view',
    });
    const key = `excel/exports/${id}.${request.format}`;
    let rows: number;
    try {
      const file = await build(request);
      rows = file.rows;
      if (request.format === 'pdf') {
        if (!this.deps.toPdf)
          throw new ExcelError(
            'PDF_UNAVAILABLE',
            'The PDF converter is not available.',
          );
        if (rows > PDF_ROWS_MAX)
          throw new ExcelError(
            'TOO_MANY_ROWS',
            `A PDF holds at most ${PDF_ROWS_MAX} lines; export the report to Excel instead.`,
          );
        await this.deps.disk().put(key, await this.deps.toPdf(file.bytes));
      } else await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType: 'assets.reports',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: {
          details: {
            report: request.report,
            format: request.format,
            rows,
            filters: request.filters,
          },
        },
      });
    await this.notifyFinished(id);
  }

  private async runPurchaseReport(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: PurchaseReportExportRequest,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const build = this.deps.purchaseReport;
    if (!build) throw new Error('The purchase report export is not available.');
    await actor.authz.require({
      resource: { type: 'settings', id: 'purchasing.reports' },
      action: 'view',
    });
    const key = `excel/exports/${id}.xlsx`;
    let rows: number;
    try {
      // What the person may read is read again now, inside the builder.
      const file = await build(request, this.caller(actor));
      rows = file.rows;
      await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType: 'purchaseInvoice',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: { details: { rows, filters: { ...request } } },
      });
    await this.notifyFinished(id);
  }

  private async runReturns<Request>(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: Request,
    build:
      | ((
          request: Request,
          caller: DocumentCaller,
        ) => Promise<{ readonly rows: number; readonly bytes: Uint8Array }>)
      | undefined,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    if (!build) throw new Error('The returns export is not available.');
    const key = `excel/exports/${id}.xlsx`;
    let rows: number;
    try {
      // What the person may read is read again now, inside the builder.
      const file = await build(request, this.caller(actor));
      rows = file.rows;
      await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType:
          row.typeKey === SALES_RETURNS_EXPORT
            ? 'deliveryNote'
            : 'purchaseReceipt',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: { details: { rows, filters: { ...request } } },
      });
    await this.notifyFinished(id);
  }

  private async runPayables(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: PayablesExportRequest,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const build = this.deps.payables;
    if (!build) throw new Error('The payables export is not available.');
    await actor.authz.require({
      resource: { type: 'settings', id: 'purchasing.reports' },
      action: 'view',
    });
    const key = `excel/exports/${id}.xlsx`;
    let rows: number;
    try {
      const file = await build(request, this.caller(actor));
      rows = file.rows;
      await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType: 'purchasing.reports',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: { details: { rows, filters: { ...request } } },
      });
    await this.notifyFinished(id);
  }

  private async runReceivables(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: ReceivablesExportRequest,
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const build = this.deps.receivables;
    if (!build) throw new Error('The receivables export is not available.');
    await actor.authz.require({
      resource: { type: 'settings', id: 'sales.reports' },
      action: 'view',
    });
    const key = `excel/exports/${id}.xlsx`;
    let rows: number;
    try {
      const file = await build(request, this.caller(actor));
      rows = file.rows;
      await this.deps.disk().put(key, file.bytes);
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'excel.export',
        objectType: 'sales.reports',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: { details: { rows, filters: { ...request } } },
      });
    await this.notifyFinished(id);
  }

  /**
   * An accounting report as a file: Excel, CSV or PDF (ERPNext's "Export" and the print view's PDF). The same filters as the
   * screen, every row, written as the rows are read; a PDF is built as a workbook and turned into a PDF by the converter.
   * The permission is read again when the task runs.
   */
  private async runReport(
    row: Record<string, unknown>,
    id: string,
    actor: ExcelActor,
    request: ReportExportRequest,
    report?: (percent: number) => Promise<void>,
    permission = 'accounting.reports',
  ): Promise<void> {
    await this.patch(id, {
      status: 'running',
      startedAt: new Date(),
      processed: 0,
    });
    const extension =
      request.format === 'csv'
        ? 'csv'
        : request.format === 'pdf'
          ? 'pdf'
          : 'xlsx';
    const key = `excel/exports/${id}.${extension}`;
    let choices = outputChoices(request);
    let rows: number;
    try {
      const exporter = this.deps.reports?.();
      if (!exporter)
        throw new Error('The accounting reports are not available.');
      await actor.authz.require({
        resource: { type: 'settings', id: permission },
        action: 'view',
      });
      const locale = this.locale(request.locale);
      const { t } = await this.words(locale);
      const source = await exporter.source(request, t);
      // The filters above the table: the screen's own words when it sent them, the server's otherwise.
      if (choices.includeFilters && !request.appliedFilters?.length)
        choices = {
          ...choices,
          appliedFilters: await exporter.filterLines(request, t),
        };
      const tick = this.progress(id, () => null, report);
      // A book that draws its own form writes the whole workbook; its print goes through the same converter below.
      const drawn =
        isDrawn(source) && source.company && request.format !== 'csv'
          ? { source, company: source.company }
          : undefined;
      const withLogo =
        request.format === 'xlsx'
          ? drawn
            ? await drawn.source.draw(drawn.company)
            : await buildLogoXlsx(source, choices, (n) => tick(n))
          : undefined;
      if (withLogo) {
        rows = withLogo.rows;
        await this.deps.disk().put(key, withLogo.bytes);
      } else if (request.format === 'xlsx') {
        const stream = new PassThrough();
        const upload = this.deps.disk().putStream(key, stream);
        // A write that fails while the workbook is still being produced would be an unhandled rejection (it is awaited
        // only afterwards) and end the process; the later await still throws it.
        upload.catch(() => undefined);
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
          stream,
          useStyles: true,
          useSharedStrings: false,
        });
        try {
          rows = await writeXlsx(workbook, source, choices, (n) => tick(n));
          await workbook.commit();
        } catch (error) {
          stream.destroy(error as Error);
          await upload.catch(() => undefined);
          throw error;
        }
        await upload;
      } else if (request.format === 'csv') {
        const stream = new PassThrough();
        const upload = this.deps.disk().putStream(key, stream);
        // A write that fails while the workbook is still being produced would be an unhandled rejection (it is awaited
        // only afterwards) and end the process; the later await still throws it.
        upload.catch(() => undefined);
        try {
          rows = await writeCsv(
            (chunk) =>
              stream.write(chunk)
                ? undefined
                : new Promise<void>((resolve) => stream.once('drain', resolve)),
            source,
            choices,
            (n) => tick(n),
          );
          stream.end();
        } catch (error) {
          stream.destroy(error as Error);
          await upload.catch(() => undefined);
          throw error;
        }
        await upload;
      } else {
        if (!this.deps.toPdf)
          throw new ExcelError(
            'PDF_UNAVAILABLE',
            'The PDF converter is not available.',
          );
        const built = await (
          drawn
            ? drawn.source.draw(drawn.company, PDF_ROWS_MAX)
            : buildPrintWorkbook(
                source,
                { ...choices, locale },
                { company: '', printedAt: printedAt(new Date()) },
                PDF_ROWS_MAX,
              )
        ).catch((error: unknown) => {
          if (error instanceof PrintTooLarge)
            throw new ExcelError(
              'TOO_MANY_ROWS',
              `A PDF holds at most ${error.max} lines; export the report to Excel instead.`,
            );
          throw error;
        });
        rows = built.rows;
        await this.deps.disk().put(key, await this.deps.toPdf(built.bytes));
      }
    } catch (error) {
      await this.removeFiles([key]);
      throw error;
    }
    await this.patch(id, {
      status: 'completed',
      fileKey: key,
      processed: rows,
      total: rows,
      counts: { rows },
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await audit.recordStandalone({
        category: 'export',
        action: 'accounting.reportOutput',
        objectType: 'accounting.reports',
        objectId: id,
        objectLabel: textOf(row.fileName),
        changes: {
          details: {
            report: request.report,
            format: request.format,
            rows,
            filters: request.filters,
          },
        },
      });
    await this.notifyFinished(id);
  }

  private async writeAudit(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    id: string,
    actor: ExcelActor,
    request: AuditExportRequest,
    report?: (percent: number) => Promise<void>,
  ): Promise<number> {
    const audit = this.deps.audit();
    if (!audit) return 0;
    await actor.authz.require({
      resource: { type: 'settings', id: 'audit.events' },
      action: 'export',
    });
    const labels = request.labels ?? {};
    const label = (code: unknown) =>
      code === null || code === undefined
        ? null
        : (labels[textOf(code)] ?? textOf(code));
    const sheet = workbook.addWorksheet('Audit', frozen(1));
    const columns = request.columns.length
      ? request.columns
      : [
          { field: 'occurredAt', title: 'occurredAt' },
          { field: 'actorName', title: 'actorName' },
          { field: 'action', title: 'action' },
          { field: 'objectLabel', title: 'objectLabel' },
        ];
    sheet.columns = columns.map((column) => ({
      key: column.field,
      width: column.field === 'changes' ? 60 : 20,
      ...(column.field === 'occurredAt'
        ? { style: { numFmt: 'dd/mm/yyyy hh:mm:ss' } }
        : {}),
    }));
    const head = sheet.addRow(columns.map((column) => column.title));
    head.font = { bold: true };
    head.commit();
    const visibility: AuditGroupVisibility = async (objectType, group) => {
      for (const action of [`group.${group}.view`, `group.${group}.edit`]) {
        const decision = await actor.authz
          .authorize({
            resource: { type: 'composite', id: `doc.${objectType}` },
            action,
          })
          .catch(() => ({ effect: 'deny' as const }));
        if (decision.effect !== 'deny') return true;
      }
      return false;
    };
    const query: AuditQuery = {
      ...request.query,
      ...(request.query.from ? { from: new Date(request.query.from) } : {}),
      ...(request.query.to ? { to: new Date(request.query.to) } : {}),
    };
    const tick = this.progress(id, () => null, report);
    let written = 0;
    let cursor: string | undefined;
    for (;;) {
      const page = await audit.list(
        {
          ...query,
          ...(cursor ? { cursor } : {}),
          direction: 'next',
          limit: 100,
        },
        visibility,
      );
      for (const event of page.data) {
        const record = event as unknown as Record<string, unknown>;
        sheet
          .addRow(
            columns.map((column) => {
              const value = record[column.field];
              if (column.field === 'occurredAt') {
                const date = new Date(String(value));
                return Number.isNaN(date.getTime())
                  ? null
                  : new Date(date.getTime() + 7 * 60 * 60 * 1000);
              }
              if (
                [
                  'action',
                  'category',
                  'module',
                  'subsystem',
                  'result',
                  'source',
                ].includes(column.field)
              )
                return label(value);
              if (value === null || value === undefined) return null;
              return typeof value === 'object'
                ? JSON.stringify(value).slice(0, 32_000)
                : (value as string | number);
            }),
          )
          .commit();
        written += 1;
      }
      await tick(written);
      if (!page.nextCursor || !page.data.length) break;
      cursor = page.nextCursor;
    }
    sheet.commit();
    return written;
  }

  private async manualNumber(type: DocumentType): Promise<boolean> {
    if (type.kind !== 'document') return false;
    const numbering = this.deps.numbering();
    if (!numbering) return false;
    try {
      return (await numbering.state(type.key)).manualNumber;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------- template

  /** "Tải file mẫu": the columns the person may import, with guidance and the yes-or-no lists, and no data. */
  async template(
    actor: ExcelActor,
    typeKey: string,
    options: { titles?: Titles; typeTitle?: string; locale?: string },
  ): Promise<{ buffer: Uint8Array; fileName: string }> {
    const documents = this.deps.documents();
    const type = documents.type(typeKey);
    await this.assertAction(actor, type, 'import');
    const { t, words } = await this.words(this.locale(options.locale));
    const access = await documents.fieldAccess(this.caller(actor), typeKey);
    const columns = editColumns(
      type,
      access.writable,
      access.lineFields,
      options.titles ?? {},
      {
        manualNumber: await this.manualNumber(type),
        keyTitle: t(
          type.kind === 'catalog'
            ? 'excel.columns.code'
            : 'excel.columns.referenceNo',
        ),
        numberTitle: t('excel.columns.number'),
        unitTitle: t('excel.columns.unitId'),
      },
    );
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(
      safeName(options.typeTitle ?? type.key).slice(0, 31),
      frozen(3),
    );
    this.writeHeader(sheet, columns, true, t, words);
    this.addLists(sheet, columns, words, 4);
    const buffer = new Uint8Array(await workbook.xlsx.writeBuffer());
    return {
      buffer,
      fileName: `${safeName(options.typeTitle ?? type.key)}-${t('excel.templateSuffix')}.xlsx`,
    };
  }

  // ---------------------------------------------------------------- import: preview

  /**
   * "Tải file lên" and "Xem trước" (permissions.md, "Các bước", items 2 and 3): reads the file, matches each record by
   * its key, and marks it Thêm mới, Cập nhật (with old → new), Không đổi or Lỗi. Nothing is written yet; the plan is
   * kept with the task until the person confirms.
   */
  async preview(
    actor: ExcelActor,
    typeKey: string,
    file: { readonly name: string; readonly bytes: Uint8Array },
    options: {
      readonly titles?: Titles;
      readonly locale?: string;
      readonly typeTitle?: string;
    },
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    const documents = this.deps.documents();
    const caller = this.caller(actor);
    const type = documents.type(typeKey);
    await this.assertAction(actor, type, 'import');
    // The same upload retried answers its first preview: no second task, no second copy of the file.
    const call = receiptCall(receipt, {
      operation: `excel.preview:${type.key}`,
      input: {
        name: file.name,
        sha256: createHash('sha256').update(file.bytes).digest('hex'),
        ...options,
      },
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) return this.stillPreviewed(prior.data);
    const locale = this.locale(options.locale);
    const { t, words } = await this.words(locale);
    const access = await documents.fieldAccess(caller, typeKey);
    const layout = editColumns(
      type,
      access.writable,
      access.lineFields,
      options.titles ?? {},
      {
        manualNumber: await this.manualNumber(type),
        keyTitle: t(
          type.kind === 'catalog'
            ? 'excel.columns.code'
            : 'excel.columns.referenceNo',
        ),
        numberTitle: t('excel.columns.number'),
        unitTitle: t('excel.columns.unitId'),
      },
    );
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(
        Buffer.from(file.bytes) as unknown as ExcelJS.Buffer,
      );
    } catch {
      throw new ExcelError(
        'FILE_UNREADABLE',
        'The file is not an Excel workbook (.xlsx).',
      );
    }
    const sheet = workbook.worksheets[0];
    if (!sheet)
      throw new ExcelError('FILE_EMPTY', 'The workbook has no sheet.');
    const found = this.findHeader(sheet, layout, t, words);
    if (!found)
      throw new ExcelError(
        'FILE_LAYOUT',
        'No row of the file names the columns of the template; start from "Tải file mẫu" or "Xuất để sửa".',
      );
    const { columns, positions, firstRow, ignored } = found;
    const dataRows: { row: number; cells: unknown[] }[] = [];
    const last = sheet.actualRowCount ? sheet.rowCount : 0;
    const max = await this.maxRows();
    for (let number = firstRow; number <= last; number += 1) {
      const excelRow = sheet.getRow(number);
      const cells = positions.map((position) =>
        plainCell(excelRow.getCell(position).value),
      );
      if (
        cells.every(
          (cell) =>
            cell === undefined ||
            cell === null ||
            (typeof cell === 'string' && !cell.trim()),
        )
      )
        continue;
      dataRows.push({ row: number, cells });
      if (dataRows.length > max) break;
    }
    if (dataRows.length > max)
      throw new ExcelError(
        'TOO_MANY_ROWS',
        `An import takes at most ${max} rows; split the file.`,
        { max: String(max) },
      );
    if (!dataRows.length)
      throw new ExcelError('FILE_EMPTY', 'The file has no data rows.');

    const plan = await this.plan(
      actor,
      type,
      columns,
      dataRows,
      access.writable,
      access.lineFields,
      locale,
    );
    const counts: Record<string, number> = {
      ...countsOf(plan.items),
      ...(plan.untried
        ? { tried: plan.tried ?? 0, untried: plan.untried }
        : {}),
    };
    // The files first, under the id the task will have, then the task with them in one insert: a task never points at
    // files not stored yet. The key's form and window were checked by the route before the body was read, so the
    // receipt refuses no file for its key; when the insert fails, or a request with the same key won the race and
    // this one answers its preview, the files written here are removed again.
    const id = randomUUID();
    const fileKey = `excel/imports/${id}/source.xlsx`;
    const planKey = `excel/imports/${id}/plan.json`;
    let errorFileKey: string | null = null;
    const written = async () => {
      await this.removeFiles([fileKey, planKey, errorFileKey]);
    };
    let task: ExcelTask;
    try {
      await this.deps.disk().put(fileKey, file.bytes);
      await this.deps.disk().put(planKey, JSON.stringify(plan));
      errorFileKey = counts.failed ? await this.writeErrors(id, plan, t) : null;
      task = await this.insertPreview(call, {
        id,
        type,
        actor,
        file,
        options,
        ignored,
        locale,
        total: dataRows.length,
        fileKey,
        planKey,
        errorFileKey,
        counts,
      });
    } catch (error) {
      await written();
      throw error;
    }
    if (call?.receipt.replayed) {
      await written();
      return this.stillPreviewed(task);
    }
    return task;
  }

  /** The preview's task, under the receipt: one insert with its files and counts, read back in the transaction. */
  private insertPreview(
    call: ReceiptCall | undefined,
    values: {
      readonly id: string;
      readonly type: DocumentType;
      readonly actor: ExcelActor;
      readonly file: { readonly name: string };
      readonly options: { readonly typeTitle?: string };
      readonly ignored: unknown;
      readonly locale: string;
      readonly total: number;
      readonly fileKey: string;
      readonly planKey: string;
      readonly errorFileKey: string | null;
      readonly counts: Record<string, number>;
    },
  ): Promise<ExcelTask> {
    const {
      id,
      type,
      actor,
      file,
      options,
      ignored,
      locale,
      fileKey,
      planKey,
      errorFileKey,
      counts,
    } = values;
    const total = values.total;
    return runReceipt(this.connection, call, async (connection) => {
      await this.createTask(
        'import',
        type.key,
        actor,
        {
          id,
          status: 'previewed',
          fileName: safeName(file.name.replace(/\.xlsx$/iu, '')) + '.xlsx',
          options: {
            submitAfter: false,
            ignored,
            locale,
            ...(options.typeTitle ? { typeTitle: options.typeTitle } : {}),
          },
          total,
          fileKey,
          planKey,
          errorFileKey,
          counts,
        },
        connection,
      );
      return this.toTask((await this.row(id, connection))!);
    });
  }

  /**
   * A preview answered from its receipt, if it is still there: the sweep removes a preview nobody confirmed after
   * `PREVIEW_TTL_MS`, and answering the task it was would send the person to an import that no longer exists.
   */
  private async stillPreviewed(task: ExcelTask): Promise<ExcelTask> {
    if (!(await this.row(task.id)))
      throw new ExcelError(
        'PREVIEW_EXPIRED',
        'This preview was removed after it waited too long; upload the file again.',
      );
    return task;
  }

  /**
   * Finds the row naming the columns: the hidden row of keys of a template, else a row of titles (a file typed from
   * scratch with the same headings). Columns of the file the person may not write are ignored and reported.
   */
  private findHeader(
    sheet: ExcelJS.Worksheet,
    layout: readonly ExcelColumn[],
    t: Translate,
    words: ExcelWords,
  ):
    | {
        columns: ExcelColumn[];
        positions: number[];
        firstRow: number;
        ignored: string[];
      }
    | undefined {
    const byKey = new Map(
      layout.map((column) => [column.key.toLowerCase(), column]),
    );
    const byTitle = new Map(
      layout.flatMap((column) => [
        [column.title.toLowerCase(), column],
        [`${column.title} *`.toLowerCase(), column],
      ]),
    );
    const guides = new Set(
      layout.map((column) => this.guidance(column, t, words).toLowerCase()),
    );
    for (let number = 1; number <= Math.min(sheet.rowCount, 6); number += 1) {
      const row = sheet.getRow(number);
      const columns: ExcelColumn[] = [];
      const positions: number[] = [];
      const ignored: string[] = [];
      let byKeys = false;
      row.eachCell({ includeEmpty: false }, (cell, position) => {
        const text = keyText(cell.value).toLowerCase();
        if (!text) return;
        const keyed = byKey.get(text);
        const column = keyed ?? byTitle.get(text);
        if (keyed) byKeys = true;
        if (column && !columns.includes(column)) {
          columns.push(column);
          positions.push(position);
        } else if (!column) ignored.push(keyText(cell.value));
      });
      if (!columns.some((column) => column.isKey)) continue;
      let firstRow = number + 1;
      // Under the keys: the titles, then the guidance; under typed titles, maybe the guidance.
      for (let skip = 0; skip < 2; skip += 1) {
        const next = sheet.getRow(firstRow);
        const texts = positions.map((position) =>
          keyText(next.getCell(position).value).toLowerCase(),
        );
        const header =
          texts.some(
            (text) => text && (byTitle.has(text) || guides.has(text)),
          ) &&
          texts.every((text) => !text || byTitle.has(text) || guides.has(text));
        if (!header) break;
        firstRow += 1;
      }
      void byKeys;
      return { columns, positions, firstRow, ignored };
    }
    return undefined;
  }

  /** The plan of an import: one item per record, with its outcome, its changes and its problems. */
  private async plan(
    actor: ExcelActor,
    type: DocumentType,
    columns: readonly ExcelColumn[],
    dataRows: readonly { row: number; cells: unknown[] }[],
    writable: readonly string[],
    lineFields: readonly string[],
    locale: string,
  ): Promise<StoredPlan> {
    const documents = this.deps.documents();
    const caller = this.caller(actor);
    const keyIndex = columns.findIndex((column) => column.isKey);
    const lineKey = columns.find((column) => column.line)?.line;
    const cells: Record<string, unknown[]> = {};
    for (const item of dataRows)
      cells[String(item.row)] = item.cells.map(plain);

    // Groups: a catalog row is a record; the rows of one reference number are one document.
    const groups: {
      key: string | null;
      rows: { row: number; cells: unknown[] }[];
    }[] = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const item of dataRows) {
      const key = keyText(item.cells[keyIndex]) || null;
      if (type.kind === 'document' && key) {
        const group = byKey.get(key);
        if (group) group.rows.push(item);
        else {
          const created = { key, rows: [item] };
          byKey.set(key, created);
          groups.push(created);
        }
      } else groups.push({ key, rows: [item] });
    }

    const existing = await documents.importLookup(
      caller,
      type.key,
      groups.map((group) => group.key).filter((key): key is string => !!key),
    );
    const canCreate =
      (
        await actor.authz.authorize({
          resource: { type: 'composite', id: type.compositeId },
          action: 'create',
        })
      ).effect !== 'deny';
    const snapshot = await this.deps.organization().snapshot();
    const myUnits = new Set(
      (snapshot.membershipsOf.get(actor.userId) ?? [])
        .map((membership) => membership.unitId)
        .filter((unitId) => snapshot.effective.has(unitId)),
    );
    const reader = (await this.words(locale)).words;
    const people = await this.resolvePeople(columns, dataRows);
    const records = await this.resolveCatalogCodes(columns, dataRows);
    const writableSet = new Set(writable);
    const seenCodes = new Set<string>();
    const parentField = type.tree?.parentField;
    // What a row of the file can be named by as a parent: its code, and its name (a group's code is its name).
    const nameIndex = columns.findIndex(
      (column) => !column.line && column.field === 'name',
    );
    const ownRefs = (row: { cells: unknown[] }): string[] =>
      [keyIndex, nameIndex]
        .map((at) => (at < 0 ? '' : keyText(row.cells[at])))
        .filter(Boolean);
    const fileRefs = new Set(dataRows.flatMap(ownRefs));

    const items: StoredPlanItem[] = groups.map((group, index) => {
      const errors: PlanProblem[] = [];
      const rows = group.rows.map((item) => item.row);
      const first = group.rows[0];
      // Every cell, parsed; problems are the row's.
      const read = (
        item: { row: number; cells: unknown[] },
        column: ExcelColumn,
        position: number,
      ) => {
        const parsed = parseCell(column, item.cells[position]);
        if ('problem' in parsed) {
          errors.push({
            row: item.row,
            column: column.key,
            code: parsed.problem,
            value: keyText(item.cells[position]),
          });
          return undefined;
        }
        if (parsed.empty) return undefined;
        let value = parsed.value;
        if (column.ref === 'unit') {
          const unit = [...snapshot.units.keys()].find(
            (id) => id.toLowerCase() === String(value).toLowerCase(),
          );
          if (!unit) {
            errors.push({
              row: item.row,
              column: column.key,
              code: 'REF_NOT_FOUND',
              value: String(value),
            });
            return undefined;
          }
          value = unit;
        } else if (column.ref === 'user') {
          const id = people.get(String(value).toLowerCase());
          if (!id) {
            errors.push({
              row: item.row,
              column: column.key,
              code: 'REF_NOT_FOUND',
              value: String(value),
            });
            return undefined;
          }
          value = id;
        } else if (column.catalog) {
          const id = records.get(column.catalog)?.get(textOf(value));
          if (
            !id &&
            !column.line &&
            column.field === parentField &&
            column.catalog === type.key &&
            fileRefs.has(textOf(value)) &&
            !ownRefs(item).includes(textOf(value))
          )
            return `${IN_FILE}${textOf(value)}`;
          if (!id) {
            errors.push({
              row: item.row,
              column: column.key,
              code: 'REF_NOT_FOUND',
              value: String(value),
            });
            return undefined;
          }
          value = id;
        }
        if (!column.line && column.field in type.fields) {
          try {
            value = coerce(type.fields[column.field], column.field, value);
          } catch (error) {
            if (error instanceof DocumentError)
              errors.push({
                row: item.row,
                column: column.key,
                code: 'INVALID',
                value: keyText(item.cells[position]),
              });
            else throw error;
            return undefined;
          }
        }
        return value;
      };
      const header: Record<string, unknown> = {};
      columns.forEach((column, position) => {
        if (column.line || column.isKey) return;
        const value = read(first, column, position);
        if (value !== undefined) header[column.field] = value;
      });
      // Lines: one per row with any line cell; left alone when no row has one.
      let fileLines: Record<string, unknown>[] | undefined;
      if (lineKey) {
        const lineColumns = columns
          .map((column, position) => ({ column, position }))
          .filter(({ column }) => column.line === lineKey);
        const lines: Record<string, unknown>[] = [];
        for (const item of group.rows) {
          const values: Record<string, unknown> = {};
          let any = false;
          for (const { column, position } of lineColumns) {
            const value = read(item, column, position);
            if (value !== undefined) {
              values[column.field] = value;
              any = true;
            } else if (!parseCell(column, item.cells[position]).empty)
              any = true;
          }
          if (any) lines.push(values);
        }
        if (lines.length) fileLines = lines;
      }

      const base = { index, key: group.key, rows };
      const failed = (
        code: ImportProblem,
        column?: string,
      ): StoredPlanItem => ({
        ...base,
        outcome: 'failed',
        changes: [],
        errors: [
          ...errors,
          { row: first.row, ...(column ? { column } : {}), code },
        ],
      });

      if (type.kind === 'document' && !group.key)
        return failed('MISSING_KEY', 'referenceNo');
      if (type.kind === 'catalog' && group.key) {
        const lower = group.key.toLowerCase();
        if (seenCodes.has(lower)) return failed('DUPLICATE_IN_FILE', 'code');
        seenCodes.add(lower);
      }
      const match = group.key ? existing.get(group.key) : undefined;
      if (match && match.ids.length > 1)
        return failed('DUPLICATE_KEY', columns[keyIndex].key);
      if (match?.hidden)
        return failed('KEY_NOT_VISIBLE', columns[keyIndex].key);

      if (!match) {
        // Thêm mới.
        if (!canCreate) return failed('CREATE_DENIED');
        for (const column of columns)
          if (
            column.required &&
            !column.line &&
            !column.isKey &&
            header[column.field] === undefined
          )
            errors.push({
              row: first.row,
              column: column.key,
              code: 'REQUIRED',
            });
        for (const [name, definition] of Object.entries(type.fields))
          if (
            definition.required &&
            definition.default === undefined &&
            writableSet.has(name) &&
            header[name] === undefined &&
            !columns.some((column) => column.field === name && !column.line)
          )
            errors.push({ row: first.row, column: name, code: 'REQUIRED' });
        const unitId = header.unitId as string | undefined;
        if (unitId && !myUnits.has(unitId))
          errors.push({
            row: first.row,
            column: 'unitId',
            code: 'UNIT_NOT_ALLOWED',
            value: unitId,
          });
        if (lineKey && fileLines)
          for (const [name, definition] of Object.entries(type.lines[0].fields))
            if (definition.required && definition.default === undefined)
              fileLines.forEach((line, at) => {
                if (line[name] === undefined)
                  errors.push({
                    row: group.rows[at]?.row ?? first.row,
                    column: `${lineKey}.${name}`,
                    code: 'REQUIRED',
                  });
              });
        if (errors.length)
          return { ...base, outcome: 'failed', changes: [], errors };
        const { unitId: _unit, number, ...values } = header;
        const changes = Object.entries(values).map(([field, after]) => ({
          field,
          before: null,
          after:
            typeof after === 'string' && after.startsWith(IN_FILE)
              ? after.slice(IN_FILE.length)
              : plain(after),
        }));
        return {
          ...base,
          outcome: 'created',
          changes,
          ...(fileLines
            ? {
                lines: fileLines.map((line, at) => ({
                  index: at + 1,
                  kind: 'added' as const,
                  changes: Object.entries(line).map(([field, after]) => ({
                    field,
                    before: null,
                    after: plain(after),
                  })),
                })),
              }
            : {}),
          errors: [],
          write: {
            values: mapValues(values, plain),
            ...(type.kind === 'catalog' && group.key
              ? { code: group.key }
              : {}),
            ...(type.kind === 'document' ? { referenceNo: group.key! } : {}),
            ...(typeof number === 'string' && number ? { number } : {}),
            ...(unitId ? { unitId } : {}),
            ...(fileLines
              ? { lines: fileLines.map((line) => mapValues(line, plain)) }
              : {}),
          },
        };
      }

      // Cập nhật, or Không đổi.
      const record = match.record;
      const label = textOf(
        record[type.kind === 'catalog' ? 'code' : 'number'] ?? group.key,
      );
      if (!match.updatable)
        return {
          ...failed('NOT_UPDATABLE'),
          recordId: String(record.id),
          label,
        };
      // A catalog record that was turned off takes no edit (#182).
      if (type.kind === 'catalog' && record.active === false)
        return {
          ...failed('TURNED_OFF'),
          recordId: String(record.id),
          label,
        };
      if (
        type.kind === 'document' &&
        !(EDITABLE_STATUSES as readonly string[]).includes(
          String(record.status),
        )
      )
        return {
          ...base,
          outcome: 'failed',
          recordId: String(record.id),
          label,
          changes: [],
          errors: [
            ...errors,
            {
              row: first.row,
              code: 'NOT_EDITABLE',
              value: reader.status(String(record.status)),
            },
          ],
        };
      if (errors.length)
        return {
          ...base,
          outcome: 'failed',
          recordId: String(record.id),
          label,
          changes: [],
          errors,
        };
      const changes: PlanChange[] = [];
      const values: Record<string, unknown> = {};
      const before: Record<string, unknown> = {};
      for (const [field, after] of Object.entries(header)) {
        if (field === 'unitId' || field === 'number') continue; // Fixed once the record exists.
        const definition = type.fields[field];
        if (!definition) continue;
        const old = comparable(definition.type, record[field]);
        const next = comparable(definition.type, after);
        if (old === next) continue;
        changes.push({
          field,
          before: plain(record[field] ?? null),
          after: plain(after),
        });
        values[field] = plain(after);
        before[field] = plain(record[field] ?? null);
      }
      let lineChanges: PlanLine[] | undefined;
      let writeLines: Record<string, unknown>[] | undefined;
      let beforeLines: Record<string, unknown>[] | undefined;
      if (lineKey && fileLines) {
        const definitions = type.lines[0].fields;
        const current = (
          (
            record.lines as
              Record<string, Record<string, unknown>[]> | undefined
          )?.[lineKey] ?? []
        ).map((line) =>
          Object.fromEntries(
            lineFields.map((name) => [name, plain(line[name] ?? null)]),
          ),
        );
        const merged: Record<string, unknown>[] = [];
        const diff: PlanLine[] = [];
        fileLines.forEach((line, at) => {
          const old = current[at];
          if (!old) {
            merged.push(mapValues(line, plain));
            diff.push({
              index: at + 1,
              kind: 'added',
              changes: Object.entries(line).map(([field, after]) => ({
                field,
                before: null,
                after: plain(after),
              })),
            });
            return;
          }
          const next = { ...old, ...mapValues(line, plain) };
          const lineDiff = Object.keys(line)
            .filter(
              (field) =>
                comparable(definitions[field].type, old[field]) !==
                comparable(definitions[field].type, line[field]),
            )
            .map((field) => ({
              field,
              before: old[field] ?? null,
              after: plain(line[field]),
            }));
          merged.push(next);
          if (lineDiff.length)
            diff.push({ index: at + 1, kind: 'changed', changes: lineDiff });
        });
        for (let at = fileLines.length; at < current.length; at += 1)
          diff.push({ index: at + 1, kind: 'removed', changes: [] });
        if (diff.length) {
          lineChanges = diff;
          writeLines = merged;
          beforeLines = current;
        }
      }
      if (!changes.length && !lineChanges)
        return {
          ...base,
          outcome: 'unchanged',
          recordId: String(record.id),
          label,
          changes: [],
          errors: [],
        };
      return {
        ...base,
        outcome: 'updated',
        recordId: String(record.id),
        label,
        changes,
        ...(lineChanges ? { lines: lineChanges } : {}),
        errors: [],
        write: {
          values,
          before,
          ...(writeLines ? { lines: writeLines, beforeLines } : {}),
          ...(iso(record.updatedAt) ? { stamp: iso(record.updatedAt)! } : {}),
        },
      };
    });
    await this.refuseTakenNames(type, items);
    refuseOrphans(type, items);
    const trial = await this.tryPlan(
      actor,
      type,
      lineKey,
      items,
      locale,
      columns,
    );
    return {
      ...trial,
      typeKey: type.key,
      columns,
      ...(lineKey ? { line: lineKey } : {}),
      items,
      names: await this.planNames(columns, items, snapshot),
      cells,
    };
  }

  /** The words for the ids of a preview, one query per catalog for the whole file. */
  private async planNames(
    columns: readonly ExcelColumn[],
    items: readonly PlanItem[],
    snapshot: {
      readonly units: ReadonlyMap<string, { readonly title: string }>;
    },
  ): Promise<Record<string, string>> {
    const changes = items.flatMap((item) => [
      ...item.changes,
      ...(item.lines ?? []).flatMap((line) => line.changes),
    ]);
    const wanted = new Map<string, Set<string>>();
    const names: Record<string, string> = {};
    for (const change of changes) {
      const column = columns.find((one) => one.field === change.field);
      if (!column || !(column.catalog ?? column.ref)) continue;
      for (const value of [change.before, change.after]) {
        if (typeof value !== 'string' || !value) continue;
        if (value.startsWith(IN_FILE))
          names[value] = value.slice(IN_FILE.length);
        else if (column.ref === 'unit') {
          const unit = snapshot.units.get(value)?.title;
          if (unit) names[value] = unit;
        } else {
          const key = column.catalog ?? '@user';
          wanted.set(key, (wanted.get(key) ?? new Set()).add(value));
        }
      }
    }
    for (const [key, set] of wanted) {
      const ids = [...set];
      for (let at = 0; at < ids.length; at += 500) {
        const some = ids.slice(at, at + 500);
        if (key === '@user') {
          for (const row of await this.connection.query
            .selectFrom('users')
            .select(['id', 'name'])
            .where('id', 'in', some)
            .execute<{ id: string; name: string | null }>())
            if (row.name) names[row.id] = row.name;
          continue;
        }
        const target = this.deps.documents().type(key);
        for (const row of await this.connection.query
          .selectFrom(target.collection)
          .select(
            'name' in target.fields ? ['id', 'code', 'name'] : ['id', 'code'],
          )
          .where('id', 'in', some)
          .execute<{ id: string; code?: string; name?: string }>()) {
          const words = [row.code, row.name === row.code ? '' : row.name]
            .filter(Boolean)
            .join(' ');
          if (words) names[row.id] = words;
        }
      }
    }
    return names;
  }

  /** The people the file names, by username or email (any case): one search per distinct name. */
  private async resolvePeople(
    columns: readonly ExcelColumn[],
    dataRows: readonly { row: number; cells: unknown[] }[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const users = this.deps.users();
    const wanted = new Set<string>();
    columns.forEach((column, position) => {
      if (column.ref !== 'user') return;
      for (const item of dataRows) {
        const text = keyText(item.cells[position]);
        if (text) wanted.add(text.toLowerCase());
      }
    });
    if (!users) return result;
    for (const name of [...wanted].slice(0, 500)) {
      const page = await users.list({
        search: name,
        pageSize: 20,
        kind: 'all',
      });
      const match = page.items.find(
        (user) =>
          user.username?.toLowerCase() === name ||
          user.email.toLowerCase() === name,
      );
      if (match && !match.disabledAt) result.set(name, match.id);
    }
    return result;
  }

  /** The ids of the catalog records a file names by code, by catalog; a code nobody has is absent. */
  private async resolveCatalogCodes(
    columns: readonly ExcelColumn[],
    dataRows: readonly { row: number; cells: unknown[] }[],
  ): Promise<Map<string, Map<string, string>>> {
    const wanted = new Map<string, Set<string>>();
    columns.forEach((column, position) => {
      if (!column.catalog) return;
      const codes = wanted.get(column.catalog) ?? new Set<string>();
      wanted.set(column.catalog, codes);
      for (const item of dataRows) {
        const text = keyText(item.cells[position]);
        if (text) codes.add(text);
      }
    });
    const result = new Map<string, Map<string, string>>();
    for (const [catalog, set] of wanted) {
      const target = this.deps.documents().type(catalog);
      const codes = [...set];
      const ids = new Map<string, string>();
      for (let at = 0; at < codes.length; at += 500)
        for (const row of await this.connection.query
          .selectFrom(target.collection)
          .select(['id', 'code'])
          .where('code', 'in', codes.slice(at, at + 500))
          .execute<{ id: string; code: string }>())
          ids.set(row.code, row.id);
      result.set(catalog, ids);
    }
    return result;
  }

  /** The rows that will not be imported, as the template, with a column saying why (permissions.md, item 5). */
  private async writeErrors(
    id: string,
    plan: StoredPlan,
    t: Translate,
  ): Promise<string | null> {
    const failed = plan.items.filter((item) => item.outcome === 'failed');
    if (!failed.length) return null;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(
      t('excel.errorSheet').slice(0, 31),
      frozen(3),
    );
    const { words } = await this.words(this.deps.defaultLocale);
    this.writeHeader(
      sheet,
      [
        ...plan.columns,
        {
          key: '@error',
          field: '@error',
          kind: 'text',
          title: t('excel.errorColumn'),
        },
      ],
      true,
      t,
      words,
    );
    const titleOf = (key: string | undefined) =>
      key
        ? (plan.columns.find((column) => column.key === key)?.title ?? key)
        : '';
    for (const item of failed)
      for (const row of item.rows) {
        const messages = item.errors
          .filter(
            (error) =>
              error.row === row ||
              (error.row === item.rows[0] && row === item.rows[0]),
          )
          .map((error) =>
            t(`excel.problems.${error.code}`, {
              column: titleOf(error.column),
              value: error.value ?? '',
            }),
          );
        const cells = plan.cells[String(row)] ?? [];
        const values = plan.columns.map((_, at) => {
          const value = cells[at];
          return value === undefined
            ? null
            : (value as string | number | boolean);
        });
        sheet.addRow([
          ...values,
          messages.join('; ') ||
            t('excel.problems.LINE_FAILED', { column: '', value: '' }),
        ]);
      }
    const key = `excel/imports/${id}/errors.xlsx`;
    await this.deps
      .disk()
      .put(key, new Uint8Array(await workbook.xlsx.writeBuffer()));
    return key;
  }

  private async readPlan(row: Record<string, unknown>): Promise<StoredPlan> {
    if (!row.planKey)
      throw new ExcelError(
        'FILE_GONE',
        'The plan of this import is no longer kept.',
      );
    const bytes = await this.deps.disk().getBytes(textOf(row.planKey));
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as StoredPlan;
  }

  /** A page of the preview, by outcome; the values to write stay on the server. */
  async previewItems(
    id: string,
    viewer: { userId: string; readsAll: boolean },
    query: {
      readonly outcome?: PlanOutcome;
      readonly limit?: number;
      readonly offset?: number;
    },
  ): Promise<{
    items: PlanItem[];
    total: number;
    columns: { key: string; title: string; line?: string }[];
    names: Readonly<Record<string, string>>;
  }> {
    const row = await this.row(id);
    if (
      !row ||
      row.kind !== 'import' ||
      (!viewer.readsAll && row.userId !== viewer.userId)
    )
      throw new ExcelError('TASK_NOT_FOUND', `There is no import ${id}.`);
    const plan = await this.readPlan(row);
    const matching = plan.items.filter(
      (item) => !query.outcome || item.outcome === query.outcome,
    );
    const offset = Math.max(query.offset ?? 0, 0);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    return {
      items: matching
        .slice(offset, offset + limit)
        .map(({ write: _write, ...item }) => item),
      total: matching.length,
      names: plan.names ?? {},
      columns: plan.columns.map((column) => ({
        key: column.key,
        title: column.title,
        ...(column.line ? { line: column.line } : {}),
      })),
    };
  }

  // ---------------------------------------------------------------- import: run

  /** "Xác nhận" (item 4): numbers the import and queues it. Only a previewed import, once. */
  async confirm(
    id: string,
    actor: ExcelActor,
    options: { readonly submitAfter?: boolean },
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    const row = await this.row(id);
    if (!row || row.kind !== 'import' || row.userId !== actor.userId)
      throw new ExcelError('TASK_NOT_FOUND', `There is no import ${id}.`);
    // Before the status check, which the first confirmation made false. The `import` action is checked on a replay too.
    const call = receiptCall(receipt, {
      operation: `excel.confirm:${id}`,
      input: options,
      authorize: () =>
        this.assertAction(
          actor,
          this.deps.documents().type(String(row.typeKey)),
          'import',
        ),
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      // The first confirmation committed; its hand-over may not have.
      await this.ensureDispatched(id);
      return prior.data;
    }
    if (row.status !== 'previewed')
      throw new ExcelError(
        'NOT_PREVIEWED',
        'This import has already been confirmed.',
      );
    const counts = json<Record<string, number>>(row.counts, {});
    if (!(counts.created ?? 0) && !(counts.updated ?? 0))
      throw new ExcelError(
        'NOTHING_TO_IMPORT',
        'No row of the file adds or changes anything.',
      );
    const documents = this.deps.documents();
    await this.assertAction(
      actor,
      documents.type(String(row.typeKey)),
      'import',
    );
    const stored = json<Record<string, unknown>>(row.options, {});
    let task: ExcelTask;
    for (let attempt = 0; ; attempt += 1) {
      try {
        // Each attempt is its own receipt: a refused one rolled the receipt back with it.
        task = await transactionUnder(this.connection, call, async (tx) => {
          const top = await tx.query
            .selectFrom('excelTasks')
            .select((eb) => [eb.fn.max('seq').as('top')])
            .where('kind', '=', 'import')
            .execute<{ top: number | string | null }>();
          const seq = Number(top[0]?.top ?? 0) + 1;
          const result = await tx.query
            .updateTable('excelTasks')
            .set({
              seq,
              status: 'queued',
              options: JSON.stringify({
                ...stored,
                submitAfter: !!options.submitAfter,
              }),
            })
            .where('id', '=', id)
            .where('status', '=', 'previewed')
            .execute();
          const count: unknown =
            result && typeof result === 'object'
              ? Reflect.get(result, 'updatedCount')
              : undefined;
          if (typeof count === 'number' && count === 0)
            throw new ExcelError(
              'NOT_PREVIEWED',
              'This import has already been confirmed.',
            );
          return this.toTask((await this.row(id, tx))!);
        });
        break;
      } catch (error) {
        // Two imports confirmed at once may take the same number; the unique index refuses one, which tries again.
        // Nothing else is tried again: a refusal (an `ExcelError`, a receipt's `ApiError`) or a failure stands.
        if (!isUniqueConstraintViolation(error) || attempt >= 4) throw error;
      }
    }
    await this.ensureDispatched(id);
    return task;
  }

  private async findParent(
    type: DocumentType,
    item: StoredPlanItem,
  ): Promise<void> {
    const code = inFileParent(type, item);
    if (!code) return;
    const named = (column: 'code' | 'name') =>
      this.connection.query
        .selectFrom(type.collection)
        .select(['id'])
        .where(column, '=', code)
        .executeTakeFirst<{ id: string }>();
    const parent = (await named('code')) ?? (await named('name'));
    if (!parent)
      throw new DocumentError(
        'INVALID_VALUE',
        `The parent ${code} was not imported.`,
        type.tree!.parentField,
      );
    item.write!.values[type.tree!.parentField] = parent.id;
  }

  /** One planned record written as the person, the same way whether it is kept (the import) or tried (the preview). */
  private writeItem(
    caller: DocumentCaller,
    typeKey: string,
    lineKey: string | undefined,
    item: StoredPlanItem,
    hooks: DocumentWriteHooks | undefined,
  ): Promise<DocumentRecord> {
    const documents = this.deps.documents();
    const write = item.write!;
    const lines =
      lineKey && write.lines
        ? { [lineKey]: write.lines.map((values) => ({ values })) }
        : undefined;
    if (item.outcome !== 'created')
      return documents.update(
        caller,
        typeKey,
        item.recordId!,
        write.values,
        lines,
        hooks,
      );
    return documents.create(
      caller,
      typeKey,
      {
        values: write.values,
        ...(write.code ? { code: write.code } : {}),
        ...(write.number ? { number: write.number } : {}),
        ...(write.referenceNo ? { referenceNo: write.referenceNo } : {}),
        ...(write.unitId ? { unitId: write.unitId } : {}),
        ...(lines ? { lines } : {}),
      },
      undefined,
      hooks,
    );
  }

  /**
   * Every record the plan would write is written once and rolled back, so whatever the import would refuse (a turned-off
   * record named by another, a name already taken, a rule of the type) is under "Lỗi" in the preview, and the button
   * counts what will really go in.
   */
  private async tryPlan(
    actor: ExcelActor,
    type: DocumentType,
    lineKey: string | undefined,
    items: StoredPlanItem[],
    locale: string,
    columns: readonly ExcelColumn[],
  ): Promise<{ readonly tried: number; readonly untried: number }> {
    const caller = this.caller(actor);
    // A preview answers inside one request and every trial takes the write lock: past the budget the rest wait for the
    // import, checked so far by what `plan` reads for every row.
    const until = Date.now() + TRIAL_BUDGET_MS;
    let tried = 0;
    let untried = 0;
    for (const [at, item] of items.entries()) {
      if (item.outcome !== 'created' && item.outcome !== 'updated') continue;
      // Its parent is another row of the file, which a rolled-back trial does not leave behind.
      if (inFileParent(type, item)) continue;
      if (Date.now() >= until) {
        untried += item.rows.length;
        continue;
      }
      tried += item.rows.length;
      await yieldToEventLoop();
      try {
        await this.writeItem(caller, type.key, lineKey, item, {
          inTransaction: () => Promise.reject(new TrialWrite()),
        });
      } catch (error) {
        if (error instanceof TrialWrite) continue;
        // A fault that is not a refusal stays for the run to meet and log.
        if (!(error instanceof DocumentError)) continue;
        const { write: _write, ...kept } = item;
        items[at] = {
          ...kept,
          outcome: 'failed',
          changes: [],
          lines: undefined,
          errors: [refusalOf(type, item, error, locale, columns)],
        };
      }
    }
    return { tried, untried };
  }

  /**
   * Names a catalog holds once (a group, or a record named by its field): a second row with a name of the first, or of a
   * record already there, is under "Lỗi" without being written. A trial alone would miss two rows of one file.
   */
  private async refuseTakenNames(
    type: DocumentType,
    items: StoredPlanItem[],
  ): Promise<void> {
    const naming = type.kind === 'catalog' ? type.naming : undefined;
    if (
      type.kind !== 'catalog' ||
      !(type.tree || (naming && naming.onTaken !== 'suffix'))
    )
      return;
    const named = items.flatMap((item, at) => {
      const name = textOf(item.write?.values.name).trim();
      return name && (item.outcome === 'created' || item.outcome === 'updated')
        ? [{ at, name, normal: normalizeSearch(name) }]
        : [];
    });
    if (!named.length) return;
    const held = new Map<string, string>();
    for (let from = 0; from < named.length; from += 500)
      for (const row of await this.connection.query
        .selectFrom(type.collection)
        .select(['id', 'name'])
        .where(
          'name',
          'in',
          named.slice(from, from + 500).map((one) => one.name),
        )
        .execute<{ id: string; name: string }>())
        held.set(normalizeSearch(row.name), row.id);
    const seen = new Set<string>();
    for (const { at, normal } of named) {
      const item = items[at];
      const holder = held.get(normal);
      const taken = holder !== undefined && holder !== item.recordId;
      if (!taken && !seen.has(normal)) {
        seen.add(normal);
        continue;
      }
      items[at] = refused(item, {
        row: item.rows[0],
        column: 'name',
        code: seen.has(normal) ? 'DUPLICATE_IN_FILE' : 'DUPLICATE_KEY',
      });
    }
  }

  private async runImport(
    row: Record<string, unknown>,
    actor: ExcelActor,
    report?: (percent: number) => Promise<void>,
  ): Promise<void> {
    const id = String(row.id);
    const documents = this.deps.documents();
    const caller = this.caller(actor);
    const typeKey = String(row.typeKey);
    const type = documents.type(typeKey);
    const options = json<{ submitAfter?: boolean; locale?: string }>(
      row.options,
      {},
    );
    const plan = await this.readPlan(row);
    await this.patch(id, {
      status: 'running',
      startedAt: row.startedAt ?? new Date(),
    });
    await this.assertAction(actor, type, 'import');
    // Records a run before a crash already wrote: not written twice.
    const done = new Set(
      (
        await this.connection.query
          .selectFrom('excelImportRecords')
          .select(['sort'])
          .where('taskId', '=', id)
          .execute<{ sort: number }>()
      ).map((item) => Number(item.sort)),
    );
    const work = parentsFirst(
      type,
      plan.items.filter(
        (item) => item.outcome === 'created' || item.outcome === 'updated',
      ),
    );
    const rowsOf = (items: readonly PlanItem[]) =>
      items.reduce((sum, item) => sum + item.rows.length, 0);
    const total = rowsOf(plan.items);
    let processed = rowsOf(
      plan.items.filter(
        (item) => item.outcome !== 'created' && item.outcome !== 'updated',
      ),
    );
    const tick = this.progress(id, () => total, report);
    let submitted = 0;
    let submitFailed = 0;
    const lineKey = plan.line;
    await withAuditOrigin({ source: 'import', importId: id }, async () => {
      for (const item of work) {
        processed += item.rows.length;
        if (done.has(item.index)) continue;
        const write = item.write!;
        try {
          await this.findParent(type, item);
          if (item.outcome === 'created') {
            // Without "submit after", the import's row is written in the record's own transaction: one commit per
            // record, and a crash can no longer leave a record the import does not know it wrote (and would write
            // again on resume). Submitting changes the record after, so that path records it after the submit.
            const together = !(options.submitAfter && type.kind === 'document');
            const record = await this.writeItem(
              caller,
              typeKey,
              lineKey,
              item,
              together
                ? {
                    inTransaction: (tx, saved) =>
                      this.remember(
                        id,
                        item,
                        'created',
                        saved,
                        saved,
                        write,
                        tx,
                      ),
                  }
                : undefined,
            );
            let after = record;
            if (options.submitAfter && type.kind === 'document')
              try {
                await documents.transition(
                  caller,
                  typeKey,
                  String(record.id),
                  'submit',
                );
                submitted += 1;
                after = await documents.get(caller, typeKey, String(record.id));
              } catch {
                submitFailed += 1;
              }
            if (!together)
              await this.remember(id, item, 'created', record, after, write);
          } else {
            // The record as the update reads it under its lock is the one compared with the preview, and the import's
            // row commits with the change: no separate read before, no separate write after.
            let before: DocumentRecord | undefined;
            try {
              await this.writeItem(caller, typeKey, lineKey, item, {
                check: (current) => {
                  before = current;
                  if (write.stamp && iso(current.updatedAt) !== write.stamp)
                    throw new ChangedSincePreview();
                },
                inTransaction: (tx, saved) =>
                  this.remember(
                    id,
                    item,
                    'updated',
                    { ...before, ...saved },
                    saved,
                    write,
                    tx,
                  ),
              });
            } catch (error) {
              if (!(error instanceof ChangedSincePreview)) throw error;
              item.outcome = 'failed';
              item.errors = [
                { row: item.rows[0], code: 'CHANGED_SINCE_PREVIEW' },
              ];
            }
          }
        } catch (error) {
          // One record, one transaction: a refused line drops the whole document (permissions.md, "Luật").
          item.outcome = 'failed';
          item.errors = [
            refusalOf(
              type,
              item,
              error,
              this.locale(options.locale),
              plan.columns,
            ),
          ];
          if (!(error instanceof DocumentError))
            this.deps.logger?.warn(
              {
                taskId: id,
                index: item.index,
                error: (error as Error).message,
              },
              'excel import row failed',
            );
        }
        await tick(processed);
      }
    });
    const counts: Record<string, number> = {
      ...countsOf(plan.items),
      ...(options.submitAfter ? { submitted, submitFailed } : {}),
    };
    const runFailed = plan.items.some(
      (item) =>
        item.outcome === 'failed' &&
        item.errors.some(
          (error) =>
            error.code === 'CHANGED_SINCE_PREVIEW' ||
            error.code === 'REJECTED' ||
            error.code === 'NOT_EDITABLE' ||
            error.code === 'TURNED_OFF' ||
            error.code === 'UNIT_NOT_ALLOWED',
        ),
    );
    let errorFileKey = row.errorFileKey as string | null;
    if (runFailed) {
      await this.deps.disk().put(String(row.planKey), JSON.stringify(plan));
      const { t } = await this.words(this.locale(options.locale));
      errorFileKey = await this.writeErrors(id, plan, t);
    }
    await this.patch(id, {
      status: 'completed',
      processed: total,
      counts,
      errorFileKey,
      finishedAt: new Date(),
    });
    const audit = this.deps.audit();
    if (audit)
      await withAuditOrigin({ source: 'import', importId: id }, () =>
        audit.recordStandalone({
          category: 'data',
          action: 'excel.import',
          objectType: typeKey,
          objectId: id,
          objectLabel: `#${textOf(row.seq)}`,
          changes: {
            details: { ...counts, fileName: textOf(row.fileName) },
          },
        }),
      );
    for (const listener of this.importListeners.get(typeKey) ?? [])
      try {
        await listener(id, counts);
      } catch (error) {
        this.deps.logger?.error(
          { taskId: id, error: (error as Error).message },
          'excel import listener failed',
        );
      }
    await this.notifyFinished(id);
  }

  /** The record an import wrote, for its history and its undo. */
  private async remember(
    taskId: string,
    item: PlanItem,
    action: 'created' | 'updated',
    record: DocumentRecord,
    after: DocumentRecord,
    write: PlanWrite,
    /** The record's own transaction, when the row commits with it. */
    tx?: DatabaseConnection,
  ) {
    const label = record.number ?? record.code ?? item.key;
    await (tx ?? this.connection).query
      .insertInto('excelImportRecords')
      .values({
        id: randomUUID(),
        taskId,
        recordId: String(record.id),
        label: label === null || label === undefined ? null : textOf(label),
        action,
        before:
          action === 'updated'
            ? JSON.stringify({
                values: write.before ?? {},
                ...(write.beforeLines ? { lines: write.beforeLines } : {}),
              })
            : null,
        after: JSON.stringify({
          values: write.values,
          ...(write.lines ? { lines: write.lines } : {}),
        }),
        stamp: iso(after.updatedAt),
        undo: null,
        undoReason: null,
        sort: item.index,
      })
      .execute();
  }

  // ---------------------------------------------------------------- undo

  /** "Hoàn tác lần nhập": queues it. The importer while they may still import, or an administrator. */
  async startUndo(
    id: string,
    actor: ExcelActor,
    admin: boolean,
    receipt?: OperationReceipt,
  ): Promise<ExcelTask> {
    const row = await this.row(id);
    if (
      !row ||
      row.kind !== 'import' ||
      (!admin && row.userId !== actor.userId)
    )
      throw new ExcelError('TASK_NOT_FOUND', `There is no import ${id}.`);
    // Before the status check, which the first undo made false; one click starts one undo.
    const call = receiptCall(receipt, {
      operation: `excel.undo:${id}`,
      input: {},
      ...(admin
        ? {}
        : {
            authorize: () =>
              this.assertAction(
                actor,
                this.deps.documents().type(String(row.typeKey)),
                'import',
              ),
          }),
    });
    const prior = await replayReceipt<ExcelTask>(this.connection, call);
    if (prior) {
      await this.ensureDispatched(id);
      return prior.data;
    }
    if (row.status !== 'completed')
      throw new ExcelError(
        'NOT_UNDOABLE',
        'Only a finished import can be undone, once.',
      );
    if (!admin)
      await this.assertAction(
        actor,
        this.deps.documents().type(String(row.typeKey)),
        'import',
      );
    const options = json<Record<string, unknown>>(row.options, {});
    return this.queueTask(call, async (connection) => {
      const result = await connection.query
        .updateTable('excelTasks')
        .set({
          status: 'undoing',
          // The import's own hand-over is done; the undo is handed over anew.
          dispatchedAt: null,
          undoneById: actor.userId,
          // The undo runs as the person who asked for it.
          options: JSON.stringify({
            ...options,
            undoIdentity: this.identityOf(actor),
            undoName: actor.userName ?? null,
            undoAccount: actor.account ?? null,
          }),
        })
        .where('id', '=', id)
        .where('status', '=', 'completed')
        .execute();
      // Two undos at once: the second finds it started and queues nothing (it used to queue the undo twice).
      if ((result.updatedCount ?? 1) === 0)
        throw new ExcelError(
          'NOT_UNDOABLE',
          'Only a finished import can be undone, once.',
        );
      return id;
    });
  }

  private async runUndo(
    row: Record<string, unknown>,
    importer: ExcelActor,
    report?: (percent: number) => Promise<void>,
  ): Promise<void> {
    const id = String(row.id);
    const options = json<{
      undoIdentity?: StoredIdentity;
      undoName?: string | null;
      undoAccount?: string | null;
    }>(row.options, {});
    const authorization = this.deps.authorization();
    const actor: ExcelActor =
      options.undoIdentity && authorization
        ? {
            authz: authorization.for({
              principal: { ...options.undoIdentity.principal },
              ...(options.undoIdentity.subjects
                ? { subjects: [...options.undoIdentity.subjects] }
                : {}),
            }),
            userId: options.undoIdentity.principal.id,
            ...(options.undoName ? { userName: options.undoName } : {}),
            ...(options.undoAccount ? { account: options.undoAccount } : {}),
          }
        : importer;
    await this.as(actor, async () => {
      const documents = this.deps.documents();
      const caller = this.caller(actor);
      const typeKey = String(row.typeKey);
      const records = await this.connection.query
        .selectFrom('excelImportRecords')
        .selectAll()
        .where('taskId', '=', id)
        .orderBy('sort', 'desc')
        .execute<Record<string, unknown>>();
      const total = records.length;
      const tick = this.progress(id, () => total, report);
      let processed = 0;
      let undone = 0;
      let skipped = 0;
      await this.patch(id, { processed: 0, total });
      await withAuditOrigin({ source: 'import', importId: id }, async () => {
        for (const record of records) {
          processed += 1;
          if (record.undo) {
            if (record.undo === 'done') undone += 1;
            else skipped += 1;
            continue;
          }
          let outcome:
            { undo: 'done' } | { undo: 'skipped'; reason: UndoProblem };
          try {
            const current = await documents.get(
              caller,
              typeKey,
              String(record.recordId),
            );
            if (record.stamp && iso(current.updatedAt) !== record.stamp)
              outcome = { undo: 'skipped', reason: 'EDITED_SINCE' };
            else if (record.action === 'created') {
              if (
                current.status === 'approved' &&
                this.undoByCancel.has(typeKey)
              ) {
                await documents.transition(
                  caller,
                  typeKey,
                  String(record.recordId),
                  'cancel',
                  { reason: 'Import undone' },
                );
                outcome = { undo: 'done' };
              } else if (
                current.status !== undefined &&
                current.status !== 'draft'
              )
                outcome = { undo: 'skipped', reason: 'NOT_DRAFT' };
              else {
                await documents.remove(
                  caller,
                  typeKey,
                  String(record.recordId),
                );
                outcome = { undo: 'done' };
              }
            } else {
              const before = json<{
                values?: Record<string, unknown>;
                lines?: Record<string, unknown>[];
              }>(record.before, {});
              const lineKey = documents.type(typeKey).lines[0]?.key;
              await documents.update(
                caller,
                typeKey,
                String(record.recordId),
                before.values ?? {},
                before.lines && lineKey
                  ? { [lineKey]: before.lines.map((values) => ({ values })) }
                  : undefined,
              );
              outcome = { undo: 'done' };
            }
          } catch (error) {
            const reason: UndoProblem =
              error instanceof DocumentError
                ? error.reason === 'DOC_NOT_FOUND'
                  ? 'NOT_FOUND'
                  : error.reason === 'ACTION_DENIED' &&
                      record.action === 'created'
                    ? 'DELETE_DENIED'
                    : error.reason === 'NOT_EDITABLE'
                      ? 'SUBMITTED'
                      : error.reason === 'HAS_DESCENDANTS' ||
                          error.reason === 'HAS_EFFECTIVE_DESCENDANTS'
                        ? 'HAS_DESCENDANTS'
                        : 'REJECTED'
                : 'REJECTED';
            outcome = { undo: 'skipped', reason };
          }
          await this.connection.query
            .updateTable('excelImportRecords')
            .set({
              undo: outcome.undo,
              undoReason: outcome.undo === 'skipped' ? outcome.reason : null,
            })
            .where('id', '=', String(record.id))
            .execute();
          if (outcome.undo === 'done') undone += 1;
          else skipped += 1;
          await tick(processed);
        }
      });
      const counts = {
        ...json<Record<string, number>>(row.counts, {}),
        undone,
        skipped,
      };
      await this.patch(id, {
        status: 'undone',
        processed: total,
        counts,
        undoneAt: new Date(),
      });
      const audit = this.deps.audit();
      if (audit)
        await withAuditOrigin({ source: 'import', importId: id }, () =>
          audit.recordStandalone({
            category: 'data',
            action: 'excel.importUndo',
            objectType: typeKey,
            objectId: id,
            objectLabel: `#${textOf(row.seq)}`,
            changes: { details: { undone, skipped } },
          }),
        );
    });
    await this.notifyFinished(id);
  }

  /** The records of an import: what it did to each, and, once undone, whether each was undone or why not. */
  async importRecords(
    id: string,
    viewer: { userId: string; readsAll: boolean },
    query: {
      readonly undo?: 'done' | 'skipped';
      readonly limit?: number;
      readonly offset?: number;
    },
  ): Promise<{ items: Record<string, unknown>[]; total: number }> {
    const row = await this.row(id);
    if (
      !row ||
      row.kind !== 'import' ||
      (!viewer.readsAll && row.userId !== viewer.userId)
    )
      throw new ExcelError('TASK_NOT_FOUND', `There is no import ${id}.`);
    let statement = this.connection.query
      .selectFrom('excelImportRecords')
      .where('taskId', '=', id);
    if (query.undo) statement = statement.where('undo', '=', query.undo);
    const rows = await statement
      .select(['recordId', 'label', 'action', 'undo', 'undoReason', 'sort'])
      .orderBy('sort', 'asc')
      .limit(Math.min(Math.max(query.limit ?? 50, 1), 200))
      .offset(Math.max(query.offset ?? 0, 0))
      .execute<Record<string, unknown>>();
    const counted = await statement
      .select((eb) => [eb.fn.countAll().as('count')])
      .execute<{ count: number | string }>();
    return { items: rows, total: Number(counted[0]?.count ?? 0) };
  }

  private async notifyFinished(id: string) {
    if (!this.deps.notify) return;
    const row = await this.row(id);
    if (!row) return;
    const task = this.toTask(row);
    // An export of a page or of picked rows is downloaded at once; only the long ones go to the Inbox.
    if (
      task.kind === 'export' &&
      task.status === 'completed' &&
      (task.counts.rows ?? 0) <= 1000
    )
      return;
    const options = json<{
      request?: { typeTitle?: string };
      typeTitle?: string;
    }>(row.options, {});
    await this.deps
      .notify({
        task,
        typeTitle:
          options.typeTitle ?? options.request?.typeTitle ?? task.typeKey,
        ...(this.deps.registry.get(task.typeKey)
          ? { typeTitleKey: this.deps.registry.get(task.typeKey)!.title }
          : {}),
      })
      .catch((error: Error) =>
        this.deps.logger?.warn(
          { taskId: id, error: error.message },
          'excel notice not sent',
        ),
      );
  }
}

function countsOf(items: readonly PlanItem[]): Record<string, number> {
  const counts: Record<string, number> = {
    created: 0,
    updated: 0,
    unchanged: 0,
    failed: 0,
  };
  for (const item of items) counts[item.outcome] += 1;
  return counts;
}

function mapValues(
  values: Record<string, unknown>,
  map: (value: unknown) => unknown,
) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, map(value)]),
  );
}

/** Rows that stay in view (the streamed sheet takes them only when it is added). */
function frozen(rows: number): Partial<ExcelJS.AddWorksheetOptions> {
  return { views: [{ state: 'frozen', ySplit: rows, xSplit: 0 }] };
}

function columnLetter(index: number): string {
  let result = '';
  let rest = index;
  while (rest > 0) {
    const mod = (rest - 1) % 26;
    result = String.fromCharCode(65 + mod) + result;
    rest = Math.floor((rest - 1) / 26);
  }
  return result;
}

export const excelServiceToken: ServiceToken<ExcelService> =
  createServiceToken<ExcelService>('erp2/excel-service');

/** Lets timers and I/O (other requests) run before the task goes on; `setImmediate` runs after the poll phase. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** `dd/MM/yyyy HH:mm` in the company's day, for the foot of a printed page. */
function printedAt(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** The writer's options from what the export dialog or the print view sent. */
function outputChoices(request: ReportExportRequest): OutOptions {
  const base = defaultOptions(request.format);
  return {
    ...base,
    includeFilters: Boolean(request.includeFilters),
    includeIndentation: Boolean(request.includeIndentation),
    includeHiddenColumns: Boolean(request.includeHiddenColumns),
    appliedFilters: request.appliedFilters ?? [],
    csv: request.csv ?? base.csv,
    // No choice: the file is laid out by its width (`writers.ts`, `pageOf`).
    ...(request.orientation ? { orientation: request.orientation } : {}),
    ...(request.pick ? { pick: request.pick } : {}),
  };
}
