import { createHash, randomUUID } from 'node:crypto';
import {
  STATS_DAYS,
  loadRuns,
  recentOf,
  summarise,
  type Counted,
  type PrintStats,
  type RecentRun,
} from './stats.js';
import path from 'node:path';

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { Closed } from '../features/closed.js';
import type { StatutoryReport } from '../accounting/financial/template.js';
import { readCompanyRow } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentService } from '../documents/service.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import {
  documentData,
  documentTags,
  type PrintLabels,
  type TagInfo,
} from './dto.js';
import { PrintError } from './errors.js';
import { INVOICE_TYPES, invoiceExtras } from './invoice-print.js';
import { buyingListPrint, isBuyingListRecord } from './buying-list-print.js';
import { paymentReason } from './payment-reason.js';
import { readableIds } from './readable-ids.js';
import { JOURNAL_PRINT_PAGES, journalData } from './buying-journal-data.js';
import {
  FX_BOOK_PRINT_ROWS,
  fxBookData,
  fxBookLineCount,
  fxBookTarget,
} from './fx-book-data.js';
import type { FxBook } from '../accounting/reports/fx-books.js';
import type {
  BuyingJournal,
  JournalPage,
} from '../accounting/reports/buying-journal.js';
import {
  BUYING_MONTH_REPORT,
  BUYING_MONTH_SHEETS,
  buyingMonthData,
} from './buying-month-data.js';
import { reportAccess } from '../purchasing/visibility.js';
import { dateParts, dateTimeText } from './format.js';
import { headPicture } from './letter-head.js';
import {
  REPORT_TARGETS,
  reportTags,
  reportTarget,
  noteData,
  treeData,
  trialData,
  tt99Data,
} from './report-data.js';
import {
  noteFrameworkOf,
  noteReportKey,
} from '../accounting/notes/note-types.js';
import type {
  PrintFormat,
  RenderedFile,
  TemplateRenderer,
} from './renderer.js';
import {
  printLanguage,
  resolvePrintLanguage,
  type PrintLanguage,
} from './language.js';
import { ofOtherFramework } from '../accounting/framework.js';
import { REGIME_SEEDS, SEED_TEMPLATES, shippedTemplate } from './seeds.js';
import { sheetWord } from './sheet-words.js';
import {
  blankAccountsWhenClosed,
  isReturn,
  returnPrint,
  STOCK_PRINT_TYPES,
  stockPrint,
} from './stock-print.js';
import type { Book, Summary } from '../stock/reports-books.js';
import {
  STOCK_BOOK_PRINT_ROWS,
  stockBookData,
  stockBookTarget,
} from './stock-book-data.js';
import { firstPagePng, inThumbnailLine } from './thumbnail.js';
import {
  sampleData,
  tagPaths,
  COMMON_TAGS,
  RFQ_SUPPLIER_TAGS,
} from './tags.js';
import { checkTemplate, templateHasWords } from './template-check.js';

/**
 * Printing by template (`.agents/rules/print.md`): the store of templates and revisions, the print settings, one record
 * or one report printed now, and many records (or a big report) printed in the background as a run.
 *
 * Two grants, `erp.print` `manage` (the templates and the settings) and `erp.print` `print` (printing); nobody has either
 * by default. Printing is also bound by the person's view of the record: the data comes from the document service as them,
 * so a record outside their scope is refused as a missing one and a field of a group they cannot see prints blank.
 */

export const PRINT_ACCESS = {
  id: 'erp.print',
  actions: ['manage', 'print'],
} as const;

/** The most records one print takes, the most a request names, and how long a run's file is kept. */
export const MAX_RECORDS = 100;
export const RUN_FILE_DAYS = 7;
export const STUCK_RUN_MS = 15 * 60_000;

const ID = /^[A-Za-z0-9_.:-]{1,64}$/u;

export interface PrintActor {
  readonly authz: AuthorizationContext;
  readonly userId: string;
  readonly userName?: string;
  readonly account?: string;
}

export interface PrintDisk {
  put(key: string, contents: string | Uint8Array): Promise<void>;
  getBytes(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export interface PrintDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly audit: () => AuditService | undefined;
  readonly renderer: TemplateRenderer;
  readonly disk: () => PrintDisk;
  readonly newId?: () => string;
  /** What is switched off (.agents/rules/features.md). */
  readonly closed?: () => Promise<Closed>;
  /** The report engine, when the accounting reports are registered. */
  readonly reports?: () => ReportEngine | undefined;
  /** The readers of the stock books (K3) as the person's view scope reaches them; `undefined` when the person may not view the stock. */
  readonly stockBooks?: () => StockBookReader | undefined;
  /** The accounting regime of the company (`companyFramework`): a document print picks the issued template of that regime only. */
  readonly framework?: () => Promise<'tt99' | 'tt133'>;
  readonly authorization?: () => AuthorizationFor | undefined;
  /** Hands a run to the jobs service; without it the run is made in this process. */
  readonly dispatch?: (runId: string) => Promise<void>;
  readonly logger?: {
    warn(bindings: object, message: string): void;
    error(bindings: object, message: string): void;
  };
}

export interface AuthorizationFor {
  for(identity: {
    principal: { type: string; id: string };
    subjects?: { type: string; id: string }[];
  }): AuthorizationContext;
}

/**
 * A template of the circular the company does not keep its books under: a report of it, or one of the issued documents that exist
 * once for each circular (the Phiếu thu/chi of Circular 99 and of 133 share the document type). It is neither listed nor picked.
 */
function otherRegime(
  template: TemplateView,
  framework: 'tt99' | 'tt133',
): boolean {
  if (template.targetKind === 'report')
    return ofOtherFramework(template.targetKey, framework);
  const seed = REGIME_SEEDS[template.id.replace(/^seed-/u, '')];
  return seed !== undefined && seed !== framework;
}

/**
 * The templates of the company's circular. The shipped default is the Circular 99 one of a pair (`X` and `X.tt133`): where
 * the other circular's paper takes its place it is the default too, unless the company has chosen one for the same case.
 */
function forRegime(
  rows: readonly TemplateView[],
  framework: 'tt99' | 'tt133' | undefined,
): TemplateView[] {
  if (!framework) return [...rows];
  const kept = rows.filter((row) => !otherRegime(row, framework));
  for (const dropped of rows) {
    if (!dropped.isDefault || !otherRegime(dropped, framework)) continue;
    const twinId = dropped.id.endsWith('.tt133')
      ? dropped.id.slice(0, -'.tt133'.length)
      : `${dropped.id}.tt133`;
    const at = kept.findIndex((row) => row.id === twinId && row.active);
    if (at < 0) continue;
    const twin = kept[at];
    const chosen = kept.some(
      (row) =>
        row.isDefault &&
        row.targetKey === twin.targetKey &&
        row.whenField === twin.whenField &&
        row.whenValue === twin.whenValue,
    );
    if (!chosen) kept[at] = { ...twin, isDefault: true };
  }
  return kept;
}

/** Goods a customer sends back come into stock: the delivery note of a return is printed on the goods received note. */
const RETURN_SLIPS = [
  'seed-purchaseReceipt.receipt',
  'seed-purchaseReceipt.receipt.tt133',
];

/** What the print of a stock book reads: the books of the screens, for one person. */
export interface StockBookReader {
  book(
    actor: PrintActor,
    filters: Record<string, unknown>,
  ): Promise<Book | undefined>;
  summary(
    actor: PrintActor,
    filters: Record<string, unknown>,
  ): Promise<Summary | undefined>;
}

/** What a report print needs of the report engine (`ReportRunService`, `seedTt99`, the row labels of the tree). */
export interface ReportEngine {
  compute(
    report:
      'balanceSheet' | 'profitAndLoss' | 'cashFlow' | 'financialStatement',
    template: string | undefined,
    filters: Record<string, unknown>,
  ): Promise<unknown>;
  templateName(
    report: StatutoryReport,
    method: 'indirect' | 'direct',
    framework?: 'tt99' | 'tt133',
  ): string;
  ensureSeeded(framework?: 'tt99' | 'tt133'): Promise<void>;
  /** The trial balance (F01-DNN) of the screen's own engine, at level 1. */
  trialBalance?(filters: Record<string, unknown>): Promise<unknown>;
  /** The Thuyết minh (B09) saved under this id, as the screen draws it (`NoteService.view`). */
  noteView?(id: string): Promise<unknown>;
  /** The purchase journal (S03a3) of the screen's own reader, every page. */
  buyingJournal?(filters: {
    from: string;
    to: string;
    supplier?: string | undefined;
  }): Promise<BuyingJournal & { readonly pages?: readonly JournalPage[] }>;
  /** The books in a foreign currency of the period (every account, party and currency), with the company's currency. */
  foreignBooks?(
    kind: 'party' | 'payment',
    filters: {
      from: string;
      to: string;
      account?: string | undefined;
      partyType?: 'customer' | 'supplier' | undefined;
      party?: string | undefined;
      currency?: string | undefined;
    },
  ): Promise<{ books: readonly FxBook[]; companyCurrency: string }>;
}

export type TemplateRow = Record<string, unknown>;

export interface TemplateView {
  readonly id: string;
  readonly targetKind: 'document' | 'report';
  readonly targetKey: string;
  readonly name: string;
  readonly format: PrintFormat;
  readonly description: string | null;
  readonly active: boolean;
  readonly isDefault: boolean;
  readonly whenField: string | null;
  readonly whenValue: string | null;
  readonly builtin: boolean;
  /** A template the application issued whose file someone changed: it is theirs and a new release never writes over it. */
  readonly edited: boolean;
  /** The language a print starts in when the document names none; empty means the person's own. */
  readonly defaultPrintLanguage: PrintLanguage | null;
  /** Whether the language of a print changes it: an unchanged issued file without `{t(...)}` is Vietnamese in every language. */
  readonly followsLanguage: boolean;
  readonly revision: number;
  readonly revisionId: string | null;
  readonly fileName: string | null;
  readonly size: number | null;
  readonly updatedAt: string;
  readonly createdAt: string;
}

export interface RevisionView {
  readonly id: string;
  readonly revision: number;
  readonly fileName: string;
  readonly size: number;
  readonly sha256: string;
  readonly note: string | null;
  readonly createdAt: string;
  readonly createdById: string | null;
  readonly current: boolean;
}

export interface RunView {
  readonly id: string;
  readonly status: 'queued' | 'running' | 'done' | 'failed';
  readonly targetKind: 'document' | 'report';
  readonly targetKey: string;
  readonly total: number | null;
  readonly processed: number;
  readonly fileName: string | null;
  readonly message: string | null;
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

export interface PrintOptions {
  readonly output: 'pdf' | 'native';
  readonly letterhead: boolean;
  readonly labels: PrintLabels;
  /** The language of the print; when absent it is the document's, then the template's, then Vietnamese (Frappe's order). */
  readonly language?: PrintLanguage | undefined;
}

export interface PrintedFile {
  readonly bytes: Buffer;
  readonly mimeType: string;
  readonly fileName: string;
  readonly extension: string;
}

export type PrintResult =
  | { readonly kind: 'file'; readonly file: PrintedFile }
  | { readonly kind: 'run'; readonly run: RunView };

const text = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return String(value);
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
};
const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';
const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : text(value);
const json = <T>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
};
const ascii = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .replace(/[^A-Za-z0-9._-]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 80);

const TYPE_TITLE_FALLBACK = 'Chung tu';

/** The language a document names (`language`: a Language record, whose code is its id, or the code as text). */
function documentLanguage(
  data: Readonly<Record<string, unknown>>,
): PrintLanguage | null {
  const held = data.language;
  if (held && typeof held === 'object') {
    const link = held as { code?: unknown; id?: unknown };
    return printLanguage(link.code) ?? printLanguage(link.id);
  }
  return printLanguage(held);
}

/** Whether a print target belongs to something switched off: a type, a stock book, or an accounting report. */
export function targetOff(off: Closed, kind: string, key: string): boolean {
  if (kind === 'document') return off.types.has(key);
  return off.has(stockBookTarget(key) ? 'stock' : 'accounting');
}

export class PrintService {
  private seeded?: Promise<void>;

  constructor(private readonly deps: PrintDeps) {}

  private connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private id(): string {
    return (this.deps.newId ?? randomUUID)();
  }

  // ------------------------------------------------------------ access

  async can(actor: PrintActor, action: 'manage' | 'print'): Promise<boolean> {
    return actor.authz.can({
      resource: { type: 'settings', id: PRINT_ACCESS.id },
      action,
    });
  }

  private async require(
    actor: PrintActor,
    action: 'manage' | 'print',
  ): Promise<void> {
    if (!(await this.can(actor, action)))
      throw new PrintError(
        action === 'manage' ? 'MANAGE_DENIED' : 'PRINT_DENIED',
        `Needs ${PRINT_ACCESS.id} ${action}.`,
      );
  }

  private as<T>(actor: PrintActor, work: () => Promise<T>): Promise<T> {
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

  // ----------------------------------------------------------- targets

  /** The document types that can have a print (every registered document, not a catalog) and the reports. */
  async targets(): Promise<{
    documents: readonly { key: string; titleKey: string; subsystem: string }[];
    reports: readonly { key: string; titleKey: string }[];
  }> {
    const framework = await this.documentFramework();
    const off = await this.deps.closed?.();
    return {
      documents: this.deps.registry
        .list()
        .filter((type) => type.kind === 'document' && !off?.types.has(type.key))
        .map((type) => ({
          key: type.key,
          titleKey: type.title,
          subsystem: type.subsystem,
        })),
      reports: REPORT_TARGETS.filter(
        ({ key }) =>
          (!framework || !ofOtherFramework(key, framework)) &&
          !(off && targetOff(off, 'report', key)),
      ).map(({ key, titleKey }) => ({ key, titleKey })),
    };
  }

  /** A target of something switched off answers like one that does not exist. */
  async assertOn(kind: string, key: string): Promise<void> {
    const off = await this.deps.closed?.();
    if (off && targetOff(off, kind, key))
      throw new PrintError('TARGET_UNKNOWN', `No ${kind} target ${key}.`);
  }

  private assertTarget(kind: string, key: string): void {
    if (kind === 'document') {
      const type = this.deps.registry.get(key);
      if (!type || type.kind !== 'document')
        throw new PrintError('TARGET_UNKNOWN', `No document type ${key}.`);
    } else if (kind === 'report') {
      if (!reportTarget(key))
        throw new PrintError('TARGET_UNKNOWN', `No report ${key}.`);
    } else throw new PrintError('TARGET_UNKNOWN', `Unknown target ${kind}.`);
  }

  /** The tags a template of the target may name, with an example each (`GET /api/print/tags`). */
  tags(kind: string, key: string): TagInfo[] {
    this.assertTarget(kind, key);
    const own =
      kind === 'document'
        ? documentTags(this.deps.registry.get(key)!)
        : reportTags(key);
    return key === 'requestForQuotation'
      ? [...COMMON_TAGS, ...own, ...RFQ_SUPPLIER_TAGS]
      : [...COMMON_TAGS, ...own];
  }

  /**
   * The translation keys of the words a print of the type shows: each choice option (`scope` is the field, or
   * `<line>.<field>`), each status, and the type's name. The browser translates them and sends the result as `labels`,
   * because the words live in the client's locale files.
   */
  labelKeys(typeKey: string): { scope: string; value: string; key: string }[] {
    const type = this.deps.registry.get(typeKey);
    if (!type)
      throw new PrintError('TARGET_UNKNOWN', `No document type ${typeKey}.`);
    const out: { scope: string; value: string; key: string }[] = [
      { scope: '$type', value: 'title', key: type.title },
    ];
    for (const status of [
      'draft',
      'review',
      'returned',
      'approved',
      'active',
      'paused',
      'completed',
      'closed',
      'cancelled',
    ])
      out.push({
        scope: 'status',
        value: status,
        key: `docs.statuses.${status}`,
      });
    for (const [value, key] of Object.entries(type.completedBy?.titles ?? {}))
      out.push({ scope: 'completed', value, key });
    const add = (
      scope: string,
      fields: Readonly<
        Record<
          string,
          {
            type: string;
            options?: readonly { value: string; title: string }[];
          }
        >
      >,
    ) => {
      for (const [name, field] of Object.entries(fields))
        if (field.type === 'choice')
          for (const option of field.options ?? [])
            out.push({
              scope: `${scope}${name}`,
              value: option.value,
              key: option.title,
            });
    };
    add('', type.fields);
    for (const line of type.lines) add(`${line.key}.`, line.fields);
    return out;
  }

  /** The choice fields of a document type, which a template may be tied to (`paymentType`). */
  conditionFields(typeKey: string): { field: string; values: string[] }[] {
    const type = this.deps.registry.get(typeKey);
    if (!type) return [];
    return Object.entries(type.fields)
      .filter(([, field]) => field.type === 'choice')
      .map(([field, definition]) => ({
        field,
        values: (definition.options ?? []).map((option) => option.value),
      }));
  }

  /** An id that is the same for the same key, so a retried call finds what its first attempt made. */
  private derived(receipt: OperationReceipt | undefined, part: string): string {
    if (!receipt) return this.id();
    return createHash('sha256')
      .update(`${receipt.principal}:${receipt.key}:${part}`)
      .digest('hex')
      .slice(0, 32);
  }

  // --------------------------------------------------------- templates

  /** Adds the templates the application ships whose `seedKey` no row has; once per process, safe in several. */
  seed(): Promise<void> {
    this.seeded ??= this.seedNow().catch((error: unknown) => {
      this.seeded = undefined;
      this.deps.logger?.error(
        { err: error },
        'print: seeding the templates failed',
      );
    });
    return this.seeded;
  }

  private async seedNow(): Promise<void> {
    const connection = this.connection();
    for (const seed of SEED_TEMPLATES) {
      if (
        seed.targetKind === 'document' &&
        !this.deps.registry.get(seed.targetKey)
      )
        continue;
      const found = await connection.query
        .selectFrom('printTemplates')
        .select(['id', 'seedHash', 'currentRevisionId'])
        .where('seedKey', '=', seed.seedKey)
        .executeTakeFirst<{
          id: string;
          seedHash: string | null;
          currentRevisionId: string | null;
        }>();
      // One seed whose file is missing (a release half built) must not stop the seeds after it: every print of a document
      // type would then find no template.
      let bytes: Buffer;
      try {
        bytes = shippedTemplate(seed.file);
      } catch (error) {
        this.deps.logger?.error(
          { err: error, seed: seed.seedKey },
          'print: a shipped template is missing',
        );
        continue;
      }
      if (found) {
        await this.refreshIssued(connection, seed, found, bytes);
        continue;
      }
      const id = `seed-${seed.seedKey}`;
      const revisionId = `${id}-1`;
      const fileKey = `print/templates/${id}/1.${seed.format}`;
      const now = new Date();
      const first = !(await this.hasDefault(
        connection,
        seed.targetKind,
        seed.targetKey,
        seed.whenField ?? null,
        seed.whenValue ?? null,
      ));
      try {
        await connection.transaction(async (tx) => {
          await tx.query
            .insertInto('printTemplates')
            .values({
              id,
              targetKind: seed.targetKind,
              targetKey: seed.targetKey,
              name: seed.name,
              format: seed.format,
              description: seed.description,
              active: true,
              isDefault: first,
              whenField: seed.whenField ?? null,
              whenValue: seed.whenValue ?? null,
              currentRevisionId: revisionId,
              seedKey: seed.seedKey,
              seedHash: createHash('sha256').update(bytes).digest('hex'),
              defaultPrintLanguage: null,
              createdById: null,
              createdAt: now,
              updatedAt: now,
            })
            .execute();
          await tx.query
            .insertInto('printTemplateRevisions')
            .values({
              id: revisionId,
              templateId: id,
              revision: 1,
              fileKey,
              fileName: seed.file,
              size: bytes.length,
              sha256: createHash('sha256').update(bytes).digest('hex'),
              tags: JSON.stringify([]),
              note: null,
              createdById: null,
              createdAt: now,
            })
            .execute();
        });
      } catch {
        // Another process added it first (the unique name): nothing to do.
        continue;
      }
      await this.deps.disk().put(fileKey, bytes);
    }
  }

  /**
   * A new release of the application may carry a better file for a template it issued earlier (Frappe: a "standard" print format is
   * rebuilt from the app's own file, a custom one is never touched, print_format.py). The template is the application's while the revision
   * in use is still the file it issued (`seedHash`); then the new file becomes a new revision, the old ones stay. A template someone
   * edited, or replaced with their own file, is left as it is. Two processes may meet here: the revision number is the next one, so the
   * second insert is refused by the unique `(templateId, revision)` and the guarded update changes nothing, and only the first one wins.
   */
  private async refreshIssued(
    connection: DatabaseConnection,
    seed: (typeof SEED_TEMPLATES)[number],
    found: {
      id: string;
      seedHash: string | null;
      currentRevisionId: string | null;
    },
    bytes: Buffer,
  ): Promise<void> {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const issued = found.seedHash;
    if (!issued || issued === sha || !found.currentRevisionId) return;
    const current = await connection.query
      .selectFrom('printTemplateRevisions')
      .select(['sha256'])
      .where('id', '=', found.currentRevisionId)
      .executeTakeFirst<{ sha256: string }>();
    if (!current || current.sha256 !== issued) return;
    const last = await connection.query
      .selectFrom('printTemplateRevisions')
      .select(['revision'])
      .where('templateId', '=', found.id)
      .orderBy('revision', 'desc')
      .executeTakeFirst<{ revision: number }>();
    const revision = Number(last?.revision ?? 0) + 1;
    const revisionId = `${found.id}-${revision}`;
    const fileKey = `print/templates/${found.id}/${revision}.${seed.format}`;
    const now = new Date();
    // The file first: a revision row never names a file that is not there. A second process writes the same bytes to the same key.
    await this.deps.disk().put(fileKey, bytes);
    try {
      await connection.transaction(async (tx) => {
        await tx.query
          .insertInto('printTemplateRevisions')
          .values({
            id: revisionId,
            templateId: found.id,
            revision,
            fileKey,
            fileName: seed.file,
            size: bytes.length,
            sha256: sha,
            tags: JSON.stringify([]),
            note: 'Updated to the file of the new release',
            createdById: null,
            createdAt: now,
          })
          .execute();
        const moved = await tx.query
          .updateTable('printTemplates')
          .set({ currentRevisionId: revisionId, seedHash: sha, updatedAt: now })
          .where('id', '=', found.id)
          .where('currentRevisionId', '=', found.currentRevisionId!)
          .where('seedHash', '=', issued)
          .execute();
        // Someone edited it between the read and now: undo the revision.
        if (!moved.updatedCount) throw new Error('print template changed');
      });
    } catch {
      // Another process did it first, or the template was edited meanwhile: nothing to do.
    }
  }

  private async hasDefault(
    connection: DatabaseConnection,
    kind: string,
    key: string,
    whenField: string | null,
    whenValue: string | null,
  ): Promise<boolean> {
    let query = connection.query
      .selectFrom('printTemplates')
      .select(['id'])
      .where('targetKind', '=', kind)
      .where('targetKey', '=', key)
      .where('isDefault', '=', true);
    query =
      whenField === null
        ? query.where('whenField', 'is', null)
        : query
            .where('whenField', '=', whenField)
            .where('whenValue', '=', whenValue!);
    return Boolean(await query.executeTakeFirst());
  }

  private view(
    row: TemplateRow,
    revision: TemplateRow | undefined,
  ): Omit<TemplateView, 'followsLanguage'> {
    return {
      id: text(row.id),
      targetKind: text(row.targetKind) as TemplateView['targetKind'],
      targetKey: text(row.targetKey),
      name: text(row.name),
      format: text(row.format) as PrintFormat,
      description: row.description ? text(row.description) : null,
      active: flag(row.active),
      isDefault: flag(row.isDefault),
      whenField: row.whenField ? text(row.whenField) : null,
      whenValue: row.whenValue ? text(row.whenValue) : null,
      builtin: Boolean(row.seedKey),
      // The application's own file, still unchanged: the hash it issued is the hash of the revision in use.
      edited:
        Boolean(row.seedKey) &&
        (!row.seedHash ||
          !revision ||
          text(revision.sha256) !== text(row.seedHash)),
      defaultPrintLanguage: printLanguage(row.defaultPrintLanguage),
      revision: revision ? Number(revision.revision) : 0,
      revisionId: row.currentRevisionId ? text(row.currentRevisionId) : null,
      fileName: revision ? text(revision.fileName) : null,
      size: revision ? Number(revision.size) : null,
      updatedAt: iso(row.updatedAt),
      createdAt: iso(row.createdAt),
    };
  }

  private async rows(where: {
    kind?: string;
    key?: string;
    activeOnly?: boolean;
    id?: string;
  }): Promise<TemplateView[]> {
    await this.seed();
    const connection = this.connection();
    let query = connection.query.selectFrom('printTemplates').selectAll();
    if (where.id) query = query.where('id', '=', where.id);
    if (where.kind) query = query.where('targetKind', '=', where.kind);
    if (where.key) query = query.where('targetKey', '=', where.key);
    if (where.activeOnly) query = query.where('active', '=', true);
    const templates = await query
      .orderBy('targetKind')
      .orderBy('targetKey')
      .orderBy('name')
      .execute<TemplateRow>();
    const off = await this.deps.closed?.();
    const open = off?.keys.length
      ? templates.filter(
          (row) => !targetOff(off, text(row.targetKind), text(row.targetKey)),
        )
      : templates;
    if (!open.length) return [];
    const ids = open.map((row) => text(row.currentRevisionId)).filter(Boolean);
    const revisions = ids.length
      ? await connection.query
          .selectFrom('printTemplateRevisions')
          .select(['id', 'revision', 'fileName', 'size', 'sha256'])
          .where('id', 'in', ids)
          .execute<TemplateRow>()
      : [];
    const byId = new Map(revisions.map((row) => [text(row.id), row]));
    return Promise.all(
      open.map(async (row) => {
        const view = this.view(row, byId.get(text(row.currentRevisionId)));
        return { ...view, followsLanguage: await this.followsLanguage(view) };
      }),
    );
  }

  /** A revision never changes its file, so it is read once. A template someone uploaded or changed is taken to follow. */
  private readonly wordsByRevision = new Map<string, Promise<boolean>>();

  private followsLanguage(
    view: Omit<TemplateView, 'followsLanguage'>,
  ): Promise<boolean> {
    const { builtin, edited, revisionId } = view;
    if (!builtin || edited || !revisionId) return Promise.resolve(true);
    let known = this.wordsByRevision.get(revisionId);
    if (!known) {
      known = this.templateBytes(view)
        .then(templateHasWords)
        .catch(() => {
          // A file that cannot be read now is read again next time.
          this.wordsByRevision.delete(revisionId);
          return true;
        });
      this.wordsByRevision.set(revisionId, known);
    }
    return known;
  }

  /** The templates a person sees: all to a manager, the turned-on ones to someone who may only print. */
  async list(
    actor: PrintActor,
    {
      offered,
      record,
      ...filter
    }: {
      kind?: string;
      key?: string;
      offered?: boolean;
      record?: string;
    } = {},
  ): Promise<TemplateView[]> {
    const manage = await this.can(actor, 'manage');
    if (!manage) await this.require(actor, 'print');
    const framework = await this.documentFramework();
    let rows =
      (offered || !manage) && filter.key === 'deliveryNote'
        ? await this.printable(filter.key, !manage)
        : await this.rows({ ...filter, activeOnly: !manage });
    // Whoever may not see the selling price is not offered the delivery note with amounts (it would only be refused).
    if (
      (offered || !manage) &&
      filter.key === 'deliveryNote' &&
      !(await this.priced(actor))
    )
      rows = rows.filter(
        (template) =>
          template.whenField === 'printWithoutAmount' ||
          template.whenField === 'isReturn',
      );
    const fitted = forRegime(rows, framework);
    return record && filter.kind === 'document' && filter.key
      ? this.forRecord(actor, filter.key, record, fitted)
      : fitted;
  }

  /**
   * The choice on one record's Print button: a return's paper is offered on a return only, and a goods slip that is a return
   * is offered no paper of goods going the usual way.
   */
  private async forRecord(
    actor: PrintActor,
    typeKey: string,
    id: string,
    rows: TemplateView[],
  ): Promise<TemplateView[]> {
    const returns = rows.filter((row) => row.whenField === 'isReturn');
    if (!returns.length) return rows;
    const record = await this.deps
      .documents()
      .get({ authz: actor.authz, userId: actor.userId }, typeKey, id);
    if (!isReturn(record))
      return rows.filter((row) => row.whenField !== 'isReturn');
    // An invoice's return is still an invoice: its own papers stay.
    return typeKey === 'deliveryNote' || typeKey === 'purchaseReceipt'
      ? returns
      : rows;
  }

  /** Whether the person is sent the money of a delivery note slip, which is the cost the goods left at. */
  private async priced(actor: PrintActor): Promise<boolean> {
    const documents = this.deps.documents();
    const levels = await documents.groupLevels(
      { authz: actor.authz, userId: actor.userId },
      documents.type('deliveryNote'),
    );
    return levels.get('cost') !== 'hidden';
  }

  /** The templates a record of a type may be printed on: its own, and for a delivery note the goods received note of a return. */
  private async printable(
    key: string,
    activeOnly: boolean,
  ): Promise<TemplateView[]> {
    const own = await this.rows({ kind: 'document', key, activeOnly });
    if (key !== 'deliveryNote') return own;
    const received = await this.rows({
      kind: 'document',
      key: 'purchaseReceipt',
      activeOnly,
    });
    return [
      ...own,
      ...received
        .filter((template) => RETURN_SLIPS.includes(template.id))
        .map((template) => ({
          ...template,
          targetKey: 'deliveryNote',
          name: template.name.replace('Phiếu nhập kho', 'Nhập hàng khách trả'),
          whenField: 'isReturn',
          whenValue: 'true',
        })),
    ];
  }

  async get(actor: PrintActor, id: string): Promise<TemplateView> {
    const manage = await this.can(actor, 'manage');
    if (!manage) await this.require(actor, 'print');
    const [found] = await this.rows({ id, activeOnly: !manage });
    if (!found)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    return found;
  }

  async revisions(actor: PrintActor, id: string): Promise<RevisionView[]> {
    await this.require(actor, 'manage');
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const rows = await this.connection()
      .query.selectFrom('printTemplateRevisions')
      .selectAll()
      .where('templateId', '=', id)
      .orderBy('revision', 'desc')
      .execute<TemplateRow>();
    return rows.map((row) => ({
      id: text(row.id),
      revision: Number(row.revision),
      fileName: text(row.fileName),
      size: Number(row.size),
      sha256: text(row.sha256),
      note: row.note ? text(row.note) : null,
      createdAt: iso(row.createdAt),
      createdById: row.createdById ? text(row.createdById) : null,
      current: text(row.id) === template.revisionId,
    }));
  }

  private async audit(
    tx: DatabaseConnection,
    action: string,
    template: { id: string; name: string },
    details: Record<string, unknown>,
    fields?: Record<string, { from: unknown; to: unknown }>,
  ): Promise<void> {
    await this.deps.audit()?.record(tx, {
      category: 'admin',
      action,
      objectType: 'print.template',
      objectId: template.id,
      objectLabel: template.name,
      changes: { details, ...(fields ? { fields } : {}) },
    });
  }

  /** The upload check against the tags the target offers, then a trial render with sample data. */
  private async checkUpload(
    kind: string,
    key: string,
    bytes: Uint8Array,
    format: PrintFormat,
  ) {
    const tags = this.tags(kind, key);
    const checked = await checkTemplate(bytes, format, tagPaths(tags));
    // The engine itself must accept the file: a formatter it does not know fails here, by name, not on a customer's print.
    try {
      await this.deps.renderer.render({
        format,
        template: bytes,
        data: sampleData(tags),
        output: 'document',
      });
    } catch (error) {
      if (
        error instanceof PrintError &&
        error.reason === 'TEMPLATE_RENDER_FAILED'
      )
        throw error;
      throw error;
    }
    return checked;
  }

  async create(
    actor: PrintActor,
    input: {
      targetKind: string;
      targetKey: string;
      name: string;
      description?: string | undefined;
      whenField?: string | null | undefined;
      whenValue?: string | null | undefined;
      fileName: string;
      bytes: Uint8Array;
      note?: string | undefined;
    },
    receipt?: OperationReceipt,
  ): Promise<TemplateView> {
    await this.require(actor, 'manage');
    const id = this.derived(receipt, 'template');
    const call = receiptCall(receipt, {
      operation: `print.templateCreate:${input.targetKind}:${input.targetKey}`,
      input: {
        name: input.name,
        fileName: input.fileName,
        size: input.bytes.length,
        whenField: input.whenField ?? null,
        whenValue: input.whenValue ?? null,
      },
    });
    if (await replayReceipt(this.connection(), call))
      return this.get(actor, id);
    this.assertTarget(input.targetKind, input.targetKey);
    await this.assertOn(input.targetKind, input.targetKey);
    const format = extensionOf(input.fileName);
    const name = input.name.trim();
    if (!name)
      throw new PrintError('FILE_REQUIRED', 'Give the template a name.');
    this.assertCondition(
      input.targetKind,
      input.targetKey,
      input.whenField,
      input.whenValue,
    );
    const checked = await this.checkUpload(
      input.targetKind,
      input.targetKey,
      input.bytes,
      format,
    );
    await this.seed();
    const connection = this.connection();
    const taken = await connection.query
      .selectFrom('printTemplates')
      .select(['id'])
      .where('targetKind', '=', input.targetKind)
      .where('targetKey', '=', input.targetKey)
      .where('name', '=', name)
      .executeTakeFirst();
    if (taken)
      throw new PrintError(
        'TEMPLATE_NAME_TAKEN',
        `${name} is already a template of this target.`,
      );
    const revisionId = `${id}-1`;
    const fileKey = `print/templates/${id}/1.${format}`;
    const now = new Date();
    const first = !(await this.hasDefault(
      connection,
      input.targetKind,
      input.targetKey,
      input.whenField ?? null,
      input.whenValue ?? null,
    ));
    await this.deps.disk().put(fileKey, input.bytes);
    try {
      await this.as(actor, () =>
        transactionUnder(connection, call, async (tx) => {
          await tx.query
            .insertInto('printTemplates')
            .values({
              id,
              targetKind: input.targetKind,
              targetKey: input.targetKey,
              name,
              format,
              description: input.description?.trim() || null,
              active: true,
              isDefault: first,
              whenField: input.whenField || null,
              whenValue: input.whenValue || null,
              currentRevisionId: revisionId,
              seedKey: null,
              createdById: actor.userId,
              createdAt: now,
              updatedAt: now,
            })
            .execute();
          await tx.query
            .insertInto('printTemplateRevisions')
            .values({
              id: revisionId,
              templateId: id,
              revision: 1,
              fileKey,
              fileName: input.fileName,
              size: checked.size,
              sha256: checked.sha256,
              tags: JSON.stringify(checked.tags),
              note: input.note?.trim() || null,
              createdById: actor.userId,
              createdAt: now,
            })
            .execute();
          await this.audit(
            tx,
            'print.templateUpload',
            { id, name },
            {
              target: `${input.targetKind}:${input.targetKey}`,
              format,
              fileName: input.fileName,
              size: checked.size,
              revision: 1,
              isDefault: first,
            },
          );
        }),
      );
    } catch (error) {
      await this.deps
        .disk()
        .delete(fileKey)
        .catch(() => undefined);
      throw error;
    }
    return this.get(actor, id);
  }

  /** A new revision. The old one stays current until the new file is checked, stored and read back. */
  async addRevision(
    actor: PrintActor,
    id: string,
    input: { fileName: string; bytes: Uint8Array; note?: string | undefined },
    receipt?: OperationReceipt,
  ): Promise<TemplateView> {
    await this.require(actor, 'manage');
    const call = receiptCall(receipt, {
      operation: `print.templateRevision:${id}`,
      input: { fileName: input.fileName, size: input.bytes.length },
    });
    if (await replayReceipt(this.connection(), call))
      return this.get(actor, id);
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const format = extensionOf(input.fileName);
    if (format !== template.format)
      throw new PrintError(
        'FORMAT_MISMATCH',
        `This template is a ${template.format.toUpperCase()}; a revision is the same format.`,
        { expected: template.format, detected: format },
      );
    const checked = await this.checkUpload(
      template.targetKind,
      template.targetKey,
      input.bytes,
      format,
    );
    const connection = this.connection();
    const last = await connection.query
      .selectFrom('printTemplateRevisions')
      .select(['revision'])
      .where('templateId', '=', id)
      .orderBy('revision', 'desc')
      .executeTakeFirst<{ revision: number }>();
    const revision = Number(last?.revision ?? 0) + 1;
    const revisionId = this.derived(receipt, 'revision');
    const fileKey = `print/templates/${id}/${revision}.${format}`;
    await this.deps.disk().put(fileKey, input.bytes);
    try {
      // Read back what was stored: the identity of the bytes is what the revision names.
      const stored = await this.deps.disk().getBytes(fileKey);
      if (createHash('sha256').update(stored).digest('hex') !== checked.sha256)
        throw new PrintError(
          'FILE_CORRUPT',
          'The stored file differs from the upload.',
        );
      const now = new Date();
      await this.as(actor, () =>
        transactionUnder(connection, call, async (tx) => {
          await tx.query
            .insertInto('printTemplateRevisions')
            .values({
              id: revisionId,
              templateId: id,
              revision,
              fileKey,
              fileName: input.fileName,
              size: checked.size,
              sha256: checked.sha256,
              tags: JSON.stringify(checked.tags),
              note: input.note?.trim() || null,
              createdById: actor.userId,
              createdAt: now,
            })
            .execute();
          await tx.query
            .updateTable('printTemplates')
            .set({ currentRevisionId: revisionId, updatedAt: now })
            .where('id', '=', id)
            .execute();
          await this.audit(
            tx,
            'print.templateRevision',
            template,
            {
              fileName: input.fileName,
              size: checked.size,
              note: input.note ?? null,
            },
            { revision: { from: template.revision, to: revision } },
          );
        }),
      );
    } catch (error) {
      await this.deps
        .disk()
        .delete(fileKey)
        .catch(() => undefined);
      throw error;
    }
    return this.get(actor, id);
  }

  /** Makes an older revision the current one again. Nothing is deleted. */
  async useRevision(
    actor: PrintActor,
    id: string,
    revisionId: string,
    receipt?: OperationReceipt,
  ): Promise<TemplateView> {
    await this.require(actor, 'manage');
    const call = receiptCall(receipt, {
      operation: `print.templateUse:${id}`,
      input: { revisionId },
    });
    if (await replayReceipt(this.connection(), call))
      return this.get(actor, id);
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const revision = await this.connection()
      .query.selectFrom('printTemplateRevisions')
      .select(['id', 'revision'])
      .where('id', '=', revisionId)
      .where('templateId', '=', id)
      .executeTakeFirst<{ id: string; revision: number }>();
    if (!revision)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No revision ${revisionId}.`);
    await this.as(actor, () =>
      transactionUnder(this.connection(), call, async (tx) => {
        await tx.query
          .updateTable('printTemplates')
          .set({ currentRevisionId: revisionId, updatedAt: new Date() })
          .where('id', '=', id)
          .execute();
        await this.audit(
          tx,
          'print.templateRevision',
          template,
          { restored: true },
          {
            revision: {
              from: template.revision,
              to: Number(revision.revision),
            },
          },
        );
      }),
    );
    return this.get(actor, id);
  }

  private assertCondition(
    kind: string,
    key: string,
    field: string | null | undefined,
    value: string | null | undefined,
  ): void {
    if (!field && !value) return;
    if (!field || !value)
      throw new PrintError(
        'TARGET_MISMATCH',
        'A condition names a field and a value.',
      );
    if (kind === 'report') {
      if (
        ['tt99.b03', 'tt99.b03klt', 'tt99.b03a', 'tt133.b03'].includes(key) &&
        field === 'method' &&
        ['indirect', 'direct'].includes(value)
      )
        return;
      throw new PrintError(
        'TARGET_MISMATCH',
        'This report has no such condition.',
      );
    }
    const found = this.conditionFields(key).find(
      (item) => item.field === field,
    );
    if (!found || !found.values.includes(value))
      throw new PrintError(
        'TARGET_MISMATCH',
        `${field} = ${value} is not a choice of ${key}.`,
      );
  }

  async update(
    actor: PrintActor,
    id: string,
    patch: {
      name?: string | undefined;
      description?: string | null | undefined;
      active?: boolean | undefined;
      isDefault?: boolean | undefined;
      whenField?: string | null | undefined;
      whenValue?: string | null | undefined;
      defaultPrintLanguage?: PrintLanguage | null | undefined;
    },
    receipt?: OperationReceipt,
  ): Promise<TemplateView> {
    await this.require(actor, 'manage');
    const call = receiptCall(receipt, {
      operation: `print.templateUpdate:${id}`,
      input: patch,
    });
    if (await replayReceipt(this.connection(), call))
      return this.get(actor, id);
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const connection = this.connection();
    const set: Record<string, unknown> = { updatedAt: new Date() };
    const fields: Record<string, { from: unknown; to: unknown }> = {};
    const note = (name: string, from: unknown, to: unknown) => {
      if (from !== to) fields[name] = { from, to };
    };
    if (patch.name !== undefined && patch.name.trim() !== template.name) {
      const name = patch.name.trim();
      if (!name)
        throw new PrintError('FILE_REQUIRED', 'Give the template a name.');
      const taken = await connection.query
        .selectFrom('printTemplates')
        .select(['id'])
        .where('targetKind', '=', template.targetKind)
        .where('targetKey', '=', template.targetKey)
        .where('name', '=', name)
        .where('id', '<>', id)
        .executeTakeFirst();
      if (taken)
        throw new PrintError('TEMPLATE_NAME_TAKEN', `${name} is taken.`);
      set.name = name;
      note('name', template.name, name);
    }
    if (patch.description !== undefined) {
      set.description = patch.description?.trim() || null;
      note('description', template.description, set.description);
    }
    if (patch.defaultPrintLanguage !== undefined) {
      set.defaultPrintLanguage = patch.defaultPrintLanguage;
      note(
        'defaultPrintLanguage',
        template.defaultPrintLanguage,
        patch.defaultPrintLanguage,
      );
    }
    let whenField = template.whenField;
    let whenValue = template.whenValue;
    if (patch.whenField !== undefined || patch.whenValue !== undefined) {
      whenField = patch.whenField ?? null;
      whenValue = patch.whenValue ?? null;
      this.assertCondition(
        template.targetKind,
        template.targetKey,
        whenField,
        whenValue,
      );
      set.whenField = whenField;
      set.whenValue = whenValue;
      note(
        'when',
        `${template.whenField ?? ''}=${template.whenValue ?? ''}`,
        `${whenField ?? ''}=${whenValue ?? ''}`,
      );
    }
    let makeDefault = patch.isDefault === true && !template.isDefault;
    if (patch.active === false && template.active) {
      if (template.isDefault)
        throw new PrintError(
          'TEMPLATE_IN_USE_AS_DEFAULT',
          'Make another template the default before turning this one off.',
        );
      set.active = false;
      note('active', true, false);
    }
    if (patch.active === true && !template.active) {
      set.active = true;
      note('active', false, true);
    }
    if (patch.isDefault === false && template.isDefault)
      throw new PrintError(
        'TEMPLATE_IN_USE_AS_DEFAULT',
        'Choose the new default instead of removing this one.',
      );
    if (makeDefault) {
      if (!(template.active || patch.active === true))
        throw new PrintError(
          'TEMPLATE_INACTIVE',
          'A turned-off template cannot be the default.',
        );
      set.isDefault = true;
      set.active = true;
      note('isDefault', false, true);
    }
    // A change of condition moves the template to another group; it is the default there only if that group has none.
    if (set.whenField !== undefined && !makeDefault) {
      const empty = !(await this.hasDefault(
        connection,
        template.targetKind,
        template.targetKey,
        whenField,
        whenValue,
      ));
      set.isDefault = empty && template.active;
      makeDefault = false;
      note('isDefault', template.isDefault, set.isDefault);
    }
    await this.as(actor, () =>
      transactionUnder(connection, call, async (tx) => {
        if (makeDefault) {
          let clear = tx.query
            .updateTable('printTemplates')
            .set({ isDefault: false })
            .where('targetKind', '=', template.targetKind)
            .where('targetKey', '=', template.targetKey)
            .where('id', '<>', id);
          clear =
            whenField === null
              ? clear.where('whenField', 'is', null)
              : clear
                  .where('whenField', '=', whenField)
                  .where('whenValue', '=', whenValue!);
          await clear.execute();
        }
        await tx.query
          .updateTable('printTemplates')
          .set(set)
          .where('id', '=', id)
          .execute();
        const action = fields.isDefault
          ? 'print.templateDefault'
          : fields.active
            ? 'print.templateActive'
            : 'print.templateUpdate';
        await this.audit(tx, action, template, {}, fields);
      }),
    );
    return this.get(actor, id);
  }

  async remove(
    actor: PrintActor,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    await this.require(actor, 'manage');
    const call = receiptCall(receipt, {
      operation: `print.templateDelete:${id}`,
      input: {},
    });
    if (await replayReceipt(this.connection(), call)) return;
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    if (template.builtin)
      throw new PrintError(
        'TEMPLATE_BUILTIN',
        'A template the application ships is turned off, not deleted.',
      );
    if (template.isDefault) {
      // A default is one per condition (all receipts, only payments to pay...): it is kept while another template of the
      // same condition could take over; the last one of its condition can go, and the other conditions are untouched.
      let sameCondition = this.connection()
        .query.selectFrom('printTemplates')
        .select(['id'])
        .where('targetKind', '=', template.targetKind)
        .where('targetKey', '=', template.targetKey)
        .where('id', '<>', id);
      sameCondition =
        template.whenField === null
          ? sameCondition.where('whenField', 'is', null)
          : sameCondition
              .where('whenField', '=', template.whenField)
              .where('whenValue', '=', template.whenValue!);
      const others = await sameCondition.executeTakeFirst();
      if (others)
        throw new PrintError(
          'TEMPLATE_IN_USE_AS_DEFAULT',
          'Make another template the default before deleting this one.',
        );
    }
    const revisions = await this.connection()
      .query.selectFrom('printTemplateRevisions')
      .select(['fileKey'])
      .where('templateId', '=', id)
      .execute<{ fileKey: string }>();
    await this.as(actor, () =>
      transactionUnder(this.connection(), call, async (tx) => {
        await tx.query
          .deleteFrom('printTemplateRevisions')
          .where('templateId', '=', id)
          .execute();
        await tx.query
          .deleteFrom('printTemplates')
          .where('id', '=', id)
          .execute();
        await this.audit(tx, 'print.templateDelete', template, {
          name: template.name,
          revisions: revisions.length,
        });
      }),
    );
    for (const { fileKey } of revisions)
      await this.deps
        .disk()
        .delete(fileKey)
        .catch(() => undefined);
  }

  /** The file of a revision (the current one by default), for "Tải mẫu gốc". */
  async download(
    actor: PrintActor,
    id: string,
    revisionId?: string,
  ): Promise<{
    key: string;
    fileName: string;
    version: string;
    format: PrintFormat;
  }> {
    await this.require(actor, 'manage');
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const row = await this.connection()
      .query.selectFrom('printTemplateRevisions')
      .selectAll()
      .where('id', '=', revisionId ?? template.revisionId ?? '')
      .where('templateId', '=', id)
      .executeTakeFirst<TemplateRow>();
    if (!row)
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'The template has no such file.',
      );
    if (!(await this.deps.disk().exists(text(row.fileKey))))
      throw new PrintError('TEMPLATE_NOT_FOUND', 'The stored file is missing.');
    const ext = template.format;
    return {
      key: text(row.fileKey),
      fileName: `${ascii(template.name) || 'mau-in'}-v${Number(row.revision)}.${ext}`,
      version: text(row.sha256),
      format: template.format,
    };
  }

  /**
   * The first page of the template's current file as a PNG, for the gallery of "Mẫu in": the file filled with sample data,
   * so it looks like a print and not like a page of tags. Made once per revision and kept on the disk beside the
   * templates (a new revision is a new picture). Needs `manage`, like the preview.
   */
  /** How much every template and target was printed in the last 30 days (`server/print/stats.ts`). Needs `manage`. */
  async stats(actor: PrintActor): Promise<PrintStats> {
    await this.require(actor, 'manage');
    const { rows, truncated } = await loadRuns(this.connection());
    return summarise(rows, STATS_DAYS, truncated);
  }

  /** The count and the latest prints of one template. Needs `manage`. */
  async templateStats(
    actor: PrintActor,
    id: string,
  ): Promise<Counted & { days: number; recent: RecentRun[] }> {
    await this.require(actor, 'manage');
    const [template] = await this.rows({ id });
    if (!template)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const { rows, truncated } = await loadRuns(this.connection());
    const counted = summarise(rows, STATS_DAYS, truncated).templates[id] ?? {
      runs: 0,
      people: 0,
      lastAt: null,
      lastBy: null,
    };
    return {
      ...counted,
      days: STATS_DAYS,
      recent: recentOf(rows, (_row, details) => details.templateId === id),
    };
  }

  async thumbnail(actor: PrintActor, id: string): Promise<Uint8Array> {
    await this.require(actor, 'manage');
    const [template] = await this.rows({ id });
    if (!template?.revisionId)
      throw new PrintError('TEMPLATE_NOT_FOUND', `No template ${id}.`);
    const key = `print-thumbnails/v1/${template.revisionId}.png`;
    if (await this.deps.disk().exists(key))
      return this.deps.disk().getBytes(key);
    return inThumbnailLine(async () => {
      // Another request may have made it while this one waited its turn.
      if (await this.deps.disk().exists(key))
        return this.deps.disk().getBytes(key);
      const pdf = await this.render(
        template,
        sampleData(this.tags(template.targetKind, template.targetKey)),
        'pdf',
      );
      const png = await firstPagePng(pdf.bytes);
      await this.deps.disk().put(key, png);
      return png;
    });
  }

  // ---------------------------------------------------------- printing

  /** The lines every print has: the company, the header switch, who printed and when. */
  private async common(
    actor: PrintActor,
    letterhead: boolean,
    document?: Readonly<Record<string, unknown>>,
  ): Promise<Record<string, unknown>> {
    const now = new Date();
    const parts = dateParts(now);
    const record: Record<string, unknown> = letterhead
      ? await readCompanyRow(this.connection()).catch(() => ({}))
      : {};
    const company = {
      name: text(record.companyName),
      taxId: text(record.taxId),
      address: text(record.address),
      phone: text(record.phoneNo),
      email: text(record.email),
      website: text(record.website),
    };
    return {
      company,
      letterhead,
      // A document's page head has the picture of its letter head, else the company logo (letter-head.ts `headPicture`).
      ...(document
        ? headPicture(document.letterHeadImage, record.companyLogo, letterhead)
        : {}),
      printedAt: dateTimeText(now),
      printedAtDay: parts?.day ?? '',
      printedAtMonth: parts?.month ?? '',
      printedAtYear: parts?.year ?? '',
      printedBy: actor.userName ?? '',
    };
  }

  /** The default for a record: the turned-on template whose condition matches, a conditional one before a general one. */
  private pick(
    templates: readonly TemplateView[],
    data: Record<string, unknown>,
    framework?: 'tt99' | 'tt133',
  ): TemplateView | undefined {
    const active = forRegime(templates, framework).filter(
      (template) => template.active,
    );
    const applies = (template: TemplateView): boolean => {
      if (!template.whenField) return true;
      const value = data[template.whenField];
      const held =
        value && typeof value === 'object'
          ? (value as { value?: unknown }).value
          : value;
      return text(held) === template.whenValue;
    };
    // A delivery note with amounts carries the cost: whoever is not sent it gets the form without (K2).
    const blind =
      (data.vt as { priced?: unknown } | undefined)?.priced === false;
    // A customer's return is goods coming in, with or without prices: the same paper.
    const back = active.filter(
      (template) =>
        template.targetKey === 'deliveryNote' &&
        template.whenField === 'isReturn' &&
        applies(template),
    );
    if (back.length)
      return back.find((template) => template.isDefault) ?? back[0];
    const fits = active
      .filter(applies)
      .filter(
        (template) =>
          !blind ||
          template.targetKey !== 'deliveryNote' ||
          template.whenField === 'printWithoutAmount',
      );
    // A record with "do not print money" ticked takes the form made for it, whichever template is the default: the
    // other one shows the cost on a slip the customer signs.
    const bare = fits.filter(
      (template) => template.whenField === 'printWithoutAmount',
    );
    if (bare.length)
      return bare.find((template) => template.isDefault) ?? bare[0];
    return (
      fits.find((template) => template.isDefault && template.whenField) ??
      fits.find((template) => template.isDefault) ??
      fits[0] ??
      active[0]
    );
  }

  private async templateBytes(template: Pick<TemplateView, 'revisionId'>) {
    if (!template.revisionId)
      throw new PrintError('TEMPLATE_NOT_FOUND', 'The template has no file.');
    const row = await this.connection()
      .query.selectFrom('printTemplateRevisions')
      .select(['fileKey'])
      .where('id', '=', template.revisionId)
      .executeTakeFirst<{ fileKey: string }>();
    if (!row || !(await this.deps.disk().exists(row.fileKey)))
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'The stored template file is missing.',
      );
    return this.deps.disk().getBytes(row.fileKey);
  }

  private async render(
    template: TemplateView,
    data: Record<string, unknown>,
    output: 'pdf' | 'native',
    language?: PrintLanguage,
  ): Promise<RenderedFile> {
    // The delivery note on the template with amounts is for whoever holds the "Giá" group (owner decision 20/12/2026).
    if (
      template.targetKey === 'deliveryNote' &&
      template.whenField !== 'printWithoutAmount' &&
      template.whenField !== 'isReturn' &&
      (data.vt as { priced?: unknown } | undefined)?.priced === false
    )
      throw new PrintError(
        'PRICE_GROUP_REQUIRED',
        'The template with amounts needs the buying price and cost.',
      );
    return this.deps.renderer.render({
      format: template.format,
      template: await this.templateBytes(template),
      data,
      output: output === 'pdf' ? 'pdf' : 'document',
      ...(language ? { language } : {}),
    });
  }

  /**
   * The data of one record as its paper reads it: a record id held as plain words reads as that record's number, and a
   * payment nobody described says what it pays.
   */
  private async loadDocument(
    actor: PrintActor,
    typeKey: string,
    id: string,
    labels: PrintLabels,
    letterhead = true,
    language: PrintLanguage = 'vi-VN',
  ): Promise<Record<string, unknown>> {
    const data = await readableIds(
      this.connection(),
      this.deps.registry,
      await this.readDocument(actor, typeKey, id, labels, letterhead, language),
    );
    if (typeKey === 'paymentEntry') {
      const stored = await this.connection()
        .query.selectFrom('paymentEntries')
        .select('customRemarks')
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      // Nobody wrote the box: the sentence stored there names amounts, not the invoices (`set_remarks`). The paper says
      // what is paid by number; with nothing to name (an advance), the stored sentence stays.
      if (data.remarks === '' || !flag(stored?.customRemarks))
        data.remarks = paymentReason(data, language) || data.remarks;
    }
    return data;
  }

  private async readDocument(
    actor: PrintActor,
    typeKey: string,
    id: string,
    labels: PrintLabels,
    letterhead = true,
    language: PrintLanguage = 'vi-VN',
  ): Promise<Record<string, unknown>> {
    const documents = this.deps.documents();
    const type = this.deps.registry.get(typeKey)!;
    const record = await documents.get(
      { authz: actor.authz, userId: actor.userId },
      typeKey,
      id,
    );
    const refs = await documents.refsFor(typeKey, [record]);
    // A stock voucher also brings the figures of the forms 01 - VT, 02 - VT and 05 - VT (stock-print.ts).
    if (STOCK_PRINT_TYPES.has(typeKey)) {
      const figures = await stockPrint(
        this.connection(),
        typeKey,
        record,
        refs,
        language,
      );
      // The Ministry's forms keep their "Nợ" and "Có" with nothing written while Kế toán is off (Q3).
      blankAccountsWhenClosed(figures, await this.deps.closed?.());
      // Whoever does not hold the "Giá" group gets the delivery note without amounts (the server leaves the money out for them).
      const unpriced =
        typeKey === 'deliveryNote' &&
        (figures.vt as Record<string, unknown>).priced === false;
      return {
        ...documentData({ type, record, refs, labels, language }),
        ...figures,
        ...(unpriced ? { printWithoutAmount: true } : {}),
      };
    }
    // A repair of an asset names the card by its number (the record keeps the card's id).
    if (typeKey === 'assetRepair') {
      const card = await this.connection()
        .query.selectFrom('assets')
        .select(['number'])
        .where('id', '=', text(record.asset))
        .executeTakeFirst<{ number: unknown }>();
      return {
        ...documentData({ type, record, refs, labels, language }),
        assetNumber: text(card?.number),
      };
    }
    if (!INVOICE_TYPES.has(typeKey))
      return documentData({ type, record, refs, labels, language });
    // An invoice also reads its letter head and terms (invoice-print.ts).
    // A purchase return also brings Mẫu số 02 - VT; "Nợ" and "Có" stay empty while Kế toán is off.
    let back: Record<string, unknown> | undefined;
    if (typeKey === 'purchaseInvoice' && isReturn(record)) {
      back = await returnPrint(
        this.connection(),
        typeKey,
        record,
        refs,
        language,
      );
      if ((await this.deps.closed?.())?.has('accounting'))
        Object.assign(back, { debit: '', credit: '' });
    }
    // A buying list also brings the figures of Mẫu số 02/TNDN and 06 - VT (buying-list-print.ts).
    let sheet: Record<string, unknown> | undefined;
    if (typeKey === 'purchaseInvoice' && isBuyingListRecord(record)) {
      sheet = await buyingListPrint(this.connection(), record, refs, language);
      if ((await this.deps.closed?.())?.has('accounting'))
        Object.assign(sheet, { debit: '', credit: '' });
    }
    return {
      ...(back ? { vt: back } : {}),
      ...(sheet ? { bl: sheet } : {}),
      ...documentData({ type, record, refs, labels, language }),
      ...(await invoiceExtras(
        this.connection(),
        record,
        letterhead,
        sheetWord(
          language,
          typeKey === 'salesInvoice'
            ? 'salesInvoiceTitle'
            : 'purchaseInvoiceTitle',
        ),
      )),
    };
  }

  /**
   * One record as PDF on its default template, for a file the application itself sends (a request for quotation to one
   * supplier): the caller has checked who may ask. Fields follow what `actor` sees; `keep` chooses what the reader of the
   * file may, since the company lines are added after it.
   */
  async renderRecord(
    actor: PrintActor,
    typeKey: string,
    id: string,
    keep: (data: Record<string, unknown>) => Record<string, unknown>,
    language: PrintLanguage = 'vi-VN',
  ): Promise<RenderedFile> {
    await this.seed();
    const data = await this.loadDocument(
      actor,
      typeKey,
      id,
      {},
      true,
      language,
    );
    const chosen = this.pick(
      await this.printable(typeKey, true),
      data,
      await this.documentFramework(),
    );
    if (!chosen)
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'This type has no print template.',
      );
    const kept = keep(data);
    return this.render(
      chosen,
      { ...kept, ...(await this.common(actor, true, kept)) },
      'pdf',
      language,
    );
  }

  /**
   * The payment slip (02 - TT) of money paid at once on a voucher that is no payment entry (a buying cost line): printed
   * on the payment entries' template from the figures given. The caller has checked who may ask.
   */
  async renderPaymentSlip(
    actor: PrintActor,
    slip: {
      readonly number: string;
      readonly postingDate: string;
      readonly payee: string;
      readonly reason: string;
      readonly amount: number;
      readonly currency: string;
      /** The account numbers of the two sides; empty while Kế toán is off. */
      readonly debit: string;
      readonly credit: string;
    },
    language: PrintLanguage = 'vi-VN',
  ): Promise<RenderedFile> {
    await this.seed();
    const type = this.deps.registry.get('paymentEntry')!;
    const data = documentData({
      type,
      record: {
        number: slip.number,
        postingDate: slip.postingDate,
        paymentType: 'pay',
        partyName: slip.payee,
        remarks: slip.reason,
        paidAmount: slip.amount,
        paidFromAccountCurrency: slip.currency,
      },
      refs: { users: {}, units: {}, catalogs: {} },
      labels: {},
      language,
    });
    data.paidTo = { code: slip.debit };
    data.paidFrom = { code: slip.credit };
    const chosen = this.pick(
      await this.rows({
        kind: 'document',
        key: 'paymentEntry',
        activeOnly: true,
      }),
      data,
      await this.documentFramework(),
    );
    if (!chosen)
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'This type has no print template.',
      );
    return this.render(
      chosen,
      { ...data, ...(await this.common(actor, true, data)) },
      'pdf',
      language,
    );
  }

  /**
   * The language the print screen starts in for a record, in Frappe's order (print.js `set_default_print_language`) up to the person's
   * own, which only the browser knows: the document's `language`, else the default of the template that will print it. `null` when
   * neither names one of the languages the application has words for.
   */
  async startLanguage(
    actor: PrintActor,
    typeKey: string,
    id: string,
    templateId?: string,
    preview = false,
  ): Promise<{
    language: PrintLanguage | null;
    from: 'document' | 'template' | null;
    templateId: string | null;
  }> {
    await this.require(actor, preview ? 'manage' : 'print');
    const type = this.deps.registry.get(typeKey);
    if (!type || type.kind !== 'document')
      throw new PrintError('TARGET_UNKNOWN', `No document type ${typeKey}.`);
    const data = await this.loadDocument(actor, typeKey, id, {}, false);
    const templates = await this.printable(typeKey, !preview);
    const chosen = templateId
      ? templates.find((template) => template.id === templateId)
      : this.pick(templates, data, await this.documentFramework());
    const template = { templateId: chosen?.id ?? null };
    const named = documentLanguage(data);
    if (named) return { language: named, from: 'document', ...template };
    return chosen?.defaultPrintLanguage
      ? {
          language: chosen.defaultPrintLanguage,
          from: 'template',
          ...template,
        }
      : { language: null, from: null, ...template };
  }

  /** Prints records now (one) or queues a run (several). `preview` is a manager trying a template on a real record. */
  async printDocuments(
    actor: PrintActor,
    request: {
      typeKey: string;
      ids: readonly string[];
      templateId?: string | undefined;
      options: PrintOptions;
      preview?: boolean | undefined;
      runId?: string | undefined;
    },
  ): Promise<PrintResult> {
    await this.require(actor, request.preview ? 'manage' : 'print');
    const type = this.deps.registry.get(request.typeKey);
    if (!type || type.kind !== 'document')
      throw new PrintError(
        'TARGET_UNKNOWN',
        `No document type ${request.typeKey}.`,
      );
    const ids = [...new Set(request.ids)];
    if (!ids.length)
      throw new PrintError('NOTHING_TO_PRINT', 'Choose a record to print.');
    if (ids.length > MAX_RECORDS)
      throw new PrintError(
        'TOO_MANY_RECORDS',
        `A print takes at most ${MAX_RECORDS} records.`,
        { max: MAX_RECORDS, count: ids.length },
      );
    const templates = await this.printable(request.typeKey, !request.preview);
    let chosen: TemplateView | undefined;
    if (request.templateId) {
      chosen = templates.find((template) => template.id === request.templateId);
      if (!chosen) {
        const [any] = await this.rows({ id: request.templateId });
        throw new PrintError(
          any
            ? any.active
              ? 'TARGET_MISMATCH'
              : 'TEMPLATE_INACTIVE'
            : 'TEMPLATE_NOT_FOUND',
          'That template is not available for this type.',
        );
      }
    }
    if (ids.length > 1) {
      if (request.options.output === 'native')
        throw new PrintError(
          'NOTHING_TO_PRINT',
          'Several records are printed as one PDF.',
        );
      // A run: the first record is read now so a record out of the person's scope is refused before anything is queued.
      await this.loadDocument(
        actor,
        request.typeKey,
        ids[0],
        request.options.labels,
      );
      if (!chosen && !templates.length)
        throw new PrintError(
          'TEMPLATE_NOT_FOUND',
          'This type has no print template.',
        );
      return {
        kind: 'run',
        run: await this.queueRun(actor, {
          runId: request.runId,
          targetKind: 'document',
          targetKey: request.typeKey,
          templateId: chosen?.id ?? 'auto',
          total: ids.length,
          letterhead: request.options.letterhead,
          request: {
            ids,
            labels: request.options.labels,
            ...(request.options.language
              ? { language: request.options.language }
              : {}),
          },
        }),
      };
    }
    let language = request.options.language;
    let data = await this.loadDocument(
      actor,
      request.typeKey,
      ids[0],
      request.options.labels,
      request.options.letterhead,
      language ?? 'vi-VN',
    );
    chosen ??= this.pick(templates, data, await this.documentFramework());
    if (!chosen)
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'This type has no print template.',
      );
    // What `data` was read in; a template without words of its own is printed in Vietnamese whatever was asked.
    const read = language ?? 'vi-VN';
    if (!chosen.followsLanguage) language = 'vi-VN';
    // Frappe's order (print.js `set_default_print_language`): the document's language, then the template's.
    language ??= resolvePrintLanguage(
      documentLanguage(data),
      chosen.defaultPrintLanguage,
    );
    if (language !== read)
      data = await this.loadDocument(
        actor,
        request.typeKey,
        ids[0],
        request.options.labels,
        request.options.letterhead,
        language,
      );
    const rendered = await this.render(
      chosen,
      {
        ...data,
        ...(await this.common(actor, request.options.letterhead, data)),
      },
      request.options.output,
      language,
    );
    await this.deps.audit()?.recordStandalone({
      category: 'export',
      action: 'print.render',
      objectType: request.typeKey,
      objectId: ids[0],
      objectLabel: text(data.number) || ids[0],
      changes: {
        details: {
          template: chosen.name,
          templateId: chosen.id,
          revision: chosen.revision,
          output: request.options.output,
          letterhead: request.options.letterhead,
          language,
          ...(request.preview ? { preview: true } : {}),
        },
      },
    });
    const name =
      ascii(text(data.number)) || ascii(ids[0]) || TYPE_TITLE_FALLBACK;
    return {
      kind: 'file',
      file: {
        bytes: rendered.bytes,
        mimeType: rendered.mimeType,
        extension: rendered.extension,
        fileName: `${name}.${rendered.extension}`,
      },
    };
  }

  // ----------------------------------------------------------- reports

  private async documentFramework(): Promise<'tt99' | 'tt133' | undefined> {
    return this.deps.framework ? this.deps.framework() : undefined;
  }

  private reportEngine(): ReportEngine {
    const engine = this.deps.reports?.();
    if (!engine)
      throw new PrintError(
        'TARGET_UNKNOWN',
        'The accounting reports are not available.',
      );
    return engine;
  }

  /** The figures of a report as the person's filters ask for them: the same engine as the screen. */
  private async reportData(
    request: {
      report: string;
      method?: 'indirect' | 'direct' | undefined;
      filters: Record<string, unknown>;
      actor?: PrintActor | undefined;
    },
    labels: PrintLabels,
    language?: PrintLanguage,
  ): Promise<{ data: Record<string, unknown>; title: string }> {
    const target = reportTarget(request.report);
    if (!target)
      throw new PrintError('TARGET_UNKNOWN', `No report ${request.report}.`);
    const title = labels.$type?.title ?? target.key;
    if (target.kind === 'buying') {
      if (!request.actor)
        throw new PrintError('TARGET_UNKNOWN', 'A person is needed.');
      const caller = {
        authz: request.actor.authz,
        userId: request.actor.userId,
      };
      const access = await reportAccess(
        this.deps.documents(),
        this.deps.registry,
        caller,
      );
      const invoice = this.deps.registry.get('purchaseInvoice');
      const levels = invoice
        ? await this.deps.documents().groupLevels(caller, invoice)
        : undefined;
      const found = await buyingMonthData(
        this.connection(),
        {
          visible: access.visible.purchaseInvoice,
          prices: access.prices.purchaseInvoice,
          identity: (levels?.get('identity') ?? 'edit') !== 'hidden',
        },
        request.filters,
        language ?? 'vi-VN',
      );
      return { data: found.data, title };
    }
    if (target.kind === 'stock')
      return {
        data: await this.stockBookData(
          request.actor,
          target.key,
          request.filters,
          title,
        ),
        title,
      };
    const engine = this.reportEngine();
    if (target.kind === 'note') {
      const id = request.filters.noteId;
      if (typeof id !== 'string' || !engine.noteView)
        throw new PrintError('TARGET_UNKNOWN', 'A note id is needed.');
      const view = (await engine.noteView(id)) as Parameters<
        typeof noteData
      >[0];
      // The form the note is on must be the form of the template asked for (a B09-DNN template does not print a B09-DNSN).
      if (
        `${noteFrameworkOf(view.note.formKey)}.${noteReportKey(view.note.formKey)}` !==
        target.key
      )
        throw new PrintError('TARGET_UNKNOWN', 'The note is on another form.');
      return { data: { ...noteData(view), typeTitle: title }, title };
    }
    if (target.kind === 'journal') {
      const { from, to, supplier } = request.filters;
      if (
        !engine.buyingJournal ||
        typeof from !== 'string' ||
        typeof to !== 'string'
      )
        throw new PrintError(
          'TARGET_UNKNOWN',
          'The purchase journal needs the days it covers.',
        );
      const source = await engine.buyingJournal({
        from,
        to,
        ...(typeof supplier === 'string' && supplier ? { supplier } : {}),
      });
      if ((source.pages?.length ?? 0) > JOURNAL_PRINT_PAGES)
        throw new PrintError(
          'REPORT_TOO_LARGE',
          'The journal is too long to print; narrow the days or export it to Excel.',
        );
      return {
        data: { ...journalData(source, { from, to }), typeTitle: title },
        title,
      };
    }
    if (target.kind === 'fxBook') {
      const fx = fxBookTarget(target.key);
      const { from, to } = request.filters;
      if (
        !fx ||
        !engine.foreignBooks ||
        typeof from !== 'string' ||
        typeof to !== 'string'
      )
        throw new PrintError(
          'TARGET_UNKNOWN',
          'The book in a foreign currency needs the days it covers.',
        );
      const text = (name: string): string | undefined => {
        const value = request.filters[name];
        return typeof value === 'string' && value ? value : undefined;
      };
      const partyType = text('partyType');
      const source = await engine.foreignBooks(fx.kind, {
        from,
        to,
        account: text('account'),
        partyType:
          partyType === 'customer' || partyType === 'supplier'
            ? partyType
            : undefined,
        party: text('party'),
        currency: text('currency'),
      });
      if (fxBookLineCount(source.books) > FX_BOOK_PRINT_ROWS)
        throw new PrintError(
          'REPORT_TOO_LARGE',
          'The books are too long to print; narrow the days or export them to Excel.',
        );
      return {
        data: {
          ...fxBookData(fx, source.books, {
            currency: source.companyCurrency,
          }),
          typeTitle: title,
        },
        title,
      };
    }
    if (target.kind === 'f01') {
      if (!engine.trialBalance)
        throw new PrintError(
          'TARGET_UNKNOWN',
          'The trial balance is not available.',
        );
      const result = (await engine.trialBalance(request.filters)) as Parameters<
        typeof trialData
      >[0];
      return { data: { ...trialData(result), typeTitle: title }, title };
    }
    if (target.kind === 'tt99' || target.kind === 'tt133') {
      const framework = target.kind;
      const which = target.key.slice(`${framework}.`.length) as StatutoryReport;
      const method = request.method ?? 'indirect';
      await engine.ensureSeeded(framework);
      const result = (await engine.compute(
        'financialStatement',
        engine.templateName(which, method, framework),
        request.filters,
      )) as Parameters<typeof tt99Data>[0];
      return {
        data: {
          ...tt99Data(
            result,
            method,
            which,
            typeof request.filters.compareWith === 'string'
              ? request.filters.compareWith
              : undefined,
          ),
          typeTitle: title,
        },
        title,
      };
    }
    const result = (await engine.compute(
      target.key as 'balanceSheet' | 'profitAndLoss' | 'cashFlow',
      undefined,
      request.filters,
    )) as Parameters<typeof treeData>[0];
    // The browser sends the screen's own words for the rows that are not accounts, by the server's English label.
    const words = labels.rowLabel ?? {};
    return {
      data: {
        ...treeData(
          result,
          (row) =>
            row.kind === 'account'
              ? [row.number, row.name].filter(Boolean).join(' ')
              : (words[row.label] ?? row.label),
          {
            ...(language ? { language } : {}),
            columnLabels: labels.columnLabel ?? {},
          },
        ),
        typeTitle: title,
      },
      title,
    };
  }

  /** The figures of a stock book: the screens' own readers, for what the person's view scope reaches. */
  private async stockBookData(
    actor: PrintActor | undefined,
    key: string,
    filters: Record<string, unknown>,
    title: string,
  ): Promise<Record<string, unknown>> {
    const target = stockBookTarget(key);
    const reader = this.deps.stockBooks?.();
    if (!target || !actor || !reader)
      throw new PrintError(
        'TARGET_UNKNOWN',
        'The stock books are not available.',
      );
    const source =
      target.kind === 'summary'
        ? await reader.summary(actor, filters)
        : await reader.book(actor, filters);
    if (!source)
      throw new PrintError('PRINT_DENIED', 'You may not view this stock.');
    const lines = 'lines' in source ? source.lines.length : source.rows.length;
    if (source.truncated || lines > STOCK_BOOK_PRINT_ROWS)
      throw new PrintError(
        'REPORT_TOO_LARGE',
        `A stock book prints at most ${STOCK_BOOK_PRINT_ROWS} lines; narrow the days or export it to Excel.`,
      );
    return stockBookData(target.kind, source, title);
  }

  /** Whether the person may read the report (the screens' own check): the accounting reports, or the stock ledger for a stock book. */
  private async mayReadReports(
    actor: PrintActor,
    key: string,
  ): Promise<boolean> {
    if (key === BUYING_MONTH_REPORT)
      return actor.authz.can({
        resource: { type: 'settings', id: 'purchasing.reports' },
        action: 'view',
      });
    // A stock book is a book of values: it also needs the right to see cost.
    if (stockBookTarget(key))
      return (
        (await actor.authz.can({
          resource: { type: 'settings', id: 'stock.ledger' },
          action: 'read',
        })) &&
        (await this.deps
          .documents()
          .seesMoney({ authz: actor.authz, userId: actor.userId }, 'cost'))
      );
    return actor.authz.can({
      resource: { type: 'settings', id: 'accounting.reports' },
      action: 'view',
    });
  }

  async printReport(
    actor: PrintActor,
    request: {
      report: string;
      method?: 'indirect' | 'direct' | undefined;
      filters: Record<string, unknown>;
      templateId?: string | undefined;
      options: PrintOptions;
      preview?: boolean | undefined;
      background?: boolean | undefined;
      runId?: string | undefined;
      /** Called by a background run: no limit of sheets then. */
      fromRun?: boolean | undefined;
    },
  ): Promise<PrintResult> {
    await this.require(actor, request.preview ? 'manage' : 'print');
    if (!(await this.mayReadReports(actor, request.report)))
      throw new PrintError(
        'PRINT_DENIED',
        request.report === BUYING_MONTH_REPORT
          ? 'Needs purchasing.reports view.'
          : stockBookTarget(request.report)
            ? 'Needs stock.ledger read.'
            : 'Needs accounting.reports view.',
      );
    const target = reportTarget(request.report);
    if (!target)
      throw new PrintError('TARGET_UNKNOWN', `No report ${request.report}.`);
    const templates = await this.rows({
      kind: 'report',
      key: request.report,
      activeOnly: !request.preview,
    });
    let chosen: TemplateView | undefined;
    if (request.templateId) {
      chosen = templates.find((template) => template.id === request.templateId);
      if (!chosen)
        throw new PrintError(
          'TEMPLATE_NOT_FOUND',
          'That template is not available for this report.',
        );
    }
    // A stock book is read as the person and printed at once: it has its own cap, and a run in the background would read it again later.
    if (request.background && !stockBookTarget(request.report)) {
      if (request.options.output === 'native')
        throw new PrintError(
          'NOTHING_TO_PRINT',
          'A background print is a PDF.',
        );
      return {
        kind: 'run',
        run: await this.queueRun(actor, {
          runId: request.runId,
          targetKind: 'report',
          targetKey: request.report,
          templateId: chosen?.id ?? 'auto',
          total: 1,
          letterhead: request.options.letterhead,
          request: {
            report: request.report,
            method: request.method,
            filters: request.filters,
            labels: request.options.labels,
            ...(request.options.language
              ? { language: request.options.language }
              : {}),
          },
        }),
      };
    }
    const first = resolvePrintLanguage(
      request.options.language,
      chosen?.defaultPrintLanguage,
    );
    let { data } = await this.reportData(
      { ...request, actor },
      request.options.labels,
      first,
    );
    // The merged 02/TNDN of many sheets is a background run, like many documents (dot-4 3.3).
    if (
      request.report === BUYING_MONTH_REPORT &&
      !request.fromRun &&
      Number((data.rep as { documents?: number } | undefined)?.documents) >
        BUYING_MONTH_SHEETS
    )
      throw new PrintError(
        'REPORT_TOO_LARGE',
        `More than ${BUYING_MONTH_SHEETS} sheets: print it as a background run.`,
      );
    chosen ??= this.pick(templates, data);
    if (!chosen)
      throw new PrintError(
        'TEMPLATE_NOT_FOUND',
        'This report has no print template.',
      );
    const language = chosen.followsLanguage
      ? resolvePrintLanguage(
          request.options.language,
          chosen.defaultPrintLanguage,
        )
      : 'vi-VN';
    // The template was picked from the figures; when its own default language differs, the words of the figures follow it.
    if (language !== first)
      data = (
        await this.reportData(
          { ...request, actor },
          request.options.labels,
          language,
        )
      ).data;
    const rendered = await this.render(
      chosen,
      { ...data, ...(await this.common(actor, request.options.letterhead)) },
      request.options.output,
      language,
    );
    await this.deps.audit()?.recordStandalone({
      category: 'export',
      action: 'print.render',
      objectType: 'print.report',
      objectId: request.report,
      objectLabel: chosen.name,
      changes: {
        details: {
          template: chosen.name,
          templateId: chosen.id,
          revision: chosen.revision,
          output: request.options.output,
          letterhead: request.options.letterhead,
          filters: request.filters,
          ...(request.preview ? { preview: true } : {}),
        },
      },
    });
    return {
      kind: 'file',
      file: {
        bytes: rendered.bytes,
        mimeType: rendered.mimeType,
        extension: rendered.extension,
        fileName: `${ascii(request.report)}.${rendered.extension}`,
      },
    };
  }

  // -------------------------------------------------------------- runs

  private runView(row: TemplateRow): RunView {
    return {
      id: text(row.id),
      status: text(row.status) as RunView['status'],
      targetKind: text(row.targetKind) as RunView['targetKind'],
      targetKey: text(row.targetKey),
      total:
        row.total === null || row.total === undefined
          ? null
          : Number(row.total),
      processed: Number(row.processed ?? 0),
      fileName: row.fileName ? text(row.fileName) : null,
      message: row.message ? text(row.message) : null,
      createdAt: iso(row.createdAt),
      finishedAt: row.finishedAt ? iso(row.finishedAt) : null,
    };
  }

  private identityOf(actor: PrintActor) {
    const identity = actor.authz.identity;
    if (identity.keyScope)
      throw new PrintError(
        'PRINT_DENIED',
        'A print of many records runs in the background and needs a session or an unscoped key.',
      );
    return {
      principal: { ...identity.principal },
      ...(identity.subjects ? { subjects: [...identity.subjects] } : {}),
    };
  }

  private async queueRun(
    actor: PrintActor,
    input: {
      runId: string | undefined;
      targetKind: 'document' | 'report';
      targetKey: string;
      templateId: string;
      total: number;
      letterhead: boolean;
      request: Record<string, unknown>;
    },
  ): Promise<RunView> {
    const connection = this.connection();
    const id = input.runId ?? `run-${this.id()}`;
    const existing = await connection.query
      .selectFrom('printRuns')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<TemplateRow>();
    if (existing) {
      if (text(existing.userId) !== actor.userId)
        throw new PrintError('RUN_NOT_FOUND', 'No such run.');
      await this.deps.dispatch?.(id);
      return this.runView(existing);
    }
    await connection.query
      .insertInto('printRuns')
      .values({
        id,
        userId: actor.userId,
        userName: actor.userName ?? null,
        status: 'queued',
        targetKind: input.targetKind,
        targetKey: input.targetKey,
        templateId: input.templateId,
        revisionId: 'auto',
        withLetterhead: input.letterhead,
        request: JSON.stringify({
          ...input.request,
          identity: this.identityOf(actor),
          account: actor.account ?? null,
        }),
        total: input.total,
        processed: 0,
        createdAt: new Date(),
      })
      .execute();
    if (this.deps.dispatch) await this.deps.dispatch(id);
    else void this.runNow(id);
    return this.runView(
      (await connection.query
        .selectFrom('printRuns')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<TemplateRow>())!,
    );
  }

  /** A person's own run, for the screen that follows it. */
  /** Warms the PDF converter for someone who may print (see `TemplateRenderer.prime`); a no-op without one. */
  prime(): void {
    this.deps.renderer.prime?.();
  }

  /** Stops the renderer's long-running programs (LibreOffice and its bridge); a server shutting down calls it. */
  stop(): void {
    this.deps.renderer.stop?.();
  }

  async run(actor: PrintActor, id: string): Promise<RunView> {
    const row = await this.connection()
      .query.selectFrom('printRuns')
      .selectAll()
      .where('id', '=', id)
      .where('userId', '=', actor.userId)
      .executeTakeFirst<TemplateRow>();
    if (!row) throw new PrintError('RUN_NOT_FOUND', 'No such run.');
    const off = await this.deps.closed?.();
    if (off && targetOff(off, text(row.targetKind), text(row.targetKey)))
      throw new PrintError('RUN_NOT_FOUND', 'No such run.');
    return this.runView(row);
  }

  async runFile(
    actor: PrintActor,
    id: string,
  ): Promise<{ key: string; fileName: string; version: string }> {
    const row = await this.connection()
      .query.selectFrom('printRuns')
      .selectAll()
      .where('id', '=', id)
      .where('userId', '=', actor.userId)
      .executeTakeFirst<TemplateRow>();
    if (!row) throw new PrintError('RUN_NOT_FOUND', 'No such run.');
    const off = await this.deps.closed?.();
    if (off && targetOff(off, text(row.targetKind), text(row.targetKey)))
      throw new PrintError('RUN_NOT_FOUND', 'No such run.');
    if (text(row.status) !== 'done' || !row.fileKey)
      throw new PrintError('RUN_NOT_READY', 'The file is not ready.');
    if (!(await this.deps.disk().exists(text(row.fileKey))))
      throw new PrintError('RUN_NOT_FOUND', 'The file has been removed.');
    return {
      key: text(row.fileKey),
      fileName: text(row.fileName),
      version: `${text(row.id)}-${iso(row.finishedAt)}`,
    };
  }

  /** Runs a queued run in this process. Safe to call again: only the process that claims the row works on it. */
  async runNow(id: string, report?: (percent: number) => void): Promise<void> {
    const connection = this.connection();
    const claimed = await connection.query
      .updateTable('printRuns')
      .set({ status: 'running', startedAt: new Date() })
      .where('id', '=', id)
      .where('status', '=', 'queued')
      .execute();
    if (!claimed.updatedCount) return;
    const row = (await connection.query
      .selectFrom('printRuns')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<TemplateRow>())!;
    const fail = async (message: string) => {
      await connection.query
        .updateTable('printRuns')
        .set({
          status: 'failed',
          message: message.slice(0, 900),
          finishedAt: new Date(),
        })
        .where('id', '=', id)
        .execute();
    };
    try {
      const request = json<{
        ids?: string[];
        report?: string;
        method?: 'indirect' | 'direct';
        filters?: Record<string, unknown>;
        labels?: PrintLabels;
        language?: PrintLanguage;
        identity?: {
          principal: { type: string; id: string };
          subjects?: { type: string; id: string }[];
        };
        account?: string | null;
      }>(row.request, {});
      const authorization = this.deps.authorization?.();
      if (!authorization || !request.identity)
        throw new Error('The run has no identity to run with.');
      const actor: PrintActor = {
        authz: authorization.for(request.identity),
        userId: text(row.userId),
        ...(row.userName ? { userName: text(row.userName) } : {}),
        ...(request.account ? { account: request.account } : {}),
      };
      const options: PrintOptions = {
        output: 'pdf',
        letterhead: flag(row.withLetterhead),
        labels: request.labels ?? {},
        language: printLanguage(request.language) ?? undefined,
      };
      const parts: Buffer[] = [];
      const total = Number(row.total ?? 1);
      if (text(row.targetKind) === 'document') {
        const ids = request.ids ?? [];
        for (const [index, recordId] of ids.entries()) {
          const result = await this.as(actor, () =>
            this.printDocuments(actor, {
              typeKey: text(row.targetKey),
              ids: [recordId],
              ...(text(row.templateId) !== 'auto'
                ? { templateId: text(row.templateId) }
                : {}),
              options,
            }),
          );
          if (result.kind === 'file') parts.push(result.file.bytes);
          await connection.query
            .updateTable('printRuns')
            .set({ processed: index + 1 })
            .where('id', '=', id)
            .execute();
          report?.(Math.round(((index + 1) / total) * 90));
          // Another request gets in between two records (the converter is a child process, the data reads are not).
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      } else {
        const result = await this.as(actor, () =>
          this.printReport(actor, {
            report: request.report ?? text(row.targetKey),
            method: request.method,
            filters: request.filters ?? {},
            ...(text(row.templateId) !== 'auto'
              ? { templateId: text(row.templateId) }
              : {}),
            options,
            fromRun: true,
          }),
        );
        if (result.kind === 'file') parts.push(result.file.bytes);
      }
      if (!parts.length)
        throw new PrintError('NOTHING_TO_PRINT', 'Nothing was printed.');
      const merged = await this.deps.renderer.mergePdf(parts);
      const fileKey = `print/runs/${id}.pdf`;
      await this.deps.disk().put(fileKey, merged);
      await connection.query
        .updateTable('printRuns')
        .set({
          status: 'done',
          processed: total,
          fileKey,
          fileName: `${ascii(text(row.targetKey))}-${parts.length}-ban.pdf`,
          finishedAt: new Date(),
        })
        .where('id', '=', id)
        .execute();
      report?.(100);
    } catch (error) {
      this.deps.logger?.warn({ err: error, runId: id }, 'print: a run failed');
      await fail(
        error instanceof PrintError
          ? `${error.reason}: ${error.message}`
          : error instanceof Error
            ? error.message
            : String(error),
      );
    }
  }

  /** The hourly sweep: runs a process left `running` go back to the queue, old runs lose their file. */
  async sweep(): Promise<{ requeued: number; removed: number }> {
    const connection = this.connection();
    const stuck = await connection.query
      .selectFrom('printRuns')
      .select(['id'])
      .where('status', '=', 'running')
      .where('startedAt', '<', new Date(Date.now() - STUCK_RUN_MS))
      .execute<{ id: string }>();
    for (const { id } of stuck) {
      await connection.query
        .updateTable('printRuns')
        .set({ status: 'queued', processed: 0 })
        .where('id', '=', id)
        .where('status', '=', 'running')
        .execute();
      await this.deps.dispatch?.(id);
    }
    const old = await connection.query
      .selectFrom('printRuns')
      .select(['id', 'fileKey'])
      .where(
        'createdAt',
        '<',
        new Date(Date.now() - RUN_FILE_DAYS * 86_400_000),
      )
      .execute<{ id: string; fileKey: string | null }>();
    for (const run of old) {
      if (run.fileKey)
        await this.deps
          .disk()
          .delete(run.fileKey)
          .catch(() => undefined);
      await connection.query
        .deleteFrom('printRuns')
        .where('id', '=', run.id)
        .execute();
    }
    return { requeued: stuck.length, removed: old.length };
  }

  /** Whether an id is shaped like one the routes accept (a guard for the run id a client sends back). */
  static validId(value: string): boolean {
    return ID.test(value);
  }
}

function extensionOf(fileName: string): PrintFormat {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.docx') return 'docx';
  if (ext === '.xlsx') return 'xlsx';
  throw new PrintError(
    'FILE_FORMAT_UNSUPPORTED',
    'A template is a .docx (Word) or .xlsx (Excel) file.',
  );
}

export const printServiceToken: ServiceToken<PrintService> =
  createServiceToken<PrintService>('erp2.print');
