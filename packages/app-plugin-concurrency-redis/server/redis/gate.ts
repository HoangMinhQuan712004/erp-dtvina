import { ConcurrentAbortError } from '@nocobase/concurrency';

interface Waiter {
  resolve(acquired: boolean): void;
  reject(error: Error): void;
  cleanup(): void;
}

/**
 * One FIFO slot per resource name inside one instance, taken before Redis is asked. It gives same-process waiters the
 * same first-come order the local Mutex has, keeps one poller per process and name instead of one per waiter, and hands
 * the slot straight to the next local waiter on release. Cross-process exclusion is Redis's job, never this gate's.
 */
export class LocalGate {
  private held = false;
  private readonly waiters: Waiter[] = [];

  public constructor(private readonly onIdle: () => void) {}

  public tryAcquire(): boolean {
    if (this.held) return false;
    this.held = true;
    return true;
  }

  /** Resolves true when taken, false when the budget ends first; rejects on abort. No budget waits without a timer. */
  public acquire(signal: AbortSignal, budgetMs?: number): Promise<boolean> {
    if (signal.aborted)
      return Promise.reject(
        new ConcurrentAbortError('Concurrency acquisition was aborted.'),
      );
    if (this.tryAcquire()) return Promise.resolve(true);
    if (budgetMs === 0) return Promise.resolve(false);
    return new Promise<boolean>((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const leave = () => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        waiter.cleanup();
        this.idleCheck();
      };
      const abort = () => {
        leave();
        reject(
          new ConcurrentAbortError('Concurrency acquisition was aborted.'),
        );
      };
      const waiter: Waiter = {
        resolve,
        reject,
        cleanup: () => {
          signal.removeEventListener('abort', abort);
          if (timer) clearTimeout(timer);
        },
      };
      signal.addEventListener('abort', abort, { once: true });
      if (budgetMs !== undefined)
        timer = setTimeout(() => {
          leave();
          resolve(false);
        }, budgetMs);
      this.waiters.push(waiter);
    });
  }

  /** Hands the slot to the oldest waiter, or frees it. */
  public release(): void {
    const next = this.waiters.shift();
    if (next) {
      next.cleanup();
      next.resolve(true);
      return;
    }
    this.held = false;
    this.idleCheck();
  }

  private idleCheck(): void {
    if (!this.held && this.waiters.length === 0) this.onIdle();
  }
}
