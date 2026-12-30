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
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { text } from '../../../accounting/records.js';
import {
  documentServiceToken,
  type DocumentCaller,
  type DocumentService,
} from '../../../documents/service.js';
import { callerOf } from '../../../routes/documents.js';

type Row = Record<string, unknown>;

export const CUSTOMER = 'customer';
const PROFILES = 'dtvCustomerProfiles';

/** Đang giao dịch, Tiềm năng, Ngừng. */
export const STANDINGS = ['trading', 'prospect', 'stopped'] as const;

const Profile = z
  .object({
    shortName: z.string().trim().max(100).nullable(),
    grade: z.number().int().min(1).max(5).nullable(),
    standing: z.enum(STANDINGS).nullable(),
  })
  .strict();
export type CustomerProfile = z.infer<typeof Profile>;

/** Refuses who may not open the customer as if it were not there. */
export async function assertCustomerSeen(
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
): Promise<void> {
  if (!(await documents.canView(caller, CUSTOMER, id)))
    throw new ApiError({
      status: 'NOT_FOUND',
      reason: 'DOC_NOT_FOUND',
      domain: 'documents',
      message: 'There is no such customer.',
    });
}

export const mayChangeCustomer = (
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
): Promise<boolean> =>
  documents.canAct(caller, documents.type(CUSTOMER), id, 'update');

async function profileOf(
  connection: DatabaseConnection,
  id: string,
): Promise<CustomerProfile> {
  const [row] = await connection.query
    .selectFrom(PROFILES)
    .select(['shortName', 'grade', 'standing'])
    .where('id', '=', id)
    .execute<Row>();
  return {
    shortName: text(row?.shortName),
    grade: row?.grade ? Number(row.grade) : null,
    standing: STANDINGS.find((one) => one === row?.standing) ?? null,
  };
}

/** The short names of these customers, for the calendar; a customer without one is left out. */
export async function shortNamesOf(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await connection.query
    .selectFrom(PROFILES)
    .select(['id', 'shortName'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  return new Map(
    rows.flatMap((row): [string, string][] => {
      const name = text(row.shortName);
      return name ? [[String(row.id), name]] : [];
    }),
  );
}

export const profileRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const PATH = '/dtv/customers/:id';
    const Params = z.object({ id: z.string().min(1).max(64) }).strict();
    const answer = dataResponse(Profile.extend({ canEdit: z.boolean() }));
    const errors = {
      '400': apiErrorResponse(400),
      '401': apiErrorResponse(401),
      '403': apiErrorResponse(403),
      '404': apiErrorResponse(404),
    };
    const documents = () => app.container.resolve(documentServiceToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    router.use(PATH, auth.required(), authz.middleware());
    router.get(
      PATH,
      describeRoute({
        tags: ['Sales'],
        summary: 'Short name, grade and standing of a customer',
        description:
          'What DT Vina keeps beside the customer record; every value is null until somebody writes it. Needs view on the customer.',
        operationId: 'getDtvCustomerProfile',
        responses: { '200': answer, ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        await assertCustomerSeen(documents(), caller, id);
        return context.json({
          data: {
            ...(await profileOf(database(), id)),
            canEdit: await mayChangeCustomer(documents(), caller, id),
          },
        });
      },
    );
    router.put(
      PATH,
      describeRoute({
        tags: ['Sales'],
        summary: 'Write the short name, grade and standing of a customer',
        description: 'Needs update on this customer.',
        operationId: 'putDtvCustomerProfile',
        responses: { '200': answer, ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Profile),
      async (context) => {
        const { id } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        await assertCustomerSeen(documents(), caller, id);
        if (!(await mayChangeCustomer(documents(), caller, id)))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You may not change this customer.',
          });
        const now = new Date();
        const values = {
          shortName: body.shortName || null,
          grade: body.grade,
          standing: body.standing,
          updatedById: caller.userId,
          updatedAt: now,
        };
        await database().transaction(async (tx) => {
          const held = await tx.query
            .selectFrom(PROFILES)
            .select(['id'])
            .where('id', '=', id)
            .execute<Row>();
          if (held.length)
            await tx.query
              .updateTable(PROFILES)
              .set(values)
              .where('id', '=', id)
              .execute();
          else
            await tx.query
              .insertInto(PROFILES)
              .values({ id, ...values, createdAt: now })
              .execute();
        });
        return context.json({
          data: { ...(await profileOf(database(), id)), canEdit: true },
        });
      },
    );
    return router;
  });
