import type { DocMetaItem } from '#components/document-form/doc-view';

import { AllowHead } from './allow-on-submit.js';
import type { AllowOnSubmit } from './allow-on-submit-context.js';

/**
 * The head meta of an approved voucher with its editable fields as inputs: a field already in the list has its value
 * replaced by the input, one that is not (it has no value to read) is added at the end.
 */
export function allowMeta(
  items: readonly DocMetaItem[],
  allow: AllowOnSubmit | null,
): DocMetaItem[] {
  if (!allow) return [...items];
  const editable = new Set(allow.spec.head.map((field) => field.key));
  const seen = new Set<string>();
  const mapped = items.map((item) => {
    if (!editable.has(item.key)) return item;
    seen.add(item.key);
    return { ...item, value: <AllowHead name={item.key} />, span: 2 as const };
  });
  const added = allow.spec.head
    .filter((field) => !seen.has(field.key))
    .map(
      (field): DocMetaItem => ({
        key: field.key,
        label: allow.label(field.key),
        value: <AllowHead name={field.key} />,
        span: field.kind === 'text' ? 2 : 1,
      }),
    );
  return [...mapped, ...added];
}

