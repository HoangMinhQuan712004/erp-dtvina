import type { ConcurrencyLogEvent } from '@nocobase/app-plugin-concurrency/server';

/** What went wrong, in words an operator can act on. Values from the connection never appear here. */
export type RedisConcurrencyDiagnosticKind =
  /** The renewal found the key gone or owned by another token: mutual exclusion may no longer hold. */
  | 'lease-lost'
  /** A renewal command failed; the lease survives if a later renewal succeeds before the TTL runs out. */
  | 'renew-failed'
  /** Release found the key already gone or owned by another token. */
  | 'release-not-owned'
  /** An acquisition command failed and its outcome is unknown; a best-effort compare-and-delete followed. */
  | 'acquire-uncertain'
  /** The client lost its connection; commands wait in the offline queue up to the command timeout. */
  | 'connection-error'
  /** Generic diagnostic forwarded from the shared lease and executor tools. */
  | 'operation';

export interface RedisConcurrencyDiagnostic extends ConcurrencyLogEvent {
  readonly kind: RedisConcurrencyDiagnosticKind;
  /** The application resource name the diagnostic concerns, when there is one. */
  readonly resource?: string;
}

export type RedisConcurrencyReporter = (
  diagnostic: RedisConcurrencyDiagnostic,
) => void;

export function reportSafely(
  report: RedisConcurrencyReporter | undefined,
  diagnostic: RedisConcurrencyDiagnostic,
): void {
  try {
    report?.(diagnostic);
  } catch {
    // Diagnostics never change operation results.
  }
}
