import { createHash } from 'node:crypto';

import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../documents/registry.js';
import {
  EXCEL_SETTINGS,
  ExcelError,
  excelServiceToken,
  MAX_ROWS_LIMIT,
  type ExcelActor,
  type ExcelErrorReason,
} from '../excel/service.js';
import {
  attachmentDisposition,
  receiveUpload,
  sendStoredFile,
} from '../shared/file-transfer.js';
import { Condition, translate } from './documents.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';

const STATUS: Record<
  ExcelErrorReason,
  'NOT_FOUND' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION' | 'PERMISSION_DENIED'
> = {
  TASK_NOT_FOUND: 'NOT_FOUND',
  ACTION_DENIED: 'PERMISSION_DENIED',
  KEY_SCOPE_NOT_SUPPORTED: 'PERMISSION_DENIED',
  FILE_UNREADABLE: 'INVALID_ARGUMENT',
  FILE_LAYOUT: 'INVALID_ARGUMENT',
  FILE_EMPTY: 'INVALID_ARGUMENT',
  TOO_MANY_ROWS: 'INVALID_ARGUMENT',
  FILE_TOO_LARGE: 'INVALID_ARGUMENT',
  INVALID_SETTING: 'INVALID_ARGUMENT',
  NOT_PREVIEWED: 'FAILED_PRECONDITION',
  NOTHING_TO_IMPORT: 'FAILED_PRECONDITION',
  NOT_UNDOABLE: 'FAILED_PRECONDITION',
  FILE_GONE: 'FAILED_PRECONDITION',
  PREVIEW_EXPIRED: 'FAILED_PRECONDITION',
  PDF_UNAVAILABLE: 'FAILED_PRECONDITION',
};

/** The service's refusals as API errors whose `reason` the client translates; the documents' ones through theirs. */
export async function excelTranslate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translate(work);
  } catch (caught) {
    if (caught instanceof ExcelError)
      throw new ApiError({
        status: STATUS[caught.reason],
        reason: caught.reason,
        domain: 'excel',
        message: caught.message,
        ...(caught.metadata ? { metadata: caught.metadata } : {}),
      });
    throw caught;
  }
}

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/** Who asks, as the service runs tasks for them: their identity, id, name and account. */
export function actorOf(context: Context): ExcelActor {
  const authz = authzOf(context);
  const auth = (
    context.var as {
      auth?: {
        user?: {
          id?: string;
          name?: string;
          username?: string | null;
          email?: string;
        };
      };
    }
  ).auth;
  const user = auth?.user;
  return {
    authz,
    userId: authz.identity.principal.id,
    ...(user?.name ? { userName: user.name } : {}),
    ...(user?.username || user?.email
      ? { account: (user.username || user.email)! }
      : {}),
  };
}

const settingsResource = { type: 'settings', id: EXCEL_SETTINGS.id };

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const TypeParams = z.object({ type: typeKey }).strict();
const TaskParams = z.object({ id: z.string().min(1).max(64) }).strict();
const locale = z.enum(['vi-VN', 'en-US', 'zh-CN']).optional();
const Titles = z
  .record(z.string().max(120), z.string().max(200))
  .refine((value) => Object.keys(value).length <= 1500, {
    message: 'At most 1 500 titles (fields, then the words of each choice).',
  });

const ExportInput = z
  .object({
    mode: z.enum(['rows', 'page', 'all']),
    /** `rows`: the ids picked, at most 1 000. */
    ids: z.array(z.string().min(1).max(64)).max(1000).optional(),
    filter: z.array(Condition).max(50).optional(),
    sort: z.array(z.string().min(1).max(120)).max(10).optional(),
    q: z.string().max(200).optional(),
    offset: z.number().int().min(0).max(1_000_000).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    columns: z
      .array(
        z
          .object({
            field: z.string().min(1).max(120),
            title: z.string().max(200).optional(),
          })
          .strict(),
      )
      .max(200)
      .optional(),
    forEdit: z.boolean().optional(),
    titles: Titles.optional(),
    typeTitle: z.string().max(120).optional(),
    locale,
  })
  .strict()
  .refine((value) => value.mode !== 'rows' || (value.ids?.length ?? 0) > 0, {
    message: '`rows` needs the ids picked.',
    path: ['ids'],
  });

const TemplateInput = z
  .object({
    titles: Titles.optional(),
    typeTitle: z.string().max(120).optional(),
    locale,
  })
  .strict();

const TaskQuery = z
  .object({
    kind: z.enum(['export', 'import']).optional(),
    type: z.string().max(64).optional(),
    /** Everyone's tasks: needs the settings item "Nhập và xuất Excel" › read. */
    scope: z.enum(['mine', 'all']).optional(),
    userId: z.string().max(64).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).optional(),
  })
  .strict();

const PreviewQuery = z
  .object({
    outcome: z.enum(['created', 'updated', 'unchanged', 'failed']).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).optional(),
  })
  .strict();

const RecordsQuery = z
  .object({
    undo: z.enum(['done', 'skipped']).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).optional(),
  })
  .strict();

const ConfirmInput = z.object({ submitAfter: z.boolean().optional() }).strict();
const SettingsInput = z
  .object({ maxImportRows: z.number().int().min(1).max(MAX_ROWS_LIMIT) })
  .strict();

const TaskSchema = z.object({
  id: z.string(),
  kind: z.enum(['export', 'import']),
  seq: z.number().nullable(),
  typeKey: z.string(),
  status: z.enum([
    'queued',
    'running',
    'completed',
    'failed',
    'previewed',
    'undoing',
    'undone',
  ]),
  userId: z.string(),
  userName: z.string().nullable(),
  fileName: z.string().nullable(),
  hasFile: z.boolean(),
  hasErrors: z.boolean(),
  total: z.number().nullable(),
  processed: z.number(),
  counts: z.record(z.string(), z.number()),
  options: z.record(z.string(), z.unknown()),
  message: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  undoneAt: z.string().nullable(),
  undoneById: z.string().nullable(),
});

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A workbook built for this request (the import template): its bytes with their length. */
function download(bytes: Uint8Array, fileName: string): Response {
  return new Response(bytes, {
    headers: {
      'content-type': XLSX,
      'content-length': String(bytes.byteLength),
      'content-disposition': attachmentDisposition(fileName),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

const fileResponse = {
  description: 'The workbook (.xlsx).',
  content: {
    [XLSX]: { schema: { type: 'string' as const, format: 'binary' } },
  },
};

/**
 * `/api/excel/*`: Excel export and import (build-plan.md, phase 12; `.agents/rules/import-export.md`). Each route
 * checks the type's own `export` or `import` action, and reads and writes through the document service as the person,
 * so a file holds what they see and an import writes what they could write by hand.
 */
export const excelRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const excel = () => app.container.resolve(excelServiceToken);
    const viewer = async (context: Context, scope?: 'mine' | 'all') => {
      const access = authzOf(context);
      const readsAll = await access.can({
        resource: settingsResource,
        action: 'read',
      });
      if (scope === 'all' && !readsAll)
        await access.require({ resource: settingsResource, action: 'read' });
      return {
        userId: access.identity.principal.id,
        readsAll: scope === 'mine' ? false : readsAll,
      };
    };

    router.use('/excel/*', auth.required(), authz.middleware());

    router.get(
      '/excel/types',
      describeRoute({
        tags: ['Excel'],
        summary: 'Types the caller may export or import',
        description:
          'Every registered document type and catalog on which the caller has `export` or `import`, with which of the two. For the "Nhập dữ liệu" picker of the Excel page.',
        operationId: 'listExcelTypes',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                key: z.string(),
                kind: z.enum(['document', 'catalog']),
                title: z.string(),
                subsystem: z.string(),
                export: z.boolean(),
                import: z.boolean(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const access = authzOf(context);
        const registry = app.container.resolve(documentRegistryToken);
        const granted = async (id: string, action: string) =>
          (
            await access
              .authorize({ resource: { type: 'composite', id }, action })
              .catch(() => ({ effect: 'deny' as const }))
          ).effect !== 'deny';
        const types = [];
        for (const type of registry.list()) {
          const canExport = await granted(type.compositeId, 'export');
          const canImport = await granted(type.compositeId, 'import');
          if (canExport || canImport)
            types.push({
              key: type.key,
              kind: type.kind,
              title: type.title,
              subsystem: type.subsystem,
              export: canExport,
              import: canImport,
            });
        }
        return context.json({ data: types });
      },
    );

    router.post(
      '/excel/types/:type/template',
      describeRoute({
        tags: ['Excel'],
        summary: 'Download the import template of a type',
        description:
          "The columns the caller may import: the key (a catalog's code, a document's reference number), the typed number when the type takes one, a document's unit, the business fields they may write (a hidden or view-only information group is absent), then the first line table, one row per line. A hidden first row holds the field keys the import reads; the second the titles (`*` when required); the third the guidance. `titles` are the column titles as the page shows them. Needs `import` on the type.",
        operationId: 'downloadExcelTemplate',
        responses: { '200': fileResponse, ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', TemplateInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const file = await excelTranslate(() =>
          excel().template(actorOf(context), type, input),
        );
        return download(file.buffer, file.fileName);
      },
    );

    router.post(
      '/excel/types/:type/exports',
      describeRoute({
        tags: ['Excel'],
        summary: 'Export a list to Excel',
        description:
          "Queues an export and answers 202 with its task; poll `GET /api/excel/tasks/:id`, then download `GET /api/excel/tasks/:id/file`. `mode`: `rows` (the `ids` picked), `page` (`offset` and `limit` as the list shows) or `all` (every match of `filter`, `sort` and `q`, read 1 000 at a time). The file has the records the caller may view, the `columns` asked for that they may read (a hidden group's column is dropped), in that order. `forEdit` (\"Xuất để sửa\") writes the import template's layout with the data, one row per line. An export of more than 1 000 rows sends an Inbox message when ready. A filter, sort or search the caller's list would refuse (a hidden group's field) is refused here, 400, before anything is queued. Needs `export` on the type, and `import` too for `forEdit`." +
          RECEIPT_NOTE,
        operationId: 'startExcelExport',
        responses: { '202': dataResponse(TaskSchema), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', ExportInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const actor = actorOf(context);
        // One click queues one export (import-export.md, "Submission keys").
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await excelTranslate(() =>
          excel().startExport(actor, type, input, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.post(
      '/excel/types/:type/imports',
      describeRoute({
        tags: ['Excel'],
        summary: 'Upload a file and preview its import',
        description:
          "multipart/form-data with `file` (.xlsx, at most the drive's upload limit), and optionally `titles` (JSON), `typeTitle` and `locale`. Reads the template's layout (or a row of the same titles), matches each record by its key and answers 201 with a task in `previewed` and its counts: `created`, `updated`, `unchanged`, `failed`. Nothing is written yet; `GET /api/excel/imports/:id/preview` lists the rows, `POST /api/excel/imports/:id/confirm` runs it. More rows than the limit (default 5 000, `GET /api/excel/settings`) is 400 `TOO_MANY_ROWS` with `metadata.max`. Needs `import` on the type." +
          RECEIPT_NOTE,
        operationId: 'previewExcelImport',
        responses: { '201': dataResponse(TaskSchema), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        // The key before the body is read: the same upload retried answers its first preview.
        const receipt = operationReceipt(
          context,
          app.appName,
          authzOf(context).identity.principal.id,
        );
        // `import` on the type before the body is read, as the attachments check `update` first; the service checks
        // it again when it runs.
        const definition = app.container
          .resolve(documentRegistryToken)
          .get(type);
        if (definition) {
          const decision = await authzOf(context)
            .authorize({
              resource: { type: 'composite', id: definition.compositeId },
              action: 'import',
            })
            .catch(() => ({ effect: 'deny' as const }));
          if (decision.effect === 'deny')
            throw new ApiError({
              status: STATUS.ACTION_DENIED,
              reason: 'ACTION_DENIED',
              domain: 'excel',
              message: `You may not import ${type}.`,
            });
        }
        const limit = app.container.has(driveManagerToken)
          ? app.container.resolve(driveManagerToken).getUploadLimit()
              .maxFileSizeMb
          : 20;
        const tooLarge = () =>
          new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'FILE_TOO_LARGE',
            domain: 'excel',
            httpStatus: 413,
            message: `The file is larger than ${limit} MB.`,
            metadata: { maxMb: String(limit) },
          });
        // Streamed to a temporary file, refused at once when the declared length is over the limit; only the
        // workbook's own bytes are then read for the reader (build-decisions.md, "Tải lên và tải xuống tệp").
        const upload = await receiveUpload(context, {
          maxFileBytes: limit * 1024 * 1024,
          maxFields: 8,
          maxFieldBytes: 256 * 1024,
          tooLarge,
          bodyTooLarge: tooLarge,
        });
        try {
          const body = upload.fields;
          const file = upload.file;
          if (!file)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'FILE_MISSING',
              domain: 'excel',
              message:
                'Send the workbook as the `file` field of a multipart form.',
              fieldViolations: [{ field: 'file', description: 'Required.' }],
            });
          let titles: Record<string, string> | undefined;
          if (typeof body.titles === 'string' && body.titles) {
            const parsed = Titles.safeParse(
              (() => {
                try {
                  return JSON.parse(body.titles) as unknown;
                } catch {
                  return undefined;
                }
              })(),
            );
            if (parsed.success) titles = parsed.data;
          }
          const wanted = locale.safeParse(body.locale);
          const bytes = new Uint8Array(await file.arrayBuffer());
          const task = await excelTranslate(() =>
            excel().preview(
              actorOf(context),
              type,
              {
                name: file.name || 'import.xlsx',
                bytes,
              },
              {
                ...(titles ? { titles } : {}),
                ...(wanted.success && wanted.data
                  ? { locale: wanted.data }
                  : {}),
                ...(typeof body.typeTitle === 'string'
                  ? { typeTitle: body.typeTitle.slice(0, 120) }
                  : {}),
              },
              receipt,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: task }, 201);
        } finally {
          await upload.dispose();
        }
      },
    );

    router.get(
      '/excel/tasks',
      describeRoute({
        tags: ['Excel'],
        summary: 'Export and import history',
        description:
          "The caller's own exports and imports, newest first; `scope=all` lists everyone's and needs the settings item `erp.excel` › read (`userId` then narrows to one person). Previews not confirmed are not listed. `meta.total` is the count.",
        operationId: 'listExcelTasks',
        responses: { '200': dataResponse(z.array(TaskSchema)), ...errors },
      }),
      apiValidator('query', TaskQuery),
      async (context) => {
        const query = context.req.valid('query');
        const who = await viewer(context, query.scope ?? 'mine');
        const page = await excelTranslate(() =>
          excel().list(
            {
              ...(query.kind ? { kind: query.kind } : {}),
              ...(query.type ? { typeKey: query.type } : {}),
              ...(query.userId ? { userId: query.userId } : {}),
              ...(query.limit ? { limit: query.limit } : {}),
              ...(query.offset ? { offset: query.offset } : {}),
            },
            who,
          ),
        );
        return context.json({ data: page.items, meta: { total: page.total } });
      },
    );

    router.get(
      '/excel/tasks/:id',
      describeRoute({
        tags: ['Excel'],
        summary: 'One export or import, with its progress',
        description:
          '`status`, `processed` of `total`, `counts` and whether its files can be downloaded. The person who ran it, or a reader of every task; 404 otherwise.',
        operationId: 'getExcelTask',
        responses: { '200': dataResponse(TaskSchema), ...errors },
      }),
      apiValidator('param', TaskParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const task = await excelTranslate(async () =>
          excel().get(id, await viewer(context)),
        );
        return context.json({ data: task });
      },
    );

    for (const which of ['file', 'errors'] as const)
      router.get(
        `/excel/tasks/:id/${which}`,
        describeRoute({
          tags: ['Excel'],
          summary:
            which === 'file'
              ? 'Download the export, or the uploaded import file'
              : 'Download the error file of an import',
          description:
            which === 'file'
              ? 'The written export, or the file an import was read from. Kept 7 days; afterwards 400 `FILE_GONE`.'
              : "The rows that were not imported, in the template's layout, with a last column saying why. Kept 7 days.",
          operationId:
            which === 'file'
              ? 'downloadExcelTaskFile'
              : 'downloadExcelTaskErrors',
          responses: {
            '200': fileResponse,
            '206': { description: 'The requested byte range.' },
            '304': { description: "The caller's copy is current." },
            ...errors,
          },
        }),
        apiValidator('param', TaskParams),
        async (context) => {
          const { id } = context.req.valid('param');
          const file = await excelTranslate(async () =>
            excel().file(id, which, await viewer(context)),
          );
          const drive = app.container.resolve(driveManagerToken);
          const disk = drive.use();
          // The default disk's name, for a proxy that sends the file itself: Drive caches one Disk per name.
          const diskName =
            Object.keys(drive.limits).find(
              (name) => drive.use(name) === disk,
            ) ?? 'local';
          const meta = await disk.getMetaData(file.key);
          const lastModified = meta.lastModified ?? new Date(0);
          return sendStoredFile(
            context,
            {
              disk: diskName,
              key: file.key,
              size: meta.contentLength,
              // A task's file is written once; the key, its length and its time name that version.
              version: createHash('sha256')
                .update(
                  `${file.key}\0${meta.contentLength}\0${lastModified.getTime()}`,
                )
                .digest('base64url')
                .slice(0, 32),
              lastModified,
              filename: file.fileName,
              contentType: file.fileName.endsWith('.csv')
                ? 'text/csv; charset=utf-8'
                : file.fileName.endsWith('.pdf')
                  ? 'application/pdf'
                  : XLSX,
            },
            disk,
          );
        },
      );

    router.get(
      '/excel/imports/:id/preview',
      describeRoute({
        tags: ['Excel'],
        summary: 'The rows of an import preview',
        description:
          "One item per record: its key, its Excel rows, the outcome (`created`, `updated`, `unchanged`, `failed`), for an update only the fields that change (`before` → `after`) and the lines added, changed or removed, and the problems of a failed one (row, column, code). `outcome` filters; `columns` gives the titles of the file's columns.",
        operationId: 'listExcelImportPreview',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(z.record(z.string(), z.unknown())),
              total: z.number(),
              columns: z.array(
                z.object({
                  key: z.string(),
                  title: z.string(),
                  line: z.string().optional(),
                }),
              ),
              names: z.record(z.string(), z.string()),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TaskParams),
      apiValidator('query', PreviewQuery),
      async (context) => {
        const { id } = context.req.valid('param');
        const query = context.req.valid('query');
        const page = await excelTranslate(async () =>
          excel().previewItems(id, await viewer(context), query),
        );
        return context.json({ data: page });
      },
    );

    router.post(
      '/excel/imports/:id/confirm',
      describeRoute({
        tags: ['Excel'],
        summary: 'Run a previewed import',
        description:
          'Numbers the import (as "lần nhập #12") and runs it in the background: each record through the same path as by hand, one transaction per record, so a refused line drops its whole document; a record changed since the preview is not written. `submitAfter` sends each new document for approval. Only the person who uploaded it, once (400 `NOT_PREVIEWED` after); 400 `NOTHING_TO_IMPORT` when nothing is added or changed. An Inbox message says when it ends.' +
          RECEIPT_NOTE,
        operationId: 'confirmExcelImport',
        responses: { '202': dataResponse(TaskSchema), ...errors },
      }),
      apiValidator('param', TaskParams),
      apiValidator('json', ConfirmInput),
      async (context) => {
        const { id } = context.req.valid('param');
        const input = context.req.valid('json');
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await excelTranslate(() =>
          excel().confirm(id, actor, input, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.post(
      '/excel/imports/:id/undo',
      describeRoute({
        tags: ['Excel'],
        summary: 'Undo an import',
        description:
          'In the background: deletes the documents it added while they are still drafts (a catalog record is turned off), and gives the records it updated their old values, unless someone edited a record since; `GET /api/excel/imports/:id/records?undo=skipped` lists what was left and why. The person who imported while they still have `import` on the type, or the settings item `erp.excel` › undo. Once, after the import finished (400 `NOT_UNDOABLE` otherwise).' +
          RECEIPT_NOTE,
        operationId: 'undoExcelImport',
        responses: { '202': dataResponse(TaskSchema), ...errors },
      }),
      apiValidator('param', TaskParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const access = authzOf(context);
        const admin = await access.can({
          resource: settingsResource,
          action: 'undo',
        });
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await excelTranslate(() =>
          excel().startUndo(id, actor, admin, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.get(
      '/excel/imports/:id/records',
      describeRoute({
        tags: ['Excel'],
        summary: 'The records an import added or changed',
        description:
          'Each with its number or code, `created` or `updated`, and after an undo `done` or `skipped` with the reason (`EDITED_SINCE`, `NOT_DRAFT`, `SUBMITTED`, `NOT_FOUND`, `HAS_DESCENDANTS`, `DELETE_DENIED`, `REJECTED`). `undo` filters.',
        operationId: 'listExcelImportRecords',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', TaskParams),
      apiValidator('query', RecordsQuery),
      async (context) => {
        const { id } = context.req.valid('param');
        const query = context.req.valid('query');
        const page = await excelTranslate(async () =>
          excel().importRecords(id, await viewer(context), query),
        );
        return context.json({ data: page.items, meta: { total: page.total } });
      },
    );

    router.get(
      '/excel/settings',
      describeRoute({
        tags: ['Excel'],
        summary: 'Read the Excel settings',
        description:
          '`maxImportRows`, the most rows one import takes (default 5 000), and `fileDays`, how long files are kept. Any signed-in person may read them: the import page says the limit.',
        operationId: 'getExcelSettings',
        responses: {
          '200': dataResponse(
            z.object({ maxImportRows: z.number(), fileDays: z.number() }),
          ),
          ...errors,
        },
      }),
      async (context) => context.json({ data: await excel().settings() }),
    );

    router.put(
      '/excel/settings',
      describeRoute({
        tags: ['Excel'],
        summary: 'Change the Excel settings',
        description: `\`maxImportRows\` from 1 to ${MAX_ROWS_LIMIT}. Needs the settings item \`erp.excel\` › update; written to the audit trail.`,
        operationId: 'updateExcelSettings',
        responses: {
          '200': dataResponse(
            z.object({ maxImportRows: z.number(), fileDays: z.number() }),
          ),
          ...errors,
        },
      }),
      apiValidator('json', SettingsInput),
      async (context) => {
        const access = authzOf(context);
        await access.require({ resource: settingsResource, action: 'update' });
        const input = context.req.valid('json');
        const settings = await excelTranslate(() =>
          excel().saveSettings(input, { userId: access.identity.principal.id }),
        );
        return context.json({ data: settings });
      },
    );

    return router;
  });
