import type { LockCommands } from './scripts.js';
import type { RedisConcurrencyDiagnosticKind } from './diagnostics.js';

export interface RenewingLeaseOptions {
  readonly commands: LockCommands;
  readonly key: string;
  readonly token: string;
  readonly ttlMs: number;
  /** Starts automatic renewal. A late grant nobody receives is released without it. */
  readonly renew: boolean;
  readonly diagnose: (
    kind: RedisConcurrencyDiagnosticKind,
    cause?: unknown,
  ) => void;
  /** Called once, after the first release attempt settles, so the next local waiter can try Redis. */
  readonly onReleased: () => void;
  /** Tracks background commands so instance shutdown can drain them. */
  readonly track: (work: Promise<unknown>) => void;
}

/**
 * The native side of one confirmed Lease. While held, the key's expiry is pushed back to a full TTL every third of
 * it with compare-and-pexpire, so a live holder keeps the lock however long its work runs and a crashed holder's lock
 * frees itself within one TTL. Only a renewal that answers "not your token" ends ownership; a failed renewal command
 * is retried on the next tick (extending is safe whenever the token still matches, so retries never steal a lock).
 */
export class RenewingLease {
  private timer: NodeJS.Timeout | undefined;
  private renewing = false;
  private stopped = false;
  private lost = false;
  private renewFailureReported = false;
  private releasedOnce = false;

  public constructor(private readonly options: RenewingLeaseOptions) {
    if (options.renew) {
      const interval = Math.max(1, Math.floor(options.ttlMs / 3));
      this.timer = setInterval(() => this.renew(), interval);
      // A held lock never keeps the process alive on its own.
      this.timer.unref();
    }
  }

  /** The releaser handed to the shared lease registry; repeated calls (explicit retries) are safe. */
  public readonly release = async (): Promise<void> => {
    this.stop();
    try {
      if (this.lost) return;
      const deleted = await this.options.commands.release(
        this.options.key,
        this.options.token,
      );
      if (!deleted) {
        this.lost = true;
        this.options.diagnose('release-not-owned');
      }
    } finally {
      if (!this.releasedOnce) {
        this.releasedOnce = true;
        this.options.onReleased();
      }
    }
  };

  private stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private renew(): void {
    if (this.stopped || this.renewing) return;
    this.renewing = true;
    const work = this.options.commands
      .extend(this.options.key, this.options.token, this.options.ttlMs)
      .then(
        (extended) => {
          this.renewFailureReported = false;
          if (extended || this.stopped) return;
          this.lost = true;
          this.stop();
          this.options.diagnose('lease-lost');
        },
        (cause: unknown) => {
          if (this.stopped || this.renewFailureReported) return;
          this.renewFailureReported = true;
          this.options.diagnose('renew-failed', cause);
        },
      )
      .finally(() => {
        this.renewing = false;
      });
    this.options.track(work);
  }
}
