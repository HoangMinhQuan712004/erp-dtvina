import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';

/**
 * The setting a search result or a `#<id>` address points at: its row is outlined and carries "Kết quả tìm “…”" for four
 * seconds (docs/design/accounting-ui.md, "Tìm cài đặt"). A tiny store, so a row learns it is the target without the page
 * threading a prop through every group.
 */
interface Target {
  readonly id: string;
  readonly label?: string;
}

let current: Target | undefined;
const listeners = new Set<() => void>();
const publish = (next: Target | undefined) => {
  current = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The current target when it is this setting, else undefined. */
export function useIsSettingTarget(id: string | undefined): Target | undefined {
  const target = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  return id !== undefined && target?.id === id ? target : undefined;
}

export const TARGET_MS = 4000;
const FOCUSABLE =
  'input:not([disabled]), button:not([disabled]), [role="combobox"]:not([disabled]), [role="switch"]:not([disabled]), [role="radio"][aria-checked="true"], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Scrolls the setting `id` to the middle of the screen and puts the caret in its control, with no outline: the way to a
 * row whose save was refused. False when the page has no such row.
 */
export function focusSetting(id: string): boolean {
  const row = document.querySelector<HTMLElement>(
    `[data-setting-id="${CSS.escape(id)}"]`,
  );
  if (!row) return false;
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const control = row.querySelector<HTMLElement>(
    FOCUSABLE.split(', ')
      .map((part) => `[data-setting-control] ${part}`)
      .join(', '),
  );
  control?.focus({ preventScroll: true });
  return true;
}

/** `focusSetting`, then outlines the row with the search note for four seconds: how a search result is shown. */
export function revealSetting(id: string, label?: string): boolean {
  if (!focusSetting(id)) return false;
  publish({ id, ...(label ? { label } : {}) });
  return true;
}

/**
 * Reads `#<id>` of the address once the page has its data (`ready`) and reveals that setting; a search that picks a
 * setting of the tab already open changes only the hash, and is read the same way. `state.query` names the search.
 */
export function useSettingTarget(ready: boolean): void {
  const location = useLocation();
  useEffect(() => {
    if (!ready) return;
    const id = decodeURIComponent(location.hash.replace(/^#/u, ''));
    if (!id) return;
    const state = location.state as { settingQuery?: unknown } | null;
    const label =
      typeof state?.settingQuery === 'string' ? state.settingQuery : undefined;
    // The rows mount a frame after the data arrives.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => revealSetting(id, label));
    });
    const timer = setTimeout(() => publish(undefined), TARGET_MS + 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [ready, location.hash, location.key, location.state]);
}
