/**
 * Kiểm tra chất lượng (K57c; docs/design/kho-ui-k57.md, mục 7). The type, where its pages live and the vouchers a check can point at.
 * Server: server/stock/quality-documents.ts. A change of a name here follows the server's declaration.
 */
export const QUALITY_KEY = 'qualityInspection';
export const QUALITY_PATH = '/stock/quality-inspections';

/** The vouchers a check is made for, with the page each opens at (the delivery note joins when Bán hàng makes its rows). */
export const INSPECTED_VOUCHERS = [
  'purchaseReceipt',
  'purchaseInvoice',
  'stockEntry',
] as const;

export type InspectionResult = 'Accepted' | 'Rejected';
