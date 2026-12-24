import { DRAWER_WIDTH } from '#components/drawer-widths';
import { useFeatureOff } from '#lib/features';

/** The documents whose short form puts every field of a line in its table (`DocLines` `detailsAsColumns`). */
const SHORT_LINE_TYPES: ReadonlySet<string> = new Set([
  'purchaseOrder',
  'purchaseReceipt',
  'materialRequest',
  'quotation',
  'salesOrder',
  'deliveryNote',
  'salesInvoice',
  'purchaseInvoice',
  'bom',
  'routing',
  'workOrder',
  'manufactureTransfer',
  'manufactureConsumption',
  'manufactureEntry',
  'stockEntry',
  'stockReconciliation',
  'assetMovement',
  // The card's view holds its own column beside the turns (mock `xem-phieu-cong-doan`).
  'jobCard',
  // A station and an operation: what it is at the left, the work beside (mock `xem-tram`).
  'workstation',
  'operation',
]);

/** The types drawn in the shared frame of the short forms: their title, head and send button follow the mocks. */
export const SHORT_FRAME_TYPES: ReadonlySet<string> = new Set([
  'quotation',
  'materialRequest',
  'purchaseOrder',
  'purchaseReceipt',
  'salesOrder',
  'deliveryNote',
  'bom',
  'workOrder',
  'manufactureTransfer',
  'manufactureConsumption',
  'manufactureEntry',
]);

/**
 * The width of a document's drawer: a short form with a line table takes nearly the whole screen, still over the list
 * (chủ dự án 2026-12-22). Known from the type and the switch before the record is read, so the drawer never widens after
 * it opened.
 */
export function useShortLineWidth(type: string, width: string): string {
  const short = useFeatureOff('fullEntry');
  return short && width === DRAWER_WIDTH.invoice && SHORT_LINE_TYPES.has(type)
    ? DRAWER_WIDTH.shortLines
    : width;
}
