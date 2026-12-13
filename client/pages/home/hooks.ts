import { useEffect, useState, useSyncExternalStore } from 'react';

import { primaryNearBad } from './model.js';

/**
 * The moment a block's read failed, the time the browser received the error ("Máy chủ không trả lời lúc 08:42"). The server
 * does not stamp it: nothing came back to carry one.
 */
export function useFailedAt(failed: boolean): Date | undefined {
  const [at, setAt] = useState<Date | undefined>();
  useEffect(() => {
    // The browser notes the time the error arrived, which only an effect may read.
    // oxlint-disable-next-line react/set-state-in-effect
    setAt(failed ? new Date() : undefined);
  }, [failed]);
  return at;
}

const THEME_EVENTS = ['style', 'class', 'data-theme'];

function subscribeTheme(notify: () => void): () => void {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: THEME_EVENTS,
  });
  return () => observer.disconnect();
}

function readNearBad(): boolean {
  const style = getComputedStyle(document.documentElement);
  return primaryNearBad(
    style.getPropertyValue('--primary'),
    style.getPropertyValue('--status-cancelled'),
  );
}

/**
 * Whether the brand colour is a red, near enough that "Đang chờ bạn" could be mistaken for "Quá hạn" (ghi-chu.md, "Luật màu
 * thương hiệu gần đỏ"). Read from the theme's variables, so a customer's colour is judged as it is drawn.
 */
export function usePrimaryNearBad(): boolean {
  return useSyncExternalStore(subscribeTheme, readNearBad, () => false);
}
