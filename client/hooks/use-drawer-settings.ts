import {
  apiClientToken,
  ClientApplicationContext,
  type ApiClient,
} from '@nocobase/app-client';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';

import {
  forgetSavedSettings,
  loadSavedSettings,
} from '#lib/saved-table-settings';

/**
 * How one person left one kind of drawer (docs/design/drawer.md, "Co giãn" item 6 and "Chứng từ và danh mục" item 7):
 * its width in CSS pixels, and whether a record's drawer was opened to the whole content area.
 */
export interface DrawerSettings {
  readonly width?: number;
  readonly expanded?: boolean;
}

/** The widest width kept; the server refuses more (`server/providers/table-settings.ts`). */
export const MAX_SAVED_DRAWER_WIDTH = 4000;

/**
 * Drawers keep their settings beside the person's table settings (`/api/me/tableSettings/:tableId`, docs/design/
 * table.md "Lưu theo người dùng"), under the table id `drawer.<key>` and its `drawer` part, so the same row,
 * permission and API serve both. The key is fixed per kind of drawer: the route's name unless the drawer names one.
 */
export const drawerSettingsId = (key: string) =>
  `drawer.${key}`.replace(/[^A-Za-z0-9._-]/gu, '-').slice(0, 100);

const cache = new Map<string, Promise<DrawerSettings | null | undefined>>();
const known = new Map<string, DrawerSettings | null>();

/** Forgets what this page session read, such as after signing out. Tests use it too. */
export function clearDrawerSettingsCache(): void {
  cache.clear();
  known.clear();
  forgetSavedSettings();
}

/**
 * A copy in this browser of what the server last said, read synchronously when a drawer opens, so a drawer the person
 * left wide or at full size opens that way at once instead of opening at its default and jumping when the server
 * answers (owner, 2026-11-22). The server stays the record; the copy is only a convenience and may be missing.
 */
const LOCAL_PREFIX = 'erp2.drawerSettings.';
function readLocal(id: string): DrawerSettings | null | undefined {
  try {
    const text = window.localStorage.getItem(LOCAL_PREFIX + id);
    if (text === null) return undefined;
    const value = JSON.parse(text) as DrawerSettings | null;
    return value && typeof value === 'object' ? value : null;
  } catch {
    return undefined;
  }
}
function writeLocal(id: string, settings: DrawerSettings | null): void {
  try {
    window.localStorage.setItem(LOCAL_PREFIX + id, JSON.stringify(settings));
  } catch {
    // Private windows and blocked storage: the server copy still applies.
  }
}

/** A burst of key presses writes once. */
export const DRAWER_SAVE_DELAY_MS = 300;

function readServer(
  api: ApiClient,
  id: string,
): Promise<DrawerSettings | null | undefined> {
  let read = cache.get(id);
  if (!read) {
    read = loadSavedSettings(api).then((saved) =>
      saved
        ? ((saved.get(id) as { drawer?: DrawerSettings } | undefined)?.drawer ??
          null)
        : api
            .request<{ data: { drawer?: DrawerSettings } | null }>({
              path: `me/tableSettings/${encodeURIComponent(id)}`,
            })
            .then((response) => response.data?.drawer ?? null)
            // Unreadable: the copy in this browser, else the default width.
            .catch(() => undefined),
    );
    cache.set(id, read);
  }
  return read;
}

/** Reads a kind of drawer's settings before the drawer opens; the drawer then finds them asked. */
export function prefetchDrawerSettings(api: ApiClient, key: string): void {
  const id = drawerSettingsId(key);
  if (!known.has(id)) void readServer(api, id);
}

/**
 * One kind of drawer's settings for the signed-in person. `null` as the key keeps them for this opening only. `loaded`
 * turns true once the stored settings are known, so the drawer does not save over them before reading them.
 */
export function useDrawerSettings(key: string | null): {
  readonly settings: DrawerSettings | null;
  readonly loaded: boolean;
  readonly save: (next: DrawerSettings) => void;
} {
  // A drawer rendered outside an application (a component test, a fixture) keeps its width for the opening only.
  const app = useContext(ClientApplicationContext);
  const api = app?.services.resolve(apiClientToken);
  const id = key === null || !api ? null : drawerSettingsId(key);
  const [state, setState] = useState<{
    id: string | null;
    settings: DrawerSettings | null | undefined;
  }>(() => ({
    id,
    settings:
      id === null ? null : known.has(id) ? known.get(id) : readLocal(id),
  }));
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The write waiting out the delay; sent at once when the drawer closes before it is due, never dropped. */
  const pendingRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (id === null || !api || known.has(id)) return;
    let current = true;
    void readServer(api, id).then((answer) => {
      const settings = answer === undefined ? (readLocal(id) ?? null) : answer;
      known.set(id, settings);
      if (answer !== undefined) writeLocal(id, settings);
      if (current) setState({ id, settings });
    });
    return () => {
      current = false;
    };
  }, [api, id]);

  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
      pendingRef.current?.();
    },
    [],
  );

  const save = useCallback(
    (next: DrawerSettings) => {
      const clean: DrawerSettings = {
        ...(next.width !== undefined
          ? {
              width: Math.min(
                MAX_SAVED_DRAWER_WIDTH,
                Math.max(1, Math.round(next.width)),
              ),
            }
          : {}),
        ...(next.expanded ? { expanded: true } : {}),
      };
      const empty = clean.width === undefined && !clean.expanded;
      setState({ id, settings: empty ? null : clean });
      if (id === null || !api) return;
      known.set(id, empty ? null : clean);
      writeLocal(id, empty ? null : clean);
      cache.set(id, Promise.resolve(empty ? null : clean));
      clearTimeout(timerRef.current);
      const send = () => {
        pendingRef.current = undefined;
        const path = `me/tableSettings/${encodeURIComponent(id)}`;
        void (
          empty
            ? api.request({ path, method: 'DELETE' })
            : api.request({ path, method: 'PUT', json: { drawer: clean } })
        ).catch(() => {
          // The width stays for this page session; the next change tries again.
        });
      };
      pendingRef.current = send;
      timerRef.current = setTimeout(send, DRAWER_SAVE_DELAY_MS);
    },
    [api, id],
  );

  const settings =
    state.id === id
      ? state.settings
      : id === null
        ? null
        : known.has(id)
          ? known.get(id)
          : readLocal(id);
  return {
    settings: settings ?? null,
    loaded: settings !== undefined,
    save,
  };
}
