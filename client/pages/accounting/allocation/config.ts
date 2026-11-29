import { Split } from 'lucide-react';

/**
 * The cost centre allocation's screens (cost_center_allocation.json): a document approved to take effect, with a table of
 * percentages that totals 100. Opened from the module's "Danh mục" group beside the catalogs it belongs with.
 */
export const ALLOCATION_KEY = 'costCenterAllocation';
export const ALLOCATION_ICON = Split;
export const ALLOCATION_PATH = '/cost-center-allocations';
export const ALLOCATION_ROUTE_NAME = 'accountingCostCenterAllocations';
export const ALLOCATION_LINES = 'allocationPercentages';

/** The columns of the list. */
export const ALLOCATION_COLUMNS = [
  'number',
  'status',
  'mainCostCenter',
  'validFrom',
  'ownerId',
  'createdAt',
  'updatedAt',
] as const;
