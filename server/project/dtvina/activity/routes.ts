import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { documentServiceToken } from '../../../documents/service.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { CUSTOMER } from '../customer/profile.js';
import {
  ACTIVITY_KINDS,
  ACTIVITY_PAPERS,
  ACTIVITY_STATUSES,
  LEAST_MINUTES,
  MOST_MINUTES,
} from './kinds.js';
import { ActivityService } from './service.js';

const id = z.string().min(1).max(64);
const day = z.iso.date();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);

const Params = z.object({ id }).strict();
const ListQuery = z
  .object({
    from: day.optional(),
    to: day.optional(),
    customerId: id.optional(),
  })
  .strict();
const words = z.string().trim().max(4000).nullish();
const minutes = z.number().int().min(LEAST_MINUTES).max(MOST_MINUTES).nullish();
/** The appointment made at once from the next step and its day. */
const next = z
  .object({ kind: z.enum(ACTIVITY_KINDS), day, time })
  .strict()
  .nullish();
const Input = z
  .object({
    customerId: id,
    salesUserId: id.nullish(),
    kind: z.enum(ACTIVITY_KINDS),
    day,
    time,
    place: z.string().trim().max(255).nullish(),
    content: z.string().trim().min(1).max(4000),
    minutes,
    status: z.enum(['planned', 'done']).optional(),
    result: words,
    nextStep: words,
    nextDay: day.nullish(),
    quotationId: id.nullish(),
    salesOrderId: id.nullish(),
    contractId: id.nullish(),
    next,
  })
  .strict();
const Done = z
  .object({
    result: z.string().trim().min(1).max(4000),
    day,
    time,
    minutes,
    nextStep: words,
    nextDay: day.nullish(),
    next,
  })
  .strict();
/** A file of the core has a uuid; PostgreSQL answers anything else with an error. */
const Files = z.object({ fileIds: z.array(z.uuid()).min(1).max(10) }).strict();
const PaperQuery = z
  .object({
    paper: z.enum(ACTIVITY_PAPERS),
    customerId: id,
    search: z.string().max(100).optional(),
    ids: z.string().max(6500).optional(),
  })
  .strict();
const OptionQuery = z
  .object({
    search: z.string().max(100).optional(),
    ids: z.string().max(6500).optional(),
  })
  .strict();

const Paper = z
  .object({ id: z.string(), number: z.string().nullable() })
  .nullable();
const Shown = z.object({
  id: z.string(),
  code: z.string(),
  customerId: z.string(),
  customerName: z.string(),
  salesUserId: z.string(),
  salesUserName: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  day: z.string(),
  time: z.string(),
  minutes: z.number().nullable(),
  place: z.string().nullable(),
  content: z.string(),
  status: z.enum(ACTIVITY_STATUSES),
  result: z.string().nullable(),
  nextStep: z.string().nullable(),
  nextDay: z.string().nullable(),
  papers: z.object({ quotation: Paper, salesOrder: Paper, contract: Paper }),
  files: z.array(
    z.object({ id: z.string(), name: z.string(), size: z.number() }),
  ),
  canEdit: z.boolean(),
  canPlan: z.boolean(),
});
const Option = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  active: z.boolean(),
});

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

export const activityRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const PATH = '/dtv/activities';
    const documents = () => app.container.resolve(documentServiceToken);
    const service = () =>
      new ActivityService(
        app.container.resolve(databaseManagerToken).connection(),
        documents(),
      );
    router.use(PATH, auth.required(), authz.middleware());
    router.use(`${PATH}/*`, auth.required(), authz.middleware());
    router.get(
      PATH,
      describeRoute({
        tags: ['Sales'],
        summary: 'Work planned and done with customers',
        description:
          'Latest first, 1000 at most, between two days or of one customer. Only the work with customers the caller may open.',
        operationId: 'listDtvActivities',
        responses: { '200': dataResponse(z.array(Shown)), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().list(callerOf(context), context.req.valid('query')),
          ),
        }),
    );
    router.get(
      `${PATH}/customers`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Customers to plan work with',
        description:
          'Twenty of the active customers the caller may open, by name; `ids` names chosen ones.',
        operationId: 'listDtvActivityCustomers',
        responses: { '200': dataResponse(z.array(Option)), ...errors },
      }),
      apiValidator('query', OptionQuery),
      async (context) => {
        const { search, ids } = context.req.valid('query');
        return context.json({
          data: await translate(() =>
            service().customers(callerOf(context), {
              search: search?.trim() ?? '',
              ids: ids?.split(',').filter(Boolean),
            }),
          ),
        });
      },
    );
    router.get(
      `${PATH}/people`,
      describeRoute({
        tags: ['Sales'],
        summary: 'People who may be in charge of the work',
        description:
          'Twenty enabled people by name; `ids` names chosen ones. Needs view on customers.',
        operationId: 'listDtvActivityPeople',
        responses: { '200': dataResponse(z.array(Option)), ...errors },
      }),
      apiValidator('query', OptionQuery),
      async (context) => {
        const { search, ids } = context.req.valid('query');
        const people = await translate(() =>
          documents().refOptions(callerOf(context), CUSTOMER, 'ownerId', {
            search,
            ids: ids?.split(',').filter(Boolean),
          }),
        );
        return context.json({
          data: people.map((person) => ({
            id: person.id,
            name: person.name,
            code: '',
            active: true,
          })),
        });
      },
    );
    router.get(
      `${PATH}/papers`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Quotations, sales orders or contracts of a customer',
        description:
          'Twenty of those of the customer the caller may open, latest first; `ids` names chosen ones.',
        operationId: 'listDtvActivityPapers',
        responses: { '200': dataResponse(z.array(Option)), ...errors },
      }),
      apiValidator('query', PaperQuery),
      async (context) => {
        const { paper, customerId, search, ids } = context.req.valid('query');
        return context.json({
          data: await translate(() =>
            service().papers(callerOf(context), paper, {
              customerId,
              search: search?.trim() ?? '',
              ids: ids?.split(',').filter(Boolean),
            }),
          ),
        });
      },
    );
    router.post(
      PATH,
      describeRoute({
        tags: ['Sales'],
        summary: 'Plan work with a customer, or keep work done',
        description:
          'Needs update on the customer. The caller is in charge when nobody is named. Work already done needs its result, and may make the next appointment at once.',
        operationId: 'createDtvActivity',
        responses: { '201': dataResponse(Shown), ...errors },
      }),
      apiValidator('json', Input),
      async (context) =>
        context.json(
          {
            data: await translate(() =>
              service().create(callerOf(context), context.req.valid('json')),
            ),
          },
          201,
        ),
    );
    router.patch(
      `${PATH}/:id`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Change a plan',
        description:
          'Every value is sent. Needs update on the customer, or to be the person in charge; refused once done or cancelled.',
        operationId: 'updateDtvActivity',
        responses: { '200': dataResponse(Shown), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Input),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().update(
              callerOf(context),
              context.req.valid('param').id,
              context.req.valid('json'),
            ),
          ),
        }),
    );
    router.post(
      `${PATH}/:id/done`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Say what came of a plan',
        description:
          'The result is required, and the day is today or before. Rights as for changing the plan; making the next appointment at once needs update on the customer.',
        operationId: 'finishDtvActivity',
        responses: { '200': dataResponse(Shown), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Done),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().finish(
              callerOf(context),
              context.req.valid('param').id,
              context.req.valid('json'),
            ),
          ),
        }),
    );
    router.post(
      `${PATH}/:id/files`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Keep files with a piece of work',
        description:
          'The files are those of its customer, sent there first. Needs update on the customer, or to be the person in charge; also once done.',
        operationId: 'addDtvActivityFiles',
        responses: { '200': dataResponse(Shown), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Files),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().addFiles(
              callerOf(context),
              context.req.valid('param').id,
              context.req.valid('json').fileIds,
            ),
          ),
        }),
    );
    router.post(
      `${PATH}/:id/cancel`,
      describeRoute({
        tags: ['Sales'],
        summary: 'Cancel a plan',
        description: 'Rights as for changing the plan.',
        operationId: 'cancelDtvActivity',
        responses: { '200': dataResponse(Shown), ...errors },
      }),
      apiValidator('param', Params),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().cancel(callerOf(context), context.req.valid('param').id),
          ),
        }),
    );
    return router;
  });
