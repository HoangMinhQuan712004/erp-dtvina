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

/** A new paper saved for "Xác nhận" and refused: what its sender hands to the draft's page, which says it there. */
export interface Refusal {
  readonly error: unknown;
  readonly kind: 'submit' | 'confirm';
  /** The sentence for a refusal that has no cell on the page. */
  readonly message: string;
}

const handed = new Map<string, Refusal>();
const unclaimed = new Map<string, number>();

/** `orElse` says it another way when no record page takes it (a screen that has none). */
export function handRefused(
  recordId: string,
  refusal: Refusal,
  orElse: () => void,
): void {
  handed.set(recordId, refusal);
  unclaimed.set(
    recordId,
    window.setTimeout(() => {
      handed.delete(recordId);
      orElse();
    }, 8000),
  );
}

export function claimRefused(recordId: string): Refusal | undefined {
  window.clearTimeout(unclaimed.get(recordId));
  unclaimed.delete(recordId);
  return handed.get(recordId);
}

export function dropRefused(recordId: string): void {
  handed.delete(recordId);
}
