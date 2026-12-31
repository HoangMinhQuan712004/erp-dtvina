import type { PartKeys } from '../part-keys.js';

export const QUALITY_KEYS = {
  types: ['dtvInspection'],
  apiPaths: ['dtv/inspections'],
  routes: ['dtvInspections', 'dtvDefects', 'dtvDefectReport'],
  errors: {
    /** Finished goods come in while the newest inspection of an operation of the work order failed and nobody let it pass. */
    ACCOUNTING_DTV_KCS_FAILED: 'FAILED_PRECONDITION',
    /** The work order inspected is a draft, closed or cancelled. */
    ACCOUNTING_DTV_KCS_ORDER: 'FAILED_PRECONDITION',
    /** An inspection that failed says no defect. */
    ACCOUNTING_DTV_KCS_NO_DEFECT: 'INVALID_ARGUMENT',
    /** "Cho qua" of an inspection that does not hold its order back. */
    ACCOUNTING_DTV_KCS_NOT_HOLDING: 'FAILED_PRECONDITION',
  },
} as const satisfies PartKeys;
