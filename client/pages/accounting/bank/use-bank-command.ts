import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useCallback } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

/** What a change of the bank tools tells the lists open elsewhere (the vouchers a match touches, the transactions). */
export const BANK_SCOPES = [
  'documents/bankTransaction',
  'documents/paymentEntry',
  'documents/journalEntry',
  'documents/purchaseInvoice',
  'accounting/bank',
] as const;

/**
 * Sends a write of the bank tools under one operation key per distinct request (the same request retried after a lost answer
 * does not run twice: `useSubmission`), and tells the other lists. Resolves to the answer's `data`, or `undefined` when the
 * submission was held back; a refusal is thrown after it was settled, for the caller to read `reason` from.
 */
export function useBankCommand(): <T>(
  path: string,
  body: unknown,
  method?: 'POST' | 'PUT' | 'PATCH',
) => Promise<T | undefined> {
  const api = useApiClient();
  const submission = useSubmission();
  return useCallback(
    async <T>(
      path: string,
      body: unknown,
      method: 'POST' | 'PUT' | 'PATCH' = 'POST',
    ) => {
      try {
        const done = await submission.run(
          { path, method, body },
          (key, signal) =>
            api
              .request<{ data: T }>({
                path,
                method,
                json: body as Record<string, unknown>,
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(({ data }) => data),
        );
        if (done === undefined || done === null || done === false)
          return undefined;
        announceDataChange({ scopes: [...BANK_SCOPES] });
        return done;
      } catch (error) {
        settleSubmission(submission, error);
        throw error;
      }
    },
    [api, submission],
  );
}

/** The reason the server gave a refusal: the last part of its message key in the `docs.errors` group. */
export const refusalReason = (error: unknown): string | undefined =>
  (error as { reason?: string } | null)?.reason;
