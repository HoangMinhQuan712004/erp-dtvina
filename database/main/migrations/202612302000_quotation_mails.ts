import { randomUUID } from 'node:crypto';

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Thư với khách" on a quotation: every letter sent and every answer read, kept by the application itself (not only by the
 * notification plugin's delivery log), and the state of the newest one on the quotation so the list filters and sorts
 * without a join. The letters already sent are copied from the plugin's tables, once.
 */

const SCENARIO = 'erp2.sales.quotation';

type Row = Record<string, unknown>;

const read = (value: unknown): Row => {
  if (typeof value !== 'string') return (value as Row | null) ?? {};
  try {
    return (JSON.parse(value) as Row) ?? {};
  } catch {
    return {};
  }
};
const word = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;
const moment = (value: unknown): string =>
  new Date(value instanceof Date ? value : String(value)).toISOString();

const migration: MigrationDefinition = defineMigration({
  name: '202612302000_quotation_mails',

  async up({ builder, query }) {
    await builder.createCollection('quotationMails', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('quotationId', { length: 64 }).notNull();
      // 'out' a letter of ours, 'in' an answer of the customer.
      c.string('direction', { length: 4 }).notNull();
      // Outgoing: sending, sent, failed. Incoming: received, auto (an automatic answer).
      c.string('status', { length: 16 }).notNull();
      c.string('errorCode', { length: 32 }).nullable();
      c.string('senderId', { length: 64 }).nullable();
      c.string('senderName', { length: 255 }).nullable();
      c.string('fromAddress', { length: 320 }).nullable();
      c.string('fromName', { length: 255 }).nullable();
      c.string('toAddress', { length: 320 }).nullable();
      c.string('toName', { length: 255 }).nullable();
      c.string('replyTo', { length: 320 }).nullable();
      c.text('subject').nullable();
      c.text('body').nullable();
      c.string('fileKey', { length: 512 }).nullable();
      c.string('fileName', { length: 255 }).nullable();
      c.text('attachments').nullable();
      c.string('messageId', { length: 512 }).nullable();
      c.string('notificationKey', { length: 191 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('sentAt').nullable();
      c.datetimeTz('readAt').nullable();
      c.primary('id', { name: 'pk_quotation_mails' });
      c.unique(['direction', 'messageId'], { name: 'uq_quotation_mails_message' });
      c.unique('notificationKey', { name: 'uq_quotation_mails_notification' });
      c.index(['quotationId', 'createdAt'], { name: 'ix_quotation_mails_quotation' });
      c.index(['status', 'createdAt'], { name: 'ix_quotation_mails_status' });
    });
    await builder.alterCollection('quotations', (c) => {
      c.string('mailState', { length: 16 }).notNull().defaultTo('none');
      c.datetimeTz('mailAt').nullable();
      c.boolean('mailUnread').notNull().defaultTo(false);
      c.index(['mailState'], { name: 'ix_quotations_mail_state' });
      c.index(['mailAt'], { name: 'ix_quotations_mail_at' });
    });

    const dispatches = (await query
      .selectFrom('notificationDispatches')
      .select(['id', 'idempotencyKey', 'sourceReferenceId', 'createdAt'])
      .where('sourceType', '=', SCENARIO)
      .execute<Row>());
    const newest = new Map<string, { at: string; state: string }>();
    for (const dispatch of dispatches) {
      const quotationId = word(dispatch.sourceReferenceId);
      if (!quotationId) continue;
      const delivery = (await query
        .selectFrom('notificationDeliveries')
        .select(['id', 'recipientSnapshot', 'messageSnapshot', 'status', 'updatedAt'])
        .where('notificationId', '=', String(dispatch.id))
        .executeTakeFirst<Row>());
      if (!delivery) continue;
      const message = read(delivery.messageSnapshot);
      const file = read((message.attachments as unknown[] | undefined)?.[0]);
      const replyTo = word(message.replyTo);
      const sender = replyTo
        ? ((await query
            .selectFrom('user')
            .select(['id', 'name'])
            .where('email', '=', replyTo)
            .executeTakeFirst<Row>()))
        : undefined;
      const attempt = (await query
        .selectFrom('notificationDeliveryAttempts')
        .select(['providerMessageId'])
        .where('deliveryId', '=', String(delivery.id))
        .where('status', '=', 'accepted')
        .executeTakeFirst<Row>());
      const state =
        delivery.status === 'accepted'
          ? 'sent'
          : delivery.status === 'failed' || delivery.status === 'unknown'
            ? 'failed'
            : 'sending';
      const at = moment(dispatch.createdAt);
      await query
        .insertInto('quotationMails')
        .values({
          id: randomUUID(),
          quotationId,
          direction: 'out',
          status: state,
          errorCode: state === 'failed' ? 'other' : null,
          senderId: word(sender?.id),
          senderName: word(sender?.name),
          toAddress:
            word(read(delivery.recipientSnapshot).address) ?? word(message.to),
          replyTo,
          subject: word(message.subject),
          body: word(message.text),
          fileKey: word((file.file as Row | undefined)?.key),
          fileName: word(file.filename),
          messageId: word(attempt?.providerMessageId)?.replace(/^<|>$/gu, '') ?? null,
          notificationKey: word(dispatch.idempotencyKey),
          createdAt: at,
          sentAt: state === 'sent' ? moment(delivery.updatedAt) : null,
        })
        .execute();
      const held = newest.get(quotationId);
      if (!held || held.at < at) newest.set(quotationId, { at, state });
    }
    for (const [id, { at, state }] of newest)
      await query
        .updateTable('quotations')
        .set({ mailState: state, mailAt: at })
        .where('id', '=', id)
        .execute();
  },

  async down({ builder }) {
    await builder.alterCollection('quotations', (c) => {
      c.dropIndex('ix_quotations_mail_at');
      c.dropIndex('ix_quotations_mail_state');
    });
    // A second step: SQLite rebuilds the table to drop fields, and the indexes must be gone before that.
    await builder.alterCollection('quotations', (c) => {
      c.dropField('mailUnread');
      c.dropField('mailAt');
      c.dropField('mailState');
    });
    await builder.dropCollection('quotationMails');
  },
});

export default migration;
