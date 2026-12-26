import { useApiClient, type ApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { TableSettings } from '#components/data-table/column-settings';
import {
  forgetSavedSettings,
  loadSavedSettings,
} from '#lib/saved-table-settings';

/**
 * Settings read in this page session, by table id, so opening a table again reads nothing (build-plan.md, phase 4:
 * one read per table per page load).
 */
const cache = new Map<string, Promise<TableSettings | null>>();
const known = new Map<string, TableSettings | null>();

/** Forgets every cached table, such as after signing out. Tests use it too. */
export function clearTableSettingsCache(): void {
  cache.clear();
  known.clear();
  forgetSavedSettings();
}

/**
 * Starts the first read of a table's settings now, before its table is on the screen, and keeps the answer for
 * `useTableSettings`. A list page calls it as soon as it knows its table id, so the read runs beside the requests the
 * page makes for its own description instead of after them (docs/design/perf-server.md, "Đợt 4").
 */
export function prefetchTableSettings(api: ApiClient, tableId: string): void {
  if (known.has(tableId) || cache.has(tableId)) return;
  cache.set(tableId, readTableSettings(api, tableId));
}

function readTableSettings(
  api: ApiClient,
  tableId: string,
): Promise<TableSettings | null> {
  return loadSavedSettings(api).then((saved) =>
    saved
      ? ((saved.get(tableId) as TableSettings | undefined) ?? null)
      : api
          .request<{ data: TableSettings | null }>({
            path: `me/tableSettings/${encodeURIComponent(tableId)}`,
          })
          .then((response) => response.data ?? null)
          // A table whose settings cannot be read shows the code's columns rather than nothing.
          .catch(() => null),
  );
}

/** How long changes gather before one write: a drag fires many changes and must not write each pixel. */
export const SAVE_DELAY_MS = 500;

export interface TableSettingsState {
  /** `undefined` while the first read is in flight; `null` when the person has changed nothing. */
  readonly settings: TableSettings | null | undefined;
  /** Shows the change at once and writes it after `SAVE_DELAY_MS`, the last change of a burst winning. */
  readonly save: (next: TableSettings | null) => void;
}

/**
 * One table's settings for the signed-in person. A `null` table id keeps the settings for this render only, for a table
 * that has no stable identity such as a list inside a dialog.
 */
export function useTableSettings(tableId: string | null): TableSettingsState {
  const api = useApiClient();
  const [loaded, setLoaded] = useState<{
    id: string | null;
    settings: TableSettings | null | undefined;
  }>(() => ({
    id: tableId,
    settings: tableId === null ? null : known.get(tableId),
  }));
  const pendingRef = useRef<{ timer?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    if (tableId === null || known.has(tableId)) return;
    let current = true;
    let read = cache.get(tableId);
    if (!read) {
      read = readTableSettings(api, tableId);
      cache.set(tableId, read);
    }
    void read.then((settings) => {
      known.set(tableId, settings);
      if (current) setLoaded({ id: tableId, settings });
    });
    return () => {
      current = false;
    };
  }, [api, tableId]);

  useEffect(() => {
    const state = pendingRef.current;
    return () => clearTimeout(state.timer);
  }, []);

  const save = useCallback(
    (next: TableSettings | null) => {
      setLoaded({ id: tableId, settings: next });
      if (tableId === null) return;
      known.set(tableId, next);
      cache.set(tableId, Promise.resolve(next));
      clearTimeout(pendingRef.current.timer);
      pendingRef.current.timer = setTimeout(() => {
        const path = `me/tableSettings/${encodeURIComponent(tableId)}`;
        void (
          next === null
            ? api.request({ path, method: 'DELETE' })
            : api.request({ path, method: 'PUT', json: next })
        ).catch(() => {
          // The change stays on screen for this session; the next change tries again.
        });
      }, SAVE_DELAY_MS);
    },
    [api, tableId],
  );

  const settings =
    loaded.id === tableId
      ? loaded.settings
      : tableId === null
        ? null
        : known.get(tableId);
  return { settings, save };
}
