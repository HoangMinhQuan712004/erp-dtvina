import type { DocumentFieldInfo } from './model.js';

/**
 * A field's label. A type that has not translated its title leaves the key itself ("title", "amount"), which would
 * show raw: the field's common names read in words, anything else as its name spaced out ("deliveryDate" as "Delivery date").
 */
export function fieldLabel(
  field: Pick<DocumentFieldInfo, 'name' | 'title'>,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const label = t(field.title, { defaultValue: '' });
  if (label && label !== field.title) return label;
  // A title that is already words (it has a space or letters beyond a key's) is shown as written.
  if (/[\s\u00C0-\u1EF9]/u.test(field.title)) return field.title;
  const spaced = field.name
    .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
    .replace(/[_-]+/gu, ' ')
    .toLowerCase();
  return t(`inboxPage.fieldNames.${field.name}`, {
    defaultValue: spaced.charAt(0).toUpperCase() + spaced.slice(1),
  });
}
