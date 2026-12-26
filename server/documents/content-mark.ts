/**
 * "The record was changed meanwhile" (ERPNext's "Document has been modified"). Each form draws a mark of its own when it
 * opens a record and keeps it: a save is taken when the record still bears the mark the form read, or the form's own from
 * an earlier save, and leaves the form's own behind. Compared and written in one statement, so two processes cannot both
 * pass. A save that sends no mark (import, API key, a paper the machine writes) is taken as before and leaves a fresh one.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { z } from 'zod';

import { DocumentError } from './values.js';

/** The `mark` of a save's body; left out, nothing is compared. */
export const SentMarkInput = z.union([
  z.object({ seen: z.string().max(64), own: z.string().min(8).max(64) }).strict(),
  z.literal('keep'),
]);

/** `keep`: a small write of a screen's own beside an open form (an attached scan), which must not stand in its way. */
export type SentMark =
  { readonly seen: string; readonly own: string } | 'keep' | undefined;

const TABLE = 'documentRevisions';

export async function contentMarkOf(
  connection: DatabaseConnection,
  type: string,
  id: string,
): Promise<string> {
  const row = await connection.query
    .selectFrom(TABLE)
    .select(['mark'])
    .where('docType', '=', type)
    .where('recordId', '=', id)
    .executeTakeFirst<{ mark: string }>();
  return row?.mark ?? '';
}

/** In the transaction of the save. `false`: somebody else saved since the form read the record. */
export async function takeMark(
  tx: DatabaseConnection,
  type: string,
  id: string,
  userId: string,
  sent: SentMark,
): Promise<boolean> {
  if (sent === 'keep') return true;
  const next = {
    mark: sent?.own ?? randomUUID(),
    updatedById: userId,
    updatedAt: new Date(),
  };
  let update = tx.query
    .updateTable(TABLE)
    .set(next)
    .where('docType', '=', type)
    .where('recordId', '=', id);
  if (sent) update = update.where('mark', 'in', [sent.seen, sent.own]);
  const result = await update.execute();
  if (Number(Reflect.get(result, 'updatedCount') ?? 0) > 0) return true;
  // Nothing written: somebody else's mark is there, or no row yet. A form that read a mark is not looking at no row.
  if (sent?.seen) return false;
  // `do nothing` and not a caught unique violation: on PostgreSQL a failed insert would poison the whole transaction.
  // The builder counts the rows it was given, not the rows written, so the mark is read back.
  const knex = await tx.client<Knex>();
  await knex('document_revisions')
    .insert({
      doc_type: type,
      record_id: id,
      mark: next.mark,
      updated_by_id: userId,
      updated_at: next.updatedAt,
    })
    .onConflict(['doc_type', 'record_id'])
    .ignore();
  if ((await contentMarkOf(tx, type, id)) === next.mark) return true;
  if (sent) return false;
  // A save without a mark (import, API key, the machine) is never refused: it writes over what arrived meanwhile.
  await tx.query
    .updateTable(TABLE)
    .set(next)
    .where('docType', '=', type)
    .where('recordId', '=', id)
    .execute();
  return true;
}

/** Who saved last and when, for the sentence that refuses. */
export async function lastSaveOf(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<{ by: string; at: string }> {
  const row = await tx.query
    .selectFrom(TABLE)
    .select(['updatedById', 'updatedAt'])
    .where('docType', '=', type)
    .where('recordId', '=', id)
    .executeTakeFirst<{ updatedById: string; updatedAt: unknown }>();
  const user = row
    ? await tx.query
        .selectFrom('user')
        .select(['name'])
        .where('id', '=', row.updatedById)
        .executeTakeFirst<{ name: string | null }>()
    : undefined;
  // SQLite answers a number or text, PostgreSQL a Date.
  const at = row?.updatedAt as Date | string | number | undefined;
  return {
    by: user?.name ?? '',
    at: at
      ? new Date(
          typeof at === 'string' && /^\d+(\.\d+)?$/u.test(at) ? Number(at) : at,
        ).toISOString()
      : '',
  };
}

/** Refuses a save or a step of a record that is no longer the one the person read; in the transaction that writes. */
export async function assertSeen(
  tx: DatabaseConnection,
  type: string,
  id: string,
  userId: string,
  sent: SentMark,
): Promise<void> {
  if (await takeMark(tx, type, id, userId, sent)) return;
  throw new DocumentError(
    'RECORD_MODIFIED',
    'The record was saved by somebody else meanwhile; reload it.',
    undefined,
    undefined,
    await lastSaveOf(tx, type, id),
  );
}
