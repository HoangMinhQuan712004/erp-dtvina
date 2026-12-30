import type { PartKeys } from '../part-keys.js';

export const CONTRACT_KEYS = {
  types: ['dtvContract'],
  apiPaths: ['dtv/contracts'],
  routes: ['dtvContracts'],
  errors: {
    /** A contract is signed with no line. */
    ACCOUNTING_DTV_CONTRACT_NO_ITEMS: 'FAILED_PRECONDITION',
    /** The quotation of a contract was lost, replaced or cancelled before the contract is signed. */
    ACCOUNTING_DTV_CONTRACT_QUOTATION: 'FAILED_PRECONDITION',
  },
} as const satisfies PartKeys;
