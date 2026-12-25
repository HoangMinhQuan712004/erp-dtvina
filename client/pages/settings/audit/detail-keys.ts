/** The words of "Chi tiết thao tác" that are not components (`detail-values.tsx`). */
import { dayText, dayTimeText } from '#lib/day-text';

/** Detail keys that only tracing needs: shown under "Thông tin kỹ thuật", never in the reader's list. */
export const TECHNICAL_DETAIL_KEYS: ReadonlySet<string> = new Set([
  'route',
  'mailId',
  'backend',
  'queue',
  'jobId',
  'undoOf',
  'roleScopes',
  'runId',
  'taskId',
  'workItemId',
  'stepId',
  'templateId',
  'typed',
  'lines',
  'path',
  'commentId',
  'fileId',
  'todoId',
  'filter',
  'filters',
]);

/**
 * The names of the types whose words sit elsewhere than `catalogs.types.*` and `accounting.*.title`, by the code a row
 * holds.
 */
export const TYPE_TITLE_KEYS: Readonly<Record<string, string>> = {
  quotation: 'sales.docs.quotation.title',
  salesOrder: 'sales.docs.salesOrder.title',
  deliveryNote: 'sales.docs.deliveryNote.title',
  materialRequest: 'purchasingDocs.request.title',
  purchaseOrder: 'purchasingDocs.order.title',
  purchaseReceipt: 'purchasingDocs.receipt.title',
  stockEntry: 'stockVouchers.stockEntry.title',
  stockReconciliation: 'stockVouchers.stockReconciliation.title',
  bom: 'manufacturing.docs.bom.title',
  workOrder: 'manufacturing.docs.workOrder.title',
  manufactureTransfer: 'manufacturing.docs.manufactureTransfer.title',
  manufactureEntry: 'manufacturing.docs.manufactureEntry.title',
  jobCard: 'manufacturing.docs.jobCard.title',
};

/**
 * Rows are filed under Kế toán when they are written; with that subsystem off, the types that stay open are shown under
 * the subsystem their pages sit in.
 */
export const PLACE_WITHOUT_BOOKS: Readonly<Record<string, string>> = {
  'doc.asset': 'fixedAssets',
  'doc.assetCategory': 'fixedAssets',
  'doc.location': 'fixedAssets',
  'doc.assetMovement': 'fixedAssets',
  'doc.assetMaintenance': 'fixedAssets',
  'doc.assetMaintenanceLog': 'fixedAssets',
  'doc.assetRepair': 'fixedAssets',
  'doc.maintenanceTeam': 'fixedAssets',
  'doc.salesInvoice': 'sales',
  'doc.purchaseInvoice': 'purchasing',
};

/** A stored moment or day as it is written everywhere; midnight says no hour. Anything else comes back as it is. */
export function momentWords(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return dayText(value);
  if (
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/u.test(
      value,
    )
  )
    return value;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return dayTimeText(
    `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`,
  ).replace(/ 00:00$/u, '');
}

/** "removedAssignments" → "Removed assignments": a key without a label, readable. */
export function prettyKey(key: string): string {
  const words = key
    .replace(/[_.-]+/gu, ' ')
    .replace(/([a-z\d])([A-Z])/gu, '$1 $2')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** Words for a key when the app has them, else the fallback (`useAuditLabels().known`). */
type Known = (key: string, fallback: string) => string;

/**
 * A key's label: its own words when the app has them, then the company form's label (the company and accounting
 * settings rows store those field names), else the key made readable.
 */
export function labelOf(known: Known, key: string): string {
  return known(
    `audit.detail.keys.${key}`,
    known(`accounting.company.fields.${key}`, prettyKey(key)),
  );
}
