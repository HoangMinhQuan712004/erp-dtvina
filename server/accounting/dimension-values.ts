import type { DatabaseConnection } from '@nocobase/db';

import type { DimensionValues } from './posting-types.js';
import { readDimensionsInRequest } from './dimensions.js';
import { text } from './records.js';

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

/** The `fieldname` of every dimension that is in use (not disabled). */
export async function activeFieldnames(
  connection: DatabaseConnection,
): Promise<string[]> {
  // The list of the request's other reads (perf-server.md, "Đợt 4"), not a statement of its own.
  return (await readDimensionsInRequest(connection))
    .filter((dimension) => dimension.fieldname && dimension.active)
    .map((dimension) => dimension.fieldname);
}

export interface CarriedDimensions {
  readonly project: string | null;
  readonly dimensions: DimensionValues;
}

/**
 * The carrier of one voucher: read the dimensions in use once, then `carry(row, from)` for each line the builder makes. `head` is
 * the voucher's own record (a journal entry has no dimensions on its head, so an empty object is right for it).
 */
export async function dimensionCarrier(
  connection: DatabaseConnection,
  head: Row,
): Promise<(row?: Row, from?: ProjectFrom) => CarriedDimensions> {
  const fieldnames = await activeFieldnames(connection);
  return (row, from = 'head') => ({
    project:
      from === 'row'
        ? text(row?.project)
        : from === 'rowOrHead'
          ? (text(row?.project) ?? text(head.project))
          : text(head.project),
    dimensions: Object.fromEntries(
      fieldnames.map((column) => [
        column,
        text(row?.[column]) ?? text(head[column]),
      ]),
    ),
  });
}
