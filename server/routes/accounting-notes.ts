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
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import { AccountingError } from '../accounting/errors.js';
import { reportSourceRegistryToken } from '../accounting/financial/sources.js';
import { FINANCIAL_NOTE_TYPE } from '../accounting/notes/financial-note-type.js';
import { NoteService } from '../accounting/notes/note-service.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting financial statements'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const Id = z.object({ id: z.string().min(1).max(64) }).strict();
const anyData = z.any();
const Version = z.number().int().min(1);

/** A note someone else changed, or a final one, is a conflict (409) rather than a plain refusal. */
const conflicts = <T>(work: () => Promise<T>): Promise<T> =>
  work().catch((caught: unknown) => {
    if (
      caught instanceof AccountingError &&
      (caught.reason === 'ACCOUNTING_NOTE_STALE' ||
        caught.reason === 'ACCOUNTING_NOTE_FINAL')
    )
      throw new ApiError({
        status: 'ABORTED',
        reason: caught.reason,
        domain: 'accounting',
        message: caught.message,
      });
    throw caught;
  });

/**
 * The Thuyết minh (B09) of a fiscal year (bctc-bo-sung.md 2): `GET /accounting/notes/:id` is the note as the screen draws it (the figures of the
 * ledger beside what the person typed), the four writes change one part, one cell, or the state (Chốt, Mở lại). Reading needs
 * `accounting.reports` view and view of the record; writing needs update of the record's type; every write names the `version` it read
 * (409 `ACCOUNTING_NOTE_STALE` when someone changed the note since). Mounting authenticates nothing: each route installs `auth.required()`.
 */
export const accountingNoteRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () =>
      new NoteService({
        connection: () =>
          app.container.resolve(databaseManagerToken).connection(),
        registry: () => app.container.resolve(reportSourceRegistryToken),
        audit: () =>
          app.container.has(auditServiceToken)
            ? app.container.resolve(auditServiceToken)
            : undefined,
      });
    const reads = async (context: Context, id: string): Promise<void> => {
      const allowed = (
        context.var as unknown as { authz: AuthorizationContext }
      ).authz;
      if (
        !(await allowed.can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${REPORT_ACCESS.id} view.`,
        });
      await translate(() =>
        app.container
          .resolve(documentServiceToken)
          .get(callerOf(context), FINANCIAL_NOTE_TYPE, id),
      );
    };
    const writes = async (context: Context, id: string): Promise<string> => {
      await reads(context, id);
      const caller = callerOf(context);
      const type = app.container
        .resolve(documentRegistryToken)
        .get(FINANCIAL_NOTE_TYPE);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(caller, type, 'update')) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not change a note.',
        });
      return caller.userId;
    };

    router.get(
      '/accounting/notes/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'A Thuyết minh (B09) with its figures',
        description:
          'The note as the screen draws it: the rows of the form in order, each figure from the ledger (`auto`), typed (`manual`) or a sum (`total`), the typed parts, and the sums that disagree with a statement (`checks`). A final note answers the figures kept when it was made final. Needs `accounting.reports` view and view of the record.',
        operationId: 'getFinancialNote',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await reads(context, id);
        return context.json({
          data: await translate(() => service().view(id)),
        });
      },
    );

    const write = <B extends z.ZodType>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      body: B,
      run: (id: string, input: z.infer<B>, userId: string) => Promise<number>,
    ): void => {
      router.put(
        `/accounting/notes/:id/${path}`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description: `${description} Needs update of the record's type; 409 \`ACCOUNTING_NOTE_STALE\` for an old \`version\`, 409 \`ACCOUNTING_NOTE_FINAL\` for a final note.`,
          operationId,
          responses: {
            '200': dataResponse(z.object({ version: z.number() })),
            ...errors,
          },
        }),
        apiValidator('param', Id),
        apiValidator('json', body),
        async (context) => {
          const { id } = context.req.valid('param');
          const userId = await writes(context, id);
          const version = await translate(() =>
            conflicts(() =>
              run(id, context.req.valid('json' as never) as z.infer<B>, userId),
            ),
          );
          return context.json({ data: { version } });
        },
      );
    };
    write(
      'text',
      'Write a part of a Thuyết minh',
      'The words of one part of the form (`part` is its order); an empty text takes the part away.',
      'saveFinancialNoteText',
      z
        .object({
          part: z.number().int().min(1),
          text: z.string().max(20000),
          version: Version,
        })
        .strict(),
      (id, input, userId) =>
        service().saveText(id, input.part, input.text, input.version, userId),
    );
    write(
      'cell',
      'Write a typed figure of a Thuyết minh',
      'One cell the ledger cannot give (`rowKey` is the line, `column` the cell; column -1 is the name of a line the person names).',
      'saveFinancialNoteCell',
      z
        .object({
          rowKey: z.string().regex(/^\d+(\/[0-9A-Za-z.]+)?$/u),
          column: z.number().int().min(-1).max(20),
          amount: z.number().min(-1e15).max(1e15).nullable().optional(),
          name: z.string().max(255).nullable().optional(),
          version: Version,
        })
        .strict(),
      (id, input, userId) =>
        service().saveCell(
          id,
          input.rowKey,
          input.column,
          { amount: input.amount ?? null, name: input.name ?? null },
          input.version,
          userId,
        ),
    );
    write(
      'finalize',
      'Make a Thuyết minh final (Chốt)',
      'Keeps the figures as they are now, so the note of the next year reads them as "Đầu năm" and "Năm trước".',
      'finalizeFinancialNote',
      z.object({ version: Version }).strict(),
      (id, input, userId) => service().finalize(id, input.version, userId),
    );
    write(
      'reopen',
      'Reopen a final Thuyết minh (Mở lại)',
      'Makes a final note a draft again; the log keeps who did it.',
      'reopenFinancialNote',
      z.object({ version: Version }).strict(),
      (id, input, userId) => service().reopen(id, input.version, userId),
    );
    return router;
  });
