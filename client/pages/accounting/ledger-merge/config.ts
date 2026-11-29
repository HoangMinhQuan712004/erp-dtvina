import { Merge } from 'lucide-react';

/** The ledger merge's screens (ledger_merge.json): the target account, the accounts folded into it, and a run. */
export const MERGE_KEY = 'ledgerMerge';
export const MERGE_ICON = Merge;
export const MERGE_PATH = '/ledger-merges';
export const MERGE_ROUTE_NAME = 'accountingLedgerMerges';
export const MERGE_LINES = 'mergeAccounts';
export const ROOT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;
export const MERGE_COLUMNS = [
  'name',
  'account',
  'status',
  'mergeStartedAt',
  'createdAt',
  'updatedAt',
] as const;
