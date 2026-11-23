import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { fileTooLarge, limitBytes } from '@nocobase/app-plugin-file/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import {
  AttachmentError,
  MAX_ATTACHMENTS,
  recordAttachmentServiceToken,
  servedContentType,
  type AttachmentErrorReason,
  type WritableRecord,
} from '../documents/attachments.js';
import { receiveUpload, sendStoredFile } from '../shared/file-transfer.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const STATUS: Record<
  AttachmentErrorReason,
  'NOT_FOUND' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'
> = {
  ATTACHMENT_NOT_FOUND: 'NOT_FOUND',
  FILE_TYPE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  // "The request is valid, but the resource's state forbids it" (HTTP API design): a document in review is read-only,
  // the same 400 NOT_EDITABLE an edit of it answers.
  NOT_EDITABLE: 'FAILED_PRECONDITION',
  ATTACHMENTS_FULL: 'FAILED_PRECONDITION',
};

/** The documents service's refusals and this feature's own as API errors with a `reason` the client translates. */
async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translate(work);
  } catch (caught) {
    if (caught instanceof AttachmentError)
      throw new ApiError({
        status: STATUS[caught.reason],
        reason: caught.reason,
        domain: 'documents',
        message: caught.message,
      });
    throw caught;
  }
}

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const recordId = z.string().min(1).max(64);
const RecordParams = z.object({ type: typeKey, id: recordId }).strict();
const FileParams = z
  .object({ type: typeKey, id: recordId, fileId: z.uuid() })
  .strict();

const AttachmentSchema = z.object({
  id: z.string(),
  filename: z.string(),
  ext: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  uploadedBy: z.object({ id: z.string(), name: z.string() }),
  createdAt: z.string(),
  /** The authorized download below, with the application's base path. */
  contentUrl: z.string(),
});
const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
const PATH = '/documents/:type/records/:id/attachments';

/**
 * `/api/documents/:type/records/:id/attachments`: the files of one record of any registered document type or catalog
 * (record-page.md, block 7; build-plan.md, phase 11). Listing and downloading follow the record's view scope (404
 * outside it); adding and removing need the record's `update` and an editable state. The File plugin's own routes are
 * not mounted for these files: its content route is public to anyone holding a file's UUID.
 */
export const recordAttachmentRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const attachments = () =>
      app.container.resolve(recordAttachmentServiceToken);
    const identity = authz.middleware();
    // The documents routes resolve the same context on `/documents/*` when they run first; resolve it only once.
    const authorization: MiddlewareHandler = async (context, next) =>
      (context.var as { authz?: unknown }).authz
        ? next()
        : identity(context as Parameters<typeof identity>[0], next);
    router.use(PATH, auth.required(), authorization);
    router.use(`${PATH}/*`, auth.required(), authorization);

    router.get(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: "List a record's attachments",
        description: `Newest first, at most ${MAX_ATTACHMENTS}. 404 when the record does not exist or lies outside the caller's view scope. \`contentUrl\` is the authorized download, with the application's base path.`,
        operationId: 'listRecordAttachments',
        responses: {
          '200': dataResponse(z.object({ items: z.array(AttachmentSchema) })),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const items = await run(() =>
          attachments().list(callerOf(context), type, id),
        );
        return context.json({ data: { items } });
      },
    );

    /** The record the caller may change, decided before the body is read, then handed to the handler. */
    const writable = new WeakMap<
      Context,
      { target: WritableRecord; receipt: OperationReceipt }
    >();
    router.post(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: 'Attach a file to a record',
        description:
          "`multipart/form-data` with one `file`. Needs the record's `update` (403) and a draft or returned document, or a catalog record that is on (400 `NOT_EDITABLE`); checked before the body is read. The body is streamed to a temporary file, never held in memory. A declared `Content-Length` over the disk's limit (plus 64 KiB for the envelope) is 413 `BODY_TOO_LARGE` before anything is read; a file over the limit is 413 `FILE_TOO_LARGE` (domain `file`, `metadata.maxFileSizeMb`); executables, scripts, HTML and SVG are 400 `FILE_TYPE_NOT_ALLOWED`; a record holding the maximum is 400 `ATTACHMENTS_FULL`." +
          RECEIPT_NOTE,
        operationId: 'attachRecordFile',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: { file: { type: 'string', format: 'binary' } },
              },
            },
          },
        },
        responses: {
          '201': dataResponse(AttachmentSchema, 'The attached file.'),
          '400': apiErrorResponse(
            400,
            'Not multipart, no `file`, a refused file type, an uneditable record or a full one.',
          ),
          ...errors,
          '413': apiErrorResponse(413, 'The file or the body is too large.'),
          '415': apiErrorResponse(
            415,
            'The body is not `multipart/form-data`.',
          ),
        },
      }),
      apiValidator('param', RecordParams),
      async (context, next) => {
        const { type, id } = context.req.valid('param');
        const caller = callerOf(context);
        // The key is required before the body is read; the same upload retried (a lost answer, a second click) stores
        // one file (files.md, "Submission keys").
        const receipt = operationReceipt(context, app.appName, caller.userId);
        writable.set(context, {
          target: await run(() => attachments().writable(caller, type, id)),
          receipt,
        });
        await next();
      },
      async (context) => {
        const granted = writable.get(context);
        if (!granted)
          throw new Error('Upload reached its handler unauthorized.');
        const { target, receipt } = granted;
        const limit = attachments().uploadLimit;
        // Streamed to a temporary file as it arrives (build-decisions.md, "Tải lên và tải xuống tệp"); the disk-backed
        // File goes through the same checks and the File Repository's `uploadOne` as before.
        const upload = await receiveUpload(context, {
          maxFileBytes: limitBytes(limit),
          maxFields: 4,
          tooLarge: () => fileTooLarge(limit),
        });
        try {
          const file = upload.file;
          if (!file || upload.fileCount !== 1)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'INVALID_FILE',
              domain: 'file',
              message: 'Exactly one File is required.',
              fieldViolations: [
                { field: 'file', description: 'Exactly one file.' },
              ],
            });
          const attached = await run(() =>
            attachments().attach(
              callerOf(context),
              target,
              file,
              receipt,
              upload.sha256,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: attached }, 201);
        } finally {
          await upload.dispose();
        }
      },
    );

    router.delete(
      `${PATH}/:fileId`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Remove a file from a record',
        description:
          "Needs the record's `update` and an editable state, as attaching does. 404 for a file of another record.",
        operationId: 'detachRecordFile',
        responses: {
          '204': emptyResponse('Removed.'),
          '400': apiErrorResponse(400, 'The record is not editable now.'),
          ...errors,
        },
      }),
      apiValidator('param', FileParams),
      async (context) => {
        const { type, id, fileId } = context.req.valid('param');
        await run(async () => {
          const target = await attachments().writable(
            callerOf(context),
            type,
            id,
          );
          await attachments().detach(target, fileId);
        });
        return context.body(null, 204);
      },
    );

    router.get(
      `${PATH}/:fileId/content`,
      describeRoute({
        tags: ['Documents'],
        summary: "Download a record's file",
        description:
          'The bytes, as an attachment with `nosniff` and a sandbox Content-Security-Policy. Whoever views the record may download; 404 otherwise, and for a file of another record. `ETag` (the file id; stored files never change) and `Last-Modified` with `Cache-Control: private, no-cache`: a matching `If-None-Match` or `If-Modified-Since` is 304 after the same check. One `Range` is 206 (416 past the end; `If-Range` honoured). Same-origin previews send the session cookie.',
        operationId: 'downloadRecordFile',
        responses: {
          '200': {
            description: 'The file.',
            content: {
              'application/octet-stream': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
          '206': { description: 'The requested byte range.' },
          '304': { description: "The caller's copy is current." },
          '416': { description: 'The range starts past the end.' },
          ...errors,
        },
      }),
      apiValidator('param', FileParams),
      async (context) => {
        const { type, id, fileId } = context.req.valid('param');
        const { file, disk } = await run(() =>
          attachments().open(callerOf(context), type, id, fileId),
        );
        return sendStoredFile(
          context,
          {
            disk: file.disk,
            key: file.key,
            size: Number(file.size),
            // A stored attachment never changes: a new upload is a new row with a new id.
            version: file.id,
            lastModified: new Date(file.createdAt),
            filename: file.filename,
            // The allowlist's type for the extension, never the one the browser sent at upload (decisions #10).
            contentType: servedContentType(file.ext),
            headers: {
              'Content-Security-Policy': "sandbox; default-src 'none'",
            },
          },
          disk,
        );
      },
    );

    return router;
  });
