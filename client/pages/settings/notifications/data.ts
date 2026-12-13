import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useCallback, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import {
  LOGS_RESOURCE,
  paths,
  SETTINGS_RESOURCE,
  type Channel,
  type Scenario,
} from './model.js';

/**
 * A copy of the last answer that the page may change in place until the next answer replaces it (state derived from
 * a prop, without an effect: https://react.dev/learn/you-might-not-need-an-effect).
 */
export function useLocalCopy<T>(
  answer: T | undefined,
): readonly [
  T | undefined,
  (update: (old: T | undefined) => T | undefined) => void,
] {
  const [state, setState] = useState<{ source?: T; value?: T }>({});
  let current = state;
  if (answer !== undefined && answer !== state.source) {
    current = { source: answer, value: answer };
    setState(current);
  }
  const set = useCallback(
    (update: (old: T | undefined) => T | undefined) =>
      setState((old) => ({ ...old, value: update(old.value) })),
    [],
  );
  return [current.value, set] as const;
}

/**
 * The scenarios as the page shows them: the last answer of `GET /scenarios`, with the switches changed since then
 * applied in place (a switch saves at once and the server answers the changed scenario). A new read replaces them.
 */
export function useScenarios() {
  const request = useListData<{ data: readonly Scenario[] }>(
    paths.scenarios,
    true,
  );
  const [items, setItems] = useLocalCopy(request.data?.data);
  return {
    items,
    error: request.error,
    reload: request.reload,
    setItems,
  };
}

export function useChannels() {
  const request = useListData<{ data: readonly Channel[] }>(
    paths.channels,
    true,
  );
  const [items, setItems] = useLocalCopy(request.data?.data);
  return {
    items,
    error: request.error,
    reload: request.reload,
    setItems,
  };
}

/**
 * What the viewer may do here, read from the session's permission snapshot. The server checks every request again;
 * these only decide which controls show (`update`: switches, content, retry; `test`: test sends; logs: the history).
 */
export function useNotificationCan() {
  const updateCheck = useCan({ resource: SETTINGS_RESOURCE, action: 'update' });
  const update = updateCheck.can;
  /** True while the update permission is still being asked, so a caller can wait instead of flashing the read-only control. */
  const updatePending = updateCheck.isPending;
  const test = useCan({ resource: SETTINGS_RESOURCE, action: 'test' }).can;
  const logs = useCan({ resource: LOGS_RESOURCE, action: 'access' }).can;
  return { update, updatePending, test, logs };
}
