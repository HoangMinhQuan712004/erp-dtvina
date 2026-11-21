import type { Readable } from 'node:stream';

import {
  assertFileUploadSize,
  type ServerFileRepositoryManager,
} from '@nocobase/app-plugin-file/server';
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { DriveUploadLimit } from '@nocobase/drive';
import type { DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import { EDITABLE_STATUSES } from './registry.js';
import {
  DocumentError,
  type DocumentCaller,
  type DocumentService,
} from './service.js';

/** The File Repository collection of every record's files (migration 202611221100). */
export const ATTACHMENTS_COLLECTION = 'recordAttachments';
/** The configured Drive disk (server/config/drive.ts) and the directory inside it. */
export const ATTACHMENT_DISK = 'local';
export const ATTACHMENT_STORAGE_PREFIX = 'record-attachments';
/**
 * The File Repository requires an access path, but its public content route is never mounted for these files: it
 * serves anyone holding the UUID. Bytes go out only through `GET …/attachments/:fileId/content`, which checks the
 * record.
 */
const UNMOUNTED_ACCESS_PATH = '/uploads/record-attachments';
/** A record page lists its files in a side column; past this a record is a document store, not a record. */
export const MAX_ATTACHMENTS = 100;

/**
 * Executables, scripts and active web content (HTML, SVG, XHTML) are refused whatever the browser says they are; the
 * download route also sends `attachment`, `nosniff` and a sandbox CSP. XML stays allowed: e-invoices are XML.
 */
const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'dll',
  'com',
  'bat',
  'cmd',
  'msi',
  'msp',
  'scr',
  'pif',
  'cpl',
  'hta',
  'lnk',
  'reg',
  'vb',
  'vbs',
  'vbe',
  'js',
  'jse',
  'mjs',
  'cjs',
  'wsf',
  'wsh',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'jar',
  'apk',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'iso',
  'html',
  'htm',
  'xhtml',
  'shtml',
  'svg',
  'svgz',
]);
const BLOCKED_MIME = [
  /^text\/html\b/u,
  /^application\/xhtml\+xml\b/u,
  /^image\/svg\+xml\b/u,
  /^(text|application)\/(x-)?javascript\b/u,
  /^text\/ecmascript\b/u,
  /^application\/x-(msdownload|msdos-program|ms-installer|sh|executable|elf|mach-binary)\b/u,
  /^application\/vnd\.microsoft\.portable-executable\b/u,
  /^application\/java-archive\b/u,
];
/** Windows PE (`MZ`), ELF and Mach-O, read from the first bytes. */
function isExecutable(head: Uint8Array): boolean {
  if (head[0] === 0x4d && head[1] === 0x5a) return true;
  if (
    head[0] === 0x7f &&
    head[1] === 0x45 &&
    head[2] === 0x4c &&
    head[3] === 0x46
  )
    return true;
  const word =
    ((head[0] ?? 0) << 24) |
    ((head[1] ?? 0) << 16) |
    ((head[2] ?? 0) << 8) |
    (head[3] ?? 0);
  return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(word >>> 0);
}

export type AttachmentErrorReason =
  | 'NOT_EDITABLE'
  | 'ATTACHMENT_NOT_FOUND'
  | 'FILE_TYPE_NOT_ALLOWED'
  | 'ATTACHMENTS_FULL';

export class AttachmentError extends Error {
  constructor(
    readonly reason: AttachmentErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'AttachmentError';
  }
}

export interface AttachmentView {
  readonly id: string;
  readonly filename: string;
  readonly ext: string;
  readonly mimeType: string;
  readonly size: number;
  readonly uploadedBy: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  readonly contentUrl: string;
}

/** A record the caller may change the files of, checked before a request body is read. */
export interface WritableRecord {
  readonly type: string;
  readonly id: string;
  /** Its number or code, for the audit row. */
  readonly label?: string;
}

interface AttachmentRow {
  id: string;
  disk: string;
  key: string;
  filename: string;
  ext: string;
  mimeType: string;
  size: number | string;
  createdAt: Date | string;
  uploadedById: string;
}

const COLUMNS = [
  'id',
  'disk',
  'key',
  'filename',
  'ext',
  'mimeType',
  'size',
  'createdAt',
  'uploadedById',
] as const;

export interface RecordAttachmentDependencies {
  readonly database: DatabaseManager;
  readonly documents: () => DocumentService;
  readonly files: () => ServerFileRepositoryManager;
  /** The disk's upload limit (`drive.disks.local.maxFileSizeMb`, 20 MiB by default). */
  readonly uploadLimit: () => DriveUploadLimit;
  readonly openStream: (disk: string, key: string) => Promise<Readable>;
  readonly deleteObject: (disk: string, key: string) => Promise<void>;
  readonly audit: () => AuditService | undefined;
  readonly users: () => UserAdministrationService | undefined;
  /** `/main` and the like: content URLs carry it, as File Repository URLs do. */
  readonly basePath: () => string;
  readonly warn?: (bindings: object, message: string) => void;
}

const iso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

/**
 * The files of any record of a registered document type or catalog (record-page.md, block 7). Reading follows the
 * record: whoever views it lists and downloads its files, anyone else gets 404. Changing them needs the record's
 * `update` and a state in which the record itself could be edited, the same rule as `DocumentService.update`.
 */
export class RecordAttachmentService {
  constructor(private readonly deps: RecordAttachmentDependencies) {}

  get uploadLimit(): DriveUploadLimit {
    return this.deps.uploadLimit();
  }

  /** 404 outside the caller's view scope (the documents service's own refusal). */
  private async viewable(caller: DocumentCaller, type: string, id: string) {
    return this.deps.documents().get(caller, type, id);
  }

  async list(
    caller: DocumentCaller,
    type: string,
    id: string,
  ): Promise<AttachmentView[]> {
    await this.viewable(caller, type, id);
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select([...COLUMNS])
      .where('type', '=', type)
      .where('recordId', '=', id)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(MAX_ATTACHMENTS)
      .execute<AttachmentRow>();
    const names = await this.names(rows.map((row) => row.uploadedById));
    return rows.map((row) => this.view(type, id, row, names));
  }

  /**
   * View, then `update` on this very record, then a state that allows editing: a document only as a draft or
   * returned (Đang duyệt and later are read-only, record-page.md "Xem và sửa"), a catalog record only while on.
   */
  async writable(
    caller: DocumentCaller,
    type: string,
    id: string,
  ): Promise<WritableRecord> {
    const documents = this.deps.documents();
    const record = await this.viewable(caller, type, id);
    const definition = documents.type(type);
    if (!(await documents.canAct(caller, definition, id, 'update')))
      // A 403 the HTTP audit middleware records, as the documents service's own refusals.
      throw new DocumentError(
        'ACTION_DENIED',
        'You may not change the files of this record.',
      );
    if (
      definition.kind === 'document' &&
      !(EDITABLE_STATUSES as readonly string[]).includes(String(record.status))
    )
      throw new AttachmentError(
        'NOT_EDITABLE',
        'Files change only while the document is a draft or returned.',
      );
    if (definition.kind === 'catalog' && record.active === false)
      throw new AttachmentError(
        'NOT_EDITABLE',
        'A turned-off record cannot take files.',
      );
    const label =
      typeof record.number === 'string' && record.number
        ? record.number
        : typeof record.code === 'string' && record.code
          ? record.code
          : undefined;
    return { type, id, ...(label ? { label } : {}) };
  }

  /** Refuses an executable or active file before any byte is stored. */
  async assertAllowed(file: File): Promise<void> {
    assertFileUploadSize(file, this.deps.uploadLimit());
    const name = file.name.split(/[\\/]/u).pop() ?? '';
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (
      BLOCKED_EXTENSIONS.has(ext) ||
      BLOCKED_MIME.some((pattern) => pattern.test(file.type.toLowerCase())) ||
      isExecutable(head)
    )
      throw new AttachmentError(
        'FILE_TYPE_NOT_ALLOWED',
        'Executables, scripts and HTML or SVG files cannot be attached.',
      );
  }

  /** Stores the file, its row and the audit row in one transaction; a failure removes the stored object. */
  async attach(
    caller: DocumentCaller,
    target: WritableRecord,
    file: File,
  ): Promise<AttachmentView> {
    await this.assertAllowed(file);
    const database = this.deps.database;
    const stored = await database.connection().transaction(async (tx) => {
      const count = await tx.query
        .selectFrom(ATTACHMENTS_COLLECTION)
        .select((eb) => [eb.fn.countAll().as('n')])
        .where('type', '=', target.type)
        .where('recordId', '=', target.id)
        .executeTakeFirst<{ n: number | string }>();
      if (Number(count?.n ?? 0) >= MAX_ATTACHMENTS)
        throw new AttachmentError(
          'ATTACHMENTS_FULL',
          `A record holds at most ${MAX_ATTACHMENTS} files.`,
        );
      const files = this.deps.files().repository(ATTACHMENTS_COLLECTION, {
        transaction: tx,
        disk: ATTACHMENT_DISK,
        storagePrefix: ATTACHMENT_STORAGE_PREFIX,
        accessPath: UNMOUNTED_ACCESS_PATH,
        // The record and the uploader are stamped by the server; the browser sends only the file.
        policy: {
          read: true,
          create: {
            scope: true,
            defaults: {
              type: target.type,
              recordId: target.id,
              uploadedById: caller.userId,
            },
          },
          update: false,
          delete: false,
        },
      });
      const { record } = await files.uploadOne({ file });
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.attach',
        objectType: target.type,
        objectId: target.id,
        ...(target.label ? { objectLabel: target.label } : {}),
        changes: {
          details: {
            fileId: record.id,
            filename: record.filename,
            size: Number(record.size),
          },
        },
      });
      return record;
    });
    const names = await this.names([caller.userId]);
    return this.view(
      target.type,
      target.id,
      { ...stored, uploadedById: caller.userId },
      names,
    );
  }

  /** Removes the row and the audit row together, then the stored object (kept, with a warning, when that fails). */
  async detach(target: WritableRecord, fileId: string): Promise<void> {
    const row = await this.deps.database
      .connection()
      .transaction(async (tx) => {
        const found = await tx.query
          .selectFrom(ATTACHMENTS_COLLECTION)
          .select([...COLUMNS])
          .where('id', '=', fileId)
          .where('type', '=', target.type)
          .where('recordId', '=', target.id)
          .executeTakeFirst<AttachmentRow>();
        if (!found) throw notFound(fileId);
        await tx.query
          .deleteFrom(ATTACHMENTS_COLLECTION)
          .where('id', '=', fileId)
          .execute();
        await this.deps.audit()?.record(tx, {
          category: 'data',
          action: 'record.detach',
          objectType: target.type,
          objectId: target.id,
          ...(target.label ? { objectLabel: target.label } : {}),
          changes: {
            details: {
              fileId,
              filename: found.filename,
              size: Number(found.size),
            },
          },
        });
        return found;
      });
    await this.deps.deleteObject(row.disk, row.key).catch((cause: unknown) => {
      this.deps.warn?.(
        { err: cause, disk: row.disk, key: row.key },
        'A detached file could not be removed from storage.',
      );
    });
  }

  /** The file and its bytes, to whoever views the record; 404 for a file of another record. */
  async open(
    caller: DocumentCaller,
    type: string,
    id: string,
    fileId: string,
  ): Promise<{ file: AttachmentRow; body: Readable }> {
    await this.viewable(caller, type, id);
    const file = await this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select([...COLUMNS])
      .where('id', '=', fileId)
      .where('type', '=', type)
      .where('recordId', '=', id)
      .executeTakeFirst<AttachmentRow>();
    if (!file) throw notFound(fileId);
    const body = await this.deps.openStream(file.disk, file.key).catch(() => {
      throw notFound(fileId);
    });
    return { file, body };
  }

  contentUrl(type: string, id: string, fileId: string): string {
    const base = this.deps.basePath().replace(/\/$/u, '');
    return `${base}/api/documents/${encodeURIComponent(type)}/records/${encodeURIComponent(id)}/attachments/${encodeURIComponent(fileId)}/content`;
  }

  private view(
    type: string,
    id: string,
    row: Pick<
      AttachmentRow,
      | 'id'
      | 'filename'
      | 'ext'
      | 'mimeType'
      | 'size'
      | 'createdAt'
      | 'uploadedById'
    >,
    names: ReadonlyMap<string, string>,
  ): AttachmentView {
    return {
      id: row.id,
      filename: row.filename,
      ext: row.ext,
      mimeType: row.mimeType,
      size: Number(row.size),
      uploadedBy: {
        id: row.uploadedById,
        name: names.get(row.uploadedById) ?? '',
      },
      createdAt: iso(row.createdAt),
      contentUrl: this.contentUrl(type, id, row.id),
    };
  }

  /** Display names in one read of the Users service per hundred people; none without it. */
  private async names(ids: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const users = this.deps.users();
    const unique = [...new Set(ids.filter(Boolean))];
    if (!users || !unique.length) return result;
    for (let at = 0; at < unique.length; at += 100) {
      const page = await users.list({
        userIds: unique.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items) result.set(user.id, user.name);
    }
    return result;
  }
}

function notFound(fileId: string): AttachmentError {
  return new AttachmentError(
    'ATTACHMENT_NOT_FOUND',
    `File ${fileId} is not attached to this record.`,
  );
}

export const recordAttachmentServiceToken: ServiceToken<RecordAttachmentService> =
  createServiceToken<RecordAttachmentService>('erp2.recordAttachments');
