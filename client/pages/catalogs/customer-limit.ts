/** The credit limit of a customer: the line it is stored in, and whether one box says all of it. */
import type { DocumentTypeDescription } from '#components/document-list';

export const LIMITS = 'creditLimits';

/**
 * The "Công nợ" card holds the credit limit only while that is all the limit's row has; a project that shows more of the row
 * gets the whole table under the left part, as every other table.
 */
export function onlyLimit(description: DocumentTypeDescription): boolean {
  const line = description.lines.find((one) => one.key === LIMITS);
  return line?.fields.length === 1 && line.fields[0].name === 'creditLimit';
}
