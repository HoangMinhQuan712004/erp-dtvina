import { databaseManagerToken } from '@nocobase/db';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  emptyResponse,
  resolver,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { PURCHASING_ERRORS } from '../purchasing/errors.js';
import { SALES_ERRORS } from '../sales/errors.js';
import { SALES_INVOICE_ERRORS } from '../sales/invoice-errors.js';
import { SALES_RECEIPT_ERRORS } from '../sales/receipt-errors.js';
import { ChainError } from '../documents/chain.js';
import {
  draftPapers,
  heldByDrafts,
  lessHeld,
  returnedOff,
} from '../documents/draft-papers.js';
import { collectStepNotices } from '../documents/step-notices.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { recordCommentServiceToken } from '../record-page/comments.js';
import { DOCUMENT_FIELD_TYPES } from '../documents/registry.js';
import { MAX_LINKED_DOCUMENTS } from '../documents/owner-transfer.js';
import { todoServiceToken } from '../todo/service.js';
import { submissionQueueServiceToken } from '../documents/submission-queue.js';
import { DOCUMENT_TONES } from '../documents/tone.js';
import { fieldLocation } from '../documents/values.js';
import { accountingStatus } from '../accounting/errors.js';
import { NumberingError, numberingStatus } from '../numbering/service.js';
import {
  DocumentError,
  documentServiceToken,
  MAX_BULK_OWNER,
  type DocumentCaller,
  type DocumentErrorReason,
} from '../documents/service.js';
import { SentMarkInput } from '../documents/content-mark.js';

const STATUS: Record<
  Exclude<DocumentErrorReason, `ACCOUNTING_${string}`>,
  | 'NOT_FOUND'
  | 'INVALID_ARGUMENT'
  | 'FAILED_PRECONDITION'
  | 'PERMISSION_DENIED'
  | 'ABORTED'
  | 'ALREADY_EXISTS'
> = {
  DOC_TYPE_NOT_FOUND: 'NOT_FOUND',
  DOC_NOT_FOUND: 'NOT_FOUND',
  SOURCE_NOT_FOUND: 'NOT_FOUND',
  ACTION_DENIED: 'PERMISSION_DENIED',
  GROUP_NOT_EDITABLE: 'PERMISSION_DENIED',
  FIELD_NOT_ALLOWED: 'INVALID_ARGUMENT',
  FOREIGN_CURRENCY_OFF: 'INVALID_ARGUMENT',
  PURCHASING_SETUP_INCOMPLETE: 'FAILED_PRECONDITION',
  SALES_SETUP_INCOMPLETE: 'FAILED_PRECONDITION',
  SALES_CREDIT_LIMIT_EXCEEDED: 'ABORTED',
  SALES_CREDIT_LIMIT_BLOCKED: 'ABORTED',
  DOCUMENT_PRICE_MISSING: 'FAILED_PRECONDITION',
  DOCUMENT_PRICE_ZERO: 'FAILED_PRECONDITION',
  PURCHASING_PAYMENT_KIND: 'INVALID_ARGUMENT',
  PURCHASING_ITEM_TAX_ONE_RATE: 'INVALID_ARGUMENT',
  FIELD_NOT_FILTERABLE: 'INVALID_ARGUMENT',
  INVALID_VALUE: 'INVALID_ARGUMENT',
  SOURCE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  UNIT_NOT_ALLOWED: 'INVALID_ARGUMENT',
  OWNER_NOT_FOUND: 'INVALID_ARGUMENT',
  NOT_EDITABLE: 'FAILED_PRECONDITION',
  NOT_CANCELLABLE: 'FAILED_PRECONDITION',
  HAS_EFFECTIVE_DESCENDANTS: 'FAILED_PRECONDITION',
  HAS_DESCENDANTS: 'FAILED_PRECONDITION',
  OWNER_LOCKED: 'FAILED_PRECONDITION',
  OWNER_CANNOT_VIEW: 'INVALID_ARGUMENT',
  SOURCE_NOT_READY: 'FAILED_PRECONDITION',
  SOURCE_PAUSED: 'FAILED_PRECONDITION',
  ALREADY_AMENDED: 'FAILED_PRECONDITION',
  CHAIN_TOO_DEEP: 'FAILED_PRECONDITION',
  NUMBER_TAKEN: 'ALREADY_EXISTS',
  NAME_TAKEN: 'ALREADY_EXISTS',
  EINVOICE_NUMBER_TAKEN: 'ALREADY_EXISTS',
  CONFLICT: 'ABORTED',
  DOCUMENT_LOCKED: 'FAILED_PRECONDITION',
  INVALID_STEP: 'FAILED_PRECONDITION',
  NOTHING_BELOW: 'FAILED_PRECONDITION',
  RULE_REJECTED: 'FAILED_PRECONDITION',
  TRANSITION_NOT_FOUND: 'NOT_FOUND',
  LINE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  QUANTITY_EXCEEDED: 'FAILED_PRECONDITION',
  APPROVERS_NOT_FOUND: 'FAILED_PRECONDITION',
  NOBODY_APPROVES: 'FAILED_PRECONDITION',
  RETURNED_TO_MAKER: 'PERMISSION_DENIED',
  APPROVAL_REFUSED: 'FAILED_PRECONDITION',
  APPROVAL_DECIDED: 'FAILED_PRECONDITION',
  NOT_SUBMITTER: 'PERMISSION_DENIED',
  WORK_NOT_ASSIGNED: 'PERMISSION_DENIED',
  RECORD_MODIFIED: 'ABORTED',
  REF_NOT_FOUND: 'INVALID_ARGUMENT',
  REF_INACTIVE: 'INVALID_ARGUMENT',
  DUPLICATE_LINE: 'INVALID_ARGUMENT',
  UOM_CONVERSION_SAME: 'INVALID_ARGUMENT',
  UOM_CONVERSION_DUPLICATE: 'ALREADY_EXISTS',
  UOM_CONVERSION_NOT_FOUND: 'NOT_FOUND',
  ITEM_UOM_NOT_FOUND: 'INVALID_ARGUMENT',
  ITEM_UOM_STOCK: 'INVALID_ARGUMENT',
  ITEM_UOM_DUPLICATE: 'INVALID_ARGUMENT',
  ITEM_UOM_FACTOR: 'INVALID_ARGUMENT',
  ITEM_UOM_FRACTION: 'INVALID_ARGUMENT',
  ITEM_PURCHASE_UOM: 'INVALID_ARGUMENT',
  ...PURCHASING_ERRORS,
  ...SALES_ERRORS,
  ...SALES_INVOICE_ERRORS,
  ...SALES_RECEIPT_ERRORS,
  // Answered with 409 (`HTTP_STATUS`).
  RECORD_IN_USE: 'FAILED_PRECONDITION',
  TREE_LOOP: 'INVALID_ARGUMENT',
  TREE_PARENT_NOT_GROUP: 'INVALID_ARGUMENT',
  TREE_GROUP_HAS_CHILDREN: 'INVALID_ARGUMENT',
  TREE_GROUP_IN_USE: 'INVALID_ARGUMENT',
  // Answered with 409 (`HTTP_STATUS`).
  TREE_HAS_CHILDREN: 'FAILED_PRECONDITION',
  TREE_MULTIPLE_ROOTS: 'FAILED_PRECONDITION',
};
/** Reasons whose HTTP status is not the one of their category. */
const HTTP_STATUS: Partial<Record<string, 409>> = {
  DOCUMENT_LOCKED: 409,
  RECORD_IN_USE: 409,
  TREE_HAS_CHILDREN: 409,
  TREE_MULTIPLE_ROOTS: 409,
};

/** An accounting rule's reason carries its own status (`ACCOUNTING_ERRORS`); every other one is in `STATUS`. */
function statusOf(reason: DocumentErrorReason) {
  return reason.startsWith('ACCOUNTING_')
    ? accountingStatus(reason)
    : STATUS[reason as Exclude<DocumentErrorReason, `ACCOUNTING_${string}`>];
}

/** The service's refusals as API errors whose `reason` the client translates; anything else propagates. */
export async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (caught) {
    if (caught instanceof NumberingError)
      throw new ApiError({
        status: numberingStatus(caught.reason),
        reason: caught.reason,
        domain: 'numbering',
        message: caught.message,
        ...(caught.field
          ? {
              fieldViolations: [
                { field: caught.field, description: caught.message },
              ],
            }
          : {}),
      });
    const error =
      caught instanceof ChainError
        ? new DocumentError(caught.reason, caught.message)
        : caught;
    if (error instanceof DocumentError)
      throw new ApiError({
        status: statusOf(error.reason),
        reason: error.reason,
        domain: 'documents',
        message: error.message,
        ...(error.field
          ? {
              fieldViolations: [
                { field: error.field, description: error.message },
              ],
            }
          : {}),
        // A rule's refusal names its cell: `metadata.location` is `{ field, line?, row? }` (`fieldLocation`), so a form can
        // show the message at the field, or at the field of the row. The reason is the rule's own, whether it refused a
        // save or a step.
        ...(error.field || error.metadata
          ? {
              metadata: {
                ...error.metadata,
                ...(error.field
                  ? { location: fieldLocation(error.field) }
                  : {}),
              },
            }
          : {}),
        ...(HTTP_STATUS[error.reason]
          ? { httpStatus: HTTP_STATUS[error.reason] }
          : {}),
      });
    throw caught;
  }
}

export function callerOf(context: Context): DocumentCaller {
  const authz = (context.var as unknown as { authz: AuthorizationContext })
    .authz;
  const principal = authz.identity.principal;
  if (principal.type !== 'user')
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'USER_REQUIRED',
      domain: 'documents',
      message: 'Documents are read and written by people.',
    });
  return { authz, userId: principal.id };
}

const typeKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/u);
const recordId = z.string().min(1).max(64);
const TypeParams = z.object({ type: typeKey }).strict();
const OptionParams = z
  .object({
    type: typeKey,
    /** A field, or `<line>.<field>` for a line table. */
    field: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}(\.[A-Za-z][A-Za-z0-9_]{0,63})?$/u),
  })
  .strict();
const OptionQuery = z
  .object({
    search: z.string().max(100).optional(),
    ids: z.string().max(7000).optional(),
    /** A tree catalog's parent picker: the record being edited, left out with everything below it. */
    exclude: recordId.optional(),
    /** `filter`: a list filter, which may pick any node of a tree catalog. */
    purpose: z.enum(['edit', 'filter']).optional(),
    /** An account picker: only accounts of these types (`receivable,payable`, `cash,bank`), as ERPNext's `set_query` narrows them. */
    accountType: z
      .string()
      .max(200)
      .regex(/^[A-Za-z]+(,[A-Za-z]+)*$/u)
      .optional(),
    /** A letter head picker: only the letter heads for documents or for reports. */
    letterHeadFor: z.enum(['docType', 'report']).optional(),
  })
  .strict();
const TreeChildrenQuery = z
  .object({
    /** The node whose children to list; left out for the roots. */
    parent: recordId.optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();
const TreeNodeSchema = z.object({
  id: z.string(),
  code: z.string().nullable(),
  name: z.string(),
  active: z.boolean(),
  isGroup: z.boolean(),
  parentId: z.string().nullable(),
  hasChildren: z.boolean(),
  number: z.string().nullable(),
  values: z.record(z.string(), z.string()),
});
const RefsSchema = z.object({
  users: z.record(z.string(), z.string()),
  units: z.record(z.string(), z.string()),
  /** By catalog key, then record id: the records the catalog fields name. */
  catalogs: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        code: z.string().nullable(),
        name: z.string().nullable(),
        active: z.boolean(),
        number: z.string().nullable().optional(),
        rootType: z.string().nullable().optional(),
      }),
    ),
  ),
});
const RecordParams = z.object({ type: typeKey, id: recordId }).strict();
const scalar = z.union([
  z.string().max(1000),
  z.number(),
  z.boolean(),
  z.null(),
]);
/** One filter condition; the Excel export takes the list's (server/routes/excel.ts). */
export const Condition = z
  .object({
    /** A field, or `<line>.<field>` for a line table. */
    field: z.string().min(1).max(113),
    op: z.enum([
      'eq',
      'ne',
      'contains',
      'gt',
      'gte',
      'lt',
      'lte',
      'empty',
      'notEmpty',
      'in',
      'notIn',
    ]),
    /** A list for `in` and `notIn`; `@me` on a person field is the caller. */
    value: z.union([scalar, z.array(z.string().max(200)).max(100)]).optional(),
    /** On a unit field: include every unit below. */
    descendants: z.boolean().optional(),
  })
  .strict();
const ListQuery = z
  .object({
    /** A JSON array of conditions, joined with AND. */
    filter: z.string().max(8000).optional(),
    /** Only these records, comma-separated, at most 100: the ones a screen already holds the ids of. */
    ids: z.string().max(7000).optional(),
    /** Comma-separated fields, `-` for descending. */
    sort: z.string().max(500).optional(),
    q: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
    /** Count the matches up to 1 000; by default only on the first page (`offset` 0). */
    count: z.enum(['true', 'false']).optional(),
    /** Add `commentCounts`: the comments of each row's record, one grouped read for the page. */
    comments: z.enum(['true', 'false']).optional(),
    /** `true` lists the cancelled documents too; by default they are left out (a catalog has none). */
    includeCancelled: z.enum(['true', 'false']).optional(),
  })
  .strict();
const values = z.record(z.string().max(64), z.unknown());
/** Line tables by key; each line its values and, created from a source, the source line it takes from. */
const LinesInput = z.record(
  z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/u),
  z
    .array(
      z
        .object({
          values,
          source: z
            .object({ type: typeKey, id: recordId, lineId: recordId })
            .strict()
            .optional(),
        })
        .strict(),
    )
    .max(500),
);
const CreateInput = z
  .object({
    values,
    unitId: z.string().min(1).max(64).optional(),
    ownerId: z.string().min(1).max(64).optional(),
    referenceNo: z.string().max(100).nullable().optional(),
    /** A number typed by hand, where the type takes one; leave it out to have it issued. */
    number: z.string().max(64).nullable().optional(),
    code: z.string().max(100).nullable().optional(),
    sources: z
      .array(z.object({ type: typeKey, id: recordId }).strict())
      .max(100)
      .optional(),
    lines: LinesInput.optional(),
    /** The work item this document does ("Lập B" in the Inbox); found from the sources when left out. */
    workItemId: recordId.optional(),
    /** Sửa đổi: the id of the cancelled document this one amends. */
    amendedFrom: recordId.optional(),
  })
  .strict();
const UpdateInput = z
  .object({
    values: values.optional(),
    lines: LinesInput.optional(),
    /** The form's mark of the content it was typed over (`documents/content-mark.ts`); left out, nothing is compared. */
    mark: SentMarkInput.optional(),
  })
  .strict();
const DraftInput = z
  .object({
    sources: z
      .array(z.object({ type: typeKey, id: recordId }).strict())
      .min(1)
      .max(100),
    /** "Lập B" of a work item split by lines: the draft holds only its lines. */
    workItemId: recordId.optional(),
  })
  .strict();
const StepParams = z
  .object({
    type: typeKey,
    id: recordId,
    transition: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/u),
  })
  .strict();
const StepInput = z
  .object({
    /** Huỷ and Đóng need one; Tạm dừng takes one. */
    reason: z.string().trim().min(1).max(500).optional(),
    /** The `version` the page showed, so a step taken on a stale page is refused with 409. */
    expectVersion: z.number().int().min(0).optional(),
    /** Sent again for the retry of the same click, it changes nothing the second time. */
    requestId: z.string().min(1).max(200).optional(),
    /** The page's mark of what it shows (`documents/content-mark.ts`): 409 `RECORD_MODIFIED` once the record was saved again. */
    mark: SentMarkInput.optional(),
  })
  .strict();
const CancelInput = z
  .object({
    reason: z.string().trim().max(500).optional(),
    mark: SentMarkInput.optional(),
  })
  .strict();
const ActiveInput = z.object({ active: z.boolean() }).strict();
const OwnerInput = z.object({ ownerId: z.string().min(1).max(64) }).strict();
const OwnersInput = z
  .object({
    ids: z.array(recordId).min(1).max(MAX_BULK_OWNER),
    ownerId: z.string().min(1).max(64),
    /** Take the open documents that follow the records (a customer's quotations and sales orders) along. */
    withDocuments: z.boolean().optional(),
  })
  .strict();
const OwnerMoveInput = z
  .object({
    type: typeKey,
    id: recordId,
    from: z.string().min(1).max(64).nullable(),
    to: z.string().min(1).max(64),
  })
  .strict();
const OwnerRestoreInput = z
  .object({
    moves: z
      .array(OwnerMoveInput)
      .min(1)
      .max(MAX_BULK_OWNER + MAX_LINKED_DOCUMENTS),
    /** `data.notice` of the transfer: its notice is taken back with it. */
    notice: z.string().startsWith('owner:').max(200).optional(),
  })
  .strict();
const OwnerImpactInput = z
  .object({ ids: z.array(recordId).min(1).max(MAX_BULK_OWNER) })
  .strict();
const OwnerTransferSchema = z.object({
  changed: z.number(),
  unchanged: z.number(),
  rejected: z.array(z.object({ id: z.string(), reason: z.string() })),
  linked: z.array(
    z.object({
      type: z.string(),
      changed: z.number(),
      unchanged: z.number(),
      rejected: z.array(z.object({ id: z.string(), reason: z.string() })),
      skipped: z.enum(['ACTION_DENIED', 'OWNER_CANNOT_VIEW']).optional(),
    }),
  ),
  moves: z.array(OwnerMoveInput),
  notice: z.string(),
});

const DocumentRecordSchema = z.record(z.string(), z.unknown());
const DescribedFieldSchema = z.object({
  name: z.string(),
  type: z.enum(DOCUMENT_FIELD_TYPES),
  title: z.string(),
  common: z.boolean(),
  filterable: z.boolean(),
  searchable: z.boolean(),
  ref: z.enum(['user', 'unit']).optional(),
  group: z.string().optional(),
  required: z.boolean().optional(),
  maxLength: z.number().optional(),
  min: z.number().optional(),
  /** On a `catalog` field: the key of the catalog it names. */
  catalog: z.string().optional(),
  /** On a `string` field naming a record of the catalog another field holds (`party` by `partyType`). */
  dynamicLink: z
    .object({ typeField: z.string(), targets: z.array(z.string()) })
    .optional(),
  /** On a `choice` field: its values and their title keys. */
  options: z
    .array(z.object({ value: z.string(), title: z.string() }))
    .optional(),
  default: z.string().optional(),
});
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};

function parseFilter(raw: string | undefined) {
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  const result = z.array(Condition).max(50).safeParse(parsed);
  if (!result.success)
    throw new ApiError({
      status: 'INVALID_ARGUMENT',
      reason: 'INVALID_FILTER',
      domain: 'documents',
      message:
        'filter must be a JSON array of { field, op, value, descendants? } conditions.',
      fieldViolations: [{ field: 'filter', description: 'Invalid filter.' }],
    });
  return result.data;
}

/**
 * `/api/documents/:type/records`: the generic endpoints of every registered document type and catalog
 * (build-plan.md, phase 6). Each one asks the person's roles through the type's composite `doc.<type>`; a record
 * outside the scope answers 404.
 */
export const documentRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    /** The caller's operation key for a write that must run once (`.agents/rules/documents.md`, "Submission keys"). */
    const keyed = (context: Context) => {
      const caller = callerOf(context);
      return {
        caller,
        receipt: operationReceipt(context, app.appName, caller.userId),
      };
    };
    const conflict = {
      '409': apiErrorResponse(
        409,
        'The operation key belongs to another request (`OPERATION_CONFLICT`), or the record changed meanwhile.',
      ),
    };

    router.use('/documents/*', auth.required(), authz.middleware());

    // Hono's `/documents/*` also matches the bare `/documents`, so this path is covered by the line above.
    router.get(
      '/documents',
      describeRoute({
        tags: ['Documents'],
        summary: 'The document types and catalogs the caller may view',
        description:
          "Every registered type the caller's roles let them view, whatever the record scope, with the actions of it they hold (`view` always). The client opens a catalog page from this list, because its permission snapshot leaves out actions granted only with a condition.",
        operationId: 'listViewableDocumentTypes',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({ key: z.string(), actions: z.array(z.string()) }),
            ),
          ),
          ...errors,
        },
      }),
      async (context) =>
        context.json({
          data: await documents().viewableTypes(callerOf(context)),
        }),
    );

    router.get(
      '/documents/:type',
      describeRoute({
        tags: ['Documents'],
        summary: 'Describe a document type for its list',
        description:
          'The common columns and the business fields the caller can read (fields of hidden information groups are left out), with which of them filter (`filterable`) and search (`searchable`), what an id field holds (`ref`: user or unit, so `@me` and sub-units apply; `type: catalog` with the `catalog` key), what a form needs (`required`, `maxLength`, `min`, the `options` and `default` of a `choice` field), and the line tables with the fields they keep `unique`. Titles are translation keys. 403 without view on the type.',
        operationId: 'describeDocumentType',
        responses: {
          '200': dataResponse(
            z.object({
              key: z.string(),
              kind: z.enum(['document', 'catalog']),
              title: z.string(),
              subsystem: z.string(),
              tone: z.enum(DOCUMENT_TONES),
              statuses: z.array(z.string()),
              fields: z.array(DescribedFieldSchema),
              lines: z.array(
                z.object({
                  key: z.string(),
                  title: z.string(),
                  fields: z.array(DescribedFieldSchema),
                  unique: z.array(z.string()).optional(),
                }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        const description = await translate(() =>
          documents().describe(callerOf(context), type),
        );
        return context.json({ data: description });
      },
    );

    router.get(
      '/documents/:type/numbering',
      describeRoute({
        tags: ['Documents'],
        summary: 'How a new record of the type is numbered',
        description:
          'For the create form: `manualNumber` is whether a number (a catalog code) may be typed by hand, the "Cho nhập tay" switch of the numbering page; when it is off the series numbers the record and the form asks for nothing. A catalog named by its own fields answers false. 403 without view on the type.',
        operationId: 'getDocumentTypeNumbering',
        responses: {
          '200': dataResponse(z.object({ manualNumber: z.boolean() })),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        const data = await translate(() =>
          documents().numberingOf(callerOf(context), type),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/documents/:type/options/:field',
      describeRoute({
        tags: ['Documents'],
        summary: 'Choices of a person, unit or catalog field',
        description:
          "For the field's filter and editor, to anyone whose role may view the type, without the Users or Organisation permission or view on the named catalog: enabled people by name (id and name only), active units by title, or catalog records in use by name (with `code` and `active`, searched by code and the catalog's searchable fields), twenty at a time; `ids` (comma-separated, at most 100) names values a link carries, disabled people, inactive units and turned-off records included. `<line>.<field>` names a catalog field of a line table. 400 `FIELD_NOT_ALLOWED` when the field holds none of them; a field of a hidden information group is refused like a filter on it. On a field naming a tree catalog (item group, customer group, territory) the editor lists leaf nodes only, and the tree's own parent field lists groups only, without the record `exclude` and everything below it, as ERPNext's pickers do; `purpose=filter` lists every node.",
        operationId: 'listDocumentRefOptions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                parentId: z.string().nullable().optional(),
                code: z.string().nullable().optional(),
                active: z.boolean().optional(),
                number: z.string().nullable().optional(),
                rootType: z.string().nullable().optional(),
                imageFileId: z.string().nullable().optional(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('param', OptionParams),
      apiValidator('query', OptionQuery),
      async (context) => {
        const { type, field } = context.req.valid('param');
        const { search, ids, exclude, purpose, accountType, letterHeadFor } =
          context.req.valid('query');
        const options = await translate(() =>
          documents().refOptions(callerOf(context), type, field, {
            search,
            ...(exclude ? { exclude } : {}),
            ...(purpose ? { purpose } : {}),
            ...(accountType ? { accountType: accountType.split(',') } : {}),
            ...(letterHeadFor ? { letterHeadFor } : {}),
            ids: ids
              ?.split(',')
              .map((item) => item.trim())
              .filter(Boolean),
          }),
        );
        return context.json({ data: options });
      },
    );

    router.get(
      '/documents/:type/tree/children',
      describeRoute({
        tags: ['Documents'],
        summary: 'Children of a node of a tree catalog',
        description:
          'The roots of a tree catalog (`parent` left out) or the children of one node, in tree order, up to `limit` (default 200, at most 500) with `hasMore`, ordered by the number of the type (accounts, cost centres) then by name, a node with no number last; each node says whether it has children, so a tree loads level by level, and carries its `number` and the fields the type lists (`values`: account type, freeze, tax rate). Read by anyone whose role may view the catalog (403 `ACTION_DENIED` otherwise), whatever the record scope, as a picker is. 404 `DOC_TYPE_NOT_FOUND` for a type that is no tree, 404 `DOC_NOT_FOUND` for a `parent` that does not exist.',
        operationId: 'listTreeChildren',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(TreeNodeSchema),
              hasMore: z.boolean(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', TreeChildrenQuery),
      async (context) => {
        const { type } = context.req.valid('param');
        const { parent, limit } = context.req.valid('query');
        const page = await translate(() =>
          documents().treeChildren(
            callerOf(context),
            type,
            parent,
            limit ?? 200,
          ),
        );
        return context.json({ data: page });
      },
    );

    router.get(
      '/documents/:type/records/:id/ancestors',
      describeRoute({
        tags: ['Documents'],
        summary: 'Ancestors of a node of a tree catalog',
        description:
          'The nodes above a record of a tree catalog, the root first and its parent last (empty for the root). Read by anyone whose role may view the catalog, whatever the record scope. 404 `DOC_TYPE_NOT_FOUND` for a type that is no tree, 404 `DOC_NOT_FOUND` for an unknown record.',
        operationId: 'listTreeAncestors',
        responses: { '200': dataResponse(z.array(TreeNodeSchema)), ...errors },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const nodes = await translate(() =>
          documents().treeAncestors(callerOf(context), type, id),
        );
        return context.json({ data: nodes });
      },
    );

    router.get(
      '/documents/:type/records',
      describeRoute({
        tags: ['Documents'],
        summary: 'List the records of a document type the caller may view',
        description:
          "Records within the view scope of the caller's roles, or reached through approval, assignment or coordination. Fields of hidden information groups are absent and cannot be filtered or sorted on. `filter` is a JSON array of conditions joined with AND: `{ field, op, value }`, `op` one of eq, ne, contains, gt, gte, lt, lte, empty, notEmpty, in, notIn (a list of at most 100). Only fields the type declares filterable (and the common status, number, createdAt, ownerId, unitId; code and active on catalogs) are accepted, otherwise 400 `FIELD_NOT_FILTERABLE`. `<line>.<field>` matches records with at least one such line. `@me` on a person field is the caller; `{ field: 'mine', op: 'eq', value: '@me' }` on a document type keeps the documents the caller made, owns, ran (`lastWorkerId`) or was assigned (Assign To); `descendants: true` on a unit field includes the units below, and on a field naming a tree catalog (item group, customer group, territory) with `eq`, `ne`, `in` or `notIn` it takes the whole branch, each given record and everything below it (the `descendants of (inclusive)` filter of ERPNext; a branch of more than 2 000 records is 400 `INVALID_VALUE`). `q` searches the number and reference (code on catalogs) and the fields the type declares searchable, without accents or case; every word must appear. Without `sort`, a search lists the exact number first, then records with a searched field starting with `q`, then the rest. `refs` names the people, units and catalog records the page's id fields hold (a catalog record by code and name, also without view on that catalog). `ids` (comma-separated, at most 100) keeps only those records, for a screen that already holds their ids. `hasMore` says whether a record follows the page. `total` (up to 1 000, `totalCapped` past it) is counted only when `count=true`, or on the first page when `count` is left out; a list keeps it while it turns pages. Cancelled documents are left out unless `includeCancelled=true` (a catalog has none); the view scope is the same either way.",
        operationId: 'listDocuments',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(DocumentRecordSchema),
              hasMore: z.boolean(),
              total: z.number().optional(),
              totalCapped: z.boolean().optional(),
              refs: RefsSchema,
              commentCounts: z.record(z.string(), z.number()).optional(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', ListQuery),
      async (context) => {
        const { type } = context.req.valid('param');
        const query = context.req.valid('query');
        const page = await translate(() =>
          documents().list(
            callerOf(context),
            type,
            {
              filter: parseFilter(query.filter),
              ...(query.ids === undefined
                ? {}
                : {
                    ids: query.ids
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .slice(0, 100),
                  }),
              sort: query.sort
                ?.split(',')
                .map((item) => item.trim())
                .filter(Boolean),
              q: query.q,
              limit: query.limit,
              offset: query.offset,
              count: query.count
                ? query.count === 'true'
                : (query.offset ?? 0) === 0,
              includeCancelled: query.includeCancelled === 'true',
            },
            { names: true },
          ),
        );
        // Opt-in: the rows' comment counts in one grouped read, never one per row.
        const commentCounts =
          query.comments === 'true'
            ? await app.container.resolve(recordCommentServiceToken).counts(
                type,
                page.items.map((row) => String(row.id)),
              )
            : undefined;
        return context.json({
          data: commentCounts ? { ...page, commentCounts } : page,
        });
      },
    );

    router.get(
      '/documents/:type/records/:id',
      describeRoute({
        tags: ['Documents'],
        summary: 'Read one record',
        description:
          "404 when the record does not exist or lies outside the caller's scope. `meta.refs` names the people, units and catalog records its id fields and its lines hold.",
        operationId: 'getDocument',
        responses: {
          '200': {
            description:
              'The record, and the names of the people, units and catalog records it refers to.',
            content: {
              'application/json': {
                schema: resolver(
                  z.object({
                    data: DocumentRecordSchema,
                    meta: z.object({ refs: RefsSchema }),
                  }),
                ),
              },
            },
          },
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const record = await translate(() =>
          documents().get(callerOf(context), type, id),
        );
        return context.json({
          data: {
            ...record,
            contentMark: await documents().contentMark(type, id),
          },
          meta: { refs: await documents().refsFor(type, [record]) },
        });
      },
    );

    router.post(
      '/documents/:type/records',
      describeRoute({
        tags: ['Documents'],
        summary: 'Create a record, optionally from source documents',
        description: `A source must be viewable and approved or in progress, and declared as a source of the type. The record joins the chain of its sources.${RECEIPT_NOTE}`,
        operationId: 'createDocument',
        responses: {
          '201': dataResponse(DocumentRecordSchema),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', CreateInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        const record = await translate(() =>
          documents().create(
            caller,
            type,
            input,
            undefined,
            undefined,
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: record }, 201);
      },
    );

    router.patch(
      '/documents/:type/records/:id',
      describeRoute({
        tags: ['Documents'],
        summary: 'Edit a draft or returned record',
        description: `Fields of an information group need the group at "view and edit". 409 when the record changed meanwhile.${RECEIPT_NOTE}`,
        operationId: 'updateDocument',
        responses: {
          '200': dataResponse(DocumentRecordSchema),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', UpdateInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { values: changes, lines, mark } = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        const record = await translate(() =>
          documents().update(
            caller,
            type,
            id,
            changes ?? {},
            lines,
            undefined,
            receipt,
            mark,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: record });
      },
    );

    router.delete(
      '/documents/:type/records/:id',
      describeRoute({
        tags: ['Documents'],
        summary: 'Delete a draft or returned document, or a catalog record',
        description: `A catalog record that any record or line still names is refused with 409 \`RECORD_IN_USE\`; \`error.metadata\` holds \`count\` (up to 1 000, \`capped\` past it) and \`usages\` (\`type\`, \`title\`, \`line\`, \`field\`, \`count\`). Turn it off instead (\`PUT .../active\`).${RECEIPT_NOTE}`,
        operationId: 'deleteDocument',
        responses: {
          '204': emptyResponse('Deleted.'),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { caller, receipt } = keyed(context);
        await translate(() => documents().remove(caller, type, id, receipt));
        markReplayed(context, receipt);
        return context.body(null, 204);
      },
    );

    router.post(
      '/documents/:type/records/:id/cancel',
      describeRoute({
        tags: ['Documents'],
        summary: 'Cancel a document',
        description: `Refused while an effective document is below it.${RECEIPT_NOTE}`,
        operationId: 'cancelDocument',
        responses: {
          '204': emptyResponse('Cancelled.'),
          '202': dataResponse(
            z.object({
              queued: z.object({
                id: z.string(),
                status: z.enum(['queued', 'finished', 'failed']),
                action: z.enum(['submit', 'cancel']),
                alreadyQueued: z.boolean(),
              }),
            }),
          ),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', CancelInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { reason, mark } = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        // More than 100 lines on a type that queues: the cancel goes to the submission queue (`journal_entry.py:228-234`).
        const queue = app.container.has(submissionQueueServiceToken)
          ? app.container.resolve(submissionQueueServiceToken)
          : undefined;
        const fired = await translate(() =>
          queue
            ? queue.fire(
                caller,
                type,
                id,
                'cancel',
                { reason: reason ?? '' },
                () =>
                  documents().cancel(
                    caller,
                    type,
                    id,
                    reason ?? '',
                    receipt,
                    mark,
                  ),
              )
            : documents()
                .cancel(caller, type, id, reason ?? '', receipt, mark)
                .then((done) => ({ done })),
        );
        markReplayed(context, receipt);
        if ('queued' in fired)
          return context.json({ data: { queued: fired.queued } }, 202);
        return context.body(null, 204);
      },
    );

    router.get(
      '/documents/:type/records/:id/usage',
      describeRoute({
        tags: ['Documents'],
        summary: 'Where a catalog record is named',
        description:
          'Catalogs only, for someone who may delete the record. The same count that refuses its deletion with `RECORD_IN_USE`: `count` (up to 1 000, `capped` past it) and `usages` (`type`, `title`, `line`, `field`, `count`). A record with `count` 0 can be deleted.',
        operationId: 'getCatalogRecordUsage',
        responses: {
          '200': dataResponse(
            z.object({
              count: z.number(),
              capped: z.boolean(),
              usages: z.array(
                z.object({
                  type: z.string(),
                  title: z.string(),
                  line: z.string().nullable(),
                  lineTitle: z.string().nullable(),
                  field: z.string(),
                  count: z.number(),
                }),
              ),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        return context.json({
          data: await translate(() =>
            documents().usage(callerOf(context), type, id),
          ),
        });
      },
    );

    router.put(
      '/documents/:type/records/:id/active',
      describeRoute({
        tags: ['Documents'],
        summary: 'Turn a catalog record off, or back on',
        description:
          'Catalogs only, with update on the record. A turned-off record keeps what already names it, cannot be edited and cannot be named anew. Setting the state it already has changes nothing.',
        operationId: 'setCatalogRecordActive',
        responses: { '204': emptyResponse('Set.'), ...errors },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', ActiveInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { active } = context.req.valid('json');
        await translate(() =>
          documents().setActive(callerOf(context), type, id, active),
        );
        return context.body(null, 204);
      },
    );

    router.put(
      '/documents/:type/records/:id/owner',
      describeRoute({
        tags: ['Documents'],
        summary: 'Change the owner of a record',
        description:
          "Until the document is finished. The chain's personal scopes follow the new owner. 400 `OWNER_CANNOT_VIEW` when the person would not be able to open the record (no role views the type and no automatic source reaches it); `GET …/ownerOptions` lists who may be named.",
        operationId: 'changeDocumentOwner',
        responses: { '204': emptyResponse('Changed.'), ...errors },
      }),
      apiValidator('param', RecordParams),
      apiValidator('json', OwnerInput),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { ownerId } = context.req.valid('json');
        const caller = callerOf(context);
        // Someone who could not open the record after owning it is refused (owner decision 2026-11-25), once the
        // caller is known to view it: the check says nothing about a record they may not see.
        await translate(async () => {
          await documents().get(caller, type, id);
          if (
            !(await app.container
              .resolve(recordCommentServiceToken)
              .mayOwn(ownerId, type, id))
          )
            throw new DocumentError(
              'OWNER_CANNOT_VIEW',
              'That person would not be able to open the record.',
              'ownerId',
            );
          await documents().changeOwner(caller, type, id, ownerId);
        });
        return context.body(null, 204);
      },
    );

    router.put(
      '/documents/:type/owner',
      describeRoute({
        tags: ['Documents'],
        summary: 'Hand many records over to another person',
        description: `At most ${MAX_BULK_OWNER} ids. Each record is judged on its own with the caller's \`changeOwner\` scope on it: \`data.changed\` is how many now have the new owner, \`data.unchanged\` how many already had it, \`data.rejected\` the records refused (\`id\`, \`reason\`: \`ACTION_DENIED\`, \`DOC_NOT_FOUND\`, \`OWNER_LOCKED\`…). With \`withDocuments\` the open documents that follow the records (a customer's quotations and sales orders) change in the same transaction, only those the previous owner of the customer still holds and the caller may change: \`data.linked\` says how many per type, and which type was left out (\`skipped\`: the caller may not change it, or the new owner could not open it). \`data.moves\` is every record that changed with its previous owner: \`PUT …/ownerRestore\` takes it back. Each change writes that record's own trail row, and the new owner gets one notice for the whole transfer. 400 \`OWNER_CANNOT_VIEW\` for everything when no role of the new owner views the type (\`GET /documents/:type/ownerCandidates\` lists who may be named); 400 \`OWNER_NOT_FOUND\` for a person who is not active.${RECEIPT_NOTE}`,
        operationId: 'changeDocumentOwners',
        responses: {
          '200': dataResponse(OwnerTransferSchema),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', OwnersInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { ids, ownerId, withDocuments } = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        const comments = () => app.container.resolve(recordCommentServiceToken);
        const result = await translate(async () => {
          // The caller must hold the action on the type at all; the person named must be able to open what they get.
          const description = documents().type(type);
          if (
            (await documents().roleScope(
              caller,
              description,
              'changeOwner',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              `You may not change the owner in ${type}.`,
            );
          if (!(await comments().mayOwnType(ownerId, type)))
            throw new DocumentError(
              'OWNER_CANNOT_VIEW',
              'That person would not be able to open the records.',
              'ownerId',
            );
          return documents().changeOwners(caller, type, ids, ownerId, receipt, {
            linked: withDocuments === true,
            mayOwn: (linkedType) => comments().mayOwnType(ownerId, linkedType),
          });
        });
        // One notice for the whole transfer, once: a retried call answers from its receipt and tells nobody again.
        if (!receipt.replayed) {
          const handed = result.moves
            .filter((move) => move.type === type)
            .map((move) => move.id);
          await app.container
            .resolve(todoServiceToken)
            .announceOwnerMoved(caller, {
              type,
              to: ownerId,
              ids: handed,
              operationKey: receipt.key,
            })
            .catch(() => undefined);
        }
        markReplayed(context, receipt);
        return context.json({
          data: { ...result, notice: `owner:${receipt.key}` },
        });
      },
    );

    router.put(
      '/documents/:type/ownerRestore',
      describeRoute({
        tags: ['Documents'],
        summary: 'Take a transfer back: each record gets its previous owner',
        description: `\`moves\` is \`data.moves\` of \`PUT /documents/:type/owner\`. One transaction, judged as a normal change is (the caller's \`changeOwner\` scope on each record, the previous owner active and able to open the type). A record someone changed again since (its owner is no longer \`to\`) is left alone and listed in \`data.rejected\` with \`CONFLICT\`. Needs \`changeOwner\` on the type.${RECEIPT_NOTE}`,
        operationId: 'restoreDocumentOwners',
        responses: {
          '200': dataResponse(
            z.object({
              restored: z.number(),
              unchanged: z.number(),
              rejected: z.array(
                z.object({
                  type: z.string(),
                  id: z.string(),
                  reason: z.string(),
                }),
              ),
            }),
          ),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', OwnerRestoreInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { moves, notice } = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        const result = await translate(async () => {
          if (
            (await documents().roleScope(
              caller,
              documents().type(type),
              'changeOwner',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              `You may not change the owner in ${type}.`,
            );
          return documents().restoreOwners(
            caller,
            moves,
            receipt,
            (userId, kind) =>
              app.container
                .resolve(recordCommentServiceToken)
                .mayOwnType(userId, kind),
          );
        });
        // The whole hand-over was taken back: its notice no longer says what happened.
        const kept = result.rejected.some((item) => item.type === type);
        if (notice && !receipt.replayed && !kept)
          await app.container
            .resolve(todoServiceToken)
            .retractOwnerMoved(
              notice,
              moves.filter((move) => move.type === type).map((move) => move.to),
            )
            .catch(() => undefined);
        markReplayed(context, receipt);
        return context.json({ data: result });
      },
    );

    router.post(
      '/documents/:type/ownerImpact',
      describeRoute({
        tags: ['Documents'],
        summary:
          'The open documents that would follow these records to a new owner',
        description: `For the box "Chuyển cả N báo giá đang mở". \`data.perRecord\` gives, per record id, the number of open documents of each linked type (\`quotation\`, \`salesOrder\` for a customer) that the record's present owner still holds and the caller may change; \`data.totals\` the sum per type. A type the caller may not change is not counted. Reads only; POST because of the ${MAX_BULK_OWNER} ids. Needs \`changeOwner\` on the type (403 otherwise).`,
        operationId: 'documentOwnerImpact',
        responses: {
          '200': dataResponse(
            z.object({
              perRecord: z.record(z.string(), z.record(z.string(), z.number())),
              totals: z.record(z.string(), z.number()),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', OwnerImpactInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { ids } = context.req.valid('json');
        const found = await translate(() =>
          documents().ownerImpact(callerOf(context), type, ids),
        );
        return context.json({ data: found });
      },
    );

    router.get(
      '/documents/:type/ownerCandidates',
      describeRoute({
        tags: ['Documents'],
        summary:
          'The people who may receive records of a type, with their department and how many they hold',
        description:
          'Every enabled person with a role that opens the type, in pages: the departments whose people hold the most records first, by name inside a department, people with no department last. `data` is the page (`id`, `name`, `unitId` and `unitTitle` (the department), `teamTitle` (the team under it, or null), `jobTitle`, `position`: `head` or `deputy`, `count`: records of the type the person holds within what the caller may open, active catalog records and documents that are not cancelled), `meta.nextCursor` the cursor of the next page or null. `search` ignores accents and looks through all of them. Counted in one grouped read. Needs `changeOwner` on the type (403 otherwise).',
        operationId: 'listOwnerCandidates',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                unitId: z.string().nullable(),
                unitTitle: z.string().nullable(),
                teamTitle: z.string().nullable(),
                jobTitle: z.string().nullable(),
                position: z.enum(['head', 'deputy']).nullable(),
                count: z.number(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator(
        'query',
        z.object({
          search: z.string().max(100).optional(),
          cursor: z.coerce.number().int().min(0).max(100000).optional(),
          limit: z.coerce.number().int().min(1).max(50).optional(),
        }),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const { search, cursor, limit } = context.req.valid('query');
        const comments = app.container.resolve(recordCommentServiceToken);
        const found = await translate(() =>
          documents().ownerCandidates(callerOf(context), type, {
            search: search ?? '',
            cursor: cursor ?? 0,
            limit: limit ?? 30,
            mayOwn: (userId) => comments.mayOwnType(userId, type),
          }),
        );
        return context.json({
          data: found.people,
          meta: { nextCursor: found.nextCursor },
        });
      },
    );

    router.get(
      '/documents/:type/ownerCounts',
      describeRoute({
        tags: ['Documents'],
        summary: 'How many records of a type each person holds',
        description:
          'Within what the caller may open (active catalog records, documents that are not cancelled): `data` maps a person id to the number they hold, people holding none are left out. One grouped read. Needs `changeOwner` on the type (403 otherwise).',
        operationId: 'documentOwnerCounts',
        responses: {
          '200': dataResponse(z.record(z.string(), z.number())),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      async (context) => {
        const { type } = context.req.valid('param');
        const counts = await translate(async () => {
          const caller = callerOf(context);
          if (
            (await documents().roleScope(
              caller,
              documents().type(type),
              'changeOwner',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              `You may not change the owner in ${type}.`,
            );
          return documents().ownerCounts(caller, type);
        });
        return context.json({ data: Object.fromEntries(counts) });
      },
    );

    router.get(
      '/documents/:type/ownerRecords',
      describeRoute({
        tags: ['Documents'],
        summary: 'The records one person holds, for "Lấy cả N khách"',
        description: `Within what the caller may open: \`data.items\` are at most ${MAX_BULK_OWNER + 1} records (\`id\`, \`code\`, \`name\`), \`data.total\` how many there are, \`data.max\` the most one transfer takes (${MAX_BULK_OWNER}). Active catalog records and documents that are not cancelled. Needs \`changeOwner\` on the type (403 otherwise).`,
        operationId: 'listOwnerRecords',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(
                z.object({
                  id: z.string(),
                  code: z.string(),
                  name: z.string(),
                }),
              ),
              total: z.number(),
              max: z.number(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('query', z.object({ ownerId: z.string().min(1).max(64) })),
      async (context) => {
        const { type } = context.req.valid('param');
        const { ownerId } = context.req.valid('query');
        const found = await translate(async () => {
          const caller = callerOf(context);
          if (
            (await documents().roleScope(
              caller,
              documents().type(type),
              'changeOwner',
            )) === false
          )
            throw new DocumentError(
              'ACTION_DENIED',
              `You may not change the owner in ${type}.`,
            );
          return documents().heldBy(caller, type, ownerId);
        });
        return context.json({ data: { ...found, max: MAX_BULK_OWNER } });
      },
    );

    router.post(
      '/documents/:type/workHolder',
      describeRoute({
        tags: ['Documents'],
        summary: 'Who holds the work of a document about to be made',
        description:
          "Nothing is saved. Given what a new document would be sent with, when the work of its sources is someone else's (or not yet handed out) and the caller may not create it: who has it, and for a dispatcher the item to hand out again. Null otherwise, also for a caller who may not create the type.",
        operationId: 'getDocumentWorkHolder',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown()).nullable()),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator(
        'json',
        z.object({
          values: z.record(z.string(), z.unknown()).optional(),
          lines: z.record(z.string(), z.unknown()).optional(),
          sources: z
            .array(
              z.object({
                type: z.string().min(1).max(48),
                id: z.string().min(1).max(64),
              }),
            )
            .max(50)
            .optional(),
        }),
      ),
      async (context) => {
        const { type } = context.req.valid('param');
        const input = context.req.valid('json');
        const found = await translate(() =>
          documents().workHolder(callerOf(context), type, input),
        );
        return context.json({ data: found });
      },
    );

    router.post(
      '/documents/:type/draft',
      describeRoute({
        tags: ['Documents'],
        summary: 'What a document created from sources starts with',
        description:
          "Nothing is saved. The header fields the type copies from its sources, the default lines (what remains of each tracked source line, drafts below it included) and, per source line, its quantity, what is already taken, what remains and the limit the source's overrun parameter allows. Needs create on the type and view on each source; a source must be approved or in progress.",
        operationId: 'draftDocumentFromSources',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', TypeParams),
      apiValidator('json', DraftInput),
      async (context) => {
        const { type } = context.req.valid('param');
        const { sources, workItemId } = context.req.valid('json');
        const draft = await translate(() =>
          documents().draftFrom(callerOf(context), type, sources, workItemId),
        );
        // Delivering and receiving are counted when confirmed: what drafts already hold is taken off here (#278).
        const lines: Record<string, unknown> = { ...draft.lines };
        const source = sources[0]?.type ?? '';
        const held = await heldByDrafts(
          database(),
          source,
          type,
          (draft.lines.items ?? []).flatMap((row) => row.source?.lineId ?? []),
        );
        if (
          held.size &&
          ['salesOrder>deliveryNote', 'purchaseOrder>purchaseReceipt'].includes(
            `${source}>${type}`,
          )
        )
          lines.items = (draft.lines.items ?? []).flatMap((row) => {
            const qty = lessHeld(
              Number(row.values.qty),
              row.values.conversionFactor,
              held.get(row.source?.lineId ?? ''),
            );
            return qty > 0
              ? [{ ...row, values: { ...row.values, qty: String(qty) } }]
              : [];
          });
        return context.json({ data: { ...draft, lines } });
      },
    );

    router.get(
      '/documents/:type/records/:id/returnedOff',
      describeRoute({
        tags: ['Documents'],
        summary: 'What returns took off the debt of an invoice',
        description:
          'The total of the confirmed returns that reduce this invoice (purchaseInvoice or salesInvoice; 0 for another type). 404 outside the view scope of the record.',
        operationId: 'getDocumentReturnedOff',
        responses: {
          '200': dataResponse(z.object({ amount: z.number() })),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const amount = await translate(async () => {
          await documents().get(callerOf(context), type, id);
          return returnedOff(database(), type, id);
        });
        return context.json({ data: { amount } });
      },
    );

    router.get(
      '/documents/:type/records/:id/draftPapers',
      describeRoute({
        tags: ['Documents'],
        summary: 'The papers still being made that already hold its goods',
        description:
          'Of the drafts of `target` made from this record: the number and id of each the caller may view, else only who made it, and `covered`: nothing is left to put on a new paper. 404 outside the view scope of the record.',
        operationId: 'getDocumentDraftPapers',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      apiValidator('query', z.object({ target: typeKey }).strict()),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { target } = context.req.valid('query');
        const caller = callerOf(context);
        const found = await translate(async () => {
          const record = await documents().get(caller, type, id);
          const all = await draftPapers(database(), type, id, target);
          const mine = await documents()
            .getMany(
              caller,
              target,
              all.papers.map((paper) => paper.id),
            )
            .catch(() => []);
          const readable = new Set(mine.map((record) => String(record.id)));
          return {
            covered: all.covered,
            source: (record as { number?: string | null }).number ?? '',
            papers: all.papers.map((paper) =>
              readable.has(paper.id)
                ? { id: paper.id, number: paper.number }
                : { maker: paper.maker },
            ),
          };
        });
        return context.json({ data: found });
      },
    );

    router.get(
      '/documents/:type/records/:id/process',
      describeRoute({
        tags: ['Documents'],
        summary: 'The process of one document',
        description:
          'Its step and `version` (send it back as `expectVersion`), the steps the caller may fire now with what stands in the way (`blockers`; `permitted` says whether the roles give the action), the log of every step, the follow-up actions and their attempts, the progress of each part and the parameters of the version the document keeps. 404 outside the view scope.',
        operationId: 'getDocumentProcess',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const view = await translate(() =>
          documents().processView(callerOf(context), type, id),
        );
        return context.json({ data: view });
      },
    );

    router.post(
      '/documents/:type/records/:id/transitions/:transition',
      describeRoute({
        tags: ['Documents'],
        summary: 'Fire a step of a document',
        description:
          "submit (Gửi duyệt) and withdraw (Rút lại) need the submit action, cancel the cancel action and a reason, pause, resume and close the actions of those names on a type with an execution part; close needs a reason. The system's steps answer 400 `INVALID_STEP`; a step the status does not allow too; a rule of the type or a document below answers 400 with its reason; a stale `expectVersion` 409. The submit and the cancel of a journal entry of more than 100 lines answer 202 `{ queued }`: the step is fired by a background job as the caller, and the caller gets an Inbox notice when it ends." +
          RECEIPT_NOTE,
        operationId: 'fireDocumentTransition',
        responses: {
          '200': dataResponse(
            z.object({
              status: z.string(),
              lifecycleVersion: z.number(),
              notices: z.array(
                z.object({
                  kind: z.literal('budget'),
                  data: z.record(z.string(), z.unknown()),
                }),
              ),
            }),
          ),
          '202': dataResponse(
            z.object({
              queued: z.object({
                id: z.string(),
                status: z.enum(['queued', 'finished', 'failed']),
                action: z.enum(['submit', 'cancel']),
                alreadyQueued: z.boolean(),
              }),
            }),
          ),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', StepParams),
      apiValidator('json', StepInput),
      async (context) => {
        const { type, id, transition } = context.req.valid('param');
        const input = context.req.valid('json');
        const { caller, receipt } = keyed(context);
        // What the step says and does not keep (a budget set to `Warn`, as ERPNext's msgprint) goes back in this answer only.
        // An entry of more than 100 lines is submitted and cancelled in the background (`queue_submission`): the answer is 202 and the
        // person is told how it ended (`server/documents/submission-queue.ts`).
        const queue = app.container.has(submissionQueueServiceToken)
          ? app.container.resolve(submissionQueueServiceToken)
          : undefined;
        const { result: fired, notices } = await translate(() =>
          collectStepNotices(() =>
            queue
              ? queue.fire(caller, type, id, transition, input, () =>
                  documents().transition(
                    caller,
                    type,
                    id,
                    transition,
                    input,
                    receipt,
                  ),
                )
              : documents()
                  .transition(caller, type, id, transition, input, receipt)
                  .then((done) => ({ done })),
          ),
        );
        markReplayed(context, receipt);
        if ('queued' in fired)
          return context.json({ data: { queued: fired.queued } }, 202);
        return context.json({ data: { ...fired.done, notices } });
      },
    );

    router.post(
      '/documents/:type/records/:id/duplicate',
      describeRoute({
        tags: ['Documents'],
        summary: 'Duplicate a document',
        description:
          'A new record with the fields the caller may write and the lines of this one: a new number, Nháp, the caller as owner in their unit, the current parameters and no source. Needs duplicate on this record and create on the type.' +
          RECEIPT_NOTE,
        operationId: 'duplicateDocument',
        responses: {
          '201': dataResponse(DocumentRecordSchema),
          ...conflict,
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const { caller, receipt } = keyed(context);
        const record = await translate(() =>
          documents().duplicate(caller, type, id, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: record }, 201);
      },
    );

    router.get(
      '/documents/:type/records/:id/amendDraft',
      describeRoute({
        tags: ['Documents'],
        summary: 'What the form of Sửa đổi opens with',
        description:
          "Frappe's Amend (`form.js` amend_doc) opens a new form that copies a cancelled document and saves nothing. This is that copy: the values and lines without the number, the cancelled document's number and the name the amendment will take (the same with -1, -2 for an amendment of an amendment). Saving is a create with `amendedFrom` set to the cancelled document's id. Needs duplicate on this record and create on the type; 403 for a document that is not cancelled, 409 `ALREADY_AMENDED`.",
        operationId: 'amendDraftDocument',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', RecordParams),
      async (context) => {
        const { type, id } = context.req.valid('param');
        const draft = await translate(() =>
          documents().amendDraft(callerOf(context), type, id),
        );
        return context.json({ data: draft });
      },
    );

    return router;
  });
