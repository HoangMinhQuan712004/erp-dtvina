/** The words of "Chi tiết thao tác" that are not components (`detail-values.tsx`). */

/** Detail keys that only tracing needs: shown under "Thông tin kỹ thuật", never in the reader's list. */
export const TECHNICAL_DETAIL_KEYS: ReadonlySet<string> = new Set([
  'route',
  'backend',
  'queue',
  'jobId',
  'undoOf',
  'roleScopes',
]);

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
