import type { FeatureDefinition } from '../features/manifest.js';

/**
 * The keys of this project (DT Vina, `.agents/rules/project.md`) in the list of what can be switched off. `manifest.ts` joins
 * them to the core's own. Pure data, as that file is.
 */
export const DTV_KEYS = ['dtvGoods'] as const;

export const DTV_FEATURES: readonly FeatureDefinition[] = [
  // Phiếu nhập kho and, with it, Phiếu xuất kho: the only papers through which goods of an order move here.
  {
    key: 'dtvGoods',
    kind: 'item',
    parent: 'stock',
    projectOnly: true,
    needs: ['stock'],
    types: ['dtvGoodsReceipt', 'dtvGoodsIssue'],
    apiPaths: [],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
];
