import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

/** What "Hàng lên xe" shows after a tick: how many lines of the note are loaded of how many. */
export interface LoadProgress {
  readonly loaded: number;
  readonly total: number;
}

/**
 * Ticks (or un-ticks) one line of a draft delivery note as loaded on the van (mock phieu-giao-giao-mo). Only a draft note takes it; a
 * confirmed or cancelled note is closed. Returns `null` when the line is not on that note or the note is no longer a draft.
 */
export async function setLineLoaded(
  connection: DatabaseConnection,
  input: { readonly id: string; readonly lineId: string; readonly loaded: boolean },
): Promise<LoadProgress | null> {
  const knex = await connection.client<Knex>();
  const note: { status: string } | undefined = await knex('delivery_notes').where('id', input.id).first('status');
  if (!note || note.status !== 'draft') return null;
  const changed = await knex('delivery_note_items')
    .where({ id: input.lineId, document_id: input.id })
    .update({ loaded: input.loaded });
  if (!changed) return null;
  const rows: { loaded: unknown }[] = await knex('delivery_note_items').where('document_id', input.id).select('loaded');
  return { loaded: rows.filter((row) => row.loaded === true || row.loaded === 1).length, total: rows.length };
}

/**
 * Writes the serial numbers of one line of a draft delivery note (the van's scan screen, mock phieu-giao-giao-quet). A line that now holds
 * as many serials as it takes out (quantity times the conversion factor) is loaded at once. Returns the serials as kept, or `null`
 * when the line is not on that note or the note is no longer a draft.
 */
export async function setLineSerials(
  connection: DatabaseConnection,
  input: { readonly id: string; readonly lineId: string; readonly serials: readonly string[] },
): Promise<{ readonly serials: readonly string[]; readonly loaded: boolean } | null> {
  const knex = await connection.client<Knex>();
  const note: { status: string } | undefined = await knex('delivery_notes').where('id', input.id).first('status');
  if (!note || note.status !== 'draft') return null;
  const line: { qty: unknown; conversion_factor: unknown } | undefined = await knex('delivery_note_items')
    .where({ id: input.lineId, document_id: input.id })
    .first('qty', 'conversion_factor');
  if (!line) return null;
  const seen = new Set<string>();
  const serials = input.serials
    .map((serial) => serial.trim())
    .filter((serial) => {
      const key = serial.toLowerCase();
      if (!serial || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const needed = Math.round(Number(line.qty ?? 0) * (Number(line.conversion_factor ?? 1) || 1));
  const loaded = serials.length >= needed;
  await knex('delivery_note_items')
    .where({ id: input.lineId, document_id: input.id })
    .update({ serial_no: serials.join('\n'), ...(loaded ? { loaded: true } : {}) });
  return { serials, loaded };
}
