import { useSyncExternalStore } from 'react';

/** A phone's width, as the cards of `DataTable` read it (under `md`); false where the browser cannot say. */
const PHONE = '(max-width: 767px)';
const hasMedia = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';
function subscribe(onChange: () => void): () => void {
  if (!hasMedia()) return () => {};
  const media = window.matchMedia(PHONE);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Whether the screen is a phone: popovers of the list toolbar then rise from the bottom as a sheet. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hasMedia() && window.matchMedia(PHONE).matches,
    () => false,
  );
}
