import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useDataChange } from '#hooks/use-data-changes';

import {
  EMPTY_TREE,
  OPEN_ALL_CAP,
  ROOT,
  expandable,
  pathOf,
  withBranch,
  withBranchStatus,
  withOpen,
  type TreeItem,
  type TreeState,
} from './model.js';

/** A node page of `GET /documents/:type/tree/children`. */
interface ChildrenPage {
  readonly items: readonly TreeItem[];
  readonly hasMore: boolean;
}

/** How many branches "Mở hết" reads at once. */
const BATCH = 12;
/** How long a row found by a search or just added keeps its background. */
const FLASH_MS = 2000;

export interface CatalogTree {
  readonly state: TreeState;
  /** Rows to tint (a search result, a new node) and the one to scroll to; `nonce` makes a repeated target count. */
  readonly fresh: ReadonlySet<string>;
  readonly target: { readonly id: string; readonly nonce: number } | undefined;
  /** "Mở hết" stopped at two levels because the tree is larger than the cap. */
  readonly limited: boolean;
  readonly busy: boolean;
  readonly toggle: (id: string) => void;
  readonly load: (parent: string) => Promise<void>;
  /** Reads a branch when it is not read yet or failed to read; nothing when it is. */
  readonly ensure: (parent: string) => void;
  readonly openAll: () => Promise<void>;
  readonly closeAll: () => void;
  /**
   * Opens every branch above a node, tints it and scrolls to it. Answers the ids above the node, the root's child first
   * (a phone's trail), or nothing when the node cannot be found.
   */
  readonly reveal: (id: string) => Promise<readonly string[] | undefined>;
}

/**
 * The tree of one catalog, loaded a level at a time (`GET /documents/:type/tree/children`). A write to the catalog
 * (`documents/<type>`) reads again the roots and every open branch and drops the closed ones, which read when opened.
 */
export function useCatalogTree(type: string): CatalogTree {
  const api = useApiClient();
  const stored = useRef<TreeState>(EMPTY_TREE);
  const [state, setState] = useState<TreeState>(EMPTY_TREE);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<CatalogTree['target']>();
  const [limited, setLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nonce = useRef(0);

  const update = useCallback((change: (before: TreeState) => TreeState) => {
    stored.current = change(stored.current);
    setState(stored.current);
  }, []);

  const flash = useCallback((ids: readonly string[]) => {
    setFresh(new Set(ids));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFresh(new Set()), FLASH_MS);
  }, []);

  useEffect(
    () => () => {
      epoch.current += 1;
      clearTimeout(timer.current);
    },
    [],
  );

  const load = useCallback(
    async (parent: string): Promise<void> => {
      const mine = epoch.current;
      update((before) => withBranchStatus(before, parent, 'loading'));
      try {
        const { data } = await api.request<{ data: ChildrenPage }>({
          path: `documents/${type}/tree/children`,
          query: { ...(parent === ROOT ? {} : { parent }), limit: 500 },
        });
        if (mine !== epoch.current) return;
        update((before) => withBranch(before, parent, data));
      } catch (error) {
        if (mine !== epoch.current) return;
        const reason = (error as { reason?: string } | null)?.reason;
        if (reason === 'DOC_NOT_FOUND' && parent !== ROOT) {
          // The node was deleted since: its branch goes with it.
          update((before) => {
            const branches = new Map(before.branches);
            branches.delete(parent);
            return withOpen({ ...before, branches }, [parent], false);
          });
          return;
        }
        update((before) => withBranchStatus(before, parent, 'error'));
      }
    },
    [api, type, update],
  );

  useEffect(() => {
    void load(ROOT);
  }, [load]);

  const reload = useCallback(async (): Promise<void> => {
    epoch.current += 1;
    const known = new Set(stored.current.items.keys());
    const open = [...stored.current.open];
    update((before) => {
      const branches = new Map(
        [...before.branches].filter(
          ([key]) => key === ROOT || before.open.has(key),
        ),
      );
      return { ...before, branches };
    });
    // The nodes read again under the same generation: a later write bumps it and drops these answers.
    await Promise.all([ROOT, ...open].map((key) => load(key)));
    const added = [...stored.current.items.keys()].filter(
      (id) => !known.has(id),
    );
    if (known.size && added.length) flash(added);
  }, [load, update, flash]);

  useDataChange([`documents/${type}`], () => void reload());

  const ensure = useCallback(
    (id: string): void => {
      const branch = stored.current.branches.get(id);
      if (!branch || branch.status === 'error') void load(id);
    },
    [load],
  );

  const toggle = useCallback(
    (id: string): void => {
      const current = stored.current;
      if (current.open.has(id)) {
        update((before) => withOpen(before, [id], false));
        return;
      }
      update((before) => withOpen(before, [id], true));
      const branch = current.branches.get(id);
      if (!branch || branch.status === 'error') void load(id);
    },
    [load, update],
  );

  const openAll = useCallback(async (): Promise<void> => {
    setBusy(true);
    setLimited(false);
    const mine = epoch.current;
    try {
      for (;;) {
        const wanted = expandable(stored.current).filter(
          (id) => stored.current.branches.get(id)?.status !== 'ready',
        );
        if (!wanted.length || stored.current.items.size > OPEN_ALL_CAP) break;
        for (let at = 0; at < wanted.length; at += BATCH) {
          await Promise.all(wanted.slice(at, at + BATCH).map((id) => load(id)));
          if (mine !== epoch.current) return;
        }
        // A branch that failed to read would be asked again for ever.
        if (
          wanted.every(
            (id) => stored.current.branches.get(id)?.status !== 'ready',
          )
        )
          break;
      }
      const tooBig = stored.current.items.size > OPEN_ALL_CAP;
      setLimited(tooBig);
      const groups = expandable(stored.current).filter(
        (id) => !tooBig || pathOf(stored.current, id).length <= 2,
      );
      update((before) => withOpen(before, groups, true));
    } finally {
      setBusy(false);
    }
  }, [load, update]);

  const closeAll = useCallback((): void => {
    setLimited(false);
    update((before) => withOpen(before, [...before.open], false));
  }, [update]);

  const reveal = useCallback(
    async (id: string): Promise<readonly string[] | undefined> => {
      let chain: readonly TreeItem[];
      try {
        const { data } = await api.request<{ data: TreeItem[] }>({
          path: `documents/${type}/records/${encodeURIComponent(id)}/ancestors`,
        });
        chain = data;
      } catch {
        return undefined;
      }
      for (const key of [ROOT, ...chain.map((node) => node.id)])
        if (stored.current.branches.get(key)?.status !== 'ready')
          await load(key);
      update((before) =>
        withOpen(
          before,
          chain.map((node) => node.id),
          true,
        ),
      );
      if (!stored.current.items.has(id)) return undefined;
      flash([id]);
      nonce.current += 1;
      setTarget({ id, nonce: nonce.current });
      return chain.map((node) => node.id);
    },
    [api, type, load, update, flash],
  );

  return {
    state,
    fresh,
    target,
    limited,
    busy,
    toggle,
    load,
    ensure,
    openAll,
    closeAll,
    reveal,
  };
}
