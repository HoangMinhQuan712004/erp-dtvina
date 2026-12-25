import { createHash } from 'node:crypto';

import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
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

import { withDimensionFilters } from '../accounting/reports/dimension-filter.js';

import { PrintError, type PrintErrorReason } from '../print/errors.js';
import { PRINT_LANGUAGES } from '../print/language.js';
import { MAX_TEMPLATE_BYTES } from '../print/template-check.js';
import {
  printServiceToken,
  type PrintActor,
  type PrintOptions,
  type PrintResult,
} from '../print/service.js';
import {
  attachmentDisposition,
  receiveUpload,
  sendStoredFile,
} from '../shared/file-transfer.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { translate } from './documents.js';
import { actorOf } from './excel.js';

type Status =
  | 'NOT_FOUND'
  | 'INVALID_ARGUMENT'
  | 'FAILED_PRECONDITION'
  | 'PERMISSION_DENIED'
  | 'UNAVAILABLE'
  | 'ALREADY_EXISTS';

const STATUS: Record<PrintErrorReason, Status> = {
  PRINT_DENIED: 'PERMISSION_DENIED',
  MANAGE_DENIED: 'PERMISSION_DENIED',
  TEMPLATE_NOT_FOUND: 'NOT_FOUND',
  TEMPLATE_INACTIVE: 'FAILED_PRECONDITION',
  TEMPLATE_NAME_TAKEN: 'ALREADY_EXISTS',
  TEMPLATE_IN_USE_AS_DEFAULT: 'FAILED_PRECONDITION',
  TEMPLATE_BUILTIN: 'FAILED_PRECONDITION',
  TARGET_UNKNOWN: 'INVALID_ARGUMENT',
  TARGET_MISMATCH: 'INVALID_ARGUMENT',
  FORMAT_MISMATCH: 'INVALID_ARGUMENT',
  FILE_REQUIRED: 'INVALID_ARGUMENT',
  FILE_TOO_LARGE: 'INVALID_ARGUMENT',
  FILE_NOT_OFFICE: 'INVALID_ARGUMENT',
  FILE_CORRUPT: 'INVALID_ARGUMENT',
  FILE_UNSAFE: 'INVALID_ARGUMENT',
  FILE_FORMAT_UNSUPPORTED: 'INVALID_ARGUMENT',
  TAG_BROKEN: 'INVALID_ARGUMENT',
  TAG_UNKNOWN: 'INVALID_ARGUMENT',
  TEMPLATE_RENDER_FAILED: 'INVALID_ARGUMENT',
  RECORD_NOT_FOUND: 'NOT_FOUND',
  TOO_MANY_RECORDS: 'INVALID_ARGUMENT',
  TOO_MANY_LINES: 'INVALID_ARGUMENT',
  NOTHING_TO_PRINT: 'FAILED_PRECONDITION',
  CONVERTER_MISSING: 'UNAVAILABLE',
  CONVERTER_TIMEOUT: 'UNAVAILABLE',
  CONVERTER_FAILED: 'UNAVAILABLE',
  MERGE_MISSING: 'UNAVAILABLE',
  RUN_NOT_FOUND: 'NOT_FOUND',
  RUN_NOT_READY: 'FAILED_PRECONDITION',
  REPORT_TOO_LARGE: 'INVALID_ARGUMENT',
  PRICE_GROUP_REQUIRED: 'PERMISSION_DENIED',
};

/** A file or a run too large for one answer is 413, so the client can ask again as a background run. */
const HTTP: Partial<Record<PrintErrorReason, 413>> = {
  FILE_TOO_LARGE: 413,
  REPORT_TOO_LARGE: 413,
};

/** The service's refusals as API errors whose `reason` the client translates; the documents' ones through theirs. */
async function printTranslate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translate(work);
  } catch (caught) {
    if (caught instanceof PrintError)
      throw new ApiError({
        status: STATUS[caught.reason],
        reason: caught.reason,
        domain: 'print',
        message: caught.message,
        ...(HTTP[caught.reason] ? { httpStatus: HTTP[caught.reason]! } : {}),
        ...(caught.metadata
          ? {
              metadata: Object.fromEntries(
                Object.entries(caught.metadata).map(([key, value]) => [
                  key,
                  String(value),
                ]),
              ),
            }
          : {}),
      });
    throw caught;
  }
}

const tags = ['Print'];
const id = z.string().min(1).max(64);
const key = z.string().min(1).max(64);
const anyData = z.record(z.string(), z.unknown());
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '413': apiErrorResponse(413),
};
const Id = z.object({ id }).strict();
const Kind = z.enum(['document', 'report']);
const TargetQuery = z
  .object({
    kind: Kind.optional(),
    key: key.optional(),
    /** The list of a record's Print button: what this person can actually print, a manager included. */
    offered: z.literal('1').optional(),
    /** The one record the Print button is on: the choice is what that record can be printed on. */
    record: z.string().max(64).optional(),
  })
  .strict();
const Labels = z
  .record(
    z.string().max(120),
    z.record(z.string().max(120), z.string().max(300)),
  )
  .refine((value) => Object.keys(value).length <= 600, {
    message: 'Too many labels.',
  });
const Options = z
  .object({
    templateId: id.optional(),
    /** `pdf` for the screen, the printer and the PDF; `native` for the Word or Excel file. */
    output: z.enum(['pdf', 'native']).default('pdf'),
    letterhead: z.boolean().default(true),
    labels: Labels.default({}),
    /** The language of the print; absent means the document's, then the template's (Frappe's order). */
    language: z.enum(PRINT_LANGUAGES).optional(),
    preview: z.boolean().default(false),
  })
  .strict();
const DocumentBody = Options.extend({
  ids: z.array(id).min(1).max(100),
}).strict();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const idList = z.array(z.string().min(1).max(64)).max(200);
/** The filters a report print passes to the report engine: the same set the report screens send. */
const ReportFilters = withDimensionFilters(
  z
    .object({
      filterBasedOn: z.enum(['fiscalYear', 'dateRange']).optional(),
      fromFiscalYear: id.optional(),
      toFiscalYear: id.optional(),
      periodStartDate: day.optional(),
      periodEndDate: day.optional(),
      periodicity: z
        .enum(['yearly', 'halfYearly', 'quarterly', 'monthly'])
        .optional(),
      accumulatedValues: z.boolean().optional(),
      costCenters: idList.optional(),
      projects: idList.optional(),
      showZeroValues: z.boolean().optional(),
      selectedView: z.enum(['report', 'growth', 'margin']).optional(),
      showOpeningAndClosingBalance: z.boolean().optional(),
      asAt: day.optional(),
      compareWith: z
        .enum(['none', 'openingOfYear', 'priorYear', 'previousPeriod'])
        .optional(),
      showAccountDetails: z.enum(['summary', 'accountBreakdown']).optional(),
      financeBook: id.optional(),
      includeDefaultBookEntries: z.boolean().optional(),
    })
    // A key the report screens send that the engine does not read is dropped by the engine, not refused here.
    .catchall(z.unknown()),
);
const ReportBody = Options.extend({
  method: z.enum(['indirect', 'direct']).optional(),
  filters: ReportFilters.default({}),
  /** A big report goes to the background at once; otherwise a 413 asks the client to repeat it with this. */
  background: z.boolean().default(false),
}).strict();
const ReportParams = z
  .object({
    report: z.enum([
      'tt99.b01',
      'tt99.b02',
      'tt99.b03',
      'tt99.b01klt',
      'tt99.b02klt',
      'tt99.b03klt',
      'tt99.b01a',
      'tt99.b02a',
      'tt99.b03a',
      'tt99.b01b',
      'tt99.b02b',
      'tt99.b03b',
      'tt133.b01a',
      'tt133.b01b',
      'tt133.b01klt',
      'tt133.b01sn',
      'tt133.b02',
      'tt133.b02sn',
      'tt133.b03',
      'tt133.f01',
      'tt133.b09dnn',
      'tt133.b09dnnklt',
      'tt133.b09dnsn',
      'tt99.b09dn',
      'tt99.b09dnklt',
      'tt99.b09a',
      'tt99.s12dn',
      'tt133.s08dnn',
      'tt99.s10dn',
      'tt133.s06dnn',
      'tt99.s11dn',
      'tt133.s07dnn',
      'buyingListMonth',
      'tt99.s03a3dn',
      'tt133.s03a3dnn',
      'tt99.s32dn',
      'tt99.s33dn',
      'tt133.s13dnn',
      'tt133.s14dnn',
      'balanceSheet',
      'profitAndLoss',
      'cashFlow',
    ]),
  })
  .strict();
const TypeParams = z
  .object({ type: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u) })
  .strict();
const Patch = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(1000).nullable().optional(),
    active: z.boolean().optional(),
    isDefault: z.boolean().optional(),
    whenField: z.string().max(64).nullable().optional(),
    whenValue: z.string().max(64).nullable().optional(),
    /** The language a print of this template starts in when the document names none; `null` clears it. */
    defaultPrintLanguage: z.enum(PRINT_LANGUAGES).nullable().optional(),
  })
  .strict();
const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/**
 * `/api/print/*` (`.agents/rules/print.md`): the print templates and their revisions, and printing a
 * record, several records or a report from a template. Mounting authenticates nothing: the paths this route owns install
 * `auth.required()`; each action then needs `erp.print` `manage` (templates, settings, preview) or `print`, and a print of a
 * record also needs the caller's own view of that record.
 */
export const printRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const print = () => app.container.resolve(printServiceToken);
    const actor = (context: Context): PrintActor => actorOf(context);

    router.use('/print/*', auth.required(), authz.middleware());

    // A print is answered as the file itself (the screen shows it, the browser saves it) or as a run to follow.
    const answer = (context: Context, result: PrintResult): Response => {
      if (result.kind === 'run') return context.json({ data: result.run }, 202);
      const { file } = result;
      return new Response(new Uint8Array(file.bytes), {
        status: 200,
        headers: {
          'Content-Type': MIME[file.extension] ?? file.mimeType,
          'Content-Disposition': attachmentDisposition(file.fileName),
          'Content-Length': String(file.bytes.length),
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Access-Control-Expose-Headers': 'Content-Disposition',
        },
      });
    };

    const optionsOf = (body: z.infer<typeof Options>): PrintOptions => ({
      output: body.output,
      letterhead: body.letterhead,
      labels: body.labels,
      language: body.language,
    });

    /** The run id of a print: the same click, retried, follows the same run. */
    const runIdOf = (context: Context, userId: string): string | undefined => {
      const given = context.req.header('Idempotency-Key');
      if (!given) return undefined;
      return `run-${createHash('sha256').update(`${userId}:${given}`).digest('hex').slice(0, 32)}`;
    };

    router.get(
      '/print/access',
      describeRoute({
        tags,
        summary: 'What the caller may do with printing',
        description:
          'Whether the caller may manage the templates (`manage`) and print (`print`); the screens show their buttons from this.',
        operationId: 'getPrintAccess',
        responses: {
          '200': dataResponse(
            z.object({ manage: z.boolean(), print: z.boolean() }),
          ),
          ...errors,
        },
      }),
      async (context) => {
        const who = actor(context);
        const access = {
          manage: await print().can(who, 'manage'),
          print: await print().can(who, 'print'),
        };
        // Every page load asks this: a person who may print gets a ready converter before they press Print.
        if (access.print) print().prime();
        return context.json({ data: access });
      },
    );

    router.get(
      '/print/targets',
      describeRoute({
        tags,
        summary: 'The document types and reports that can have a template',
        description: 'Needs `erp.print` `manage`.',
        operationId: 'listPrintTargets',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        const who = actor(context);
        if (!(await print().can(who, 'manage')))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'MANAGE_DENIED',
            domain: 'print',
            message: 'Needs erp.print manage.',
          });
        return context.json({ data: await print().targets() });
      },
    );

    router.get(
      '/print/tags',
      describeRoute({
        tags,
        summary:
          'The data tags a template of a target may use, with an example each',
        description:
          'For a document type, its fields, line tables and the common tags; for a report, its indicators or rows. Needs `erp.print` `manage`.',
        operationId: 'listPrintTags',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', z.object({ kind: Kind, key }).strict()),
      async (context) => {
        const who = actor(context);
        if (!(await print().can(who, 'manage')))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'MANAGE_DENIED',
            domain: 'print',
            message: 'Needs erp.print manage.',
          });
        const query = context.req.valid('query');
        return context.json({
          data: await printTranslate(async () => {
            await print().assertOn(query.kind, query.key);
            return print().tags(query.kind, query.key);
          }),
          meta: {
            conditions:
              query.kind === 'document'
                ? print().conditionFields(query.key)
                : query.key === 'tt99.b03' ||
                    query.key === 'tt99.b03klt' ||
                    query.key === 'tt99.b03a' ||
                    query.key === 'tt133.b03'
                  ? [{ field: 'method', values: ['indirect', 'direct'] }]
                  : [],
          },
        });
      },
    );

    router.get(
      '/print/labelKeys/:type',
      describeRoute({
        tags,
        summary:
          'The translation keys of the words a print of a document type shows',
        description:
          'Choice options, statuses and the type name as `{ scope, value, key }`. The browser translates them and sends `labels` with the print. Needs `erp.print` `print` or `manage`.',
        operationId: 'listPrintLabelKeys',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        if (
          !(await print().can(actor(context), 'print')) &&
          !(await print().can(actor(context), 'manage'))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'PRINT_DENIED',
            domain: 'print',
            message: 'Needs erp.print print or manage.',
          });
        return context.json({
          data: await printTranslate(async () => print().labelKeys(type)),
        });
      },
    );

    router.get(
      '/print/documents/:type/language',
      describeRoute({
        tags,
        summary: 'The language a print of a record starts in',
        description:
          "Frappe's order up to the person's own language: the record's `language`, else the default print language of the template that would print it (`templateId` names one). `templateId` in the answer is the template that would print it. `language` is `null` when neither names one of `en-US`, `vi-VN`, `zh-CN`. Needs `erp.print` `print`, or `manage` with `preview`; the record is read as the caller.",
        operationId: 'getPrintStartLanguage',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', TypeParams),
      apiValidator(
        'query',
        z
          .object({
            id,
            templateId: id.optional(),
            preview: z.enum(['true', 'false']).optional(),
          })
          .strict(),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const query = context.req.valid('query');
        return context.json({
          data: await printTranslate(() =>
            print().startLanguage(
              actor(context),
              type,
              query.id,
              query.templateId,
              query.preview === 'true',
            ),
          ),
        });
      },
    );

    router.get(
      '/print/stats',
      describeRoute({
        tags,
        summary: 'How much every template and target was printed, 30 days',
        description:
          'Counts of real prints (a try on a record is not counted) taken from the audit trail rows the Nhật ký tab lists: `total`, `targets` (`document:<type>` or `report:<key>`), `templates` (by id), the people and templates that printed most. Needs `erp.print` `manage`.',
        operationId: 'getPrintStats',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({
          data: await printTranslate(() => print().stats(actor(context))),
        }),
    );

    router.get(
      '/print/templates/:id/stats',
      describeRoute({
        tags,
        summary: 'How much one template was printed, and the latest prints',
        operationId: 'getPrintTemplateStats',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({
          data: await printTranslate(() =>
            print().templateStats(
              actor(context),
              context.req.param('id') ?? '',
            ),
          ),
        }),
    );

    router.get(
      '/print/templates',
      describeRoute({
        tags,
        summary: 'List print templates',
        description:
          'A manager sees every template; someone who may only print sees the turned-on ones. `kind` and `key` narrow to one target.',
        operationId: 'listPrintTemplates',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', TargetQuery),
      async (context) => {
        const query = context.req.valid('query');
        const filter = {
          ...(query.kind ? { kind: query.kind } : {}),
          ...(query.key ? { key: query.key } : {}),
          ...(query.offered ? { offered: true } : {}),
          ...(query.record ? { record: query.record } : {}),
        };
        return context.json({
          data: await printTranslate(() =>
            print().list(actor(context), filter),
          ),
        });
      },
    );

    router.get(
      '/print/templates/:id',
      describeRoute({
        tags,
        summary: 'One print template',
        operationId: 'getPrintTemplate',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        return context.json({
          data: await printTranslate(() =>
            print().get(actor(context), templateId),
          ),
        });
      },
    );

    router.get(
      '/print/templates/:id/revisions',
      describeRoute({
        tags,
        summary: 'The revisions of a print template',
        description: 'Needs `erp.print` `manage`.',
        operationId: 'listPrintTemplateRevisions',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        return context.json({
          data: await printTranslate(() =>
            print().revisions(actor(context), templateId),
          ),
        });
      },
    );

    const fileLimit = (): ApiError =>
      new ApiError({
        status: 'INVALID_ARGUMENT',
        reason: 'FILE_TOO_LARGE',
        domain: 'print',
        httpStatus: 413,
        message: `A template is at most ${MAX_TEMPLATE_BYTES / 1024 / 1024} MB.`,
        metadata: { maxMb: String(MAX_TEMPLATE_BYTES / 1024 / 1024) },
      });

    const upload = async <T>(
      context: Context,
      work: (input: {
        fileName: string;
        bytes: Uint8Array;
        fields: Readonly<Record<string, string>>;
      }) => Promise<T>,
    ): Promise<T> => {
      const received = await receiveUpload(context, {
        maxFileBytes: MAX_TEMPLATE_BYTES,
        maxFields: 12,
        maxFieldBytes: 4096,
        tooLarge: fileLimit,
        bodyTooLarge: fileLimit,
      });
      try {
        const file = received.file;
        if (!file)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'FILE_REQUIRED',
            domain: 'print',
            message:
              'Send the template as the `file` field of a multipart form.',
            fieldViolations: [{ field: 'file', description: 'Required.' }],
          });
        return await work({
          fileName: file.name || 'template',
          bytes: new Uint8Array(await file.arrayBuffer()),
          fields: received.fields,
        });
      } finally {
        await received.dispose();
      }
    };

    router.post(
      '/print/templates',
      describeRoute({
        tags,
        summary: 'Upload a new print template',
        description:
          'multipart/form-data with `file` (.docx or .xlsx, at most 5 MB), `targetKind` (`document` or `report`), `targetKey`, `name`, and optionally `description`, `whenField`, `whenValue` and `note`. The file is checked (real format, size, structure, macros, tags) and tried on sample data before it is stored; a broken or unknown tag is refused by name. The first template of a group becomes its default. Needs `erp.print` `manage`.' +
          RECEIPT_NOTE,
        operationId: 'createPrintTemplate',
        responses: { '201': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        const who = actor(context);
        const receipt = operationReceipt(context, app.appName, who.userId);
        const created = await upload(context, ({ fileName, bytes, fields }) => {
          const kind = Kind.safeParse(fields.targetKind);
          if (!kind.success || !fields.targetKey || !fields.name)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'FILE_REQUIRED',
              domain: 'print',
              message: 'Send targetKind, targetKey and name.',
            });
          return printTranslate(() =>
            print().create(
              who,
              {
                targetKind: kind.data,
                targetKey: fields.targetKey,
                name: fields.name,
                description: fields.description,
                whenField: fields.whenField || null,
                whenValue: fields.whenValue || null,
                note: fields.note,
                fileName,
                bytes,
              },
              receipt,
            ),
          );
        });
        markReplayed(context, receipt);
        return context.json({ data: created }, 201);
      },
    );

    router.post(
      '/print/templates/:id/revisions',
      describeRoute({
        tags,
        summary: 'Upload a new revision of a print template',
        description:
          'multipart/form-data with `file` (the same format as the template) and optionally `note`. The previous revision stays current until the new file is checked and stored. Needs `erp.print` `manage`.' +
          RECEIPT_NOTE,
        operationId: 'addPrintTemplateRevision',
        responses: { '201': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const who = actor(context);
        const receipt = operationReceipt(context, app.appName, who.userId);
        const updated = await upload(context, ({ fileName, bytes, fields }) =>
          printTranslate(() =>
            print().addRevision(
              who,
              templateId,
              { fileName, bytes, note: fields.note },
              receipt,
            ),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: updated }, 201);
      },
    );

    router.post(
      '/print/templates/:id/useRevision',
      describeRoute({
        tags,
        summary: 'Make an older revision the current one',
        description: 'Needs `erp.print` `manage`.' + RECEIPT_NOTE,
        operationId: 'usePrintTemplateRevision',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', z.object({ revisionId: id }).strict()),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const body = context.req.valid('json');
        const who = actor(context);
        const receipt = operationReceipt(context, app.appName, who.userId);
        const data = await printTranslate(() =>
          print().useRevision(who, templateId, body.revisionId, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.patch(
      '/print/templates/:id',
      describeRoute({
        tags,
        summary:
          'Rename, describe, turn on or off, or set the default of a template',
        description:
          'The default template of a group is changed by making another one the default, never by clearing it; the default cannot be turned off or deleted while others remain (409-style `TEMPLATE_IN_USE_AS_DEFAULT`). Needs `erp.print` `manage`.' +
          RECEIPT_NOTE,
        operationId: 'updatePrintTemplate',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', Patch),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const body = context.req.valid('json');
        const who = actor(context);
        const receipt = operationReceipt(context, app.appName, who.userId);
        const data = await printTranslate(() =>
          print().update(who, templateId, body, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.delete(
      '/print/templates/:id',
      describeRoute({
        tags,
        summary: 'Delete a print template and its revisions',
        description:
          'A template the application ships (`builtin`) cannot be deleted, only turned off. Needs `erp.print` `manage`.' +
          RECEIPT_NOTE,
        operationId: 'deletePrintTemplate',
        responses: {
          '200': dataResponse(z.object({ ok: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const who = actor(context);
        const receipt = operationReceipt(context, app.appName, who.userId);
        await printTranslate(() => print().remove(who, templateId, receipt));
        markReplayed(context, receipt);
        return context.json({ data: { ok: true } });
      },
    );

    const sendDrive = async (
      context: Context,
      file: { key: string; fileName: string; version: string },
      contentType: string,
    ): Promise<Response> => {
      const drive = app.container.resolve(driveManagerToken);
      const disk = drive.use();
      const diskName =
        Object.keys(drive.limits).find((name) => drive.use(name) === disk) ??
        'local';
      const meta = await disk.getMetaData(file.key);
      return sendStoredFile(
        context,
        {
          disk: diskName,
          key: file.key,
          size: meta.contentLength,
          version: createHash('sha256')
            .update(`${file.version}\0${meta.contentLength}`)
            .digest('base64url')
            .slice(0, 32),
          lastModified: meta.lastModified ?? new Date(0),
          filename: file.fileName,
          contentType,
        },
        disk,
      );
    };

    router.get(
      '/print/templates/:id/file',
      describeRoute({
        tags,
        summary: 'Download the template file ("Tải mẫu gốc")',
        description:
          'The current revision, or the one named by `revisionId`. Needs `erp.print` `manage`.',
        operationId: 'downloadPrintTemplate',
        responses: {
          '200': { description: 'The .docx or .xlsx file.' },
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('query', z.object({ revisionId: id.optional() }).strict()),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const query = context.req.valid('query');
        const file = await printTranslate(() =>
          print().download(actor(context), templateId, query.revisionId),
        );
        return sendDrive(context, file, MIME[file.format]);
      },
    );

    router.get(
      '/print/templates/:id/thumbnail',
      describeRoute({
        tags,
        summary: 'First page of the template as a picture',
        description:
          'A PNG of the first page, the file filled with sample data, made once per revision and kept. Needs `erp.print` `manage`.',
        operationId: 'getPrintTemplateThumbnail',
        responses: {
          '200': { description: 'The picture (image/png).' },
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: templateId } = context.req.valid('param');
        const png = await printTranslate(() =>
          print().thumbnail(actor(context), templateId),
        );
        return new Response(png as Uint8Array<ArrayBuffer>, {
          headers: {
            'content-type': 'image/png',
            // A revision never changes its picture; the address carries the revision (`?v=`), so it can be kept.
            'cache-control': 'private, max-age=86400',
          },
        });
      },
    );

    router.post(
      '/print/documents/:type',
      describeRoute({
        tags,
        summary: 'Print records of a document type from a template',
        description:
          "One record is answered at once as the file itself: a PDF (`output` pdf, the default) or the Word or Excel file (`native`). Several records (at most 100) are queued as one PDF run and answered 202 with the run; follow it at `GET /api/print/runs/:id`. `labels` carries the texts the browser translated (choice options, the status). The data is read as the caller, so a record outside their scope is not found and a hidden information group prints blank. Needs `erp.print` `print` (`manage` for `preview`) and the caller's own view of each record. An `Idempotency-Key`, when sent, makes a retried multi-record print follow the same run.",
        operationId: 'printDocuments',
        responses: {
          '200': { description: 'The file.' },
          '202': dataResponse(anyData),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', DocumentBody),
      async (context) => {
        const { type } = context.req.valid('param');
        const body = context.req.valid('json');
        const who = actor(context);
        const runId = runIdOf(context, who.userId);
        const result = await printTranslate(() =>
          print().printDocuments(who, {
            typeKey: type,
            ids: body.ids,
            ...(body.templateId ? { templateId: body.templateId } : {}),
            options: optionsOf(body),
            preview: body.preview,
            ...(runId ? { runId } : {}),
          }),
        );
        return answer(context, result);
      },
    );

    router.post(
      '/print/reports/:report',
      describeRoute({
        tags,
        summary: 'Print a financial report from a template',
        description:
          'The same figures the report screen shows for the same `filters` (and `method` for B03). Answered as the file itself, or, with `background: true`, as a queued PDF run (202); a report too big for one answer is 413 `REPORT_TOO_LARGE`, and the client repeats it with `background`. Needs `erp.print` `print` (`manage` for `preview`) and `accounting.reports` `view` (the stock books, thẻ kho, sổ chi tiết and bảng tổng hợp, `stock.ledger` `read` instead).',
        operationId: 'printReport',
        responses: {
          '200': { description: 'The file.' },
          '202': dataResponse(anyData),
          ...errors,
        },
      }),
      apiValidator('param', ReportParams),
      apiValidator('json', ReportBody),
      async (context) => {
        const { report } = context.req.valid('param');
        const body = context.req.valid('json');
        const who = actor(context);
        const runId = runIdOf(context, who.userId);
        const filters = Object.fromEntries(
          Object.entries(body.filters).filter(
            ([, value]) => value !== undefined,
          ),
        );
        const result = await printTranslate(() =>
          print().printReport(who, {
            report,
            ...(body.method ? { method: body.method } : {}),
            filters,
            ...(body.templateId ? { templateId: body.templateId } : {}),
            options: optionsOf(body),
            preview: body.preview,
            background: body.background,
            ...(runId ? { runId } : {}),
          }),
        );
        return answer(context, result);
      },
    );

    router.get(
      '/print/runs/:id',
      describeRoute({
        tags,
        summary: 'A print run of the caller',
        description: 'Only the person who started the run sees it.',
        operationId: 'getPrintRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        return context.json({
          data: await printTranslate(() => print().run(actor(context), runId)),
        });
      },
    );

    router.get(
      '/print/runs/:id/file',
      describeRoute({
        tags,
        summary: 'The PDF of a finished print run',
        description:
          'Only the person who started the run; 409-style `RUN_NOT_READY` until it is done. Kept 7 days.',
        operationId: 'downloadPrintRun',
        responses: { '200': { description: 'The PDF.' }, ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        const file = await printTranslate(() =>
          print().runFile(actor(context), runId),
        );
        return sendDrive(context, file, MIME.pdf);
      },
    );

    return router;
  });
