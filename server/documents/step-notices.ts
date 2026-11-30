import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * What a step says to the person who pressed it and does not keep (ERPNext's `frappe.msgprint` during a submit: a budget set to
 * `Warn`, budget_controller.py:299,377). The route of a step opens the store, whatever the step runs (the posting of an accounting
 * document) pushes into it, and the route answers with what it holds. Nothing is written to the database: the notice goes with
 * the response.
 */
export interface StepNotice {
  readonly kind: 'budget';
  /** The structured record the screen words in the person's language (the server's English sentence is not shown). */
  readonly data: Readonly<Record<string, unknown>>;
}

const store = new AsyncLocalStorage<StepNotice[]>();

/** Runs a step so that notices made inside it are collected; resolves with its result and the notices. */
export async function collectStepNotices<T>(
  run: () => Promise<T>,
): Promise<{ readonly result: T; readonly notices: readonly StepNotice[] }> {
  const notices: StepNotice[] = [];
  const result = await store.run(notices, run);
  return { result, notices };
}

/** Says something to the person running the step, when a step is running (a background job has nobody to tell). */
export function noticeStep(notice: StepNotice): void {
  store.getStore()?.push(notice);
}
