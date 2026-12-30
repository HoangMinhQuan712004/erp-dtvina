import type { DocumentTypeRoutes } from '#lib/document-links';

import { CRM_LINKS } from './crm/index.js';
import { qualityPart } from './quality/index.js';

/** Where the two goods slips live (`server/project/dtvina/goods/types.ts`). */
export const RECEIPT_KEY = 'dtvGoodsReceipt';
export const ISSUE_KEY = 'dtvGoodsIssue';
export type SlipType = typeof RECEIPT_KEY | typeof ISSUE_KEY;

export const SLIP_PATHS: Readonly<Record<SlipType, string>> = {
  [RECEIPT_KEY]: '/stock/goods-receipts',
  [ISSUE_KEY]: '/stock/goods-issues',
};

/**
 * Their pages by route name (`goods/routes.ts`) and those of the CRM, for search, related documents and notices
 * (`#lib/document-links`).
 */
export const SLIP_LINKS: readonly DocumentTypeRoutes[] = [
  {
    type: RECEIPT_KEY,
    title: 'dtvGoods.receipt.newTitle',
    list: 'dtvGoodsReceipts',
    create: 'dtvGoodsReceiptsNew',
    record: 'dtvGoodsReceiptsRecord',
  },
  {
    type: ISSUE_KEY,
    title: 'dtvGoods.issue.newTitle',
    list: 'dtvGoodsIssues',
    create: 'dtvGoodsIssuesNew',
    record: 'dtvGoodsIssuesRecord',
  },
  ...CRM_LINKS,
  ...qualityPart.links,
];
