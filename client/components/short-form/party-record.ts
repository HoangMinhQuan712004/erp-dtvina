import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { peekRead } from '#lib/read-ahead';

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

const partyOf = (id: string, data: Record<string, unknown>): PartyRecord => ({
  id,
  name: typeof data.name === 'string' ? data.name : '',
  taxId: typeof data.taxId === 'string' ? data.taxId : '',
  phone: typeof data.phone === 'string' ? data.phone : '',
  address: typeof data.address === 'string' ? data.address : '',
});

/** The customer or supplier picked, for the party card: its name (initials) and tax code. A refused read shows nothing. */
export function usePartyRecord(
  type: 'customer' | 'supplier',
  id: string,
): PartyRecord | undefined {
  const api = useApiClient();
  // A role that may not read the catalog (a storekeeper on a receipt) is not asked to: the card keeps the name it has.
  const mayRead = useDocumentCan(type, 'view').can;
  // Already here when it came with the record's page (`#lib/read-ahead`): the card is drawn whole at once.
  const [held, setHeld] = useState<PartyRecord | undefined>(() => {
    const early = peekRead<{ data: Record<string, unknown> }>(
      `documents/${type}/records/${encodeURIComponent(id)}`,
    );
    // The server sent it only if this person may read it, so it needs no check of its own here.
    return early && id ? partyOf(id, early.data.data) : undefined;
  });
  useEffect(() => {
    if (!id || !mayRead) return;
    let live = true;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/${type}/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const next = partyOf(id, data);
        // The same party keeps the same object: the form is not drawn again for an answer it already shows.
        if (live)
          setHeld((old) =>
            old && JSON.stringify(old) === JSON.stringify(next) ? old : next,
          );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, type, id, mayRead]);
  return held?.id === id ? held : undefined;
}
