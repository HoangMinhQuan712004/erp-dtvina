import {
  ConcurrentAbortError,
  ConcurrentAcquireError,
  type ConcurrentManager,
  type ConcurrentOptions,
  type Lease,
  type Lock,
  type SynchronousExecutor,
} from '@nocobase/concurrency';
import {
  ManagedLeaseRegistry,
  createSynchronousExecutor,
  encodeResourceKey,
  startAcquire,
  type ConcurrencyInstance,
  type ConcurrencyReporter,
  type ResolvedConcurrencyConfig,
} from '@nocobase/app-plugin-concurrency/server';
import { Redis } from 'ioredis';

import {
  DEFAULT_COMMAND_TIMEOUT_MS,
  redisClientOptions,
  type RedisConcurrencyConnection,
} from './connection.js';
import {
  reportSafely,
  type RedisConcurrencyDiagnosticKind,
  type RedisConcurrencyReporter,
} from './diagnostics.js';
import { LocalGate } from './gate.js';
import { RenewingLease } from './lease.js';
import {
  createRedisLock,
  enterGate,
  pollDelay,
  sleep,
  validateLockCreation,
} from './lock.js';
import {
  createLockCommands,
  createLockToken,
  type LockCommands,
} from './scripts.js';

/** Lease duration when neither the entry nor the resource sets `ttl`: a crashed holder frees its locks within 30 s. */
export const DEFAULT_TTL_MS = 30000;
/**
 * Shortest lease sent to Redis. A renewal needs a network round trip every third of the TTL; below one second a busy
 * event loop or a slow round trip would lose live leases. A smaller `ttl` is accepted, as the contract requires, and
 * only lengthens how long a crashed holder's lock lingers.
 */
export const MIN_LEASE_MS = 1000;

export interface RedisConcurrencyInstanceOptions {
  readonly report?: RedisConcurrencyReporter;
  /** Test seam: a ready-made client. Production always builds its own from the entry's connection. */
  readonly client?: Redis;
}

export function effectiveLeaseMs(
  entryTtl: number | undefined,
  resourceTtl: number | undefined,
): number {
  return Math.max(MIN_LEASE_MS, resourceTtl ?? entryTtl ?? DEFAULT_TTL_MS);
}

/**
 * One configured Redis backend: one connection, one shutdown signal, one lease registry. Keys are
 * `encodeResourceKey(namespace, name)`, so every process configured with the same server, database and namespace
 * competes for the same names whatever its backend entry is called.
 */
export class RedisConcurrencyInstance implements ConcurrencyInstance {
  public readonly manager: ConcurrentManager;
  private readonly client: Redis;
  private readonly commands: LockCommands;
  private readonly controller = new AbortController();
  private readonly leases: ManagedLeaseRegistry;
  private readonly gates = new Map<string, LocalGate>();
  private readonly pending = new Set<Promise<unknown>>();
  private readonly sharedReport: ConcurrencyReporter;
  private readonly commandTimeout: number;
  private starting: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;
  private closed = false;
  private connectionErrorReported = false;

  public constructor(
    private readonly config: ResolvedConcurrencyConfig,
    private readonly options: RedisConcurrencyInstanceOptions = {},
  ) {
    const connection = (config as { connection: RedisConcurrencyConnection })
      .connection;
    this.commandTimeout =
      connection.commandTimeout ?? DEFAULT_COMMAND_TIMEOUT_MS;
    this.client = options.client ?? new Redis(redisClientOptions(connection));
    this.client.on('error', (cause: unknown) => {
      if (this.connectionErrorReported || this.controller.signal.aborted)
        return;
      this.connectionErrorReported = true;
      this.diagnose('connection-error', cause);
    });
    this.client.on('ready', () => {
      this.connectionErrorReported = false;
    });
    this.commands = createLockCommands(this.client);
    this.sharedReport = (event) =>
      reportSafely(this.options.report, {
        ...event,
        kind: 'operation',
        configKey: config.key,
        adapter: config.adapter,
        namespace: config.namespace,
      });
    this.leases = new ManagedLeaseRegistry(this.sharedReport);
    this.manager = {
      createLock: (name, lockOptions) => this.createLock(name, lockOptions),
      createSynchronous: (name, lockOptions) =>
        this.createSynchronous(name, lockOptions),
    };
  }

  public start(): Promise<void> {
    if (this.controller.signal.aborted)
      return Promise.reject(
        new ConcurrentAbortError('Concurrency instance is closed.'),
      );
    this.starting ??= this.connect();
    return this.starting;
  }

  public shutdown(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.stopping) return this.stopping;
    // Rejects new work and interrupts every wait: the gate, the poll sleep and a pending connect.
    this.controller.abort();
    this.stopping = Promise.resolve()
      .then(async () => {
        await this.starting?.catch(() => undefined);
        await this.settlePending();
        await this.leases.releaseAll();
        this.leases.clear();
        this.gates.clear();
        await this.settlePending();
        await this.closeClient();
        this.closed = true;
      })
      .finally(() => {
        this.stopping = undefined;
      });
    return this.stopping;
  }

  private async connect(): Promise<void> {
    const aborted = new Promise<never>((_, reject) => {
      const onAbort = () =>
        reject(
          new ConcurrentAbortError('Concurrency startup was interrupted.'),
        );
      if (this.controller.signal.aborted) onAbort();
      else
        this.controller.signal.addEventListener('abort', onAbort, {
          once: true,
        });
    });
    aborted.catch(() => undefined);
    try {
      await Promise.race([this.client.connect(), aborted]);
    } catch (cause) {
      // Stop the client's background reconnects; shutdown never reopens it.
      this.client.disconnect();
      if (this.controller.signal.aborted)
        throw new ConcurrentAbortError('Concurrency startup was interrupted.', {
          cause,
        });
      throw new ConcurrentAcquireError('Redis concurrency connection failed.', {
        cause,
      });
    }
    if (this.controller.signal.aborted)
      throw new ConcurrentAbortError('Concurrency startup was interrupted.');
  }

  private async closeClient(): Promise<void> {
    if (this.client.status === 'end') return;
    if (this.client.status === 'ready') {
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          this.client.quit(),
          new Promise((resolve) => {
            timer = setTimeout(resolve, this.commandTimeout);
          }),
        ]);
      } catch {
        // Falls through to a forced disconnect.
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    // quit() may have ended the connection meanwhile.
    if ((this.client.status as string) !== 'end') this.client.disconnect();
  }

  private async createLock(
    name: string,
    lockOptions?: ConcurrentOptions,
  ): Promise<Lock> {
    if (this.controller.signal.aborted)
      throw new ConcurrentAbortError('Concurrency instance is closed.');
    validateLockCreation(name, lockOptions);
    const ttlMs = effectiveLeaseMs(this.config.ttl, lockOptions?.ttl);
    const key = encodeResourceKey(this.config.namespace, name);
    return createRedisLock(
      (timeout, signal) => this.acquire(name, key, ttlMs, timeout, signal),
      {
        shutdownSignal: this.controller.signal,
        request: (request) => this.request(request),
      },
    );
  }

  private async createSynchronous(
    name: string,
    lockOptions?: ConcurrentOptions,
  ): Promise<SynchronousExecutor> {
    return createSynchronousExecutor(
      await this.createLock(name, lockOptions),
      this.sharedReport,
    );
  }

  private request(options: {
    signal: AbortSignal;
    acquire: (
      signal: AbortSignal,
    ) => Promise<(() => Promise<void>) | undefined>;
  }): Promise<Lease | undefined> {
    const task = startAcquire(this.leases, options, this.sharedReport);
    if (task.completion) this.track(task.completion);
    return task.result;
  }

  private gate(name: string): LocalGate {
    let gate = this.gates.get(name);
    if (!gate) {
      const created = new LocalGate(() => {
        if (this.gates.get(name) === created) this.gates.delete(name);
      });
      this.gates.set(name, created);
      gate = created;
    }
    return gate;
  }

  /**
   * Native acquisition. Busy (undefined) comes only from Redis answering "taken" until the budget ends; a failed
   * command rejects, so an unreachable server is never mistaken for a busy lock or, worse, for ownership.
   */
  private async acquire(
    name: string,
    key: string,
    ttlMs: number,
    timeout: number | undefined,
    signal: AbortSignal,
  ): Promise<(() => Promise<void>) | undefined> {
    const begun = performance.now();
    const gate = this.gate(name);
    if (!(await enterGate(gate, timeout, signal))) return undefined;
    let gateHeld = true;
    const token = createLockToken();
    try {
      for (let attempt = 0; ; attempt += 1) {
        if (signal.aborted)
          throw new ConcurrentAbortError(
            'Concurrency acquisition was aborted.',
          );
        let acquired: boolean;
        try {
          acquired = await this.commands.acquire(key, token, ttlMs);
        } catch (cause) {
          // The SET may have run before the failure; remove it if it is ours so no orphan waits out its TTL.
          this.diagnose('acquire-uncertain', cause, name);
          this.track(this.commands.release(key, token).catch(() => undefined));
          throw new ConcurrentAcquireError('Concurrency acquisition failed.', {
            cause,
          });
        }
        if (acquired) {
          gateHeld = false;
          const lease = new RenewingLease({
            commands: this.commands,
            key,
            token,
            ttlMs,
            // A grant that arrives after cancellation is released at once, without a renewal timer.
            renew: !signal.aborted,
            diagnose: (kind, cause) => this.diagnose(kind, cause, name),
            onReleased: () => gate.release(),
            track: (work) => this.track(work),
          });
          return lease.release;
        }
        if (timeout === undefined) {
          await sleep(pollDelay(attempt), signal);
          continue;
        }
        const remaining = timeout - (performance.now() - begun);
        if (remaining <= 0) return undefined;
        await sleep(Math.min(pollDelay(attempt), remaining), signal);
      }
    } finally {
      if (gateHeld) gate.release();
    }
  }

  private track(work: Promise<unknown>): void {
    this.pending.add(work);
    void work
      .finally(() => this.pending.delete(work))
      .catch((cause: unknown) => {
        reportSafely(this.options.report, {
          phase: 'cleanup',
          kind: 'operation',
          cause,
          configKey: this.config.key,
          adapter: this.config.adapter,
          namespace: this.config.namespace,
        });
      });
  }

  private async settlePending(): Promise<void> {
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  private diagnose(
    kind: RedisConcurrencyDiagnosticKind,
    cause?: unknown,
    resource?: string,
  ): void {
    reportSafely(this.options.report, {
      phase:
        kind === 'release-not-owned'
          ? 'release'
          : kind === 'connection-error'
            ? 'initialize'
            : 'acquire',
      kind,
      configKey: this.config.key,
      adapter: this.config.adapter,
      namespace: this.config.namespace,
      ...(resource === undefined ? {} : { resource }),
      ...(cause === undefined ? {} : { cause }),
    });
  }
}
