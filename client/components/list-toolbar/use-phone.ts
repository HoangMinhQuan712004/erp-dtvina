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

/** Under `sm`: the list toolbar folds its extras away (toggle chips into "Lọc", export and sort into one "⋯") to keep one row. */
const NARROW = '(max-width: 639px)';
function subscribeNarrow(onChange: () => void): () => void {
  if (!hasMedia()) return () => {};
  const media = window.matchMedia(NARROW);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Whether the screen is narrower than 640px, where the list toolbar is one row of search, "Lọc" and "⋯". */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => hasMedia() && window.matchMedia(NARROW).matches,
    () => false,
  );
}

/** Whether the screen is a phone: popovers of the list toolbar then rise from the bottom as a sheet. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hasMedia() && window.matchMedia(PHONE).matches,
    () => false,
  );
}
