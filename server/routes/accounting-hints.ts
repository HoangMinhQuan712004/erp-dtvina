import { featuresServiceToken } from '../features/service.js';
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
import { Hono } from 'hono';
import { z } from 'zod';

import { INHERITED_TYPES } from '../accounting/inherited.js';
import { accountingServiceToken } from '../accounting/service.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];

const Query = z
  .object({
    type: z.enum(INHERITED_TYPES),
    /** The party's group, the item's group; a group's own parent group. */
    group: z.string().min(1).max(64).optional(),
  })
  .strict();

const Hint = z.union([
  z.object({
    kind: z.literal('record'),
    catalog: z.string(),
    id: z.string(),
    text: z.string(),
    from: z.enum(['group', 'company']),
    fromName: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('amount'),
    amount: z.string(),
    from: z.enum(['group', 'company']),
    fromName: z.string().nullable(),
  }),
]);

const InheritedSchema = z.object({
  fields: z.record(z.string(), Hint),
  showAdvanceAccount: z.boolean(),
  showOverdueThreshold: z.boolean(),
});

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const LinkedParams = z
  .object({
    type: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,63}$/u),
    // `<line>.<field>` names a dynamic link of a line table (the party of a journal entry line).
    field: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9]{0,63}(\.[A-Za-z][A-Za-z0-9]{0,63})?$/u),
  })
  .strict();
const LinkedQuery = z
  .object({
    /** The catalog the type field holds now (`customer` when `partyType` is customer). */
    target: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,63}$/u),
    search: z.string().max(100).optional(),
    ids: z.string().max(7000).optional(),
  })
  .strict();

/** A hint keeps its value and says it comes from the company or from nowhere a person can open. */
const withoutGroupNames = <T extends Record<string, object>>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, hint]) => [
      name,
      'fromName' in hint ? { ...hint, fromName: null } : hint,
    ]),
  );

/**
 * Two reads that help an accounting form:
 *
 * `GET /api/accounting/inherited`: what the empty accounting cells of a customer, supplier, item or group fall back to, so the
 * form can say where the value will come from. Read only. Mounting authenticates nothing: the route installs `auth.required()`
 * and asks the person's roles for view on the type it describes, as the catalog's own page does.
 */
export const accountingHintRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/inherited',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the empty accounting cells of a record take',
        description:
          "For a customer, customer group, supplier, supplier group, item or item group: the value each empty accounting cell falls back to and where it comes from (`from`: the group named by `fromName`, or the company), by field (`accounts.account`, `creditLimits.creditLimit`, `itemDefaults.incomeAccount`, `paymentTerms`, `defaultPriceList`). `group` is the record's group (the item group of an item; the parent of a group). Item defaults follow the item, the item group, the company (the `vf_` fields of Item Default). 403 `ACTION_DENIED` without view on `type`.",
        operationId: 'getAccountingInherited',
        responses: { '200': dataResponse(InheritedSchema), ...errors },
      }),
      apiValidator('query', Query),
      async (context) => {
        const { type, group } = context.req.valid('query');
        const caller = callerOf(context);
        await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .assertCanView(caller, type),
        );
        if (type === 'itemGroup' && group)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'INHERITED_GROUP_NOT_ALLOWED',
            domain: 'accounting',
            message: 'An item group takes its defaults from the company alone.',
            fieldViolations: [
              { field: 'group', description: 'Not for an item group.' },
            ],
          });
        const off = await app.container.resolve(featuresServiceToken).closed();
        // With Kế toán off there is no cell to say anything about; with Nhóm hàng off no group is named.
        if (off.has('accounting'))
          return context.json({
            data: {
              fields: {},
              showAdvanceAccount: false,
              showOverdueThreshold: false,
            },
          });
        const values = await app.container
          .resolve(accountingServiceToken)
          .inherited(type, group ?? null);
        return context.json({
          data:
            off.has('itemGroup') && type === 'item'
              ? { ...values, fields: withoutGroupNames(values.fields) }
              : values,
        });
      },
    );

    router.get(
      '/documents/:type/options/:field/linked',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags: ['Documents'],
        summary: 'Choices of a dynamic link field',
        description:
          'The records of the catalog `target` for a field that holds the id of a record of the catalog another field names (`party` of a bank account, by `partyType`; `<line>.<field>` for a line table, `accounts.party` of a journal entry): active ones by name, twenty at a time; `ids` (comma-separated, at most 100) names the values a form carries, in use or not. To anyone whose role may view the type, as the options of a catalog field are. 400 `FIELD_NOT_ALLOWED` when the field is no dynamic link, 400 `INVALID_VALUE` when `target` is not one it may name, 403 `ACTION_DENIED` without view on the type.',
        operationId: 'listDocumentLinkedOptions',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                code: z.string().nullable().optional(),
                active: z.boolean().optional(),
              }),
            ),
          ),
          ...errors,
        },
      }),
      apiValidator('param', LinkedParams),
      apiValidator('query', LinkedQuery),
      async (context) => {
        const { type, field } = context.req.valid('param');
        const { target, search, ids } = context.req.valid('query');
        const options = await translate(() =>
          app.container
            .resolve(documentServiceToken)
            .dynamicLinkOptions(callerOf(context), type, field, target, {
              search,
              ids: ids
                ?.split(',')
                .map((item) => item.trim())
                .filter(Boolean),
            }),
        );
        return context.json({ data: options });
      },
    );

    return router;
  });
