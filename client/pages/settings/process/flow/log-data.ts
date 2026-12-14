import type { FlowChange, FlowGraph } from '@erp2/approval-graph';
import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

import { buildListPath } from '#hooks/use-list-data';

/**
 * What `GET /api/process/types/:type/log` sends (server/approval/log.ts): lines of three kinds, with codes and no
 * sentences; the browser words them (`log-words.ts`).
 */
export type LogKind = 'flow' | 'active' | 'parameters';
export const LOG_KINDS: readonly LogKind[] = ['flow', 'active', 'parameters'];

export interface LogLine {
  readonly id: string;
  readonly kind: 'flowVersion' | 'flowActive' | 'parameters';
  readonly at: string;
  readonly actor: { readonly id: string; readonly name: string } | null;
  readonly eventId?: string;
  readonly flowId?: string;
  readonly flowTitle?: string;
  readonly archived?: boolean;
  readonly version?: number;
  readonly schema?: 1 | 2;
  readonly current?: boolean;
  readonly auto?: boolean;
  readonly steps?: number;
  readonly first?: boolean;
  readonly previousSchema?: 1 | 2;
  readonly changes?: readonly FlowChange[];
  readonly more?: number;
  readonly active?: boolean;
  readonly parameterVersion?: number;
  readonly parameters?: readonly {
    readonly name: string;
    readonly from: unknown;
    readonly to: unknown;
  }[];
}

interface LogPage {
  readonly data: readonly LogLine[];
  readonly meta: { readonly nextCursor: string | null };
}

export interface LogFilters {
  readonly kind?: LogKind;
  readonly actorId?: string;
  readonly from?: string;
  readonly to?: string;
}

export interface LogState {
  readonly lines: readonly LogLine[];
  readonly next: string | null;
  readonly loading: boolean;
  readonly error: unknown;
}

const FIRST: LogState = { lines: [], next: null, loading: true, error: null };

/** The log of a type, 30 lines a page by cursor; another filter starts again and an older answer is never shown. */
export function useFlowLog(type: string, filters: LogFilters) {
  const api = useApiClient();
  const query = {
    kinds: filters.kind,
    actorId: filters.actorId,
    from: filters.from,
    to: filters.to,
    limit: 30,
  };
  const base = `process/types/${encodeURIComponent(type)}/log`;
  const path = buildListPath(base, query);
  const [revision, setRevision] = useState(0);
  const key = `${path}#${revision}`;
  const [raw, setRaw] = useState<{ key: string } & LogState>({
    key: '',
    ...FIRST,
  });
  useEffect(() => {
    const controller = new AbortController();
    api.request<LogPage>({ path, signal: controller.signal }).then(
      (page) =>
        setRaw({
          key,
          lines: page.data,
          next: page.meta.nextCursor,
          loading: false,
          error: null,
        }),
      (error: unknown) => {
        if (!controller.signal.aborted)
          setRaw({ key, ...FIRST, loading: false, error });
      },
    );
    return () => controller.abort();
  }, [api, path, key]);
  const state: LogState = raw.key === key ? raw : FIRST;
  const more = useCallback(async () => {
    if (!state.next || state.loading) return;
    const cursor = state.next;
    setRaw((old) => ({ ...old, loading: true }));
    try {
      const page = await api.request<LogPage>({
        path: buildListPath(base, { ...query, cursor }),
      });
      setRaw((old) =>
        old.key === key
          ? {
              ...old,
              lines: [...old.lines, ...page.data],
              next: page.meta.nextCursor,
              error: null,
              loading: false,
            }
          : old,
      );
    } catch (error) {
      setRaw((old) =>
        old.key === key ? { ...old, error, loading: false } : old,
      );
    }
    // `query` is rebuilt every render; `path` stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, base, path, key, state.next, state.loading]);
  return {
    ...state,
    more,
    reload: () => setRevision((old) => old + 1),
  };
}

/** A saved version of a flow as `GET /api/approvals/flows/:flowId/versions/:version` sends it. */
export interface VersionDetail {
  readonly flowId: string;
  readonly version: number;
  readonly title: string;
  /** The diagram, for a version of the new shape. */
  readonly graph?: FlowGraph;
  /** The old shape: levels of approvers, for a version saved before diagrams. */
  readonly definition: {
    readonly levels?: readonly {
      readonly title?: string;
      readonly approvers?: readonly unknown[];
    }[];
  };
  readonly savedById: string | null;
  readonly savedByName: string | null;
  readonly savedAt: string;
  readonly usedFrom: string | null;
  readonly usedTo: string | null;
  readonly refs: {
    readonly users: Readonly<Record<string, string>>;
    readonly units: Readonly<Record<string, string>>;
  };
}

/** A saved version never changes, so the answer is kept for the whole session (the server marks it `immutable`). */
const VERSIONS = new Map<string, Promise<VersionDetail>>();

export function loadVersion(
  api: ReturnType<typeof useApiClient>,
  flowId: string,
  version: number,
): Promise<VersionDetail> {
  const id = `${flowId}:${version}`;
  const kept = VERSIONS.get(id);
  if (kept) return kept;
  const asked = api
    .request<{ data: VersionDetail }>({
      path: `approvals/flows/${encodeURIComponent(flowId)}/versions/${version}`,
    })
    .then((answer) => answer.data);
  VERSIONS.set(id, asked);
  asked.catch(() => VERSIONS.delete(id));
  return asked;
}

/** One or two versions of a flow for the pane. */
export function useVersions(
  flowId: string | undefined,
  versions: readonly number[],
): {
  readonly byVersion: ReadonlyMap<number, VersionDetail>;
  readonly loading: boolean;
  readonly error: boolean;
  readonly retry: () => void;
} {
  const api = useApiClient();
  const wanted = versions.join(',');
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<{
    key: string;
    byVersion: ReadonlyMap<number, VersionDetail>;
    error: boolean;
  }>({ key: '', byVersion: new Map(), error: false });
  const key = `${flowId}:${wanted}:${tries}`;
  useEffect(() => {
    if (!flowId || !wanted) return;
    let alive = true;
    Promise.all(
      wanted.split(',').map((item) => loadVersion(api, flowId, Number(item))),
    ).then(
      (list) => {
        if (alive)
          setState({
            key,
            byVersion: new Map(list.map((item) => [item.version, item])),
            error: false,
          });
      },
      () => {
        if (alive) setState({ key, byVersion: new Map(), error: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [api, flowId, wanted, key]);
  const here = state.key === key;
  return {
    byVersion: here ? state.byVersion : new Map(),
    loading: Boolean(flowId && wanted) && !here,
    error: here && state.error,
    retry: () => setTries((old) => old + 1),
  };
}
