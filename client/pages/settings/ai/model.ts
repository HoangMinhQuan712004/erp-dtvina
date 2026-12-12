import type { AgentView } from '@nocobase/app-plugin-agents/shared/agents';
import type {
  RunnerListItem,
  RunnerStatus,
} from '@nocobase/app-plugin-agents/shared/runners';
import type {
  Costs,
  UsageGroupBy,
  UsagePoint,
  UsageRow,
} from '@nocobase/app-plugin-agents/shared/reports';
import type { DocumentStatus } from '#components/document-status';

/**
 * The pure part of the AI screens (docs/design/lam-lai-ai-2.md): what the first sentence says, which colour a state
 * has, how the chart's ticks are chosen, how a cost reads. No React here, so tests/client/ai-desk.test.ts pins it.
 */

/** `GET /api/aiAssistant/setup`: three booleans, never a name or a count. */
export interface SetupAnswer {
  readonly connected: boolean;
  readonly agentReady: boolean;
  readonly assistantGranted: boolean;
}

export const SETUP_PATH = '/aiAssistant/setup';
export const CHAT_SETTINGS_PATH = '/agents/chatSettings';

export type TodoKind = 'place' | 'agent' | 'access';
export type OverviewKind = 'ready' | 'todo' | 'down' | 'quota';
export type OverviewLevel = 'ok' | 'warn' | 'down';

export interface Overview {
  readonly kind: OverviewKind;
  readonly level: OverviewLevel;
  /** The jobs still open, in the order a person does them; empty unless `kind` is `todo`. */
  readonly todo: readonly TodoKind[];
  readonly enabledAgents: number;
  readonly onlineRunners: number;
  /** The agent a person talks to when they choose none, when it exists. */
  readonly defaultAgentName: string | null;
  /** For `quota`: the tools whose limit is used up now. */
  readonly exhaustedTools: readonly string[];
  /** For `down`: the runner that was heard from most recently and is now silent. */
  readonly silentRunner: RunnerListItem | null;
}

const ONLINE: RunnerStatus = 'online';

/** Tools whose quota window an online runner reports as used up and not yet reset. */
export function exhaustedTools(
  runners: readonly RunnerListItem[],
  now: number,
): string[] {
  const out = new Set<string>();
  for (const runner of runners) {
    if (runner.status !== ONLINE) continue;
    for (const usage of runner.quotaUsage ?? []) {
      const resets = usage.resetsAt ? Date.parse(usage.resetsAt) : Infinity;
      if (usage.exhausted && resets > now) out.add(usage.tool);
    }
  }
  return [...out];
}

/**
 * The verdict of the Overview tab. Red: agents are on but nothing can run them (no runner heard from, no model
 * service). Orange: still jobs to do. Yellow-brown ("watch"): everything works but a tool's limit is used up. Green:
 * all three are in place.
 */
export function overviewOf(input: {
  readonly setup: SetupAnswer | undefined;
  readonly agents: readonly AgentView[];
  readonly runners: readonly RunnerListItem[];
  readonly defaultAgentId: string | null;
  readonly now?: number;
}): Overview {
  const now = input.now ?? Date.now();
  const enabled = input.agents.filter((agent) => agent.status === 'enabled');
  const online = input.runners.filter((runner) => runner.status === ONLINE);
  const setup = input.setup ?? {
    connected: online.length > 0,
    agentReady: false,
    assistantGranted: false,
  };
  const base = {
    enabledAgents: enabled.length,
    onlineRunners: online.length,
    defaultAgentName:
      input.agents.find((agent) => agent.id === input.defaultAgentId)?.name ??
      null,
    exhaustedTools: [] as string[],
    silentRunner: null as RunnerListItem | null,
  };
  if (enabled.length > 0 && !setup.connected) {
    const seen = [...input.runners]
      .filter((runner) => runner.status !== 'revoked')
      .sort(
        (a, b) =>
          Date.parse(b.lastSeenAt ?? '') - Date.parse(a.lastSeenAt ?? '') || 0,
      )[0];
    return {
      ...base,
      kind: 'down',
      level: 'down',
      todo: [],
      silentRunner: seen ?? null,
    };
  }
  const todo: TodoKind[] = [];
  if (!setup.connected) todo.push('place');
  if (!setup.agentReady) todo.push('agent');
  if (!setup.assistantGranted) todo.push('access');
  if (todo.length > 0) return { ...base, kind: 'todo', level: 'warn', todo };
  const spent = exhaustedTools(input.runners, now);
  if (spent.length > 0)
    return {
      ...base,
      kind: 'quota',
      level: 'warn',
      todo: [],
      exhaustedTools: spent,
    };
  return { ...base, kind: 'ready', level: 'ok', todo: [] };
}

/** A runner's verdict for the "Nơi chạy" tab. */
export type PlacesKind = 'ready' | 'none' | 'offline';
export function placesOf(
  runners: readonly RunnerListItem[],
  services: readonly { readonly enabled: boolean }[],
): { kind: PlacesKind; online: number; services: number } {
  const online = runners.filter((runner) => runner.status === ONLINE).length;
  const on = services.filter((service) => service.enabled).length;
  const kind: PlacesKind =
    online > 0 || on > 0
      ? 'ready'
      : runners.some((runner) => runner.status !== 'revoked')
        ? 'offline'
        : 'none';
  return { kind, online, services: on };
}

/** Each state has its own bright colour from the document palette (docs/design/table.md, item 4). */
export const RUNNER_STATUS_COLOUR: Readonly<
  Record<RunnerStatus, DocumentStatus>
> = {
  online: 'completed',
  offline: 'review',
  upgrade_required: 'returned',
  revoked: 'cancelled',
};
export const ENABLED_COLOUR: Readonly<Record<'on' | 'off', DocumentStatus>> = {
  on: 'completed',
  off: 'paused',
};

/** The tools a runner reports and the share of each one's limit already used (the largest window wins). */
export function toolQuota(
  runner: Pick<RunnerListItem, 'tools' | 'quotaUsage' | 'enabledTools'>,
  now: number,
): readonly { tool: string; usedPercent: number | null }[] {
  const enabled = runner.enabledTools;
  return runner.tools
    .filter((tool) => !enabled || enabled.includes(tool.kind))
    .map((tool) => {
      const marks = (runner.quotaUsage ?? []).filter(
        (usage) =>
          usage.tool === tool.kind &&
          typeof usage.usedPercent === 'number' &&
          (!usage.resetsAt || Date.parse(usage.resetsAt) > now),
      );
      const used = marks.length
        ? Math.max(...marks.map((usage) => usage.usedPercent ?? 0))
        : null;
      return { tool: tool.kind, usedPercent: used };
    });
}

/** A quota percentage as a whole number between 0 and 100. */
export function percentOf(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** "Sum of one currency" the way a person reads money, or null when the report has no price at all. */
export function costOf(costs: Costs | null | undefined): {
  readonly currency: string;
  readonly amount: number;
} | null {
  if (!costs) return null;
  const entries = Object.entries(costs);
  if (entries.length === 0) return null;
  const [currency, amount] = entries[0];
  return { currency, amount };
}

export function costText(
  costs: Costs | null | undefined,
  locale: string,
): string | null {
  const cost = costOf(costs);
  if (!cost) return null;
  const digits = cost.amount !== 0 && Math.abs(cost.amount) < 1 ? 4 : 2;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: cost.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }).format(cost.amount);
  } catch {
    return `${cost.amount.toFixed(2)} ${cost.currency}`;
  }
}

export function tokenText(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    notation: value >= 10_000 ? 'compact' : 'standard',
    compactDisplay: 'long',
    maximumFractionDigits: 1,
  }).format(value);
}

export function durationText(ms: number, locale: string): string {
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const f = new Intl.NumberFormat(locale);
  if (hours > 0) return `${f.format(hours)} h ${f.format(rest)} m`;
  if (minutes > 0) return `${f.format(minutes)} m`;
  return `${f.format(Math.round(ms / 1000))} s`;
}

/** The people who ran at least once, most runs first. */
export function topPeople(
  rows: readonly UsageRow[],
  count = 3,
): readonly UsageRow[] {
  return [...rows]
    .filter((row) => row.runs > 0)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, count);
}

export const TOTAL_TOKENS = (row: UsageRow): number =>
  row.inputTokens + row.outputTokens;

/**
 * Chart ticks: a "nice" step so that no two ticks read the same once formatted, and the top tick is never below the
 * tallest bar. The old chart repeated "0,03 US$" because two different ticks were rounded to the same text.
 */
export function niceTicks(max: number, target = 4): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0, 1];
  const raw = max / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const step = (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step)
    out.push(Number(value.toPrecision(12)));
  return out;
}

/** Decimal places that make every tick distinct and no more. */
export function tickDigits(ticks: readonly number[]): number {
  for (let digits = 0; digits <= 6; digits += 1) {
    const text = ticks.map((tick) => tick.toFixed(digits));
    if (new Set(text).size === text.length) return digits;
  }
  return 6;
}

export type ChartMetric = 'cost' | 'tokens';

/** One bar per day: the metric's value for the chosen unit. */
export function chartValue(point: UsagePoint, metric: ChartMetric): number {
  if (metric === 'tokens') return point.inputTokens + point.outputTokens;
  return costOf(point.cost)?.amount ?? 0;
}

/** "13/11" from the report's "2026-11-13". */
export function dayText(day: string): string {
  const [, month, date] = day.split('-');
  return month && date ? `${date}/${month}` : day;
}

/** "13/11/2026" from a calendar date. */
export function fullDayText(day: string): string {
  const [year, month, date] = day.split('-');
  return year && month && date ? `${date}/${month}/${year}` : day;
}

/** Dates as the report wants them ("2026-12-12", in the viewer's own calendar day). */
export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type RangePreset = 'today' | '7d' | '30d' | 'month' | '90d';
export function presetRange(
  preset: RangePreset,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = isoDay(now);
  const back = (days: number): string => {
    const start = new Date(now);
    start.setDate(start.getDate() - days);
    return isoDay(start);
  };
  switch (preset) {
    case 'today':
      return { from: to, to };
    case '7d':
      return { from: back(6), to };
    case '30d':
      return { from: back(29), to };
    case '90d':
      return { from: back(89), to };
    case 'month':
      return {
        from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)),
        to,
      };
  }
}

/**
 * What a cost cell says when it has no number: the tool runs on a plan (no price per token) or its model has no price
 * yet. Null when the cell has a number.
 */
export function costGap(
  row: Pick<UsageRow, 'cost' | 'runs' | 'pricedRuns'>,
  subscriptionRuns: boolean,
): 'plan' | 'unpriced' | null {
  if (costOf(row.cost)) return null;
  if (row.runs === 0) return null;
  return subscriptionRuns ? 'plan' : 'unpriced';
}

/** The views of the usage table; Group and Subject only when the application has any. */
export const BASE_GROUPS: readonly UsageGroupBy[] = [
  'person',
  'agent',
  'day',
  'model',
  'tool',
  'type',
];

/** A tool name a person recognises. */
export function toolTitle(tool: string): string {
  const names: Record<string, string> = {
    claude: 'Claude Code',
    codex: 'Codex',
    opencode: 'OpenCode',
    pi: 'Pi',
    antigravity: 'Antigravity CLI',
    dsh: 'DeepSeek Harness',
    copilot: 'GitHub Copilot',
    cursor: 'Cursor',
    qwen: 'Qwen Code',
    kimi: 'Kimi CLI',
    codebuddy: 'CodeBuddy Code',
    qoder: 'Qoder CLI',
    goose: 'Goose',
    auggie: 'Auggie',
    droid: 'Factory Droid',
    kilo: 'Kilo Code',
    cline: 'Cline',
    amp: 'Amp',
    vibe: 'Mistral Vibe',
    gemini: 'Gemini CLI',
    online: 'Online',
  };
  return names[tool] ?? tool;
}

/** "Linux, x64" from what the runner reports. */
export function machineText(os: string, arch: string): string {
  const system: Record<string, string> = {
    linux: 'Linux',
    darwin: 'macOS',
    win32: 'Windows',
  };
  return `${system[os] ?? os}, ${arch}`;
}

/**
 * The runner's model catalog names an agent "Claude · Opus 5.5"; the owner bans "·" as a separator (2026-12-12), so
 * the AI pages show "Claude Opus 5.5". The stored name is untouched until someone saves the agent.
 */
export const plainAgentName = (name: string): string =>
  name.replace(/\s*·\s*/g, ' ').trim();
