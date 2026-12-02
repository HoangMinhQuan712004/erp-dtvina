import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Words the screen reads from the database in the person's own language (owner order, 2026-12-02).
 *
 * 1. The error a failed submission-queue request keeps (`submissionQueues.exception`) is now `{"code","params","message"}` JSON; the
 *    screen and the notice say it through `docs.errors.<code>`. The rows of the development database hold the two English texts the
 *    server wrote (the trial-balance difference and the missing cost center); each becomes the JSON of its code. A text no pattern
 *    names is left as it is (the screen still shows plain text).
 * 2. Inbox messages made before the notice named a type by its title wrote the type's key into the sentence ("Lần nhập #8 đã xong:
 *    bankTransaction", "nhắc đến bạn: customer KH00001"); the key becomes the Vietnamese name of the type. Messages are test data.
 *
 * Self-contained, no import. `down` writes the old text back: the JSON's own `message`, and the keys of the two types.
 */
const UNBALANCED = /^Total Debit must be equal to Total Credit\. The difference is (-?[\d.]+)\.$/u;
const COST_CENTER =
  /^A cost center is required for the profit and loss account (.+)\.$/u;

const TYPE_WORDS: readonly (readonly [string, string])[] = [
  ['bankTransaction', 'Giao dịch ngân hàng'],
  ['customer', 'khách hàng'],
];

interface Row {
  readonly id: string;
  readonly exception?: string | null;
  readonly title?: string | null;
  readonly body?: string | null;
}

const migration: MigrationDefinition = defineMigration({
  name: '202612020200_stored_notices_by_code',
  async up({ query, connection }) {
    const queued = await query
      .selectFrom('submissionQueues')
      .select(['id', 'exception'])
      .execute<Row>();
    for (const row of queued) {
      const text = row.exception ?? '';
      let stored: string | undefined;
      const unbalanced = UNBALANCED.exec(text);
      const center = COST_CENTER.exec(text);
      if (unbalanced)
        stored = JSON.stringify({
          code: 'ACCOUNTING_JE_UNBALANCED',
          params: { difference: Number(unbalanced[1]) },
          message: text,
        });
      else if (center)
        stored = JSON.stringify({
          code: 'ACCOUNTING_GL_COST_CENTER_REQUIRED',
          params: {},
          message: text,
        });
      if (stored)
        await query
          .updateTable('submissionQueues')
          .set({ exception: stored })
          .where('id', '=', row.id)
          .execute();
    }
    // An application without the in-app notification plugin has no inbox table and no messages to reword.
    if (!(await hasInbox(connection))) return;
    const items = await query
      .selectFrom('notificationInAppItems')
      .select(['id', 'title', 'body'])
      .execute<Row>();
    for (const row of items) {
      const title = swap(row.title ?? '', 'forward');
      const body = swap(row.body ?? '', 'forward');
      if (title !== (row.title ?? '') || body !== (row.body ?? ''))
        await query
          .updateTable('notificationInAppItems')
          .set({ title, body })
          .where('id', '=', row.id)
          .execute();
    }
  },
  async down({ query, connection }) {
    const queued = await query
      .selectFrom('submissionQueues')
      .select(['id', 'exception'])
      .execute<Row>();
    for (const row of queued) {
      const text = row.exception ?? '';
      if (!text.startsWith('{')) continue;
      try {
        const parsed = JSON.parse(text) as { message?: unknown };
        if (typeof parsed.message === 'string')
          await query
            .updateTable('submissionQueues')
            .set({ exception: parsed.message })
            .where('id', '=', row.id)
            .execute();
      } catch {
        // Not JSON: left as it is.
      }
    }
    // An application without the in-app notification plugin has no inbox table and no messages to reword.
    if (!(await hasInbox(connection))) return;
    const items = await query
      .selectFrom('notificationInAppItems')
      .select(['id', 'title', 'body'])
      .execute<Row>();
    for (const row of items) {
      const title = swap(row.title ?? '', 'back');
      const body = swap(row.body ?? '', 'back');
      if (title !== (row.title ?? '') || body !== (row.body ?? ''))
        await query
          .updateTable('notificationInAppItems')
          .set({ title, body })
          .where('id', '=', row.id)
          .execute();
    }
  },
});

async function hasInbox(connection: {
  client<T>(): Promise<T>;
}): Promise<boolean> {
  const knex = await connection.client<Knex>();
  return knex.schema.hasTable('notification_in_app_items');
}

/** The key of a type in the sentences that named it that way, and the Vietnamese name (or the reverse). */
function swap(text: string, direction: 'forward' | 'back'): string {
  let out = text;
  for (const [key, name] of TYPE_WORDS) {
    const [from, to] = direction === 'forward' ? [key, name] : [name, key];
    // After the colon of a title ("…: bankTransaction", "…bạn: customer KH00001") or "về" of a body ("…về customer KH…").
    const pattern = new RegExp(`(: |về )${escape(from)}(?=$|[\\s.])`, 'gu');
    out = out.replace(pattern, `$1${to}`);
  }
  return out;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

export default migration;
