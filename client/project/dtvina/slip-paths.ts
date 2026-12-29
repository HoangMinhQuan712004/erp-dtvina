/** Where the two goods slips live (`server/project/dtvina/goods/types.ts`). */
export const RECEIPT_KEY = 'dtvGoodsReceipt';
export const ISSUE_KEY = 'dtvGoodsIssue';
export type SlipType = typeof RECEIPT_KEY | typeof ISSUE_KEY;

export const SLIP_PATHS: Readonly<Record<SlipType, string>> = {
  [RECEIPT_KEY]: '/stock/goods-receipts',
  [ISSUE_KEY]: '/stock/goods-issues',
};
