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
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { getTaxTemplate, partyTaxCategory } from '../accounting/tax-rules.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};

const Query = z
  .object({
    partyType: z.enum(['customer', 'supplier']),
    party: z.string().min(1).max(64),
    postingDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    // Sent (even empty) when the voucher has its own tax category, which then replaces the party's.
    taxCategory: z.string().max(64).optional(),
  })
  .strict();

const Result = z.object({
  taxesAndCharges: z.string().nullable(),
  taxCategory: z.string().nullable(),
  rule: z.string().nullable(),
  keysMatched: z.number(),
});

/**
 * The taxes and charges template a tax rule picks for a party (`get_party_details` and `set_taxes`, party.py 165 to 178 and 842 to
 * 888, which `get_tax_template` of tax_rule.py serves). A voucher form asks it when the party, the tax category or the date
 * changes; pushing the template into the tax table only while the person has not edited it is the form's rule, not this route's.
 * Mounting authenticates nothing: the route installs `auth.required()` and asks the person's roles for the voucher it serves.
 */
export const accountingTaxRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/taxTemplate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The taxes and charges template a tax rule picks for a party',
        description:
          'Of the rules that apply, the one that matches the most of the customer (or supplier), the tax category and the customer group (or supplier group) wins, then the higher priority, then the older rule (`get_tax_template`). `taxCategory` defaults to the party\'s own. `taxesAndCharges` is null when no rule applies or the chosen template is turned off (no second rule is tried). Needs create or update on the sales invoice (for a customer) or purchase invoice (for a supplier): 403 `ACTION_DENIED` otherwise. 400 `ACCOUNTING_TAX_PARTY_NOT_FOUND` when the party does not exist.',
        operationId: 'getAccountingTaxTemplate',
        responses: { '200': dataResponse(Result), ...errors },
      }),
      apiValidator('query', Query),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const type = query.partyType === 'customer' ? 'sales' : 'purchase';
        const voucher = app.container
          .resolve(documentRegistryToken)
          .get(type === 'sales' ? 'salesInvoice' : 'purchaseInvoice');
        const documents = app.container.resolve(documentServiceToken);
        const may =
          voucher &&
          ((await documents.roleScope(caller, voucher, 'create')) !== false ||
            (await documents.roleScope(caller, voucher, 'update')) !== false);
        if (!may)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not make this voucher.',
          });
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const party = await partyTaxCategory(connection, type, query.party);
        if (!party.found)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ACCOUNTING_TAX_PARTY_NOT_FOUND',
            domain: 'accounting',
            message: 'The party does not exist.',
            fieldViolations: [
              { field: 'party', description: 'No such party.' },
            ],
          });
        const taxCategory =
          query.taxCategory === undefined
            ? party.taxCategory
            : query.taxCategory || null;
        const choice = await getTaxTemplate(connection, {
          type,
          party: query.party,
          partyGroup: party.group,
          taxCategory,
          postingDate: query.postingDate ?? null,
        });
        return context.json({
          data: {
            taxesAndCharges: choice.template,
            taxCategory,
            rule: choice.rule,
            keysMatched: choice.keysMatched,
          },
        });
      },
    );

    return router;
  });
