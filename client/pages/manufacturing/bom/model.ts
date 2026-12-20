/**
 * Định mức (BOM) on the client (docs/design/san-xuat-fields/dot-1-bom.md). Figures come from the documents API
 * (`GET /api/documents/bom/records/:id`); this file names them and maps a stored record to the one chip of the list.
 */
import { textOf } from '../../catalogs/form-model.js';

export const BOM_KEY = 'bom';
export const BOM_PATH = '/manufacturing/boms';

/**
 * ERPNext allow_on_submit: an approved BOM is "in use" or "stopped" by its own flag, not by a status of its own
 * (the registry gives every document the same five statuses), so the chip reads both.
 */
export type BomStage =
  'draft' | 'review' | 'returned' | 'cancelled' | 'active' | 'stopped';

export function stageOf(source: object): BomStage {
  const record = source as {
    readonly status?: unknown;
    readonly isActive?: unknown;
  };
  const status = textOf(record.status) || 'draft';
  if (status === 'approved' || status === 'active')
    return record.isActive === false || record.isActive === 'false'
      ? 'stopped'
      : 'active';
  if (status === 'review' || status === 'returned' || status === 'cancelled')
    return status;
  return 'draft';
}
