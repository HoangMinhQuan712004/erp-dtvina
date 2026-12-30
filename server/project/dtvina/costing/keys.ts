import type { PartKeys } from '../part-keys.js';

export const COSTING_KEYS = {
  types: ['dtvCosting'],
  apiPaths: ['dtv/costing'],
  routes: ['dtvCostings'],
  errors: {
    /** An estimate is confirmed with no line. */
    ACCOUNTING_DTV_COSTING_NO_LINES: 'FAILED_PRECONDITION',
    /** A quotation is asked of an estimate that comes to nothing. */
    ACCOUNTING_DTV_COSTING_ZERO: 'FAILED_PRECONDITION',
  },
} as const satisfies PartKeys;
