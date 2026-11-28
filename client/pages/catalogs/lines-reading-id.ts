import type { LineCell } from './lines-editor.js';

/** The id of the column a cell makes; the figures of a foot row are keyed by the cell's first field. */
export function readingColumnId(cell: LineCell): string {
  return cell.fields.join('_').replaceAll('@', '');
}
