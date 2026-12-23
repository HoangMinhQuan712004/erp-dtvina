import { isPendingSubmission, PENDING_SUBMISSION_MESSAGE } from '#hooks/use-submissions';

/** What a refusal of the server says, in the person's words. */
export function refusalText(
  error: unknown,
  t: (key: string, options?: Record<string, unknown>) => string,
  fallback: string,
): string {
  if (isPendingSubmission(error)) return t(PENDING_SUBMISSION_MESSAGE);
  const found = error as { reason?: string; metadata?: Record<string, unknown> };
  return t(`docs.errors.${found.reason ?? ''}`, {
    ...found.metadata,
    defaultValue: fallback,
  });
}
