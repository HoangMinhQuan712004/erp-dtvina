import type { CatalogRefs, DescribedField } from '#components/document-list';

/**
 * The name a line carries at the head of its detail panel: a link by its number and name ("1121 Tiền gửi ngân hàng
 * Vietcombank"), else the text it holds. Empty when the page does not know it yet, so the panel falls back to "Dòng 1".
 */
export function linkTitle(
  field: DescribedField | undefined,
  value: string | undefined,
  refs: CatalogRefs | undefined,
): string {
  if (!value) return '';
  if (field?.type !== 'catalog' || !field.catalog) return value;
  const known = refs?.[field.catalog]?.[value];
  if (!known) return '';
  return known.number ? `${known.number} ${known.name}` : known.name;
}
