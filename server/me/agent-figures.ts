import type { DatabaseManager } from '@nocobase/db';

/**
 * What the caller's own agent runs cost (M13, M14 of ca-nhan-v4/ghi-chu.md), read from the Agents plugin's tables
 * (`agRuns`, `agRunUsage`, `agModelPrices`) over the last 30 days, for the runs the caller started and nobody else's.
 *
 * Costs are never stored: they are worked out from the model prices whenever they are read, as the plugin's own report
 * does (tokens of each kind times the price per million). Usage whose model has no price adds no cost, so `priced`
 * says how many runs had one; a figure over unpriced runs is a lower bound and is flagged, never made up. All costs are
 * in `currency` (the currency of the prices used; null when none applied).
 */
export const AGENT_DAYS = 30;
const DAY_MS = 86_400_000;

/** The reasoning levels, cheapest first, as the Agents plugin names them. */
export const EFFORT_LEVELS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
] as const;

export interface AgentDay {
  readonly day: string;
  readonly runs: number;
  readonly cost: number;
}

export interface EffortFigure {
  /** The run's reasoning effort; `default` when the run chose none. */
  readonly effort: string;
  readonly runs: number;
  /** Cost of the priced runs of this effort. */
  readonly cost: number;
  readonly pricedRuns: number;
  /** Cost of one priced run on average; null when no run of this effort was priced. */
  readonly averageCost: number | null;
}

export interface AgentUsage {
  readonly days: readonly AgentDay[];
  readonly totalRuns: number;
  readonly totalCost: number;
  readonly pricedRuns: number;
  readonly currency: string | null;
  /** Costs by reasoning effort, most expensive first. */
  readonly byEffort: readonly EffortFigure[];
}

export interface EffortEstimate {
  readonly from: string;
  readonly to: string;
  /** Runs of the last 30 days moved to the new level. */
  readonly runs: number;
  /** What those runs cost now, and what they would cost at the new level's average. */
  readonly nowCost: number;
  readonly thenCost: number;
  /** thenCost - nowCost; negative saves money. */
  readonly delta: number;
  readonly currency: string | null;
}

interface PriceRow {
  tool: string;
  modelService: string | null;
  model: string;
  inputPerM: number | string;
  outputPerM: number | string;
  cacheReadPerM: number | string;
  cacheWritePerM: number | string;
  currency: string;
}

interface UsageRow {
  runId: string;
  tool: string;
  modelService: string | null;
  model: string | null;
  inputTokens: number | string;
  outputTokens: number | string;
  cacheReadTokens: number | string;
  cacheWriteTokens: number | string;
  createdAt: unknown;
}

interface RunRow {
  id: string;
  effort: string | null;
  createdAt: unknown;
}

const dayOf = (value: unknown): string =>
  (value instanceof Date ? value : new Date(String(value)))
    .toISOString()
    .slice(0, 10);
const round = (value: number, digits = 6) => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

export class AgentFigures {
  constructor(
    private readonly database: DatabaseManager,
    private readonly clock: () => number = Date.now,
  ) {}

  private get query() {
    return this.database.connection().query;
  }

  async usage(userId: string): Promise<AgentUsage> {
    const now = this.clock();
    const since = new Date(now - AGENT_DAYS * DAY_MS);
    const runs = await this.query
      .selectFrom('agRuns')
      .select(['id', 'effort', 'createdAt'])
      .where('actorUserId', '=', userId)
      .where('createdAt', '>=', since)
      .execute<RunRow>();
    const costOfRun = new Map<string, number>();
    let currency: string | null = null;
    if (runs.length) {
      const prices = await this.query
        .selectFrom('agModelPrices')
        .select([
          'tool',
          'modelService',
          'model',
          'inputPerM',
          'outputPerM',
          'cacheReadPerM',
          'cacheWritePerM',
          'currency',
        ])
        .execute<PriceRow>();
      const priceOf = (usage: UsageRow): PriceRow | undefined =>
        prices.find(
          (price) =>
            price.tool === usage.tool &&
            (price.modelService ?? null) === (usage.modelService ?? null) &&
            price.model === usage.model,
        );
      for (let index = 0; index < runs.length; index += 500) {
        const ids = runs.slice(index, index + 500).map((run) => run.id);
        const usages = await this.query
          .selectFrom('agRunUsage')
          .select([
            'runId',
            'tool',
            'modelService',
            'model',
            'inputTokens',
            'outputTokens',
            'cacheReadTokens',
            'cacheWriteTokens',
            'createdAt',
          ])
          .where('runId', 'in', ids)
          .execute<UsageRow>();
        for (const usage of usages) {
          const price = priceOf(usage);
          if (!price) continue;
          currency ??= price.currency;
          // A price in another currency than the first is left out rather than added to it.
          if (price.currency !== currency) continue;
          const cost =
            (Number(usage.inputTokens) * Number(price.inputPerM) +
              Number(usage.outputTokens) * Number(price.outputPerM) +
              Number(usage.cacheReadTokens) * Number(price.cacheReadPerM) +
              Number(usage.cacheWriteTokens) * Number(price.cacheWritePerM)) /
            1_000_000;
          costOfRun.set(usage.runId, (costOfRun.get(usage.runId) ?? 0) + cost);
        }
      }
    }

    const days = new Map<string, { runs: number; cost: number }>();
    for (let offset = AGENT_DAYS - 1; offset >= 0; offset -= 1)
      days.set(dayOf(new Date(now - offset * DAY_MS)), { runs: 0, cost: 0 });
    const efforts = new Map<
      string,
      { runs: number; cost: number; priced: number }
    >();
    let totalCost = 0;
    for (const run of runs) {
      const day = days.get(dayOf(run.createdAt));
      const cost = costOfRun.get(run.id);
      if (day) {
        day.runs += 1;
        day.cost += cost ?? 0;
      }
      const effort = run.effort ?? 'default';
      const entry = efforts.get(effort) ?? { runs: 0, cost: 0, priced: 0 };
      entry.runs += 1;
      if (cost !== undefined) {
        entry.cost += cost;
        entry.priced += 1;
        totalCost += cost;
      }
      efforts.set(effort, entry);
    }
    return {
      days: [...days.entries()].map(([day, value]) => ({
        day,
        runs: value.runs,
        cost: round(value.cost),
      })),
      totalRuns: runs.length,
      totalCost: round(totalCost),
      pricedRuns: costOfRun.size,
      currency,
      byEffort: [...efforts.entries()]
        .map(([effort, value]): EffortFigure => ({
          effort,
          runs: value.runs,
          cost: round(value.cost),
          pricedRuns: value.priced,
          averageCost: value.priced ? round(value.cost / value.priced) : null,
        }))
        .sort((a, b) => b.cost - a.cost),
    };
  }

  /**
   * "If the person's runs of `from` had been made at `to`": the same number of runs at the average cost of one priced
   * run of `to` in the last 30 days. Undefined when there are no runs of `from`, or none of `to` priced to average
   * (an estimate from nothing is not made).
   */
  estimate(
    usage: AgentUsage,
    from: string,
    to: string,
  ): EffortEstimate | undefined {
    const source = usage.byEffort.find((row) => row.effort === from);
    const target = usage.byEffort.find((row) => row.effort === to);
    if (!source || !source.runs || target?.averageCost == null)
      return undefined;
    const thenCost = round(source.runs * target.averageCost);
    return {
      from,
      to,
      runs: source.runs,
      nowCost: source.cost,
      thenCost,
      delta: round(thenCost - source.cost),
      currency: usage.currency,
    };
  }
}
