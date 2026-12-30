import type { DocumentFieldGroup } from '../../../documents/registry.js';

/** The money of a repair, shown with the buying price and the cost as on every other paper. */
export const REPAIR_MONEY: readonly DocumentFieldGroup[] = [
  {
    key: 'cost',
    title: 'docs.groups.cost',
    highRisk: true,
    fields: ['repairCost', 'totalRepairCost', 'consumedItemsCost'],
    lines: {
      invoices: ['repairCost'],
      stockItems: ['valuationRate', 'totalValue'],
    },
  },
];
