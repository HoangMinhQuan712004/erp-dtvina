import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { useDocumentCan } from '../../routing/document-view-access.js';

export interface PartyRecord {
  readonly id: string;
  readonly name: string;
  readonly taxId: string;
  readonly phone: string;
  readonly address: string;
}

/** The line under a party's name: the tax code, else the phone, then the address. */
export function partyLine(
  party: PartyRecord | undefined,
  taxLabel: (taxId: string) => string,
): string {
  if (!party) return '';
  return [party.taxId ? taxLabel(party.taxId) : party.phone, party.address]
    .filter(Boolean)
    .join(', ');
}

/** The customer or supplier picked, for the party card: its name (initials) and tax code. A refused read shows nothing. */
export function usePartyRecord(
  type: 'customer' | 'supplier',
  id: string,
): PartyRecord | undefined {
  const api = useApiClient();
  // A role that may not read the catalog (a storekeeper on a receipt) is not asked to: the card keeps the name it has.
  const mayRead = useDocumentCan(type, 'view').can;
  const [held, setHeld] = useState<PartyRecord>();
  useEffect(() => {
    if (!id || !mayRead) return;
    let live = true;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/${type}/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        if (live)
          setHeld({
            id,
            name: typeof data.name === 'string' ? data.name : '',
            taxId: typeof data.taxId === 'string' ? data.taxId : '',
            phone: typeof data.phone === 'string' ? data.phone : '',
            address: typeof data.address === 'string' ? data.address : '',
          });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, type, id, mayRead]);
  return held?.id === id ? held : undefined;
}
