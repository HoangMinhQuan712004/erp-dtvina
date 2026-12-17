import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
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

import { depreciationEntryDraft } from '../accounting/asset-depreciation-draft.js';
import { ASSET } from '../accounting/asset-types.js';
import { readCompany } from '../accounting/company.js';
import {
  assertReversible,
  reversalInput,
} from '../accounting/journal-build.js';
import { outstandingForWriteOff } from '../accounting/journal-fill.js';
import {
  referenceChoices,
  referenceOutstanding,
} from '../accounting/journal-reference-options.js';
import { journalWarnings } from '../accounting/journal-rules.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_REFERENCE_TYPES,
  JOURNAL_TYPE,
} from '../accounting/journal-types.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Params = z.object({ id: z.string().min(1).max(64) }).strict();
const DepreciationDraftQuery = z
  .object({ asset: z.string().min(1).max(64) })
  .strict();
const ReverseBody = z.object({ postingDate: day.optional() }).strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const LinkSchema = z
  .object({ id: z.string(), number: z.string().nullable(), status: z.string() })
  .nullable();
const OutstandingQuery = z
  .object({
    basedOn: z.enum(['receivable', 'payable']),
    writeOffAmount: z.coerce.number().finite().min(0).optional(),
  })
  .strict();
const OutstandingSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      number: z.string().nullable(),
      postingDate: z.string().nullable(),
      party: z.string(),
      partyName: z.string().nullable(),
      account: z.string(),
      outstanding: z.number(),
      currency: z.string(),
      bookValue: z.number(),
      exchangeRate: z.number(),
    }),
  ),
  /** More invoices matched than the 500 returned. */
  truncated: z.boolean(),
});
const ReferenceType = z.enum(JOURNAL_REFERENCE_TYPES);
const ReferenceChoicesQuery = z
  .object({
    type: ReferenceType,
    account: z.string().max(64).optional(),
    party: z.string().max(64).optional(),
    costCenter: z.string().max(64).optional(),
    search: z.string().max(200).optional(),
    ids: z.string().max(4000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const ReferenceChoicesSchema = z.array(
  z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    active: z.boolean(),
    postingDate: z.string().nullable(),
    outstanding: z.number().nullable(),
  }),
);
const ReferenceOutstandingQuery = z
  .object({
    type: ReferenceType,
    id: z.string().min(1).max(64),
    account: z.string().max(64).optional(),
    party: z.string().max(64).optional(),
  })
  .strict();
const ReferenceOutstandingSchema = z
  .object({
    side: z.enum(['debit', 'credit']),
    amount: z.number(),
    partyType: z.enum(['customer', 'supplier']).optional(),
    party: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
  })
  .nullable();
const ReversalSchema = z.object({
  /** The entry this one reverses. */
  reversalOf: LinkSchema,
  /** The live entry that reverses this one. */
  reversedBy: LinkSchema,
});
const WarningsSchema = z.object({
  warnings: z.array(
    z.object({
      reason: z.enum(['ADVANCE_NOT_MARKED', 'ADVANCE_ACCOUNT']),
      line: z.number().optional(),
      account: z.string().optional(),
      accounts: z.array(z.string()).optional(),
    }),
  ),
});

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * The two things the journal entry does that are not the generic document routes (`/api/documents/journalEntry/...` makes, edits,
 * submits and cancels it). Mounting authenticates nothing: each route installs `auth.required()` and its own check.
 *
 * - `POST /api/accounting/journalEntries/:id/reverse`: "Đảo bút toán" (`make_reverse_journal_entry`): a new draft with Nợ and Có
 *   swapped and `reversalOf` set; needs `create` on the type and view of the entry.
 * - `GET /api/accounting/journalEntries/:id/warnings`: what ERPNext only says (`msgprint`), refusing nothing.
 * - `GET /api/accounting/journalEntries/:id/reversal`: the entry that reverses this one and the one this reverses, for "Liên quan".
 */
export const journalEntryRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const type = () =>
      app.container.resolve(documentRegistryToken).get(JOURNAL_TYPE);
    const database = () => app.container.resolve(databaseManagerToken);

    /** The saved entry and its lines, read by someone who may see it. */
    const read = async (context: Context, id: string) => {
      const caller = callerOf(context);
      await translate(() =>
        app.container
          .resolve(documentServiceToken)
          .get(caller, JOURNAL_TYPE, id),
      );
      const connection = database().connection();
      const header = await connection.query
        .selectFrom(JOURNAL_COLLECTION)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      if (!header)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'RECORD_NOT_FOUND',
          domain: 'accounting',
          message: `The journal entry ${id} does not exist.`,
        });
      const rows = await connection.query
        .selectFrom(JOURNAL_LINES_COLLECTION)
        .selectAll()
        .where('documentId', '=', id)
        .orderBy('sort')
        .orderBy('id')
        .execute<Record<string, unknown>>();
      return { caller, header, rows };
    };

    const may = async (context: Context, action: string): Promise<void> => {
      const registered = type();
      if (!registered)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'TYPE_NOT_FOUND',
          domain: 'accounting',
          message: 'The journal entry type is not registered.',
        });
      const decision = await authzOf(context).authorize({
        resource: { type: 'composite', id: registered.compositeId },
        action,
      });
      if (decision.effect === 'deny')
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${JOURNAL_TYPE}.`,
        });
    };

    router.get(
      '/accounting/journalEntries/:id/reversalDraft',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The unsaved reversal of a journal entry',
        description:
          'What `reverse_journal_entry` opens (`make_reverse_journal_entry`): the values and lines of a new journal entry that reverses an approved one, Nợ and Có of every line swapped, `reversalOf` pointing back at it. Nothing is saved; the person saves the form. 400 `ACCOUNTING_JE_REVERSAL_*` when the entry is not approved, is itself a reversal, or already has one. Needs create on the journal entry type and view of this entry.',
        operationId: 'getJournalReversalDraft',
        responses: {
          '200': dataResponse(z.object({}).passthrough()),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'create');
        const { header, rows } = await read(context, id);
        await translate(() =>
          assertReversible(database().connection(), id, false),
        );
        return context.json({ data: reversalInput(header, rows) });
      },
    );

    router.get(
      '/accounting/journalEntries/depreciationDraft',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The unsaved depreciation entry of an asset',
        description:
          "What `Create > Depreciation Entry` of an asset opens (asset `mapper.make_journal_entry`): the values and two lines of a new journal entry of type Depreciation Entry, the depreciation expense account (the asset's cost centre, else the company's depreciation cost centre) and the accumulated depreciation account, both naming the asset, no amount. Nothing is saved; the person types the figure and saves the form. 400 `ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING` when neither the asset category nor the company has the accounts. Needs create on the journal entry type and view of the asset.",
        operationId: 'getJournalDepreciationDraft',
        responses: {
          '200': dataResponse(z.object({}).passthrough()),
          ...errors,
        },
      }),
      apiValidator('query', DepreciationDraftQuery),
      async (context) => {
        const { asset } = context.req.valid('query');
        await may(context, 'create');
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .get(callerOf(context), ASSET, asset),
        );
        return context.json({
          data: await translate(() =>
            depreciationEntryDraft(database().connection(), asset),
          ),
        });
      },
    );

    router.post(
      '/accounting/journalEntries/:id/reverse',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Reverse a journal entry',
        description:
          "Makes a new draft journal entry that reverses an approved one: Nợ and Có of every line swapped, `reversalOf` pointing back at it, the posting date the original's unless `postingDate` is sent. 400 `ACCOUNTING_JE_REVERSAL_*` when the entry is not approved, is itself a reversal, or already has one (one reversal for each entry). Needs create on the journal entry type and view of this entry." +
          RECEIPT_NOTE,
        operationId: 'reverseJournalEntry',
        responses: {
          '201': dataResponse(z.object({ id: z.string() }).passthrough()),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', ReverseBody),
      async (context) => {
        const { id } = context.req.valid('param');
        const body = context.req.valid('json');
        await may(context, 'create');
        const { caller, header, rows } = await read(context, id);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const input = reversalInput(header, rows, body.postingDate);
        const created = await translate(() =>
          app.container.resolve(documentServiceToken).create(
            caller,
            JOURNAL_TYPE,
            input,
            undefined,
            undefined,
            receiptCall(receipt, {
              operation: `accounting.journalEntry.reverse:${id}`,
              input: body,
              authorize: () => may(context, 'create'),
            }),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: created }, 201);
      },
    );

    router.get(
      '/accounting/journalEntries/outstandingInvoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The invoices a write-off entry settles',
        description:
          'The approved invoices that still owe something (`get_outstanding_invoices`): sales invoices when `basedOn` is `receivable`, purchase invoices when `payable`, each with at most `writeOffAmount` outstanding when that is above 0, the oldest first, up to 500 (`truncated` says there were more). A debt in another currency comes with `currency`, `outstanding` in it, and `bookValue`/`exchangeRate`, the company-currency value the books hold. Needs create on the journal entry type.',
        operationId: 'listJournalOutstandingInvoices',
        responses: { '200': dataResponse(OutstandingSchema), ...errors },
      }),
      apiValidator('query', OutstandingQuery),
      async (context) => {
        const { basedOn, writeOffAmount } = context.req.valid('query');
        await may(context, 'create');
        return context.json({
          data: await outstandingForWriteOff(
            database().connection(),
            basedOn,
            writeOffAmount ?? 0,
          ),
        });
      },
    );

    router.get(
      '/accounting/journalEntries/referenceChoices',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The vouchers a journal entry line may refer to',
        description:
          'The choices of the "Chứng từ tham chiếu" cell, filtered as ERPNext\'s `reference_name_query`: for an invoice the approved ones that still owe something on the same receivable or payable `account`, the same `party` and a `costCenter` of the line or none; for a journal entry (`get_against_jv`) the approved ones with a line on `account` that names no reference and the same party; for a payment entry the approved ones of `party`. Orders are not made yet and give none. `ids` (comma-separated) names the values a form carries, in use or not; `search` matches the number. Needs create on the journal entry type.',
        operationId: 'listJournalReferenceChoices',
        responses: { '200': dataResponse(ReferenceChoicesSchema), ...errors },
      }),
      apiValidator('query', ReferenceChoicesQuery),
      async (context) => {
        const query = context.req.valid('query');
        await may(context, 'create');
        return context.json({
          data: await referenceChoices(database().connection(), {
            type: query.type,
            account: query.account,
            party: query.party,
            costCenter: query.costCenter,
            search: query.search,
            ids: query.ids
              ?.split(',')
              .map((item) => item.trim())
              .filter(Boolean)
              .slice(0, 100),
            limit: query.limit ?? 20,
          }),
        });
      },
    );

    router.get(
      '/accounting/journalEntries/referenceOutstanding',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What choosing a referenced voucher fills into the line',
        description:
          "ERPNext's `get_outstanding`: for an invoice the amount it still owes, the side it goes on (a sales invoice that owes: Có; a purchase invoice: Nợ; a negative balance swaps them), the party and the due date; for a journal entry the unreferenced Nợ minus Có of `account` (and `party`), on the opposite side. Null for any other type. Needs create on the journal entry type.",
        operationId: 'getJournalReferenceOutstanding',
        responses: {
          '200': dataResponse(ReferenceOutstandingSchema),
          ...errors,
        },
      }),
      apiValidator('query', ReferenceOutstandingQuery),
      async (context) => {
        const query = context.req.valid('query');
        await may(context, 'create');
        return context.json({
          data: await referenceOutstanding(database().connection(), query),
        });
      },
    );

    router.get(
      '/accounting/journalEntries/:id/warnings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The cautions on a journal entry',
        description:
          "What ERPNext shows as a message and does not refuse: a customer credited or a supplier debited with no invoice or entry named and `isAdvance` left at No (`ADVANCE_NOT_MARKED`, with the 1-based `line`), and the use of the company's default advance accounts, whose entries cannot be reconciled (`ADVANCE_ACCOUNT`). Needs view of the entry.",
        operationId: 'getJournalEntryWarnings',
        responses: { '200': dataResponse(WarningsSchema), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'view');
        const { rows } = await read(context, id);
        const company = await readCompany(database().connection());
        const advance = [
          company.defaultAdvanceReceivedAccount,
          company.defaultAdvancePaidAccount,
        ].filter((account): account is string => !!account);
        return context.json({
          data: { warnings: journalWarnings(rows, advance) },
        });
      },
    );

    router.get(
      '/accounting/journalEntries/:id/reversal',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The reversal of a journal entry, and the entry it reverses',
        description:
          'For the "Liên quan" of a journal entry: `reversalOf`, the entry this one reverses, and `reversedBy`, the entry that reverses this one (a cancelled reversal does not count), each with its number and status, or null. An entry the caller may not open is left out, as the chain of the record page does. Needs view of this entry.',
        operationId: 'getJournalEntryReversal',
        responses: { '200': dataResponse(ReversalSchema), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'view');
        const { caller, header } = await read(context, id);
        const documents = app.container.resolve(documentServiceToken);
        const connection = database().connection();
        const pick = async (
          row: Record<string, unknown> | undefined,
        ): Promise<z.infer<typeof LinkSchema>> => {
          if (!row) return null;
          const key = String(row.id);
          return (await documents.canView(caller, JOURNAL_TYPE, key))
            ? {
                id: key,
                number: typeof row.number === 'string' ? row.number : null,
                status: String(row.status),
              }
            : null;
        };
        const original =
          typeof header.reversalOf === 'string' && header.reversalOf
            ? await connection.query
                .selectFrom(JOURNAL_COLLECTION)
                .select(['id', 'number', 'status'])
                .where('id', '=', header.reversalOf)
                .executeTakeFirst<Record<string, unknown>>()
            : undefined;
        const reversing = await connection.query
          .selectFrom(JOURNAL_COLLECTION)
          .select(['id', 'number', 'status'])
          .where('reversalOf', '=', id)
          .where('status', '!=', 'cancelled')
          .executeTakeFirst<Record<string, unknown>>();
        return context.json({
          data: {
            reversalOf: await pick(original),
            reversedBy: await pick(reversing),
          },
        });
      },
    );

    return router;
  });
