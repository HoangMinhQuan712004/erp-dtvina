import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  assertFileUploadSize,
  limitBytes,
  type ServerFileRepositoryManager,
} from '@nocobase/app-plugin-file/server';
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { DriveUploadLimit } from '@nocobase/drive';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import type { StoredFileDisk } from '../shared/file-transfer.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import { EDITABLE_STATUSES } from './registry.js';
import {
  DocumentError,
  type DocumentCaller,
  type DocumentService,
} from './service.js';

/** The File Repository collection of every record's files (migration 202611221100). */
export const ATTACHMENTS_COLLECTION = 'recordAttachments';
/**
 * The Drive disk new attachments go to when the service is given no `diskName`: the file system disk. The application
 * passes the configured default disk (`drive.default`, DRIVE_DEFAULT), so a deployment on an object store keeps the
 * files there; each row records its own disk, so files written earlier stay readable after the default changes.
 */
export const ATTACHMENT_DISK = 'local';
export const ATTACHMENT_STORAGE_PREFIX = 'record-attachments';
/**
 * The File Repository requires an access path, but its public content route is never mounted for these files: it
 * serves anyone holding the UUID. Bytes go out only through the routes of comment files and item pictures, which
 * check the record.
 */
const UNMOUNTED_ACCESS_PATH = '/uploads/record-attachments';

/**
 * The file types a record may hold (decisions-summary.md #10, hardening 2026-11-22): an allowlist by extension, each
 * with the one content type it is served as. Anything else is refused, which covers executables, scripts, HTML, SVG,
 * XML (a browser renders it and runs what it embeds) and the macro-enabled Office formats (`.docm`, `.xlsm`,
 * `.pptm`, `.dotm`, `.xltm`, `.potm`, `.xlam`, `.ppam`, `.sldm`…). The download route serves the type from this map,
 * never the one the browser sent, with `attachment`, `nosniff` and a sandbox CSP. To accept another type, add it here
 * with its content signature below; never relax the macro and active-content checks.
 */
export const ALLOWED_ATTACHMENT_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  zip: 'application/zip',
  '7z': 'application/x-7z-compressed',
  rar: 'application/vnd.rar',
  eml: 'message/rfc822',
  msg: 'application/vnd.ms-outlook',
};

/**
 * The videos a comment may hold, and nothing else may (owner 2026-12-22): a record's other files never were videos, and
 * only the comment upload passes the signature check that lets one through.
 */
export const VIDEO_TYPES: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

/** Content types a browser could render as a page or run, refused whatever the extension says. */
const ACTIVE_MIME = [
  /^text\/html\b/u,
  /^application\/xhtml\+xml\b/u,
  /^image\/svg\+xml\b/u,
  /^(text|application)\/(.+\+)?xml\b/u,
  /^(text|application)\/(x-)?(java|ecma)script\b/u,
  /^application\/x-(msdownload|msdos-program|ms-installer|sh|executable|elf|mach-binary)\b/u,
  /^application\/vnd\.microsoft\.portable-executable\b/u,
  /^application\/java-archive\b/u,
  /^application\/vnd\.ms-[a-z0-9.-]*macroenabled/u,
];

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** The bytes a file of each type starts with; a type without an entry (text, csv, heic…) is not checked by content. */
const SIGNATURES: Readonly<Record<string, readonly (readonly number[])[]>> = {
  pdf: [[0x25, 0x50, 0x44, 0x46]],
  docx: [ZIP],
  xlsx: [ZIP],
  pptx: [ZIP],
  odt: [ZIP],
  ods: [ZIP],
  odp: [ZIP],
  zip: [ZIP, [0x50, 0x4b, 0x05, 0x06]],
  doc: [OLE],
  xls: [OLE],
  ppt: [OLE],
  msg: [OLE],
  png: [[0x89, 0x50, 0x4e, 0x47]],
  jpg: [[0xff, 0xd8, 0xff]],
  jpeg: [[0xff, 0xd8, 0xff]],
  gif: [[0x47, 0x49, 0x46, 0x38]],
  webp: [[0x52, 0x49, 0x46, 0x46]],
  bmp: [[0x42, 0x4d]],
  tif: [
    [0x49, 0x49, 0x2a, 0x00],
    [0x4d, 0x4d, 0x00, 0x2a],
  ],
  tiff: [
    [0x49, 0x49, 0x2a, 0x00],
    [0x4d, 0x4d, 0x00, 0x2a],
  ],
  '7z': [[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
  rar: [[0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]],
  rtf: [[0x7b, 0x5c, 0x72, 0x74, 0x66]],
};

/** Office and OpenDocument files, scanned for a VBA project chunk by chunk (never held whole). */
const OFFICE_EXTENSIONS: ReadonlySet<string> = new Set([
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'odp',
]);

const startsWith = (head: Uint8Array, bytes: readonly number[]) =>
  bytes.every((byte, index) => head[index] === byte);

/** Windows PE (`MZ`), ELF and Mach-O, read from the first bytes. */
function isExecutable(head: Uint8Array): boolean {
  if (head[0] === 0x4d && head[1] === 0x5a) return true;
  if (startsWith(head, [0x7f, 0x45, 0x4c, 0x46])) return true;
  const word =
    ((head[0] ?? 0) << 24) |
    ((head[1] ?? 0) << 16) |
    ((head[2] ?? 0) << 8) |
    (head[3] ?? 0);
  return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(word >>> 0);
}

/** Markup at the start of a text file (after a BOM and blanks): HTML, XML or SVG under another name. */
function startsWithMarkup(head: Uint8Array): boolean {
  const text = new TextDecoder('utf-8', { fatal: false })
    .decode(head)
    .replace(/^\uFEFF/u, '')
    .trimStart()
    .toLowerCase();
  return /^<(\?xml|!doctype|html|svg|script|head|body|iframe)\b/u.test(text);
}

const ascii = (text: string) => new TextEncoder().encode(text);
const utf16 = (text: string) =>
  Uint8Array.from([...text].flatMap((char) => [char.charCodeAt(0), 0]));
/**
 * A VBA project inside an Office file: `vbaProject.bin` in an OOXML or OpenDocument zip (a `.docm` renamed `.docx`),
 * or the `_VBA_PROJECT` stream of a legacy `.doc`/`.xls`/`.ppt` (its directory names are UTF-16).
 */
const MACRO_MARKERS = [
  ascii('vbaProject.bin'),
  ascii('vbaProjectSignature.bin'),
  utf16('_VBA_PROJECT'),
  ascii('Basic/script-lc.xml'),
];

/** The longest marker, less one byte: what a chunk keeps of the previous one so a marker split between them is found. */
const MARKER_OVERLAP =
  Math.max(...MACRO_MARKERS.map((marker) => marker.length)) - 1;

/** Whether any of `needles` occurs in the file, read as a stream with a small overlap between chunks. */
async function streamContains(
  file: Blob,
  needles: readonly Uint8Array[],
): Promise<boolean> {
  let carry = new Uint8Array(0);
  for await (const chunk of Readable.fromWeb(
    file.stream() as import('node:stream/web').ReadableStream<Uint8Array>,
  ) as AsyncIterable<Uint8Array>) {
    const window = new Uint8Array(carry.length + chunk.length);
    window.set(carry);
    window.set(chunk, carry.length);
    if (needles.some((needle) => contains(window, needle))) return true;
    carry = window.slice(Math.max(0, window.length - MARKER_OVERLAP));
  }
  return false;
}

function contains(haystack: Uint8Array, needle: Uint8Array): boolean {
  const first = needle[0];
  const last = haystack.length - needle.length;
  for (
    let at = haystack.indexOf(first);
    at >= 0 && at <= last;
    at = haystack.indexOf(first, at + 1)
  ) {
    let index = 1;
    while (index < needle.length && haystack[at + index] === needle[index])
      index += 1;
    if (index === needle.length) return true;
  }
  return false;
}

/** The `type` of an item's picture rows: no document type, so the attachment routes never list or remove them. */
const ITEM_IMAGE_TYPE = 'itemImage';
const ITEM_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
]);
const typesOf = (type: string): string[] =>
  type === 'item' ? [type, ITEM_IMAGE_TYPE] : [type];

/** The lower-case extension of a file name, without the path. */
export function attachmentExtension(filename: string): string {
  const name = filename.split(/[\\/]/u).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The content type a stored file is served as: the allowlist's, `application/octet-stream` for anything older. */
export function servedContentType(ext: string): string {
  const lower = ext.toLowerCase();
  return (
    ALLOWED_ATTACHMENT_TYPES[lower] ??
    VIDEO_TYPES[lower] ??
    'application/octet-stream'
  );
}

export type AttachmentErrorReason =
  | 'NOT_EDITABLE'
  | 'ATTACHMENT_NOT_FOUND'
  | 'FILE_TYPE_NOT_ALLOWED';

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
  /** The disk new attachments are written to; `ATTACHMENT_DISK` when omitted. */
  readonly diskName?: () => string;
  /** A Drive disk by name, to check and stream a stored object (ranged reads included). */
  readonly disk: (name: string) => StoredFileDisk & {
    exists(key: string): Promise<boolean>;
  };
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

  /**
   * Refuses, before any byte is stored, a file whose extension is not on the allowlist, whose declared type is active
   * content, whose bytes do not match its extension or are an executable or markup, and an Office file that carries a
   * VBA project.
   */
  async assertAllowed(
    file: File,
    /** A comment's video: its own size limit (checked by the caller) and its signature here. */
    options: { readonly video?: () => Promise<boolean> } = {},
  ): Promise<void> {
    const ext = attachmentExtension(file.name);
    const refuse = (message: string) =>
      new AttachmentError('FILE_TYPE_NOT_ALLOWED', message);
    if (options.video && Object.hasOwn(VIDEO_TYPES, ext)) {
      if (!(await options.video()))
        throw refuse(`The file's content is not a .${ext} video.`);
      return;
    }
    assertFileUploadSize(file, this.deps.uploadLimit());
    if (!Object.hasOwn(ALLOWED_ATTACHMENT_TYPES, ext))
      throw refuse(
        'This type of file cannot be attached; use PDF, Office without macros, images, text, CSV or an archive.',
      );
    if (ACTIVE_MIME.some((pattern) => pattern.test(file.type.toLowerCase())))
      throw refuse(
        'Active content (HTML, SVG, XML, scripts, macros) cannot be attached.',
      );
    const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
    if (isExecutable(head) || startsWithMarkup(head))
      throw refuse(
        'Executables and markup cannot be attached, whatever their name.',
      );
    const signatures = SIGNATURES[ext];
    if (signatures && !signatures.some((bytes) => startsWith(head, bytes)))
      throw refuse(`The file's content is not a .${ext} file.`);
    if (
      OFFICE_EXTENSIONS.has(ext) &&
      (await streamContains(file, MACRO_MARKERS))
    )
      throw refuse('Office files with macros cannot be attached.');
  }

  /** The largest file a comment or a picture may be, video apart. */
  get maxBytes(): number {
    return limitBytes(this.deps.uploadLimit());
  }

  /**
   * An item's picture. Stores the file, its row and the audit row in one transaction; a failure removes the stored object. Under the
   * caller's operation key the receipt joins that transaction: the same upload retried answers the first file and
   * stores nothing (its digest is the file's name, size and type, not its bytes).
   */
  async attach(
    caller: DocumentCaller,
    target: WritableRecord,
    file: File,
    receipt?: OperationReceipt,
    /** The SHA-256 of the file's bytes, as `receiveUpload` hashed them; read from the file when not given. */
    sha256?: string,
    /**
     * A file the record uses itself (an item's picture): stored under `storeAs`, apart from the comments' files, its
     * own operation, and `then` runs in the same transaction.
     */
    own?: {
      readonly storeAs: string;
      readonly operation: string;
      readonly then: (
        tx: DatabaseConnection,
        fileId: string,
      ) => Promise<void>;
    },
  ): Promise<AttachmentView> {
    const database = this.deps.database;
    // `writable` checked the caller may change the record's files now, for the first attempt and a replay alike.
    // The request is the file's bytes, not only its name and size: another file with the same name under the key is
    // a conflict, not a replay of the first.
    const call = receiptCall(receipt, {
      operation: `${own?.operation ?? 'record.attach'}:${target.type}:${target.id}`,
      input: {
        name: file.name,
        size: file.size,
        type: file.type,
        sha256:
          sha256 ??
          (receipt
            ? createHash('sha256')
                .update(new Uint8Array(await file.arrayBuffer()))
                .digest('hex')
            : null),
      },
    });
    const prior = await replayReceipt<AttachmentView>(
      database.connection(),
      call,
    );
    if (prior) return prior.data;
    await this.assertAllowed(file);
    // The uploader's name before the transaction: on SQLite the transaction holds the only connection.
    const names = await this.names([caller.userId]);
    return transactionUnder(database.connection(), call, async (tx) => {
      const files = this.deps.files().repository(ATTACHMENTS_COLLECTION, {
        transaction: tx,
        disk: this.deps.diskName?.() ?? ATTACHMENT_DISK,
        storagePrefix: ATTACHMENT_STORAGE_PREFIX,
        accessPath: UNMOUNTED_ACCESS_PATH,
        // The record and the uploader are stamped by the server; the browser sends only the file.
        policy: {
          read: true,
          create: {
            scope: true,
            defaults: {
              type: own?.storeAs ?? target.type,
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
      await own?.then(tx, String(record.id));
      return this.view(
        { ...record, uploadedById: caller.userId },
        names,
      );
    });
  }

  /**
   * Removes a stored object unless another file row still names it (an old item picture and the comment file made from
   * it share one object).
   */
  private async removeObject(
    connection: Pick<DatabaseConnection, 'query'>,
    disk: string,
    key: string,
  ): Promise<void> {
    const other = await connection.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select(['id'])
      .where('disk', '=', disk)
      .where('key', '=', key)
      .limit(1)
      .executeTakeFirst<{ id: string }>();
    if (!other) await this.deps.deleteObject(disk, key);
  }

  /**
   * The record is being deleted (`DocumentService.onRemoved`, inside its transaction): its file rows go with it, so a
   * rollback keeps both; the stored objects are removed after the commit (a failure only warns and leaves an orphan
   * object, never a row without a record). The record's `record.delete` audit row stands for them; the count is
   * logged.
   */
  async removeAllOf(
    tx: DatabaseConnection,
    record: { readonly type: string; readonly id: string },
  ): Promise<void> {
    const rows = await tx.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select(['id', 'disk', 'key', 'thumbKey'])
      .where('type', 'in', typesOf(record.type))
      .where('recordId', '=', record.id)
      .execute<
        Pick<AttachmentRow, 'id' | 'disk' | 'key'> & {
          thumbKey: string | null;
        }
      >();
    if (!rows.length) return;
    await tx.query
      .deleteFrom(ATTACHMENTS_COLLECTION)
      .where('type', 'in', typesOf(record.type))
      .where('recordId', '=', record.id)
      .execute();
    tx.afterCommit(async () => {
      for (const row of rows)
        await this.removeObject(this.deps.database.connection(), row.disk, row.key)
          .then(async () => {
            if (row.thumbKey)
              await this.deps.deleteObject(row.disk, row.thumbKey);
          })
          .catch((cause: unknown) => {
            this.deps.warn?.(
              { err: cause, disk: row.disk, key: row.key, ...record },
              'A file of a deleted record could not be removed from storage.',
            );
          });
    });
  }

  /**
   * The picture of an item (one per item). The new file is named by the item and the one it replaces goes with it, in one
   * transaction; a picture the item took over from "Tệp đính kèm" (before there was a box for it) stays a file there.
   */
  async setItemImage(
    caller: DocumentCaller,
    target: WritableRecord,
    file: File,
    receipt?: OperationReceipt,
    sha256?: string,
  ): Promise<{ imageFileId: string }> {
    if (!ITEM_IMAGE_EXTENSIONS.has(attachmentExtension(file.name)))
      throw new AttachmentError(
        'FILE_TYPE_NOT_ALLOWED',
        'A picture is a PNG, JPG or WebP file.',
      );
    const stored = await this.attach(caller, target, file, receipt, sha256, {
      storeAs: ITEM_IMAGE_TYPE,
      operation: 'record.image',
      then: (tx, fileId) => this.pointImageAt(tx, target.id, fileId),
    });
    return { imageFileId: stored.id };
  }

  async removeItemImage(target: WritableRecord): Promise<void> {
    await this.deps.database.connection().transaction(async (tx) => {
      const before = await this.imageFileOf(tx, target.id);
      if (!before) return;
      await this.pointImageAt(tx, target.id, null);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'record.detach',
        objectType: target.type,
        objectId: target.id,
        ...(target.label ? { objectLabel: target.label } : {}),
        changes: { details: { fileId: before } },
      });
    });
  }

  private async imageFileOf(
    connection: Pick<DatabaseConnection, 'query'>,
    itemId: string,
  ): Promise<string | undefined> {
    const item = await connection.query
      .selectFrom('items')
      .select(['imageFileId'])
      .where('id', '=', itemId)
      .executeTakeFirst<{ imageFileId: string | null }>();
    return item?.imageFileId || undefined;
  }

  private async pointImageAt(
    tx: DatabaseConnection,
    itemId: string,
    fileId: string | null,
  ): Promise<void> {
    const before = await this.imageFileOf(tx, itemId);
    await tx.query
      .updateTable('items')
      .set({ imageFileId: fileId })
      .where('id', '=', itemId)
      .execute();
    if (!before || before === fileId) return;
    const old = await tx.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select(['disk', 'key'])
      .where('id', '=', before)
      .where('type', '=', ITEM_IMAGE_TYPE)
      .executeTakeFirst<Pick<AttachmentRow, 'disk' | 'key'>>();
    if (!old) return;
    await tx.query
      .deleteFrom(ATTACHMENTS_COLLECTION)
      .where('id', '=', before)
      .execute();
    tx.afterCommit(() =>
      this.removeObject(
        this.deps.database.connection(),
        old.disk,
        old.key,
      ).catch((cause: unknown) => {
        this.deps.warn?.(
          { err: cause, disk: old.disk, key: old.key },
          'A replaced item picture could not be removed from storage.',
        );
      }),
    );
  }

  /** The item's current picture, to whoever views the item; 404 for any other file id. */
  async openItemImage(
    caller: DocumentCaller,
    itemId: string,
    fileId: string,
  ): Promise<{ file: AttachmentRow; disk: StoredFileDisk }> {
    // Whoever reads the item's name on their documents also sees its picture.
    if (!(await this.deps.documents().namesOnly(caller, 'item')))
      await this.viewable(caller, 'item', itemId);
    const connection = this.deps.database.connection();
    if ((await this.imageFileOf(connection, itemId)) !== fileId)
      throw notFound(fileId);
    const file = await connection.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select([...COLUMNS])
      .where('id', '=', fileId)
      .where('recordId', '=', itemId)
      .where('type', 'in', typesOf('item'))
      .executeTakeFirst<AttachmentRow>();
    if (!file) throw notFound(fileId);
    const disk = this.deps.disk(file.disk);
    if (!(await disk.exists(file.key).catch(() => false)))
      throw notFound(fileId);
    return { file, disk };
  }

  private view(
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
      // A file stored before the allowlist with a type outside it lists as plain bytes.
      mimeType: Object.hasOwn(ALLOWED_ATTACHMENT_TYPES, row.ext.toLowerCase())
        ? row.mimeType
        : 'application/octet-stream',
      size: Number(row.size),
      uploadedBy: {
        id: row.uploadedById,
        name: names.get(row.uploadedById) ?? '',
      },
      createdAt: iso(row.createdAt),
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
