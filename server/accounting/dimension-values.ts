import type { DatabaseConnection } from '@nocobase/db';

import { DIMENSION_COLUMNS } from './posting-types.js';
import { flag, text } from './records.js';

/**
 * Which dimension and project a line of the ledger takes from the voucher (docs/design/accounting-fields/gd2-so-ky-chieu.md 2.1:
 * `services/base_gl_composer.py:67-77`). ERPNext's `get_gl_dict` copies, for each dimension that is not disabled, the value of the
 * line (`item`) when it has one, else the value on the head of the voucher. A disabled dimension is not copied: its cells stay on
 * the voucher but nothing reaches the ledger.
 *
 * The project is not a dimension and each composer says where it comes from: the head (a receivable line), the row, or the row
 * and then the head (`item.project or doc.project`). {@link ProjectFrom} names these three.
 */
export type ProjectFrom = 'head' | 'row' | 'rowOrHead';

type Row = Readonly<Record<string, unknown>>;

/** The slots (index 0 to 4 for `dimension1` to `dimension5`) of the dimensions that are in use. */
export async function activeSlots(
  connection: DatabaseConnection,
): Promise<boolean[]> {
  const rows = await connection.query
    .selectFrom('accountingDimensions')
    .select(['slot', 'active'])
    .execute<{ slot: number; active: unknown }>();
  const used = [false, false, false, false, false];
  for (const row of rows) {
    const slot = Number(row.slot);
    if (slot >= 1 && slot <= 5 && flag(row.active)) used[slot - 1] = true;
  }
  return used;
}

export interface CarriedDimensions {
  readonly project: string | null;
  readonly dimensions: (string | null)[];
}

/**
 * The carrier of one voucher: read the dimensions in use once, then `carry(row, from)` for each line the builder makes. `head` is
 * the voucher's own record (a journal entry has no dimensions on its head, so an empty object is right for it).
 */
export async function dimensionCarrier(
  connection: DatabaseConnection,
  head: Row,
): Promise<(row?: Row, from?: ProjectFrom) => CarriedDimensions> {
  const slots = await activeSlots(connection);
  return (row, from = 'head') => ({
    project:
      from === 'row'
        ? text(row?.project)
        : from === 'rowOrHead'
          ? (text(row?.project) ?? text(head.project))
          : text(head.project),
    dimensions: DIMENSION_COLUMNS.map((column, index) =>
      slots[index] ? (text(row?.[column]) ?? text(head[column])) : null,
    ),
  });
}
