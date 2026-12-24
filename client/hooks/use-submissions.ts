import {
  ApiClientError,
  PendingSubmissionError,
  SubmissionController,
} from '@nocobase/app-client';
import { useState } from 'react';

import { setModified } from '#lib/content-mark';

/**
 * Operation keys for the application's own write routes (submission.md; `.agents/rules/architecture.md`, section 5),
 * on top of `useSubmission` and `SubmissionController` from `@nocobase/app-client`.
 *
 * After a lost answer (5xx, a dropped connection, a timeout) a controller keeps its key and refuses another input with
 * `PendingSubmissionError` until the same request has been sent again. Two things here keep that from locking a
 * screen: one controller per target (`useSubmissions`), replaced when the target changes, and
 * `settleSubmission` after a refused retry.
 */

/** Refusals after which the outcome under the key is still unknown, so the key stays. */
const UNKNOWN = new Set([
  'OPERATION_EXPIRED',
  'OPERATION_CONFLICT',
  'REQUEST_TIMEOUT',
]);

interface Acknowledging {
  acknowledgeOutcome(outcome: 'committed' | 'not-committed'): void;
}

/**
 * Call with the error of a refused attempt. A business refusal (4xx) of a retry means the first attempt under the
 * key did not commit: one that did is answered from its receipt. The outcome is then known, and the next click takes a
 * new key. The library clears the key itself after a refused first attempt, never after a refused retry.
 */
/** The refusal's facts, in the standard error body (`#lib/refusal-metadata` reads them the same way). */
const modifiedFacts = (error: ApiClientError): { by?: string; at?: string } =>
  (error.payload as { error?: { metadata?: { by?: string; at?: string } } })
    ?.error?.metadata ?? {};

export function settleSubmission(target: Acknowledging, error: unknown): void {
  if (!(error instanceof ApiClientError)) return;
  // Every save that can be refused settles here: one place says who saved first.
  if (error.reason === 'RECORD_MODIFIED') {
    const facts = modifiedFacts(error);
    setModified({ by: facts.by ?? '', at: facts.at ?? '' });
  }
  if (error.status < 400 || error.status >= 500) return;
  if (UNKNOWN.has(error.reason ?? '')) return;
  try {
    target.acknowledgeOutcome('not-committed');
  } catch {
    // Another attempt started meanwhile; it settles itself.
  }
}

/** True when another action was refused because an earlier one's outcome is not confirmed yet. */
export function isPendingSubmission(error: unknown): boolean {
  return error instanceof PendingSubmissionError;
}

/** The translation key of that refusal, for the toast or the form's error. */
export const PENDING_SUBMISSION_MESSAGE = 'submission.pending';

export interface Submissions {
  /**
   * Runs `execute` under the key of `target` (an item, a task, a flow, a file). `stamp` is what the target looks like
   * now (its version or `updatedAt`): when it differs from the stamp of the kept controller, the target changed since,
   * so the earlier outcome is known and a new controller (a new key) is used. Undefined while the target's last
   * attempt is still running.
   */
  run<T>(
    target: string,
    stamp: string,
    input: unknown,
    execute: (key: string, signal: AbortSignal) => Promise<T>,
  ): Promise<T | undefined>;
}

/** One `SubmissionController` per target, so a lost answer on one item never holds back another. */
export function useSubmissions(
  options: { readonly timeoutMs?: number } = {},
): Submissions {
  const { timeoutMs } = options;
  // Made once per component: the controllers live as long as it does.
  const [submissions] = useState<Submissions>(() => {
    const entries = new Map<
      string,
      { stamp: string; controller: SubmissionController }
    >();
    return {
      async run(target, stamp, input, execute) {
        let entry = entries.get(target);
        if (!entry || entry.stamp !== stamp) {
          entry = {
            stamp,
            controller: new SubmissionController(
              timeoutMs === undefined ? {} : { timeoutMs },
            ),
          };
          entries.set(target, entry);
        }
        const { controller } = entry;
        try {
          return await controller.run(input, (key, signal) =>
            execute(key, signal),
          );
        } catch (error) {
          settleSubmission(controller, error);
          throw error;
        } finally {
          // Nothing left to retry: the next click on this target starts afresh.
          if (
            !controller.getSnapshot() &&
            !controller.getPendingSnapshot() &&
            entries.get(target)?.controller === controller
          )
            entries.delete(target);
        }
      },
    };
  });
  return submissions;
}
