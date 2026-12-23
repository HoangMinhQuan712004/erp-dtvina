import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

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
  const [held, setHeld] = useState<PartyRecord>();
  useEffect(() => {
    if (!id) return;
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
  }, [api, type, id]);
  return held?.id === id ? held : undefined;
}
