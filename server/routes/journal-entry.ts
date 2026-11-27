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

import { readCompany } from '../accounting/company.js';
import { reversalInput } from '../accounting/journal-build.js';
import { journalWarnings } from '../accounting/journal-rules.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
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
const ReverseBody = z.object({ postingDate: day.optional() }).strict();
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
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
 */
export const journalEntryRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const type = () => app.container.resolve(documentRegistryToken).get(JOURNAL_TYPE);
    const database = () => app.container.resolve(databaseManagerToken);

    /** The saved entry and its lines, read by someone who may see it. */
    const read = async (context: Context, id: string) => {
      const caller = callerOf(context);
      await translate(() =>
        app.container.resolve(documentServiceToken).get(caller, JOURNAL_TYPE, id),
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

    router.post(
      '/accounting/journalEntries/:id/reverse',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Reverse a journal entry',
        description:
          'Makes a new draft journal entry that reverses an approved one: Nợ and Có of every line swapped, `reversalOf` pointing back at it, the posting date the original\'s unless `postingDate` is sent. 400 `ACCOUNTING_JE_REVERSAL_*` when the entry is not approved, is itself a reversal, or already has one (one reversal for each entry). Needs create on the journal entry type and view of this entry.' +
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
      '/accounting/journalEntries/:id/warnings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The cautions on a journal entry',
        description:
          'What ERPNext shows as a message and does not refuse: a customer credited or a supplier debited with no invoice or entry named and `isAdvance` left at No (`ADVANCE_NOT_MARKED`, with the 1-based `line`), and the use of the company\'s default advance accounts, whose entries cannot be reconciled (`ADVANCE_ACCOUNT`). Needs view of the entry.',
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

    return router;
  });
