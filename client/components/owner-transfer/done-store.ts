import type { ReactNode } from 'react';

export interface TransferDone {
  readonly text: ReactNode;
  readonly undo: (() => void) | undefined;
}

// The box that started the transfer is gone when the bar shows, so the sentence lives outside React; one bar at a time.
let current: TransferDone | undefined;
const listeners = new Set<() => void>();

export function showTransferDone(next: TransferDone | undefined): void {
  current = next;
  for (const listener of listeners) listener();
}

export function subscribeTransferDone(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function transferDone(): TransferDone | undefined {
  return current;
}
