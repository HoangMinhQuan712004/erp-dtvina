import { useSyncExternalStore } from 'react';

/**
 * What a narrow report toolbar hands to the report page's "⋯" menu (`useReportExport`): "Về mặc định" and "Báo cáo đã lưu".
 * Under 640px the toolbar row is the day and "Lọc" only, and there is ONE "⋯" on the page (the report's own menu in the head), not
 * a second one on the row with the same name (owner rule, components.md "One button per job"; the audit of 2026-12-01 found two
 * "Thêm thao tác" at 390). The toolbar and the menu are far apart in the tree, so they meet here; one report is on a page at a time.
 */
export interface ToolbarActions {
  readonly reset?: () => void;
  readonly saved?: () => void;
}

const NONE: ToolbarActions = {};
let current: ToolbarActions = NONE;
const listeners = new Set<() => void>();

/** Sets what the toolbar offers; a toolbar that goes away sets `undefined`. */
export function setToolbarActions(next: ToolbarActions | undefined): void {
  current = next ?? NONE;
  for (const listener of listeners) listener();
}

export function useToolbarActions(): ToolbarActions {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => NONE,
  );
}
