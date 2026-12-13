import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { PermissionAdminService } from '../permissions/service.js';
import { RUNNER_SILENCE_MS } from '../system-status/checks.js';
import { ASSISTANT_ACCESS } from './chat-access.js';

/**
 * What the "Bắt đầu" band of System settings › AI shows (docs/design/lam-lai-ai.md, mục 2.2): three yes/no answers and
 * nothing else. Never a name, an address or a count of people, so whoever may open the Agent page learns only how far
 * the set-up has got. Reads the agents plugin's tables (`agRunners`, `agModelServices`, `agAgents`, `agSettings`),
 * which are its storage, not its API; compare the column names after a plugin upgrade (`tests/server/ai-setup.test.ts`).
 */
export interface AiSetupFlags {
  /** A runner heard from in the last ten minutes, or an enabled model service. */
  readonly connected: boolean;
  /** An agent people can talk to without choosing one: an enabled agent set as the team default, or a model service. */
  readonly agentReady: boolean;
  /** Some role other than the administrator's holds "Dùng trợ lý AI" and someone receives that role. */
  readonly assistantGranted: boolean;
}

const dateOf = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const objectOf = (value: unknown): Record<string, unknown> => {
  let parsed = value;
  if (typeof value === 'string')
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return {};
    }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
};

const hasModels = (value: unknown): boolean => {
  let parsed = value;
  if (typeof value === 'string')
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return false;
    }
  return Array.isArray(parsed) && parsed.length > 0;
};

const RECENT_RUNS = 8;
const ACTIVITY_DAYS = 30;

export interface AiActivity {
  readonly recent: readonly {
    readonly id: string;
    readonly at: string;
    readonly person: string | null;
    readonly agentId: string;
    readonly agentName: string | null;
    readonly status: string;
    readonly durationMs: number | null;
  }[];
  /** Runs queued in the last `days` days, by agent id; agents with none are absent. */
  readonly runsByAgent: Readonly<Record<string, number>>;
  readonly days: number;
}

/** The part of a month's run figures the Overview tab shows (the rest of `RunFigures` stays in the plugin). */
export interface AiMonthFigures {
  readonly from: string;
  readonly to: string;
  readonly runs: number;
  readonly failedRuns: number;
  /** Failed runs by the plugin's reason code (`runner_offline`, `quota`, ...); a code the page does not know is "other". */
  readonly failuresByReason: Readonly<Record<string, number>>;
  /** Of the usage reported in the month, one amount per currency; null when no model has a price. */
  readonly cost: Readonly<Record<string, number>> | null;
  /** The people who woke a run. */
  readonly askers: number;
  /** The middle time from start to finish, of finished runs. */
  readonly runDurationP50Ms: number | null;
  readonly costByAgent: readonly {
    readonly agentId: string;
    readonly cost: Readonly<Record<string, number>> | null;
  }[];
  /** Runs started on each day of the range, oldest first. */
  readonly daily: readonly number[];
}

export interface AiFigures {
  readonly month: AiMonthFigures;
  readonly previous: AiMonthFigures;
  /** People who receive a role that holds "Dùng trợ lý AI" (a person with two such roles counts twice). */
  readonly eligible: number;
  /** Runs waiting for a runner now, by agent id; agents with none are absent. */
  readonly queuedByAgent: Readonly<Record<string, number>>;
  /** Runs queued since the first of this month, by agent id; agents with none are absent. */
  readonly runsByAgent: Readonly<Record<string, number>>;
  /** The people who asked the most this month. */
  readonly askers: AiAskers;
}

const TOP_ASKERS = 5;

export interface AiAskers {
  readonly top: readonly {
    readonly id: string;
    readonly name: string;
    readonly runs: number;
    readonly unit?: string;
  }[];
  /** The people after the top ones, and their runs together. */
  readonly otherPeople: number;
  readonly otherRuns: number;
}

/** The part of the plugin's report service the figures read. */
export interface RunFiguresReader {
  runFigures(
    caller: { readonly userId: string; readonly allRuns: boolean },
    range: {
      readonly from: string;
      readonly to: string;
      readonly start: Date;
      readonly end: Date;
      readonly groupId: string | null;
    },
  ): Promise<{
    readonly runs: number;
    readonly failedRuns: number;
    readonly failuresByReason: Readonly<Record<string, number>>;
    readonly runDurationP50Ms: number | null;
    readonly estimatedCost: Readonly<Record<string, number>> | null;
    readonly actorIds: readonly string[];
    readonly daily: readonly {
      readonly completed: number;
      readonly failed: number;
      readonly cancelled: number;
      readonly open: number;
    }[];
    readonly costByAgent: readonly {
      readonly agentId: string;
      readonly cost: Readonly<Record<string, number>> | null;
    }[];
  }>;
}

export interface AiSetupDependencies {
  readonly connection: () => DatabaseConnection;
  /** The plugin's reports; absent where the plugin is not registered. */
  readonly reporting?: () => RunFiguresReader;
  readonly permissions: () => Pick<
    PermissionAdminService,
    'listRoles' | 'getRole'
  >;
  readonly now?: () => Date;
}

export class AiSetupService {
  constructor(private readonly deps: AiSetupDependencies) {}

  async read(): Promise<AiSetupFlags> {
    const [runnerOnline, serviceReady, agentWithDefault, assistantGranted] =
      await Promise.all([
        this.runnerOnline(),
        this.serviceReady(),
        this.agentWithDefault(),
        this.assistantGranted(),
      ]);
    return {
      connected: runnerOnline || serviceReady,
      agentReady: agentWithDefault || serviceReady,
      assistantGranted,
    };
  }

  /**
   * What the Overview tab of System settings › AI shows beside the agent table (docs/design/vong-3-day-dan.md, rule 17):
   * the latest runs (when, who, which agent, how long, how it ended) and the runs of each agent in the last 30 days.
   * Never what was asked or answered: the run's `summary` and subject are not read. One indexed read each, so it is the
   * same on every process (nothing is counted in memory).
   */
  async activity(limit = RECENT_RUNS): Promise<AiActivity> {
    const connection = this.deps.connection();
    const now = (this.deps.now ?? (() => new Date()))();
    const since = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000);
    const [recent, counts] = await Promise.all([
      connection.query
        .selectFrom('agRuns')
        .select([
          'id',
          'agentId',
          'actorUserId',
          'status',
          'createdAt',
          'startedAt',
          'finishedAt',
          'durationMs',
        ])
        .orderBy('createdAt', 'desc')
        .limit(Math.min(Math.max(limit, 1), 20))
        .execute<{
          id: string;
          agentId: string;
          actorUserId: string;
          status: string;
          createdAt: unknown;
          startedAt: unknown;
          finishedAt: unknown;
          durationMs: number | string | null;
        }>(),
      connection.query
        .selectFrom('agRuns')
        .select((eb) => ['agentId', eb.fn.countAll().as('count')])
        .where('createdAt', '>=', since)
        .groupBy('agentId')
        .execute<{ agentId: string; count: number | string }>(),
    ]);
    const agentIds = [...new Set(recent.map((row) => row.agentId))];
    const userIds = [...new Set(recent.map((row) => row.actorUserId))];
    const [agents, users] = await Promise.all([
      agentIds.length
        ? connection.query
            .selectFrom('agAgents')
            .select(['id', 'name'])
            .where('id', 'in', agentIds)
            .execute<{ id: string; name: string }>()
        : Promise.resolve([] as { id: string; name: string }[]),
      userIds.length
        ? connection.query
            .selectFrom('user')
            .select(['id', 'name'])
            .where('id', 'in', userIds)
            .execute<{ id: string; name: string | null }>()
        : Promise.resolve([] as { id: string; name: string | null }[]),
    ]);
    const agentName = new Map(agents.map((row) => [row.id, row.name]));
    const userName = new Map(users.map((row) => [row.id, row.name]));
    return {
      recent: recent.map((row) => {
        const at = dateOf(row.createdAt);
        const started = dateOf(row.startedAt);
        const finished = dateOf(row.finishedAt);
        return {
          id: row.id,
          at: (at ?? now).toISOString(),
          person: userName.get(row.actorUserId) ?? null,
          agentId: row.agentId,
          agentName: agentName.get(row.agentId) ?? null,
          status: row.status,
          durationMs:
            row.durationMs !== null && row.durationMs !== undefined
              ? Number(row.durationMs)
              : started && finished
                ? Math.max(0, finished.getTime() - started.getTime())
                : null,
        };
      }),
      runsByAgent: Object.fromEntries(
        counts.map((row) => [String(row.agentId), Number(row.count)]),
      ),
      days: ACTIVITY_DAYS,
    };
  }

  /**
   * The calendar month so far and the one before (UTC days, as the plugin's reports read them), the people who may ask, and the
   * runs waiting for a runner. Counts only; never what was asked or answered. `userId` is the reader, who counts every run.
   */
  async figures(userId: string): Promise<AiFigures> {
    const now = (this.deps.now ?? (() => new Date()))();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const read = async (
      first: Date,
      last: Date,
    ): Promise<AiMonthFigures & { actorIds: readonly string[] }> => {
      const day = (date: Date) => date.toISOString().slice(0, 10);
      const end = new Date(last.getTime() + 86_400_000);
      const figures = await this.deps.reporting!().runFigures(
        { userId, allRuns: true },
        { from: day(first), to: day(last), start: first, end, groupId: null },
      );
      return {
        from: day(first),
        to: day(last),
        runs: figures.runs,
        failedRuns: figures.failedRuns,
        failuresByReason: figures.failuresByReason,
        cost: figures.estimatedCost,
        askers: figures.actorIds.length,
        daily: figures.daily.map(
          (day) => day.completed + day.failed + day.cancelled + day.open,
        ),
        runDurationP50Ms: figures.runDurationP50Ms,
        costByAgent: figures.costByAgent.map((row) => ({
          agentId: row.agentId,
          cost: row.cost,
        })),
        actorIds: figures.actorIds,
      };
    };
    const thisFirst = new Date(Date.UTC(year, month, 1));
    const today = new Date(Date.UTC(year, month, now.getUTCDate()));
    const prevFirst = new Date(Date.UTC(year, month - 1, 1));
    const prevLast = new Date(Date.UTC(year, month, 0));
    const [current, previous, eligible, queued, runsByAgent] =
      await Promise.all([
        read(thisFirst, today),
        read(prevFirst, prevLast),
        this.eligibleCount(),
        this.queued(),
        this.runsSince(thisFirst),
      ]);
    const { actorIds: _asked, ...thisMonth } = current;
    const { actorIds: _earlier, ...before } = previous;
    return {
      month: thisMonth,
      previous: before,
      eligible,
      queuedByAgent: queued,
      runsByAgent,
      askers: await this.topAskers(thisFirst),
    };
  }

  /**
   * Who asked the most since `since`, by their runs (a count of rows of the run table, so it holds also when no usage was
   * reported), with the main unit of each for the line under the name: the unit marked as primary, else the first one they
   * belong to. A person with no unit has no line (never made up). At most `TOP_ASKERS` people and the rest as one count.
   */
  private async topAskers(since: Date): Promise<AiAskers> {
    const query = this.deps.connection().query;
    try {
      const rows = await query
        .selectFrom('agRuns')
        .select((eb) => ['actorUserId', eb.fn.countAll().as('count')])
        .where('createdAt', '>=', since)
        .where('actorUserId', 'is not', null)
        .groupBy('actorUserId')
        .orderBy('count', 'desc')
        .execute<{ actorUserId: string; count: number | string }>();
      const top = rows.slice(0, TOP_ASKERS);
      const rest = rows.slice(TOP_ASKERS);
      const ids = top.map((row) => String(row.actorUserId));
      if (!ids.length) return { top: [], otherPeople: 0, otherRuns: 0 };
      const names = await query
        .selectFrom('user')
        .select(['id', 'name'])
        .where('id', 'in', ids)
        .execute<{ id: string; name: string }>();
      const units = await query
        .selectFrom('orgMemberships')
        .innerJoin('orgUnits', 'orgUnits.id', 'orgMemberships.unitId')
        .select(['orgMemberships.userId as userId', 'orgUnits.title as title'])
        .where('orgMemberships.userId', 'in', ids)
        .where('orgUnits.active', '=', true)
        .orderBy('orgMemberships.isPrimary', 'desc')
        .execute<{ userId: string; title: string }>();
      const unitOf: Record<string, string> = {};
      for (const row of units) unitOf[row.userId] ??= row.title;
      return {
        top: top.map((row) => ({
          id: String(row.actorUserId),
          name: names.find((n) => n.id === row.actorUserId)?.name ?? '',
          runs: Number(row.count),
          ...(unitOf[String(row.actorUserId)]
            ? { unit: unitOf[String(row.actorUserId)] }
            : {}),
        })),
        otherPeople: rest.length,
        otherRuns: rest.reduce((sum, row) => sum + Number(row.count), 0),
      };
    } catch {
      return { top: [], otherPeople: 0, otherRuns: 0 };
    }
  }

  private async runsSince(since: Date): Promise<Record<string, number>> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agRuns')
      .select((eb) => ['agentId', eb.fn.countAll().as('count')])
      .where('createdAt', '>=', since)
      .groupBy('agentId')
      .execute<{ agentId: string; count: number | string }>();
    return Object.fromEntries(
      rows.map((row) => [String(row.agentId), Number(row.count)]),
    );
  }

  private async queued(): Promise<Record<string, number>> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agRuns')
      .select((eb) => ['agentId', eb.fn.countAll().as('count')])
      .where('status', '=', 'queued')
      .groupBy('agentId')
      .execute<{ agentId: string; count: number | string }>();
    return Object.fromEntries(
      rows.map((row) => [String(row.agentId), Number(row.count)]),
    );
  }

  private async eligibleCount(): Promise<number> {
    const permissions = this.deps.permissions();
    let total = 0;
    for (const role of await permissions.listRoles()) {
      if (role.recipientCount === 0) continue;
      if (role.unrestricted) {
        total += role.recipientCount;
        continue;
      }
      const detail = await permissions.getRole(role.key);
      const admin = (detail.matrix as { admin?: readonly unknown[] }).admin;
      const held = (admin ?? []).some((entry) => {
        const item = entry as {
          resource?: { type?: string; id?: string };
          actions?: readonly string[];
        };
        return (
          item.resource?.type === 'settings' &&
          item.resource.id === ASSISTANT_ACCESS.id &&
          (item.actions ?? []).includes('use')
        );
      });
      if (held) total += role.recipientCount;
    }
    return total;
  }

  private async runnerOnline(): Promise<boolean> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agRunners')
      .select(['lastSeenAt'])
      .where('status', '!=', 'revoked')
      .execute<{ lastSeenAt: unknown }>();
    const now = (this.deps.now ?? (() => new Date()))().getTime();
    return rows.some((row) => {
      const at = dateOf(row.lastSeenAt);
      return at !== null && now - at.getTime() <= RUNNER_SILENCE_MS;
    });
  }

  private async serviceReady(): Promise<boolean> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agModelServices')
      .select(['models'])
      .where('enabled', '=', true)
      .execute<{ models: unknown }>();
    return rows.some((row) => hasModels(row.models));
  }

  private async agentWithDefault(): Promise<boolean> {
    const connection = this.deps.connection();
    const setting = await connection.query
      .selectFrom('agSettings')
      .select(['value'])
      .where('key', '=', 'chat')
      .execute<{ value: unknown }>();
    const id = objectOf(setting[0]?.value).defaultAgentId;
    if (typeof id !== 'string' || !id) return false;
    const agents = await connection.query
      .selectFrom('agAgents')
      .select(['id'])
      .where('id', '=', id)
      .where('status', '=', 'enabled')
      .where('deletedAt', 'is', null)
      .where('archivedAt', 'is', null)
      .execute<{ id: string }>();
    return agents.length > 0;
  }

  private async assistantGranted(): Promise<boolean> {
    const permissions = this.deps.permissions();
    const roles = await permissions.listRoles();
    for (const role of roles) {
      if (role.unrestricted || role.recipientCount === 0) continue;
      const detail = await permissions.getRole(role.key);
      const admin = (detail.matrix as { admin?: readonly unknown[] }).admin;
      const held = (admin ?? []).some((entry) => {
        const item = entry as {
          resource?: { type?: string; id?: string };
          actions?: readonly string[];
        };
        return (
          item.resource?.type === 'settings' &&
          item.resource.id === ASSISTANT_ACCESS.id &&
          (item.actions ?? []).includes('use')
        );
      });
      if (held) return true;
    }
    return false;
  }
}

export const aiSetupServiceToken: ServiceToken<AiSetupService> =
  createServiceToken<AiSetupService>('erp2.aiSetup');
