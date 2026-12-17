import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * The units a line of an item may be written in (`GET documents/item/units`). The items asked for in one tick go in one request,
 * so a table of thirty lines asks once; an answer is kept a few seconds, long enough for the lines of one screen.
 */

export interface ItemUnit {
  readonly uom: string;
  readonly name: string;
  readonly factor: number;
  readonly source: 'stock' | 'item' | 'common';
}

export interface ItemUnits {
  readonly stockUom: string | null;
  readonly units: readonly ItemUnit[];
}

type Api = ReturnType<typeof useApiClient>;

const KEEP_MS = 10_000;
const held = new Map<
  string,
  { at: number; answer: Promise<ItemUnits | undefined> }
>();
let waiting: Map<string, (units: ItemUnits | undefined) => void> | undefined;

function ask(api: Api, id: string): Promise<ItemUnits | undefined> {
  const kept = held.get(id);
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.answer;
  const answer = new Promise<ItemUnits | undefined>((resolve) => {
    if (!waiting) {
      waiting = new Map();
      queueMicrotask(() => {
        const batch = waiting!;
        waiting = undefined;
        const ids = [...batch.keys()];
        for (let from = 0; from < ids.length; from += 100) {
          const part = ids.slice(from, from + 100);
          api
            .request<{ data: Record<string, ItemUnits> }>({
              path: `documents/item/units?ids=${part.map(encodeURIComponent).join(',')}`,
            })
            .then((reply) =>
              part.forEach((one) => batch.get(one)?.(reply.data[one])),
            )
            .catch(() =>
              part.forEach((one) => {
                held.delete(one);
                batch.get(one)?.(undefined);
              }),
            );
        }
      });
    }
    waiting.set(id, resolve);
  });
  held.set(id, { at: Date.now(), answer });
  return answer;
}

export function useItemUnits(
  itemId: string | undefined,
): ItemUnits | undefined {
  const api = useApiClient();
  const [state, setState] = useState<{
    id: string;
    units: ItemUnits | undefined;
  }>();
  useEffect(() => {
    if (!itemId) return undefined;
    let live = true;
    void ask(api, itemId).then((units) => {
      if (live) setState({ id: itemId, units });
    });
    return () => {
      live = false;
    };
  }, [api, itemId]);
  return state && state.id === itemId ? state.units : undefined;
}
