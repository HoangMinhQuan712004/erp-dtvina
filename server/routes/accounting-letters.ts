import { randomUUID } from 'node:crypto';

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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  accountingMailerToken,
  type AccountingMailer,
} from '../accounting/accounting-mail.js';
import {
  previewDunningLetter,
  previewPaymentRequestEmail,
  sendDunningLetter,
  sendPaymentRequestEmail,
} from '../accounting/letters.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const Id = z.object({ id: z.string().min(1).max(64) }).strict();
const Body = z
  .object({
    recipients: z.string().max(1000).optional(),
    subject: z.string().max(255).optional(),
    message: z.string().max(5000).optional(),
  })
  .strict();
const Sent = z.object({ queued: z.array(z.string()) });
const Preview = z.object({
  recipients: z.array(z.string()),
  subject: z.string(),
  message: z.string(),
  refused: z.enum(['notConfigured', 'switchedOff']).nullable(),
});

/**
 * "Email" of the dunning and "Resend Payment Email" of the payment request (B13 follow-up). Mounting authenticates nothing: each
 * route installs `auth.required()`, asks for `view` of the record and `update` of its type (ERPNext asks for the email permission,
 * which erp2 does not have), then queues one email for each address through the notification service. Nothing is sent without a
 * channel: 400 `ACCOUNTING_MAIL_NOT_CONFIGURED`, or `ACCOUNTING_MAIL_SWITCHED_OFF` when System settings › Thông báo turned it off.
 */
export const accountingLetterRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const mailer = (): AccountingMailer =>
      app.container.resolve(accountingMailerToken);

    const may = async (
      context: Context,
      typeKey: string,
      id: string,
    ): Promise<void> => {
      const caller = callerOf(context);
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      const documents = app.container.resolve(documentServiceToken);
      if (!type || (await documents.roleScope(caller, type, 'update')) === false)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not send ${typeKey}.`,
        });
      await translate(() => documents.get(caller, typeKey, id));
    };
    const keyOf = (context: Context): string =>
      context.req.header('Idempotency-Key') ?? randomUUID();

    router.get(
      '/accounting/dunnings/:id/letterPreview',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Preview the email of a dunning',
        description:
          'What `sendLetter` would queue, without sending: the default address, the subject and the message made of the letter text, the overdue payments and the totals, and `refused` when no email can leave now. The dunning must be approved (400 `ACCOUNTING_DUNNING_MAIL_STATE`). Needs view of the dunning and update of its type.',
        operationId: 'previewDunningLetter',
        responses: { '200': dataResponse(Preview), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'dunning', id);
        const data = await translate(() =>
          previewDunningLetter(
            { connection: connection(), mailer: mailer() },
            id,
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/paymentRequests/:id/emailPreview',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Preview the email of a payment request',
        description:
          'What `sendEmail` would queue, without sending: `emailTo`, the subject and the message with their variables filled, and `refused` when no email can leave now. 400 `ACCOUNTING_PAYREQ_MAIL_STATE` for a request that cannot be mailed. Needs view of the request and update of its type.',
        operationId: 'previewPaymentRequestEmail',
        responses: { '200': dataResponse(Preview), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'paymentRequest', id);
        const data = await translate(() =>
          previewPaymentRequestEmail(
            { connection: connection(), mailer: mailer() },
            id,
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/dunnings/:id/sendLetter',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Email a dunning to the customer',
        description:
          "The Email dialog of the dunning form: one email for each address (`recipients`, else the contact email of the dunning) with the letter text of the dunning type, the overdue payments and the totals; `subject` and `message` replace the words when given. The dunning must be approved (400 `ACCOUNTING_DUNNING_MAIL_STATE`). 400 `ACCOUNTING_MAIL_RECIPIENT` for no address or one that is not an address, 400 `ACCOUNTING_MAIL_NOT_CONFIGURED` / `ACCOUNTING_MAIL_SWITCHED_OFF` when no email channel can carry it. Needs view of the dunning and update of its type. The same `Idempotency-Key` queues the same address once.",
        operationId: 'sendDunningLetter',
        responses: { '200': dataResponse(Sent), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', Body),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'dunning', id);
        const body = context.req.valid('json');
        const data = await translate(() =>
          sendDunningLetter(
            { connection: connection(), mailer: mailer() },
            id,
            { ...body, key: keyOf(context) },
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/paymentRequests/:id/sendEmail',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Email a payment request to the party',
        description:
          "`resend_payment_email`: mails `emailTo` (or `recipients`) the subject and message of an approved, inward payment request that is not initiated or paid (400 `ACCOUNTING_PAYREQ_MAIL_STATE` otherwise, \"Payment Link couldn't be sent.\"). The message's `{{name}}` variables are filled from the request and its invoice. 400 `ACCOUNTING_MAIL_RECIPIENT`, `ACCOUNTING_MAIL_NOT_CONFIGURED`, `ACCOUNTING_MAIL_SWITCHED_OFF` as for the dunning. Needs view of the request and update of its type.",
        operationId: 'sendPaymentRequestEmail',
        responses: { '200': dataResponse(Sent), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', Body),
      async (context) => {
        const { id } = context.req.valid('param');
        await may(context, 'paymentRequest', id);
        const body = context.req.valid('json');
        const data = await translate(() =>
          sendPaymentRequestEmail(
            { connection: connection(), mailer: mailer() },
            id,
            { ...body, key: keyOf(context) },
          ),
        );
        return context.json({ data });
      },
    );

    return router;
  });
