import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { PartyRecord } from '#components/short-form';

export interface Recipient extends PartyRecord {
  /** The order lines the document takes from: what was ordered and what has left in all. */
  readonly ordered?: readonly {
    readonly qty: number;
    readonly delivered: number;
  }[];
}

/**
 * Who and where a delivery goes to, as the document itself says it (`GET /sales/<orders|deliveryNotes>/:id/recipient`): whoever
 * may open the document reads them, with no right to the customer catalog.
 */
export function useRecipient(
  from: 'orders' | 'deliveryNotes',
  id: string,
): Recipient | undefined {
  const api = useApiClient();
  const [held, setHeld] = useState<Recipient>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void api
      .request<{
        data: { name: string; address: string; ordered: Recipient['ordered'] };
      }>({
        path: `sales/${from}/${encodeURIComponent(id)}/recipient`,
      })
      .then(({ data }) => {
        if (live)
          setHeld({
            id,
            name: data.name,
            address: data.address,
            taxId: '',
            phone: '',
            ordered: data.ordered,
          });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, from, id]);
  return held?.id === id ? held : undefined;
}
