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

import {
  DUNNING_TYPE,
  dunningFromInvoice,
  paymentEntryOfDunning,
  resolveDunning,
} from '../accounting/dunning.js';
import {
  PAYMENT_REQUEST,
  makePaymentRequest,
  paymentEntryOfRequest,
} from '../accounting/payment-request.js';
import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const id = z.string().min(1).max(64);
const Id = z.object({ id }).strict();
const Draft = z.object({
  values: z.record(z.string(), z.unknown()),
  lines: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});
const Resolved = z.object({ dunningStatus: z.string() });
const FromInvoice = z.object({ salesInvoice: id }).strict();
const RequestQuery = z
  .object({
    referenceDoctype: z.enum(['salesInvoice', 'purchaseInvoice']),
    referenceName: id,
    schedules: z.string().max(2000).optional(),
    modeOfPayment: id.optional(),
    recipient: z.string().max(255).optional(),
    muteEmail: z.enum(['true', 'false']).optional(),
    phoneNumber: z.string().max(64).optional(),
  })
  .strict();

/**
 * The buttons of the dunning and of the payment request (B13): "Create dunning" on an overdue sales invoice (`create_dunning`),
 * "Resolve", "Create payment entry" on a dunning or a payment request (`get_payment_entry`, `make_payment_entry`), and "Request
 * payment" on an invoice (`make_payment_request`). The documents themselves are ordinary types saved, approved and cancelled
 * through `/api/documents/...`; these routes only make the values and rows to put in them. Mounting authenticates nothing: each
 * route installs `auth.required()` and asks for create (or update) on the document it makes (403 `ACTION_DENIED` without it).
 */
export const accountingRequestRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () => app.container.resolve(databaseManagerToken).connection();

    const may = async (
      context: Parameters<typeof callerOf>[0],
      typeKey: string,
      action: 'create' | 'update',
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(callerOf(context), type, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: 'You may not make this document.',
        });
    };

    router.get(
      '/accounting/dunnings/fromInvoice',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values and rows of a dunning for an overdue sales invoice',
        description:
          'What `create_dunning` makes: the rows are the invoice\'s schedule rows that are still owed and due before today (with one row the invoice\'s outstanding is the row\'s, with several the oldest are paid first), the type is the default dunning type. Save the answer through `POST /api/documents/dunning`. 400 `ACCOUNTING_DUNNING_INVOICE` for an invoice that is not approved, is a return or does not exist; 400 `ACCOUNTING_DUNNING_NO_OVERDUE` when nothing is overdue. Needs create on the dunning: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getDunningFromInvoice',
        responses: { '200': dataResponse(Draft), ...errors },
      }),
      apiValidator('query', FromInvoice),
      async (context) => {
        await may(context, DUNNING_TYPE, 'create');
        const query = context.req.valid('query');
        const data = await translate(() =>
          dunningFromInvoice(connection(), query.salesInvoice),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/dunnings/:id/paymentEntry',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values and rows of a receipt that pays a dunning',
        description:
          'What `get_payment_entry` makes of an approved dunning: one reference for each overdue instalment still owed, and one deduction of minus the unpaid interest and fee against the dunning\'s income account. Save it through `POST /api/documents/paymentEntry`. 400 `ACCOUNTING_DUNNING_DEDUCTION_NOT_APPROVED` for a dunning that is not approved. Needs create on the payment entry: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getDunningPaymentEntry',
        responses: {
          '200': dataResponse(
            z.object({
              values: z.record(z.string(), z.unknown()),
              lines: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'paymentEntry', 'create');
        const data = await translate(() =>
          paymentEntryOfDunning(connection(), context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/dunnings/:id/resolve',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Resolve a dunning',
        description:
          'The Resolve button: the interest is waived. Only an approved dunning that is unresolved is resolved (400 `ACCOUNTING_DUNNING_NOT_UNRESOLVED` otherwise). Needs update on the dunning: 403 `ACTION_DENIED` otherwise.',
        operationId: 'resolveDunning',
        responses: { '200': dataResponse(Resolved), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, DUNNING_TYPE, 'update');
        const dunningId = context.req.valid('param').id;
        await translate(() =>
          connection().transaction((tx) => resolveDunning(tx, dunningId)),
        );
        return context.json({ data: { dunningStatus: 'resolved' } });
      },
    );

    router.get(
      '/accounting/paymentRequests/fromInvoice',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values and rows of a payment request for an invoice',
        description:
          'What `make_payment_request` makes: for the invoice\'s outstanding less what live requests already ask, or, with `schedules` (payment schedule row ids, comma separated), the sum of those rows. Refused when a payment entry exists and schedules are named (400 `ACCOUNTING_PAYREQ_SCHEDULE_AFTER_ENTRY`), when a schedule row is already asked (400 `ACCOUNTING_PAYREQ_SCHEDULE_REQUESTED`), when the invoice owes nothing (400 `ACCOUNTING_PAYREQ_ENTRY_CREATED`) or is already fully requested (400 `ACCOUNTING_PAYREQ_ALREADY_REQUESTED`). `draft` names a draft request of the invoice, to be edited instead of making a second one. Save the answer through `POST /api/documents/paymentRequest`. Needs create on the payment request: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getPaymentRequestFromInvoice',
        responses: {
          '200': dataResponse(
            z.object({
              values: z.record(z.string(), z.unknown()),
              lines: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
              draft: z.string().nullable(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', RequestQuery),
      async (context) => {
        await may(context, PAYMENT_REQUEST, 'create');
        const query = context.req.valid('query');
        // The default subject and message are the notice template's words in the application's language, not English.
        const mailer = app.container.resolve(accountingMailerToken);
        const say = await mailer.translator();
        const money = new Intl.NumberFormat(mailer.locale);
        const data = await translate(() =>
          makePaymentRequest(connection(), {
            words: (facts) => {
              const vars = {
                ...facts,
                amount: money.format(facts.amount),
              };
              return {
                subject: say(
                  'accounting.notices.paymentRequest.defaultSubject',
                  vars,
                ),
                message: say(
                  'accounting.notices.paymentRequest.defaultMessage',
                  vars,
                ),
              };
            },
            referenceDoctype: query.referenceDoctype,
            referenceName: query.referenceName,
            schedules: (query.schedules ?? '')
              .split(',')
              .map((value) => value.trim())
              .filter(Boolean),
            modeOfPayment: query.modeOfPayment ?? null,
            recipient: query.recipient ?? null,
            muteEmail: query.muteEmail === 'true',
            phoneNumber: query.phoneNumber ?? null,
          }),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/paymentRequests/:id/paymentEntry',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The values and rows of a payment entry for a payment request',
        description:
          'What `make_payment_entry` makes of an approved request: a receipt (we are paid) or a payment (we pay) whose reference names the request and allocates at most what the request still has to be paid, with the request\'s cost centre and project and the remarks ERPNext writes. Save it through `POST /api/documents/paymentEntry`. 400 `ACCOUNTING_PAYREQ_NOT_APPROVED` when the request is not approved, 400 `ACCOUNTING_PAYREQ_NOTHING_TO_PAY` when nothing is left. Needs create on the payment entry: 403 `ACTION_DENIED` otherwise.',
        operationId: 'getPaymentRequestPaymentEntry',
        responses: {
          '200': dataResponse(
            z.object({
              values: z.record(z.string(), z.unknown()),
              lines: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, 'paymentEntry', 'create');
        const data = await translate(() =>
          paymentEntryOfRequest(connection(), context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    return router;
  });
