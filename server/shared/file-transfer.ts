import { createHash } from 'node:crypto';
import { createWriteStream, openAsBlob } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { ApiError } from '@nocobase/app-server/router';
import busboy from 'busboy';
import type { Context } from 'hono';

/**
 * Upload and download of stored files (build-decisions.md, "Tải lên và tải xuống tệp"; `.agents/rules/files.md`).
 *
 * Upload: the multipart body is parsed as it arrives and the file part is written to a temporary file, so a request
 * never holds the file in memory; the caller gets a disk-backed `File` and must call `dispose()`. A body whose declared
 * length is over the limit is refused before a byte is read, and one without a declared length is cut off as soon as
 * it passes the limit. The caller authorizes before calling this.
 *
 * Download: `sendStoredFile` answers a file the caller has already authorized with a validator (`ETag`,
 * `Last-Modified`), `304` to a matching conditional request, `206` to a single byte range, and a pull-driven stream
 * that reads the next chunk only when the socket takes the last one. Behind a proxy that offers to send files itself
 * (`X-Sendfile-Type: X-Accel-Redirect`, and `FILE_ACCEL_REDIRECT=1` in the application's environment), a file on a
 * local disk is handed to the proxy by path instead.
 */

/** What the multipart envelope may add around the file: boundaries, part headers and a few small text fields. */
export const MULTIPART_OVERHEAD = 64 * 1024;

export interface ReceivedUpload {
  /** The file part, backed by its temporary file; `undefined` when the body had none. */
  readonly file: File | undefined;
  /** The SHA-256 of the file's bytes (hex), computed while they were written; `undefined` with no file. */
  readonly sha256: string | undefined;
  /** How many file parts the body had (more than `maxFiles` are skipped, not stored). */
  readonly fileCount: number;
  /** The text fields, first value of each name. */
  readonly fields: Readonly<Record<string, string>>;
  /** Removes the temporary file. Always call it, after the file has been stored or refused. */
  dispose(): Promise<void>;
}

export interface ReceiveUploadOptions {
  /** The largest file accepted, in bytes. */
  readonly maxFileBytes: number;
  /** The name of the file part (default `file`). */
  readonly fileField?: string;
  /** Text fields kept (default 8), each at most `maxFieldBytes` (default 16 KiB). */
  readonly maxFields?: number;
  readonly maxFieldBytes?: number;
  /** The error for a file over the limit. */
  readonly tooLarge: () => ApiError;
  /** The error for a body over the limit and the envelope (default 413 `BODY_TOO_LARGE`, domain `file`). */
  readonly bodyTooLarge?: () => ApiError;
  /** Where the temporary file goes (default the system's temporary directory, `TMPDIR`). */
  readonly temporaryDirectory?: string;
}

const unsupportedMediaType = () =>
  new ApiError({
    status: 'INVALID_ARGUMENT',
    reason: 'UNSUPPORTED_MEDIA_TYPE',
    domain: 'file',
    httpStatus: 415,
    message: 'Expected multipart/form-data.',
  });

const bodyTooLarge = () =>
  new ApiError({
    status: 'INVALID_ARGUMENT',
    reason: 'BODY_TOO_LARGE',
    domain: 'file',
    httpStatus: 413,
    message: 'Upload request body is too large.',
  });

const invalidMultipart = (cause?: unknown) =>
  new ApiError({
    status: 'INVALID_ARGUMENT',
    reason: 'INVALID_MULTIPART',
    domain: 'file',
    message: 'Invalid multipart body.',
    ...(cause ? { cause } : {}),
  });

/** Counts the bytes of the body as they pass and stops the request as soon as it is over `max`. */
function byteLimit(max: number, tooLarge: () => ApiError): Transform {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.length;
      if (seen > max) callback(tooLarge());
      else callback(null, chunk);
    },
  });
}

/**
 * Reads a `multipart/form-data` body: the file part to a temporary file, at most `maxFileBytes`, the text fields into
 * memory. 415 when the body is not multipart, 413 (`bodyTooLarge()`) when the declared length or the body is over the
 * limit and the envelope, 413 (`tooLarge()`) when the file is, 400 `INVALID_MULTIPART` when it cannot be parsed.
 */
export async function receiveUpload(
  context: Context,
  options: ReceiveUploadOptions,
): Promise<ReceivedUpload> {
  const contentType = context.req.header('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/iu.test(contentType))
    throw unsupportedMediaType();
  const maxFields = options.maxFields ?? 8;
  const maxFieldBytes = options.maxFieldBytes ?? 16 * 1024;
  const maxBody = options.maxFileBytes + MULTIPART_OVERHEAD;
  const bodyError = options.bodyTooLarge ?? bodyTooLarge;
  const declared = Number(context.req.header('content-length'));
  // The declared length decides before anything is read: the client is told at once instead of after its upload.
  if (Number.isFinite(declared) && declared > maxBody) throw bodyError();
  const body = context.req.raw.body;
  if (!body) throw invalidMultipart();

  const directory = await mkdtemp(
    path.join(options.temporaryDirectory ?? tmpdir(), 'erp2-upload-'),
  );
  const dispose = () => rm(directory, { recursive: true, force: true });
  try {
    const fileField = options.fileField ?? 'file';
    const fields: Record<string, string> = {};
    let fileCount = 0;
    let stored: { name: string; type: string; path: string } | undefined;
    const hash = createHash('sha256');
    let failure: Error | undefined;
    const writes: Promise<void>[] = [];

    const parser = busboy({
      headers: { 'content-type': contentType },
      // Browsers send file names as raw UTF-8 (Vietnamese names included); latin1 would garble them.
      defParamCharset: 'utf8',
      limits: {
        files: 1,
        // busboy reports `limit` when a file reaches this size, so one byte more lets a file of exactly the limit in.
        fileSize: options.maxFileBytes + 1,
        fields: maxFields,
        fieldSize: maxFieldBytes,
        parts: maxFields + 2,
        headerPairs: 32,
      },
    });
    const source = Readable.fromWeb(
      body as import('node:stream/web').ReadableStream<Uint8Array>,
    );
    const fail = (cause: unknown) => {
      failure ??= cause instanceof Error ? cause : invalidMultipart(cause);
      source.destroy(failure);
    };

    parser.on('file', (name, stream, info) => {
      fileCount += 1;
      if (name !== fileField || stored) {
        stream.resume();
        return;
      }
      const target = path.join(directory, 'part');
      stored = {
        name: info.filename ?? '',
        type: info.mimeType ?? '',
        path: target,
      };
      stream.on('limit', () => fail(options.tooLarge()));
      writes.push(
        pipeline(
          stream,
          // Hashed on its way to the disk, so a submission receipt can tell the same file from another one with the
          // same name and size without reading it again.
          new Transform({
            transform(chunk: Buffer, _encoding, done) {
              hash.update(chunk);
              done(null, chunk);
            },
          }),
          createWriteStream(target),
        ).catch((cause: unknown) => {
          fail(cause);
        }),
      );
    });
    parser.on('filesLimit', () => {
      fileCount += 1;
    });
    parser.on('field', (name, value, info) => {
      if (info.valueTruncated) {
        fail(invalidMultipart());
        return;
      }
      if (!Object.hasOwn(fields, name)) fields[name] = value;
    });
    parser.on('fieldsLimit', () => fail(invalidMultipart()));
    parser.on('partsLimit', () => fail(invalidMultipart()));

    try {
      await pipeline(source, byteLimit(maxBody, bodyError), parser);
    } catch (cause) {
      fail(cause instanceof ApiError ? cause : invalidMultipart(cause));
    }
    await Promise.all(writes);
    if (failure) throw failure;

    let file: File | undefined;
    if (stored)
      file = new File([await openAsBlob(stored.path)], stored.name, {
        type: stored.type === 'application/octet-stream' ? '' : stored.type,
      });
    return {
      file,
      sha256: stored ? hash.digest('hex') : undefined,
      fileCount,
      fields,
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

// ---------------------------------------------------------------- download

/** A stored file the caller may read: where it is, what it is, and how it is named. */
export interface StoredFileResponse {
  /** The Drive disk and the key on it. */
  readonly disk: string;
  readonly key: string;
  readonly size: number;
  /** A strong validator that changes whenever the bytes do, without quotes. Stored files never change in place. */
  readonly version: string;
  readonly lastModified: Date;
  readonly filename: string;
  readonly contentType: string;
  /** Further headers (a sandbox CSP and the like). */
  readonly headers?: Readonly<Record<string, string>>;
}

/** The part of a Drive disk this needs: a ranged stream and, for a local disk, its root on the file system. */
export interface StoredFileDisk {
  getStream(
    key: string,
    options?: { range?: { start?: number; end?: number } },
  ): Promise<Readable>;
  readonly driver?: unknown;
}

/** `Content-Disposition: attachment` with an ASCII fallback and the UTF-8 name (RFC 6266, RFC 8187). */
export function attachmentDisposition(filename: string): string {
  const fallback =
    filename
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/gu, '')
      .replace(/đ/gu, 'd')
      .replace(/Đ/gu, 'D')
      .replace(/[^\x20-\x7e]/gu, '_')
      .replace(/["\\]/gu, '_')
      .trim() || 'download';
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/gu,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

const httpDate = (date: Date) => {
  const seconds = new Date(Math.floor(date.getTime() / 1000) * 1000);
  return seconds.toUTCString();
};

/** Whether an `If-None-Match` list names this validator (weak comparison, RFC 9110 13.1.2). */
function noneMatch(header: string, etag: string): boolean {
  if (header.trim() === '*') return true;
  const opaque = etag.replace(/^W\//u, '');
  return header
    .split(',')
    .map((item) => item.trim().replace(/^W\//u, ''))
    .some((item) => item === opaque);
}

type ByteRange = { start: number; end: number } | 'unsatisfiable' | undefined;

/** One `bytes=` range of a file of `size` bytes; several ranges, or anything malformed, mean the whole file. */
export function parseRange(
  header: string | undefined,
  size: number,
): ByteRange {
  if (!header) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/u.exec(header.trim());
  if (!match) return undefined;
  const [, first = '', last = ''] = match;
  if (!first && !last) return undefined;
  if (!first) {
    const suffix = Number(last);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  if (last && Number(last) < start) return undefined;
  if (start >= size) return 'unsatisfiable';
  return { start, end };
}

/**
 * A web stream over a Node stream that reads only when the consumer asks: the HTTP adapter pulls a chunk when the
 * socket has taken the last one, so a slow client holds one chunk of the file, not the file.
 */
function pullStream(source: Readable): ReadableStream<Uint8Array> {
  const iterator = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          controller.error(error);
        }
      },
      cancel(reason) {
        source.destroy(reason instanceof Error ? reason : undefined);
      },
    },
    { highWaterMark: 0 },
  );
}

/** The root of a local (file system) disk, from the Drive's driver; `undefined` for any other driver. */
function localRoot(disk: StoredFileDisk): string | undefined {
  const location = (disk.driver as { options?: { location?: unknown } })
    ?.options?.location;
  if (typeof location === 'string') return location;
  if (location instanceof URL && location.protocol === 'file:')
    return location.pathname;
  return undefined;
}

/** The proxy offers to send files itself, and the application lets it (`FILE_ACCEL_REDIRECT=1`). */
function offloadRequested(context: Context): boolean {
  const enabled = ['1', 'true', 'on'].includes(
    (process.env.FILE_ACCEL_REDIRECT ?? '').toLowerCase(),
  );
  return (
    enabled &&
    context.req.header('x-sendfile-type')?.toLowerCase() === 'x-accel-redirect'
  );
}

/**
 * Answers an authorized stored file: `304` when the caller's copy is current, `206` for one byte range (`416` when it
 * is past the end), otherwise the whole file. Always an attachment, `nosniff`, and `private, no-cache`: the browser may
 * keep a copy but asks again each time, so a revoked permission takes effect at the next request and a current copy
 * costs a `304`.
 */
export async function sendStoredFile(
  context: Context,
  file: StoredFileResponse,
  disk: StoredFileDisk,
): Promise<Response> {
  const etag = `"${file.version}"`;
  const headers = new Headers({
    ETag: etag,
    'Last-Modified': httpDate(file.lastModified),
    'Cache-Control': 'private, no-cache',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ...file.headers,
  });
  const conditional = context.req.header('if-none-match');
  const since = context.req.header('if-modified-since');
  const notModified = conditional
    ? noneMatch(conditional, etag)
    : since !== undefined &&
      !Number.isNaN(Date.parse(since)) &&
      Math.floor(file.lastModified.getTime() / 1000) <=
        Math.floor(Date.parse(since) / 1000);
  if (notModified) return new Response(null, { status: 304, headers });

  headers.set('Content-Type', file.contentType);
  headers.set('Content-Disposition', attachmentDisposition(file.filename));

  const root = localRoot(disk);
  if (root && offloadRequested(context)) {
    // The proxy reads `<disk root>/<key>` itself and answers Range and conditional requests on its own.
    headers.set(
      'X-Accel-Redirect',
      `/${encodeURIComponent(file.disk)}/${file.key.split('/').map(encodeURIComponent).join('/')}`,
    );
    return new Response(null, { status: 200, headers });
  }

  const ifRange = context.req.header('if-range');
  const rangeAllowed =
    !ifRange ||
    ifRange === etag ||
    (!ifRange.startsWith('"') &&
      !ifRange.startsWith('W/') &&
      Date.parse(ifRange) >=
        Math.floor(file.lastModified.getTime() / 1000) * 1000);
  const range = rangeAllowed
    ? parseRange(context.req.header('range'), file.size)
    : undefined;
  if (range === 'unsatisfiable') {
    headers.delete('Content-Type');
    headers.delete('Content-Disposition');
    headers.set('Content-Range', `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (range) {
    headers.set(
      'Content-Range',
      `bytes ${range.start}-${range.end}/${file.size}`,
    );
    headers.set('Content-Length', String(range.end - range.start + 1));
    const body = await disk.getStream(file.key, { range });
    return new Response(pullStream(body), { status: 206, headers });
  }
  headers.set('Content-Length', String(file.size));
  const body = await disk.getStream(file.key);
  return new Response(pullStream(body), { status: 200, headers });
}
