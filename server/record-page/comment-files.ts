import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import {
  ATTACHMENT_STORAGE_PREFIX,
  ATTACHMENTS_COLLECTION,
  attachmentExtension,
  servedContentType,
  VIDEO_TYPES,
  type RecordAttachmentService,
} from '../documents/attachments.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { StoredFileDisk } from '../shared/file-transfer.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';

/**
 * The files of comments (de-bai-binh-luan-nhat-ky.md, owner 2026-12-22): the rows of `recordAttachments` that carry a
 * `commentId`, on the same disk as before. A file is uploaded on its own (so each item has its own progress and retry),
 * waits without a comment, and is taken by the comment that sends it; one nobody sends is removed after
 * {@link PENDING_HOURS}. Whoever views the record may upload, and read what its comments hold.
 */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_THUMB_BYTES = 512 * 1024;
export const MAX_COMMENT_FILES = 10;
export const PENDING_HOURS = 24;
/** A person's files waiting for a comment on one record; past it an upload is refused until some are sent. */
export const MAX_PENDING = 30;
export const MAX_FILE_PAGE = 60;

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
export const MEDIA_EXTENSIONS = [...IMAGE_EXTENSIONS, ...Object.keys(VIDEO_TYPES)];

export type CommentFileKind = 'image' | 'video' | 'file';

export function fileKindOf(ext: string): CommentFileKind {
  const lower = ext.toLowerCase();
  if (IMAGE_EXTENSIONS.includes(lower)) return 'image';
  if (lower in VIDEO_TYPES) return 'video';
  return 'file';
}

export type CommentFileErrorReason =
  | 'FILE_NOT_FOUND'
  | 'TOO_MANY_PENDING'
  | 'FILE_TOO_LARGE'
  | 'INVALID_THUMBNAIL';

export class CommentFileError extends Error {
  constructor(
    readonly reason: CommentFileErrorReason,
    message: string,
    readonly maxFileSizeMb?: number,
  ) {
    super(message);
    this.name = 'CommentFileError';
  }
}

export interface CommentFileView {
  readonly id: string;
  readonly filename: string;
  readonly ext: string;
  readonly mimeType: string;
  readonly size: number;
  readonly kind: CommentFileKind;
  readonly width: number | null;
  readonly height: number | null;
  /** Seconds of a video. */
  readonly duration: number | null;
  /** The authorized download, with the application's base path. */
  readonly url: string;
  /** The small picture of an image or a video's first frame; null without one. */
  readonly thumbUrl: string | null;
}

/** A file in the "Ảnh, video" or "Tệp" view: who sent it, when, and the comment to go back to. */
export interface ListedCommentFile extends CommentFileView {
  readonly commentId: string;
  readonly author: { readonly id: string; readonly name: string };
  readonly createdAt: string;
}

export interface CommentFileCounts {
  readonly media: number;
  readonly files: number;
}

export interface FileRow {
  readonly id: string;
  readonly disk: string;
  readonly key: string;
  readonly filename: string;
  readonly ext: string;
  readonly mimeType: string;
  readonly size: number | string;
  readonly createdAt: Date | string;
  readonly uploadedById: string;
  readonly commentId: string | null;
  readonly thumbKey: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly duration: number | null;
}

export const FILE_COLUMNS = [
  'id',
  'disk',
  'key',
  'filename',
  'ext',
  'mimeType',
  'size',
  'createdAt',
  'uploadedById',
  'commentId',
  'thumbKey',
  'width',
  'height',
  'duration',
] as const;

export interface CommentFileDisk extends StoredFileDisk {
  exists(key: string): Promise<boolean>;
  getMetaData(key: string): Promise<{ readonly contentLength: number }>;
  putStream(key: string, stream: Readable): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface CommentFileDependencies {
  readonly database: DatabaseManager;
  readonly documents: () => DocumentService;
  readonly attachments: () => RecordAttachmentService;
  readonly diskName: () => string;
  readonly disk: (name: string) => CommentFileDisk;
  readonly basePath: () => string;
  readonly names: (ids: readonly string[]) => Promise<Map<string, string>>;
  readonly warn?: (bindings: object, message: string) => void;
}

/** MP4 and QuickTime boxes start with a length then `ftyp` (or an old QuickTime atom); WebM is an EBML file. */
export function videoSignature(ext: string, head: Uint8Array): boolean {
  if (ext === 'webm')
    return (
      head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3
    );
  const atom = String.fromCharCode(...head.slice(4, 8));
  return ext === 'mov'
    ? ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(atom)
    : atom === 'ftyp';
}

/** A thumbnail is a JPEG or a WebP, by its first bytes. */
function thumbKind(head: Uint8Array): 'jpg' | 'webp' | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  if (
    String.fromCharCode(...head.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...head.slice(8, 12)) === 'WEBP'
  )
    return 'webp';
  return null;
}

const intOrNull = (value: unknown, max: number): number | null => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= max
    ? number
    : null;
};

export class CommentFileService {
  constructor(private readonly deps: CommentFileDependencies) {}

  view(type: string, recordId: string, row: FileRow): CommentFileView {
    const base = `${this.deps.basePath().replace(/\/$/u, '')}/api/documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/commentFiles/${encodeURIComponent(row.id)}`;
    const ext = row.ext.toLowerCase();
    return {
      id: row.id,
      filename: row.filename,
      ext,
      mimeType: servedContentType(ext),
      size: Number(row.size),
      kind: fileKindOf(ext),
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      duration: row.duration === null ? null : Number(row.duration),
      url: `${base}/content`,
      thumbUrl: row.thumbKey ? `${base}/thumbnail` : null,
    };
  }

  /** The files of these comments, by comment, in the order they were uploaded: one read. */
  async ofComments(
    type: string,
    recordId: string,
    commentIds: readonly string[],
  ): Promise<Map<string, CommentFileView[]>> {
    const result = new Map<string, CommentFileView[]>();
    if (!commentIds.length) return result;
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select([...FILE_COLUMNS])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('commentId', 'in', [...commentIds])
      .orderBy('createdAt', 'asc')
      .orderBy('id', 'asc')
      .execute<FileRow>();
    for (const row of rows) {
      const list = result.get(String(row.commentId)) ?? [];
      list.push(this.view(type, recordId, row));
      result.set(String(row.commentId), list);
    }
    return result;
  }

  async counts(type: string, recordId: string): Promise<CommentFileCounts> {
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select((eb) => ['ext', eb.fn.countAll().as('n')])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('commentId', 'is not', null)
      .groupBy('ext')
      .execute<{ ext: string; n: number | string }>();
    let media = 0;
    let files = 0;
    for (const row of rows) {
      if (MEDIA_EXTENSIONS.includes(row.ext.toLowerCase()))
        media += Number(row.n);
      else files += Number(row.n);
    }
    return { media, files };
  }

  /** "Ảnh, video" or "Tệp": newest first. 404 outside the view scope. */
  async list(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    kind: 'media' | 'file',
    input: { readonly cursor?: string; readonly limit?: number } = {},
  ): Promise<{ items: ListedCommentFile[]; nextCursor: string | null }> {
    await this.deps.documents().get(caller, type, recordId);
    const limit = Math.min(Math.max(input.limit ?? 40, 1), MAX_FILE_PAGE);
    let query = this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select([...FILE_COLUMNS])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('commentId', 'is not', null)
      .where('ext', kind === 'media' ? 'in' : 'not in', MEDIA_EXTENSIONS)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    const after = input.cursor ? decodeCursor(input.cursor) : undefined;
    if (after)
      query = query.where((eb) =>
        eb.or([
          eb('createdAt', '<', after.createdAt),
          eb.and([
            eb('createdAt', '=', after.createdAt),
            eb('id', '<', after.id),
          ]),
        ]),
      );
    const rows = await query.execute<FileRow>();
    const page = rows.slice(0, limit);
    const names = await this.deps.names(page.map((row) => row.uploadedById));
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        ...this.view(type, recordId, row),
        commentId: String(row.commentId),
        author: {
          id: row.uploadedById,
          name: names.get(row.uploadedById) ?? '',
        },
        createdAt: new Date(row.createdAt).toISOString(),
      })),
      nextCursor:
        rows.length > limit && last
          ? Buffer.from(
              JSON.stringify([
                new Date(last.createdAt).toISOString(),
                last.id,
              ]),
            ).toString('base64url')
          : null,
    };
  }

  /** The largest file this name may be: a video its own limit, everything else the disk's. */
  maxBytes(filename: string): number {
    return attachmentExtension(filename) in VIDEO_TYPES
      ? MAX_VIDEO_BYTES
      : this.deps.attachments().maxBytes;
  }

  /** 404 outside the view scope; asked before a byte of the body is read. */
  async assertViewable(
    caller: DocumentCaller,
    type: string,
    recordId: string,
  ): Promise<void> {
    await this.deps.documents().get(caller, type, recordId);
  }

  private async assertAllowed(file: File): Promise<void> {
    const ext = attachmentExtension(file.name);
    if (file.size > this.maxBytes(file.name)) {
      const mb = Math.round(this.maxBytes(file.name) / 1024 / 1024);
      throw new CommentFileError(
        'FILE_TOO_LARGE',
        `The file is larger than ${mb} MB.`,
        mb,
      );
    }
    await this.deps.attachments().assertAllowed(file, {
      video:
        ext in VIDEO_TYPES
          ? async () =>
              videoSignature(
                ext,
                new Uint8Array(await file.slice(0, 16).arrayBuffer()),
              )
          : undefined,
    });
  }

  /**
   * Stores one file that waits for its comment. The same upload retried under its key answers the first file and
   * stores nothing.
   */
  async upload(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    file: File,
    meta: Readonly<Record<string, string>>,
    receipt?: OperationReceipt,
    sha256?: string,
  ): Promise<CommentFileView> {
    await this.assertViewable(caller, type, recordId);
    const connection = this.deps.database.connection();
    const call = receiptCall(receipt, {
      operation: `record.commentFile:${type}:${recordId}`,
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
    const prior = await replayReceipt<CommentFileView>(connection, call);
    if (prior) return prior.data;
    await this.assertAllowed(file);
    const waiting = await connection.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select((eb) => [eb.fn.countAll().as('n')])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('uploadedById', '=', caller.userId)
      .where('commentId', 'is', null)
      .executeTakeFirst<{ n: number | string }>();
    if (Number(waiting?.n ?? 0) >= MAX_PENDING)
      throw new CommentFileError(
        'TOO_MANY_PENDING',
        'Too many files waiting to be sent.',
      );
    const ext = attachmentExtension(file.name);
    const disk = this.deps.diskName();
    const id = randomUUID();
    const key = `${ATTACHMENT_STORAGE_PREFIX}/${id}.${ext}`;
    // The bytes before the row: a row never names an object that is not there.
    await this.deps
      .disk(disk)
      .putStream(
        key,
        Readable.fromWeb(
          file.stream() as import('node:stream/web').ReadableStream<Uint8Array>,
        ),
      );
    const now = new Date();
    const row: FileRow = {
      id,
      disk,
      key,
      filename: file.name.split(/[\\/]/u).pop()!.slice(0, 250),
      ext,
      mimeType: servedContentType(ext),
      size: file.size,
      createdAt: now,
      uploadedById: caller.userId,
      commentId: null,
      thumbKey: null,
      width: intOrNull(meta.width, 100_000),
      height: intOrNull(meta.height, 100_000),
      duration: intOrNull(meta.duration, 1_000_000),
    };
    try {
      return await transactionUnder(connection, call, async (tx) => {
        await tx.query
          .insertInto(ATTACHMENTS_COLLECTION)
          .values({ ...row, type, recordId, updatedAt: now })
          .execute();
        return this.view(type, recordId, row);
      });
    } catch (error) {
      await this.removeObject(disk, key);
      throw error;
    }
  }

  /** The caller's own waiting file: the only one a thumbnail is put on or that is taken back. */
  private async pending(
    connection: Pick<DatabaseConnection, 'query'>,
    caller: DocumentCaller,
    type: string,
    recordId: string,
    fileId: string,
  ): Promise<FileRow> {
    const row = await connection.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select([...FILE_COLUMNS])
      .where('id', '=', fileId)
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('uploadedById', '=', caller.userId)
      .where('commentId', 'is', null)
      .executeTakeFirst<FileRow>();
    if (!row) throw notFound(fileId);
    return row;
  }

  async setThumbnail(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    fileId: string,
    thumb: File,
  ): Promise<CommentFileView> {
    await this.assertViewable(caller, type, recordId);
    const connection = this.deps.database.connection();
    const row = await this.pending(connection, caller, type, recordId, fileId);
    const kind = thumbKind(
      new Uint8Array(await thumb.slice(0, 16).arrayBuffer()),
    );
    if (!kind || thumb.size > MAX_THUMB_BYTES || fileKindOf(row.ext) === 'file')
      throw new CommentFileError(
        'INVALID_THUMBNAIL',
        'A thumbnail is a small JPEG or WebP of a picture or a video.',
      );
    const key = `${ATTACHMENT_STORAGE_PREFIX}/thumbs/${randomUUID()}.${kind}`;
    await this.deps
      .disk(row.disk)
      .putStream(
        key,
        Readable.fromWeb(
          thumb.stream() as import('node:stream/web').ReadableStream<Uint8Array>,
        ),
      );
    await connection.query
      .updateTable(ATTACHMENTS_COLLECTION)
      .set({ thumbKey: key, updatedAt: new Date() })
      .where('id', '=', fileId)
      .execute();
    if (row.thumbKey) await this.removeObject(row.disk, row.thumbKey);
    return this.view(type, recordId, { ...row, thumbKey: key });
  }

  /** Takes back a file not sent yet. */
  async discard(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    fileId: string,
  ): Promise<void> {
    await this.assertViewable(caller, type, recordId);
    const connection = this.deps.database.connection();
    const row = await this.pending(connection, caller, type, recordId, fileId);
    await connection.query
      .deleteFrom(ATTACHMENTS_COLLECTION)
      .where('id', '=', fileId)
      .execute();
    await this.removeRows([row]);
  }

  /** Gives the caller's waiting files to the comment being written, in its transaction; false when one is not. */
  async take(
    tx: DatabaseConnection,
    caller: DocumentCaller,
    type: string,
    recordId: string,
    commentId: string,
    fileIds: readonly string[],
  ): Promise<boolean> {
    if (!fileIds.length) return true;
    const rows = await tx.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select(['id'])
      .where('id', 'in', [...fileIds])
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .where('uploadedById', '=', caller.userId)
      .where('commentId', 'is', null)
      .execute<{ id: string }>();
    if (rows.length !== fileIds.length) return false;
    await tx.query
      .updateTable(ATTACHMENTS_COLLECTION)
      .set({ commentId, updatedAt: new Date() })
      .where('id', 'in', [...fileIds])
      .execute();
    return true;
  }

  /** Removes the files of a comment (all but `keep`) inside its transaction; the objects go after the commit. */
  async removeOfComment(
    tx: DatabaseConnection,
    commentId: string,
    keep: readonly string[] = [],
  ): Promise<number> {
    const rows = (
      await tx.query
        .selectFrom(ATTACHMENTS_COLLECTION)
        .select([...FILE_COLUMNS])
        .where('commentId', '=', commentId)
        .execute<FileRow>()
    ).filter((row) => !keep.includes(row.id));
    if (!rows.length) return 0;
    await tx.query
      .deleteFrom(ATTACHMENTS_COLLECTION)
      .where(
        'id',
        'in',
        rows.map((row) => row.id),
      )
      .execute();
    tx.afterCommit(() => this.removeRows(rows));
    return rows.length;
  }

  /** The objects of deleted rows, unless another row still names them (a copied file shares its object). */
  private async removeRows(
    rows: readonly Pick<FileRow, 'disk' | 'key' | 'thumbKey'>[],
  ): Promise<void> {
    for (const row of rows) {
      const connection = this.deps.database.connection();
      const shared = await connection.query
        .selectFrom(ATTACHMENTS_COLLECTION)
        .select(['id'])
        .where('disk', '=', row.disk)
        .where('key', '=', row.key)
        .limit(1)
        .executeTakeFirst<{ id: string }>();
      if (shared) continue;
      await this.removeObject(row.disk, row.key);
      if (row.thumbKey) await this.removeObject(row.disk, row.thumbKey);
    }
  }

  private async removeObject(disk: string, key: string): Promise<void> {
    await this.deps
      .disk(disk)
      .delete(key)
      .catch((cause: unknown) =>
        this.deps.warn?.(
          { err: cause, disk, key },
          'A comment file could not be removed from storage.',
        ),
      );
  }

  /** Removes the files uploaded more than {@link PENDING_HOURS} ago that no comment took; returns how many. */
  async clearPending(now = new Date()): Promise<number> {
    const connection = this.deps.database.connection();
    const before = new Date(now.getTime() - PENDING_HOURS * 3_600_000);
    const rows = await connection.query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select([...FILE_COLUMNS])
      .where('commentId', 'is', null)
      .where('type', '!=', 'itemImage')
      .where('createdAt', '<', before)
      .limit(500)
      .execute<FileRow>();
    if (!rows.length) return 0;
    await connection.query
      .deleteFrom(ATTACHMENTS_COLLECTION)
      .where(
        'id',
        'in',
        rows.map((row) => row.id),
      )
      .where('commentId', 'is', null)
      .execute();
    await this.removeRows(rows);
    return rows.length;
  }

  /**
   * The bytes to whoever views the record: a file of one of its comments, or the caller's own waiting one. `thumbnail`
   * reads the small picture. 404 otherwise, and for a row whose stored object is gone.
   */
  async open(
    caller: DocumentCaller,
    type: string,
    recordId: string,
    fileId: string,
    thumbnail: boolean,
  ): Promise<{ file: FileRow; disk: CommentFileDisk; key: string }> {
    await this.assertViewable(caller, type, recordId);
    const file = await this.deps.database
      .connection()
      .query.selectFrom(ATTACHMENTS_COLLECTION)
      .select([...FILE_COLUMNS])
      .where('id', '=', fileId)
      .where('type', '=', type)
      .where('recordId', '=', recordId)
      .executeTakeFirst<FileRow>();
    if (!file || (!file.commentId && file.uploadedById !== caller.userId))
      throw notFound(fileId);
    const key = thumbnail ? file.thumbKey : file.key;
    const disk = this.deps.disk(file.disk);
    if (!key || !(await disk.exists(key).catch(() => false)))
      throw notFound(fileId);
    return { file, disk, key };
  }
}

const notFound = (fileId: string) =>
  new CommentFileError('FILE_NOT_FOUND', `File ${fileId} was not found.`);

function decodeCursor(
  cursor: string,
): { createdAt: Date; id: string } | undefined {
  try {
    const [time, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    const createdAt = new Date(String(time));
    if (typeof id === 'string' && !Number.isNaN(createdAt.getTime()))
      return { createdAt, id };
  } catch {
    // A cursor that is not ours reads the first page.
  }
  return undefined;
}

export const commentFileServiceToken: ServiceToken<CommentFileService> =
  createServiceToken<CommentFileService>('erp2.commentFiles');
