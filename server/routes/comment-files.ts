import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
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
  servedContentType,
  type AttachmentErrorReason,
} from '../documents/attachments.js';
import {
  CommentFileError,
  commentFileServiceToken,
  MAX_FILE_PAGE,
  MAX_THUMB_BYTES,
  MAX_VIDEO_BYTES,
  type CommentFileErrorReason,
} from '../record-page/comment-files.js';
import { receiveUpload, sendStoredFile } from '../shared/file-transfer.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

type Status = 'NOT_FOUND' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

const STATUS: Record<AttachmentErrorReason | CommentFileErrorReason, Status> = {
  ATTACHMENT_NOT_FOUND: 'NOT_FOUND',
  FILE_TYPE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  NOT_EDITABLE: 'FAILED_PRECONDITION',
  FILE_NOT_FOUND: 'NOT_FOUND',
  TOO_MANY_PENDING: 'FAILED_PRECONDITION',
  FILE_TOO_LARGE: 'INVALID_ARGUMENT',
  INVALID_THUMBNAIL: 'INVALID_ARGUMENT',
};

const tooLarge = (maxBytes: number) => {
  const mb = Math.round((maxBytes / 1024 / 1024) * 10) / 10;
  return new ApiError({
    status: 'INVALID_ARGUMENT',
    reason: 'FILE_TOO_LARGE',
    domain: 'file',
    httpStatus: 413,
    message: `The file is larger than ${mb} MB.`,
    metadata: { maxFileSizeMb: String(mb) },
  });
};

/** The documents service's refusals and the files' own as API errors with a `reason` the client translates. */
async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translate(work);
  } catch (caught) {
    if (
      caught instanceof CommentFileError &&
      caught.reason === 'FILE_TOO_LARGE'
    )
      throw tooLarge((caught.maxFileSizeMb ?? 0) * 1024 * 1024);
    if (
      caught instanceof AttachmentError ||
      caught instanceof CommentFileError
    )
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
const ListQuery = z.object({
  kind: z.enum(['media', 'file']),
  /** `nextCursor` of the page before. */
  cursor: z.string().max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_FILE_PAGE).optional(),
});

export const CommentFileSchema = z
  .object({
    id: z.string(),
    filename: z.string(),
    ext: z.string(),
    mimeType: z.string(),
    size: z.number().int(),
    kind: z.enum(['image', 'video', 'file']),
    width: z.number().int().nullable(),
    height: z.number().int().nullable(),
    duration: z.number().int().nullable(),
    /** The authorized download, with the application's base path. */
    url: z.string(),
    thumbUrl: z.string().nullable(),
  })
  .meta({ ref: 'RecordCommentFile' });
const ListedSchema = CommentFileSchema.extend({
  commentId: z.string(),
  author: z.object({ id: z.string(), name: z.string() }),
  createdAt: z.string(),
});

const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
const fileBody = (extra: Record<string, { type: string }> = {}) => ({
  required: true,
  content: {
    'multipart/form-data': {
      schema: {
        type: 'object' as const,
        required: ['file'],
        properties: {
          file: { type: 'string' as const, format: 'binary' },
          ...extra,
        },
      },
    },
  },
});
const PATH = '/documents/:type/records/:id/commentFiles';

/**
 * `/api/documents/:type/records/:id/commentFiles`: the pictures, videos and files of a record's comments, for every
 * registered document type and catalog. Whoever views the record uploads and reads them; outside the view scope every
 * one of these is 404. The File plugin's own routes are not mounted for these files: its content route is public to
 * anyone holding a file's UUID.
 */
export const commentFileRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const files = () => app.container.resolve(commentFileServiceToken);
    const identity = authz.middleware();
    // The documents routes resolve the same context on `/documents/*` when they run first; resolve it only once.
    const authorization: MiddlewareHandler = async (context, next) =>
      (context.var as { authz?: unknown }).authz
        ? next()
        : identity(context as Parameters<typeof identity>[0], next);
    router.use(PATH, auth.required(), authorization);
    router.use(`${PATH}/*`, auth.required(), authorization);

    /** May the caller see the record? Decided before a byte of an upload is read. */
    const viewable: MiddlewareHandler = async (context, next) => {
      const { type, id } = context.req.param() as { type: string; id: string };
      await run(() => files().assertViewable(callerOf(context), type, id));
      await next();
    };

    router.get(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: "List the files of a record's comments",
        description:
          '`kind=media` is pictures and videos, `kind=file` every other file, newest first.',
        operationId: 'listRecordCommentFiles',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(ListedSchema),
              nextCursor: z.string().nullable(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('query', ListQuery),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { kind, cursor, limit } = context.req.valid('query');
        const data = await run(() =>
          files().list(callerOf(context), type, id, kind, {
            ...(cursor ? { cursor } : {}),
            ...(limit ? { limit } : {}),
          }),
        );
        return context.json({ data });
      },
    );

    /** One `file` part and its text fields, streamed to a temporary file which is removed when `work` ends. */
    async function withFile<T>(
      context: Context,
      maxFileBytes: number,
      work: (
        file: File,
        upload: Awaited<ReturnType<typeof receiveUpload>>,
      ) => Promise<T>,
    ): Promise<T> {
      const upload = await receiveUpload(context, {
        maxFileBytes,
        maxFields: 4,
        tooLarge: () => tooLarge(maxFileBytes),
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
        return await work(file, upload);
      } finally {
        await upload.dispose();
      }
    }

    router.post(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: 'Upload one file for a comment',
        description:
          '`multipart/form-data` with one `file` and, for a picture or a video, `width`, `height` and `duration` (seconds). The file waits until a comment takes it (`fileIds`); one never sent is removed after 24 hours. A video (mp4, mov, webm, checked by its first bytes) is at most 100 MB; any other file of the allowed types is at most the disk limit (413 `FILE_TOO_LARGE`, `metadata.maxFileSizeMb`; 400 `FILE_TYPE_NOT_ALLOWED`). 404 outside the view scope, checked before the body is read.' +
          RECEIPT_NOTE,
        operationId: 'uploadRecordCommentFile',
        requestBody: fileBody({
          width: { type: 'integer' },
          height: { type: 'integer' },
          duration: { type: 'integer' },
        }),
        responses: {
          '201': dataResponse(CommentFileSchema, 'The waiting file.'),
          '400': apiErrorResponse(400, 'Not a file that may be sent.'),
          ...errors,
          '413': apiErrorResponse(413, 'The file or the body is too large.'),
          '415': apiErrorResponse(
            415,
            'The body is not `multipart/form-data`.',
          ),
        },
      }),
      apiValidator('param', RecordParams),
      viewable,
      async (context) => {
        const { type, id } = context.req.valid('param');
        const caller = callerOf(context);
        // The key is required before the body is read; the same upload retried stores one file.
        const receipt = operationReceipt(context, app.appName, caller.userId);
        return withFile(context, MAX_VIDEO_BYTES, async (file, upload) => {
          const stored = await run(() =>
            files().upload(
              caller,
              type,
              id,
              file,
              upload.fields,
              receipt,
              upload.sha256,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: stored }, 201);
        });
      },
    );

    router.post(
      `${PATH}/:fileId/thumbnail`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Put the small picture of a waiting image or video',
        description:
          'A JPEG or WebP of at most 512 KB, made by the browser. Only on the caller’s own file that no comment has taken yet (404 otherwise).',
        operationId: 'uploadRecordCommentThumbnail',
        requestBody: fileBody(),
        responses: {
          '200': dataResponse(CommentFileSchema),
          '400': apiErrorResponse(400, 'Not a small JPEG or WebP.'),
          ...errors,
          '413': apiErrorResponse(413, 'Too large.'),
          '415': apiErrorResponse(
            415,
            'The body is not `multipart/form-data`.',
          ),
        },
      }),
      apiValidator('param', FileParams),
      viewable,
      async (context) => {
        const { type, id, fileId } = context.req.valid('param');
        return withFile(context, MAX_THUMB_BYTES, async (file) => {
          const data = await run(() =>
            files().setThumbnail(callerOf(context), type, id, fileId, file),
          );
          return context.json({ data });
        });
      },
    );

    router.delete(
      `${PATH}/:fileId`,
      describeRoute({
        tags: ['Documents'],
        summary: 'Take back a file not sent yet',
        operationId: 'discardRecordCommentFile',
        responses: { '204': emptyResponse('Removed.'), ...errors },
      }),
      apiValidator('param', FileParams),
      async (context) => {
        const { type, id, fileId } = context.req.valid('param');
        await run(() => files().discard(callerOf(context), type, id, fileId));
        return context.body(null, 204);
      },
    );

    for (const thumbnail of [false, true])
      router.get(
        `${PATH}/:fileId/${thumbnail ? 'thumbnail' : 'content'}`,
        describeRoute({
          tags: ['Documents'],
          summary: thumbnail
            ? "The small picture of a comment's image or video"
            : "Download a comment's file",
          description:
            'For whoever views the record; 404 otherwise. `ETag` (stored files never change), `Range` (a video plays and seeks in the page) and a sandbox Content-Security-Policy.',
          operationId: thumbnail
            ? 'downloadRecordCommentThumbnail'
            : 'downloadRecordCommentFile',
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
          const { file, disk, key } = await run(() =>
            files().open(callerOf(context), type, id, fileId, thumbnail),
          );
          const webp = key.endsWith('.webp');
          return sendStoredFile(
            context,
            {
              disk: file.disk,
              key,
              size: thumbnail
                ? (await disk.getMetaData(key)).contentLength
                : Number(file.size),
              version: thumbnail ? `${file.id}-t` : file.id,
              lastModified: new Date(file.createdAt),
              filename: thumbnail
                ? `thumb.${webp ? 'webp' : 'jpg'}`
                : file.filename,
              // The allowlist's type for the extension, never the one the browser sent at upload.
              contentType: thumbnail
                ? webp
                  ? 'image/webp'
                  : 'image/jpeg'
                : servedContentType(file.ext),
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
