import type { PageTabsDefinition } from '#lib/page-tabs';

import { underTest } from '../../../../server/features/project.js';

const strip = (
  key: string,
  ...tabs: readonly (readonly [page: string, word: string])[]
): PageTabsDefinition => ({
  key: `dtv.${key}`,
  title: `dtvMenu.rows.${key}`,
  tabs: tabs.map(([page, word]) => ({ page, title: `dtvMenu.tabs.${word}` })),
});

/**
 * The rows of the menu that hold several pages (`menu.ts`), as the tabs of the core's common strip (`client/lib/page-tabs.ts`): it
 * stands over each of these pages and shows only the tabs the person may open. The core's tests read the core's list.
 */
export const DTV_PAGE_TABS: readonly PageTabsDefinition[] = underTest
  ? []
  : [
      strip(
        'upkeep',
        ['accountingAssetRepairs', 'repairs'],
        ['accountingAssetMaintenances', 'maintenances'],
        ['accountingMaintenanceLogs', 'maintenanceLogs'],
      ),
      strip(
        'slips',
        ['dtvGoodsReceipts', 'receipts'],
        ['dtvGoodsIssues', 'issues'],
        ['stockEntries', 'otherEntries'],
      ),
      strip(
        'shopPapers',
        ['manufacturingTransfers', 'transfers'],
        ['manufacturingEntries', 'entries'],
      ),
      strip(
        'methods',
        ['manufacturingBoms', 'boms'],
        ['manufacturingRoutings', 'routings'],
        ['manufacturingOperations', 'operations'],
        ['manufacturingWorkstations', 'workstations'],
      ),
    ];
