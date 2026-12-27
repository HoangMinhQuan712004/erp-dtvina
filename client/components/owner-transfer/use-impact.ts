import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { OwnerImpact } from './model.js';

/** The types whose records bring open documents along when they change owner (server `LINKED_TYPES`). */
const WITH_DOCUMENTS: ReadonlySet<string> = new Set(['customer']);

/** Whether this type's transfer can take open documents along; the box is left out of every other type. */
export const hasLinkedDocuments = (type: string): boolean =>
  WITH_DOCUMENTS.has(type);

/**
 * The open quotations and sales orders that would follow these records (`ownerImpact`), read again when the records
 * change. Undefined until the first answer, and for a type with no linked documents.
 */
export function useOwnerImpact(
  type: string,
  ids: readonly string[],
): OwnerImpact | undefined {
  const api = useApiClient();
  const [impact, setImpact] = useState<OwnerImpact>();
  const key = ids.join(',');
  useEffect(() => {
    if (!hasLinkedDocuments(type) || !ids.length) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      api
        .request<{ data: OwnerImpact }>({
          path: `documents/${type}/ownerImpact`,
          method: 'POST',
          json: { ids },
          signal: controller.signal,
        })
        .then(({ data }) => setImpact(data))
        .catch(() => {
          // No count: the box is left out, and the transfer still moves the records.
          if (!controller.signal.aborted) setImpact(undefined);
        });
    });
    return () => {
      controller.abort();
    };
    // `ids` is read through `key`: a new array of the same ids asks nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, type, key]);
  // Nothing to count for a type with no linked documents, or with no record left.
  return hasLinkedDocuments(type) && ids.length ? impact : undefined;
}
