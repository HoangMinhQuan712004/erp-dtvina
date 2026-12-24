/**
 * "The draft is saved, sending it was refused" (#58): the error strip then says so instead of "Chưa lưu được", and the
 * form's bar stops counting what to fix "before saving". One record drawer is open at a time, so one value is enough.
 */
import { useSyncExternalStore } from 'react';

type Refused = 'submit' | 'confirm' | undefined;

let refused: Refused;
const listeners = new Set<() => void>();

export function setSendRefused(next: Refused): void {
  if (next === refused) return;
  refused = next;
  for (const listener of listeners) listener();
}

export const useSendRefused = (): Refused =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => refused,
    () => undefined,
  );
