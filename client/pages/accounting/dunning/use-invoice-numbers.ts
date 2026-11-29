import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { textOf } from '../doc-screen/text.js';

/**
 * The numbers of the invoices a screen's rows name by id (a dunning's overdue payments hold the invoice's id, a person reads its
 * number). Read once for each id the screen has not seen; a row whose invoice cannot be read shows its id.
 */
export function useInvoiceNumbers(
  type: 'salesInvoice' | 'purchaseInvoice',
  ids: readonly string[],
  /** Numbers the screen already knows (the dialog that took the invoices). */
  known: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, string>>>({});
  const wanted = [...new Set(ids)]
    .filter((id) => id && !known[id] && found[id] === undefined)
    .sort()
    .join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    void Promise.all(
      wanted.split(',').map((id) =>
        api
          .request<{ data: Record<string, unknown> }>({
            path: `documents/${type}/records/${encodeURIComponent(id)}`,
          })
          .then(({ data }) => [id, textOf(data.number) || id] as const)
          .catch(() => [id, id] as const),
      ),
    ).then((pairs) => {
      if (live) setFound((held) => ({ ...held, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
  }, [api, type, wanted]);
  return { ...found, ...known };
}
