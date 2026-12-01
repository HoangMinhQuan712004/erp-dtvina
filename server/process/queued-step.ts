import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Set while the submission queue's job fires a step (`server/documents/submission-queue.ts`): ERPNext's `before_submit` runs in that
 * job for an entry of more than 100 lines (`journal_entry.py:216-240`), so a rule that leaves such an entry to the job reads it.
 */
const store = new AsyncLocalStorage<{ readonly queued: true }>();

export const runQueuedStep = <T>(work: () => Promise<T>): Promise<T> =>
  store.run({ queued: true }, work);

export const insideQueuedStep = (): boolean => store.getStore()?.queued === true;
