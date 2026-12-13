import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import {
  CHECK_KEYS,
  summarize,
  worstFirst,
  type CheckKey,
  type Finding,
  type Level,
} from './checks.js';
import type { ErrorCounter, ErrorRoute } from './error-counter.js';
import type { Overview } from './overview.js';
import type { SampleStore } from './samples.js';
import {
  MAX_POINTS,
  RANGES,
  SERIES_KEYS,
  SLOT_MS,
  episodesOf,
  type Episode,
  type Point,
  type RangeKey,
  type SeriesKey,
} from './series.js';
import type { Check } from './sources.js';

/**
 * Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5; `.agents/rules/system-status.md`).
 *
 * - {@link SystemStatusService.read} answers the page: the six checks run now, remembered {@link CACHE_MS} in this process.
 * - {@link SystemStatusService.tick} is the ten minute job: it keeps one row per check and decides what to tell. A check is
 *   told "down" when two runs in a row found it down, once, and told "recovered" once when it is no longer down. Two
 *   processes running the job at once cannot count one run twice or send twice: a row is changed only from the version
 *   that was read, in the transaction that writes the notice, and not again within {@link MIN_GAP_MS}.
 */

export const STATE_TABLE = 'systemStatusChecks';
export const CHECK_TIMEOUT_MS = 3_000;
export const CACHE_MS = 30_000;
/** "Kiểm lại" asks for a new run; two clicks closer than this share one. */
export const REFRESH_FLOOR_MS = 3_000;
export const CHECK_EVERY_MS = 10 * 60_000;
export const MIN_GAP_MS = 5 * 60_000;
export const DOWN_RUNS_TO_ALERT = 2;

export interface CheckResult extends Finding {
  readonly key: CheckKey;
  /** When the check last changed to this level, as far as the ten minute job has seen: only for a check not good. */
  readonly since?: string;
}

export interface SystemStatus {
  readonly level: Level;
  /** How many checks are not good. */
  readonly problems: number;
  readonly checkedAt: string;
  /** Broken first. */
  readonly checks: readonly CheckResult[];
}

export interface SeriesResult {
  readonly range: RangeKey;
  readonly from: string;
  readonly to: string;
  /** The length of one point, in milliseconds. */
  readonly stepMs: number;
  /** When the first number was taken, ISO, or null when none is yet: before it the chart has no data to show. */
  readonly firstAt: string | null;
  /** Per series, `[start of the stretch in epoch milliseconds, number]`, at most 200 each, gaps left out. */
  readonly series: Record<SeriesKey, Point[]>;
  /** Per series, the stretches that were not good. */
  readonly episodes: Record<SeriesKey, Episode[]>;
}

/** The numbers of a range are the same for everyone for this long, so a page that is reopened or a second viewer is free. */
export const SERIES_CACHE_MS = 20_000;

export type AlertEvent = 'down' | 'recovered';

export interface Alert {
  readonly event: AlertEvent;
  readonly check: CheckResult;
  /** The row version that raised it: part of the notice's idempotency key. */
  readonly version: number;
}

export interface CheckState {
  readonly level: Level;
  readonly downStreak: number;
  readonly levelChangedAt: Date;
  readonly alertedAt: Date | null;
}

/** The row after one more run, and what that run tells. Pure. */
export function nextState(
  previous: CheckState | undefined,
  level: Level,
  now: Date,
): { state: CheckState; event?: AlertEvent } {
  const downStreak = level === 'down' ? (previous?.downStreak ?? 0) + 1 : 0;
  const levelChangedAt =
    previous && previous.level === level ? previous.levelChangedAt : now;
  let alertedAt = previous?.alertedAt ?? null;
  let event: AlertEvent | undefined;
  if (level === 'down' && downStreak >= DOWN_RUNS_TO_ALERT && !alertedAt) {
    alertedAt = now;
    event = 'down';
  } else if (level !== 'down' && alertedAt) {
    alertedAt = null;
    event = 'recovered';
  }
  return {
    state: { level, downStreak, levelChangedAt, alertedAt },
    ...(event ? { event } : {}),
  };
}

export interface SystemStatusDependencies {
  readonly database: DatabaseManager;
  readonly checks: Record<CheckKey, Check>;
  /**
   * Writes the notice of `alert` in `tx`. Called inside the transaction that changes the row, so the alert is written
   * exactly when the change is kept.
   */
  readonly announce: (tx: DatabaseConnection, alert: Alert) => Promise<void>;
  /** The rows of the chart; without it `series` answers empty rows. */
  readonly samples?: SampleStore;
  /** The numbers beside the rows, who is told, and the build. */
  readonly overview?: () => Promise<Overview>;
  /** Which routes failed, for "Xem các lỗi". */
  readonly errors?: ErrorCounter;
  readonly logger?: { warn(bindings: object, message: string): void };
  readonly now?: () => Date;
  readonly timeoutMs?: number;
}

interface StateRow {
  readonly level: Level;
  readonly downStreak: unknown;
  readonly levelChangedAt: unknown;
  readonly checkedAt: unknown;
  readonly alertedAt: unknown;
  readonly version: unknown;
}

const asDate = (value: unknown): Date => new Date(value as string | number);

/** A check that cannot answer: storage and background work that cannot be reached are broken, the others are unknown. */
function failedFinding(key: CheckKey): Finding {
  return key === 'storage' || key === 'jobs'
    ? { level: 'down', code: 'unreachable' }
    : { level: 'warn', code: 'checkFailed' };
}

export class SystemStatusService {
  private cached?: { at: number; value: SystemStatus };
  private running?: Promise<SystemStatus>;
  private readonly seriesCached = new Map<
    RangeKey,
    { at: number; value: Promise<SeriesResult> }
  >();

  constructor(private readonly deps: SystemStatusDependencies) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private async runOne(key: CheckKey): Promise<CheckResult> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const finding = await Promise.race([
        this.deps.checks[key](),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('timed out')),
            this.deps.timeoutMs ?? CHECK_TIMEOUT_MS,
          );
        }),
      ]);
      return { key, ...finding };
    } catch (error) {
      // The message stays in the log: it may name an address or a bucket.
      this.deps.logger?.warn(
        { check: key, error: (error as Error).message },
        'system status check failed',
      );
      return { key, ...failedFinding(key) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** When each check that is not good last changed level, from the rows the ten minute job keeps. */
  private async sinceOf(
    checks: readonly CheckResult[],
  ): Promise<Map<CheckKey, string>> {
    const since = new Map<CheckKey, string>();
    if (checks.every((check) => check.level === 'ok')) return since;
    try {
      const rows = await this.deps.database
        .connection()
        .query.selectFrom(STATE_TABLE)
        .select(['checkKey', 'level', 'levelChangedAt'])
        .execute<{ checkKey: string; level: Level; levelChangedAt: unknown }>();
      for (const check of checks) {
        const row = rows.find((r) => r.checkKey === check.key);
        if (check.level !== 'ok' && row?.level === check.level)
          since.set(check.key, asDate(row.levelChangedAt).toISOString());
      }
    } catch {
      // The line then says it is not good without saying since when.
    }
    return since;
  }

  private async runAll(): Promise<SystemStatus> {
    const found = await Promise.all(CHECK_KEYS.map((key) => this.runOne(key)));
    const since = await this.sinceOf(found);
    const results = found.map((check) =>
      since.has(check.key) ? { ...check, since: since.get(check.key)! } : check,
    );
    const value: SystemStatus = {
      ...summarize(results),
      checkedAt: this.now().toISOString(),
      checks: worstFirst(results),
    };
    this.cached = { at: this.now().getTime(), value };
    return value;
  }

  /** The checks as of now, or of the last {@link CACHE_MS}; `refresh` asks for a new run. */
  async read(options: { refresh?: boolean } = {}): Promise<SystemStatus> {
    const maxAge = options.refresh ? REFRESH_FLOOR_MS : CACHE_MS;
    if (this.cached && this.now().getTime() - this.cached.at < maxAge)
      return this.cached.value;
    this.running ??= this.runAll().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  /** The rows of the chart for a range, merged into at most {@link MAX_POINTS} points each. */
  series(range: RangeKey): Promise<SeriesResult> {
    const now = this.now().getTime();
    const cached = this.seriesCached.get(range);
    if (cached && now - cached.at < SERIES_CACHE_MS) return cached.value;
    const { ms, stepMs } = RANGES[range];
    const value = (async (): Promise<SeriesResult> => {
      const points = this.deps.samples
        ? await this.deps.samples.points(now - ms, now, stepMs)
        : (Object.fromEntries(
            SERIES_KEYS.map((key) => [key, [] as Point[]]),
          ) as Record<SeriesKey, Point[]>);
      const first = await this.deps.samples?.firstAt();
      const series = {} as Record<SeriesKey, Point[]>;
      const episodes = {} as Record<SeriesKey, Episode[]>;
      for (const key of SERIES_KEYS) {
        series[key] = points[key].slice(-MAX_POINTS);
        episodes[key] = episodesOf(key, series[key], stepMs);
      }
      return {
        range,
        from: new Date(now - ms).toISOString(),
        to: new Date(now).toISOString(),
        stepMs,
        firstAt:
          first === undefined ? null : new Date(first - SLOT_MS).toISOString(),
        series,
        episodes,
      };
    })();
    this.seriesCached.set(range, { at: now, value });
    // A failed read is not remembered.
    value.catch(() => this.seriesCached.delete(range));
    return value;
  }

  /** What stands beside the rows of the page; empty parts where nothing can say it. */
  overview(): Promise<Overview> {
    if (!this.deps.overview)
      return Promise.resolve({
        figures: {},
        alerts: {
          recipients: [],
          lastAlertAt: null,
          afterRuns: DOWN_RUNS_TO_ALERT,
        },
        server: { version: '', uptimeSeconds: 0, checkEveryMinutes: 10 },
      });
    return this.deps.overview();
  }

  /** The routes that answered a 5xx in the last 24 hours, the most failures first. */
  async errorRoutes(): Promise<ErrorRoute[]> {
    const now = this.now().getTime();
    return (await this.deps.errors?.routes(now - 24 * 3_600_000, now)) ?? [];
  }

  /** One run of the ten minute job. Answers what it announced. */
  async tick(): Promise<Alert[]> {
    const status = await this.runAll();
    const alerts: Alert[] = [];
    for (const check of status.checks) {
      try {
        const alert = await this.record(check);
        if (alert) alerts.push(alert);
      } catch (error) {
        this.deps.logger?.warn(
          { check: check.key, error: (error as Error).message },
          'system status not recorded',
        );
      }
    }
    return alerts;
  }

  private async record(check: CheckResult): Promise<Alert | undefined> {
    const now = this.now();
    const detail = JSON.stringify({
      code: check.code,
      params: check.params ?? {},
    });
    try {
      return await this.deps.database.connection().transaction(async (tx) => {
        const row = await tx.query
          .selectFrom(STATE_TABLE)
          .select([
            'level',
            'downStreak',
            'levelChangedAt',
            'checkedAt',
            'alertedAt',
            'version',
          ])
          .where('checkKey', '=', check.key)
          .executeTakeFirst<StateRow>();
        // Another process counted this round already.
        if (row && now.getTime() - asDate(row.checkedAt).getTime() < MIN_GAP_MS)
          return undefined;
        const { state, event } = nextState(
          row
            ? {
                level: row.level,
                downStreak: Number(row.downStreak),
                levelChangedAt: asDate(row.levelChangedAt),
                alertedAt: row.alertedAt ? asDate(row.alertedAt) : null,
              }
            : undefined,
          check.level,
          now,
        );
        const version = row ? Number(row.version) + 1 : 1;
        // Every alert out keeps its time: the page tells when the last one went, also after the outage ended.
        const values = {
          ...state,
          detail,
          checkedAt: now,
          version,
          ...(event === 'down' ? { lastAlertedAt: now } : {}),
        };
        if (row) {
          const updated = await tx.query
            .updateTable(STATE_TABLE)
            .set(values)
            .where('checkKey', '=', check.key)
            .where('version', '=', Number(row.version))
            .execute();
          if (!updated.updatedCount) return undefined;
        } else
          await tx.query
            .insertInto(STATE_TABLE)
            .values({ checkKey: check.key, ...values })
            .execute();
        if (!event) return undefined;
        const alert: Alert = { event, check, version };
        await this.deps.announce(tx, alert);
        return alert;
      });
    } catch (error) {
      // Two processes wrote the first row at once; the other one's stands.
      if (isUniqueConstraintViolation(error)) return undefined;
      throw error;
    }
  }
}

export const systemStatusServiceToken: ServiceToken<SystemStatusService> =
  createServiceToken<SystemStatusService>('erp2/system-status-service');
