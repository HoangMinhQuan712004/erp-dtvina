import { TRANSFER_KEY, type PaperType } from './model.js';

/**
 * The stock ledger names its refusals by the entry it was given (`entries.3.batchNo`), a number the person never sees. The paper's
 * own rows are what the ledger got: an issue makes two entries for a row (out of the source, into the workshop), a consumption and the
 * rows of an entry one each, and the entry's finished good comes after its rows. This puts each refusal on the row (or the head) it
 * belongs to, so the cell is marked and the message names the row.
 */
export function paperProblems(
  problems: Readonly<Record<string, string>>,
  type: PaperType,
  rowCount: number,
): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const [path, message] of Object.entries(problems)) {
    // The paper's own rows answer by `items.0.sourceWarehouseId`: the row's place in the form is `lines.items.0.…`, which
    // names the row and the column in words (qt-mold re-check, item 5; it read "items.0.sourceWarehouseId: …").
    const own = /^(items|costs)\.(\d+)\.(\w+)$/u.exec(path);
    if (own) {
      result[`lines.${own[1]}.${own[2]}.${own[3]}`] = message;
      continue;
    }
    const found = /^entries\.(\d+)\.(\w+)$/u.exec(path);
    if (!found) {
      result[path] = message;
      continue;
    }
    const index = Number(found[1]);
    const field = found[2];
    const row = type === TRANSFER_KEY ? Math.floor(index / 2) : index;
    result[
      row < rowCount
        ? `lines.items.${row}.${field}`
        : field === 'batchNo' || field === 'expiryDate'
          ? field
          : path
    ] = message;
  }
  return result;
}
