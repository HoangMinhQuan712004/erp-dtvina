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
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import {
  AttachmentError,
  recordAttachmentServiceToken,
  servedContentType,
} from '../documents/attachments.js';
import { receiveUpload, sendStoredFile } from '../shared/file-transfer.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const id = z.string().min(1).max(64);
const ItemParams = z.object({ id }).strict();
const FileParams = z.object({ id, fileId: z.uuid() }).strict();
const PATH = '/documents/item/records/:id/image';
const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translate(work);
  } catch (caught) {
    if (caught instanceof AttachmentError)
      throw new ApiError({
        status:
          caught.reason === 'ATTACHMENT_NOT_FOUND'
            ? 'NOT_FOUND'
            : caught.reason === 'FILE_TYPE_NOT_ALLOWED'
              ? 'INVALID_ARGUMENT'
              : 'FAILED_PRECONDITION',
        reason: caught.reason,
        domain: 'documents',
        message: caught.message,
      });
    throw caught;
  }
}

/**
 * `/api/documents/item/records/:id/image`: the one picture of an item. Changing it needs the item's `update` (the same
 * rule as its files); seeing it needs the item's view scope.
 */
export const itemImageRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const attachments = () =>
      app.container.resolve(recordAttachmentServiceToken);
    const identity = authz.middleware();
    const authorization: MiddlewareHandler = async (context, next) =>
      (context.var as { authz?: unknown }).authz
        ? next()
        : identity(context as Parameters<typeof identity>[0], next);
    router.use(PATH, auth.required(), authorization);
    router.use(`${PATH}/*`, auth.required(), authorization);

    router.post(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: "Set an item's picture",
        description:
          '`multipart/form-data` with one `file`, PNG, JPG or WebP (400 `FILE_TYPE_NOT_ALLOWED`). Needs the item\'s `update` (403) and an item that is on (400 `NOT_EDITABLE`), checked before the body is read. The picture it replaces is deleted.' +
          RECEIPT_NOTE,
        operationId: 'setItemImage',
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
          '201': dataResponse(
            z.object({ imageFileId: z.string() }),
            'The item now has this picture.',
          ),
          '400': apiErrorResponse(400, 'Not a picture, or an uneditable item.'),
          ...errors,
          '413': apiErrorResponse(413, 'The file is too large.'),
          '415': apiErrorResponse(415, 'The body is not multipart.'),
        },
      }),
      apiValidator('param', ItemParams),
      async (context) => {
        const { id: itemId } = context.req.valid('param');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        // Permission first, before a byte of the body is read.
        const target = await run(() =>
          attachments().writable(caller, 'item', itemId),
        );
        const limit = attachments().uploadLimit;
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
          const data = await run(() =>
            attachments().setItemImage(
              caller,
              target,
              file,
              receipt,
              upload.sha256,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data }, 201);
        } finally {
          await upload.dispose();
        }
      },
    );

    router.delete(
      PATH,
      describeRoute({
        tags: ['Documents'],
        summary: "Remove an item's picture",
        description: "Needs the item's `update`, as setting one does.",
        operationId: 'removeItemImage',
        responses: {
          '204': emptyResponse('Removed.'),
          '400': apiErrorResponse(400, 'The item is not editable now.'),
          ...errors,
        },
      }),
      apiValidator('param', ItemParams),
      async (context) => {
        const { id: itemId } = context.req.valid('param');
        await run(async () => {
          const target = await attachments().writable(
            callerOf(context),
            'item',
            itemId,
          );
          await attachments().removeItemImage(target);
        });
        return context.body(null, 204);
      },
    );

    router.get(
      `${PATH}/:fileId`,
      describeRoute({
        tags: ['Documents'],
        summary: "Read an item's picture",
        description:
          'Whoever views the item. 404 for an id that is not its current picture. The address names the file, so it may be cached.',
        operationId: 'readItemImage',
        responses: {
          '200': {
            description: 'The picture.',
            content: {
              'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            },
          },
          '304': { description: "The caller's copy is current." },
          ...errors,
        },
      }),
      apiValidator('param', FileParams),
      async (context) => {
        const { id: itemId, fileId } = context.req.valid('param');
        const { file, disk } = await run(() =>
          attachments().openItemImage(callerOf(context), itemId, fileId),
        );
        return sendStoredFile(
          context,
          {
            disk: file.disk,
            key: file.key,
            size: Number(file.size),
            version: file.id,
            lastModified: new Date(file.createdAt),
            filename: file.filename,
            contentType: servedContentType(file.ext),
            headers: {
              // A list of items asks for each picture once a week, not on every visit.
              'Cache-Control': 'private, max-age=604800',
              'Content-Security-Policy': "sandbox; default-src 'none'",
            },
          },
          disk,
        );
      },
    );

    return router;
  });
