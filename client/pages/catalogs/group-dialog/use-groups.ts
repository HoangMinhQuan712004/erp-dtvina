import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { TreeItem } from '../tree/model.js';

import { nodeOf, type GroupNode } from './model.js';

/** How many branches are read at once. */
const BATCH = 8;
/** A catalog of groups is small; a larger one shows its first levels. */
const CAP = 1000;

export interface Groups {
  /** Undefined while the first read is under way. */
  readonly nodes: readonly GroupNode[] | undefined;
  readonly failed: boolean;
}

/** Every group of one tree catalog, a level at a time; `revision` reads them again. */
export function useGroups(type: string, revision: number): Groups {
  const api = useApiClient();
  const [state, setState] = useState<Groups>({
    nodes: undefined,
    failed: false,
  });
  useEffect(() => {
    let live = true;
    const read = async (parent?: string): Promise<readonly TreeItem[]> =>
      (
        await api.request<{ data: { items: readonly TreeItem[] } }>({
          path: `documents/${type}/tree/children`,
          query: { ...(parent ? { parent } : {}), limit: 500 },
        })
      ).data.items;
    void (async () => {
      try {
        const found: TreeItem[] = [...(await read())];
        for (let at = 0; at < found.length && found.length < CAP; ) {
          const batch = found.slice(at, at + BATCH);
          at += batch.length;
          const under = await Promise.all(
            batch
              .filter((item) => item.hasChildren)
              .map((item) => read(item.id)),
          );
          found.push(...under.flat());
        }
        if (live) setState({ nodes: found.map(nodeOf), failed: false });
      } catch {
        if (live) setState((held) => ({ ...held, failed: true }));
      }
    })();
    return () => {
      live = false;
    };
  }, [api, type, revision]);
  return state;
}
