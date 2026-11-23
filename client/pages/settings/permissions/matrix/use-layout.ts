import { useCallback, useState } from 'react';

import { useListDetailWidth } from '#components/list-detail';

import type { PermissionLayout } from './types.js';

/** Where the chosen layout is remembered on this device (mục 6: first time Tổng quan, then the last choice). */
export const LAYOUT_STORAGE_KEY = 'erp2.roles.permissionLayout';

function readLayout(): PermissionLayout {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === 'grid'
      ? 'grid'
      : 'overview';
  } catch {
    return 'overview';
  }
}

function writeLayout(layout: PermissionLayout): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
  } catch {
    // Private windows and blocked storage: the choice lasts for this visit only.
  }
}

/**
 * The layout the person chose and the one shown: a phone (under 768px) always shows Tổng quan and has no switch; the
 * choice is kept for when the screen is wide again.
 */
export function usePermissionLayout(): {
  readonly chosen: PermissionLayout;
  readonly shown: PermissionLayout;
  readonly canSwitch: boolean;
  readonly choose: (layout: PermissionLayout) => void;
} {
  const [chosen, setChosen] = useState<PermissionLayout>(readLayout);
  const canSwitch = useListDetailWidth() !== 'phone';
  const choose = useCallback((layout: PermissionLayout) => {
    setChosen(layout);
    writeLayout(layout);
  }, []);
  return {
    chosen,
    shown: canSwitch ? chosen : 'overview',
    canSwitch,
    choose,
  };
}
