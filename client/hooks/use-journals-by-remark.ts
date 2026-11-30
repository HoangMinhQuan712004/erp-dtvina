import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

export interface JournalLink {
  readonly id: string;
  readonly number: string;
  readonly status: string;
  readonly voucherType: string;
}

/**
 * The journals the server made for a document (B17): an exchange gain or loss of a payment, the two journals of a revaluation. They
 * carry no link back that a list can filter on, but their remark names the document ("Exchange rate revaluation DGL-2026-00001"), so
 * the newest journals of the given voucher types are read and the ones whose remark has the text are kept. A cancelled journal is left
 * out. `undefined` while the first read is under way, so a link never flashes an id.
 */
export function useJournalsByRemark(
  voucherTypes: readonly string[],
  needle: string,
  enabled: boolean,
): { readonly journals: readonly JournalLink[] | undefined; readonly reload: () => Promise<readonly JournalLink[]> } {
  const api = useApiClient();
  const [journals, setJournals] = useState<readonly JournalLink[]>();
  const types = voucherTypes.join(',');
  const read = useCallback(async (): Promise<readonly JournalLink[]> => {
    const filter = JSON.stringify([
      { field: 'voucherType', op: 'in', value: types.split(',') },
    ]);
    // A document list answers `{ data: { items } }`.
    const rows = await api
      .request<{ data: { items: readonly Record<string, unknown>[] } }>({
        path: `documents/journalEntry/records?filter=${encodeURIComponent(filter)}&sort=-createdAt&limit=200`,
      })
      .then((got) => got.data.items)
      .catch(() => [] as readonly Record<string, unknown>[]);
    return rows
      .filter(
        (row) =>
          row.status !== 'cancelled' &&
          typeof row.remark === 'string' &&
          row.remark.includes(needle),
      )
      .map((row) => ({
        id: String(row.id),
        number: typeof row.number === 'string' ? row.number : '',
        status: typeof row.status === 'string' ? row.status : '',
        voucherType:
          typeof row.voucherType === 'string' ? row.voucherType : '',
      }));
  }, [api, types, needle]);
  const reload = useCallback(async (): Promise<readonly JournalLink[]> => {
    const found = await read();
    setJournals(found);
    return found;
  }, [read]);
  // The state is set when the read answers, not in the effect's own body.
  useEffect(() => {
    if (!enabled || !needle) return undefined;
    let live = true;
    void read().then((found) => {
      if (live) setJournals(found);
    });
    return () => {
      live = false;
    };
  }, [enabled, needle, read]);
  return { journals, reload };
}
