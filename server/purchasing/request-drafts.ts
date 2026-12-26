import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Purchase requests still being written, the ones the night job made included (#270). Nobody has been asked yet, so a
 * screen never says "asked for" of them: it says there is a draft, so that a second one is not written beside it.
 */
export interface DraftAskRow {
  readonly id: string;
  readonly number: string;
  readonly maker: string;
  readonly item: string;
  readonly warehouse: string | null;
  /** In the stock unit. */
  readonly qty: number;
}

/** What one screen line says of its drafts; without `id` the reader may not open them, only who made one is said. */
export interface DraftAsk {
  readonly qty: number;
  readonly id?: string;
  readonly number?: string;
  readonly maker?: string;
}

const word = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

export async function draftAskRows(
  tx: DatabaseConnection,
  items: readonly string[],
  /** Sent ones: asked for, not yet ordered. */
  sent = false,
): Promise<DraftAskRow[]> {
  if (!items.length) return [];
  const knex = await tx.client<Knex>();
  const rows: Record<string, unknown>[] = await knex(
    'material_request_items as i',
  )
    .join('material_requests as r', 'r.id', 'i.document_id')
    .leftJoin('user as u', 'u.id', 'r.created_by_id')
    .whereIn('i.item_code', [...items])
    // Sent for approval ("review") is asked for already.
    .modify((query) => {
      if (sent)
        query.whereNotIn('r.status', [
          'draft',
          'returned',
          'cancelled',
          'closed',
          'rejected',
        ]);
      else query.whereIn('r.status', ['draft', 'returned']);
    })
    .whereNot('r.purpose', 'issue')
    .whereRaw('i.stock_qty > coalesce(i.ordered_qty, 0)')
    .orderBy('r.created_at')
    .select(
      'r.id as id',
      'r.number as number',
      'u.name as maker',
      'i.item_code as item',
      'i.warehouse as warehouse',
      knex.raw('i.stock_qty - coalesce(i.ordered_qty, 0) as qty'),
    );
  return rows.map((row) => ({
    id: word(row.id),
    number: word(row.number),
    maker: word(row.maker),
    item: word(row.item),
    warehouse: word(row.warehouse) || null,
    qty: Number(row.qty ?? 0) || 0,
  }));
}

/** The drafts of one line: all their quantity, and the newest the reader may open. */
export function draftAsk(
  rows: readonly DraftAskRow[],
  readable: ReadonlySet<string>,
): DraftAsk | undefined {
  if (!rows.length) return undefined;
  const qty =
    Math.round(rows.reduce((sum, row) => sum + row.qty, 0) * 1e6) / 1e6;
  const open = [...rows].reverse().find((row) => readable.has(row.id));
  return open
    ? { qty, id: open.id, number: open.number }
    : { qty, maker: rows[rows.length - 1].maker };
}
