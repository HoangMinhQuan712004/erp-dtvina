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
/** `GET /api/aiAssistant/activity`: the latest runs and each agent's runs in 30 days (never what was asked). */
export const ACTIVITY_PATH = '/aiAssistant/activity';
export interface AiActivityRun {
  readonly id: string;
  readonly at: string;
  readonly person: string | null;
  readonly agentId: string;
  readonly agentName: string | null;
  readonly status: string;
  readonly durationMs: number | null;
}
export interface AiActivityAnswer {
  readonly recent: readonly AiActivityRun[];
  readonly runsByAgent: Readonly<Record<string, number>>;
  readonly days: number;
}
/** `GET /api/aiAssistant/figures`: the calendar month and the one before, the people who may ask, the runs waiting. */
export const FIGURES_PATH = '/aiAssistant/figures';
export interface AiMonthFigures {
  readonly from: string;
  readonly to: string;
  readonly runs: number;
  readonly failedRuns: number;
  readonly failuresByReason: Readonly<Record<string, number>>;
  readonly cost: Costs | null;
  readonly askers: number;
  readonly runDurationP50Ms: number | null;
  readonly daily: readonly number[];
  readonly costByAgent: readonly { agentId: string; cost: Costs | null }[];
}
export interface AiFigures {
  readonly month: AiMonthFigures;
  readonly previous: AiMonthFigures;
  readonly eligible: number;
  readonly queuedByAgent: Readonly<Record<string, number>>;
  readonly runsByAgent: Readonly<Record<string, number>>;
  /** Who asked the most this month, with the main unit of each. */
  readonly askers: {
    readonly top: readonly {
      readonly id: string;
      readonly name: string;
      readonly runs: number;
      readonly unit?: string;
    }[];
    readonly otherPeople: number;
    readonly otherRuns: number;
  };
}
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

/**
 * Nơi chạy, theo bản phác v3 (vong-3/tinh-trang-ai/v3/ai-noi-chay): what is wrong with one runner, said once as a
 * consequence under its name. Pure, so tests/client/ai-places.test.ts pins it.
 */
export type RunnerProblem =
  | {
      readonly kind: 'offline';
      /** Names of the enabled agents that have no other place to run, and the runs waiting for them. */
      readonly agents: readonly string[];
      readonly waiting: number;
    }
  | { readonly kind: 'upgrade' }
  | {
      readonly kind: 'quota';
      readonly tool: string;
      readonly resetsAt: string | null;
    }
  | { readonly kind: 'signin'; readonly tool: string };

export interface RunnerToolChip {
  readonly tool: string;
  readonly state: 'ok' | 'quota' | 'signin';
}

/** The tools a runner lets work run on, each with the one thing wrong with it (a spent quota beats a missing sign-in). */
export function toolChips(
  runner: Pick<
    RunnerListItem,
    'tools' | 'enabledTools' | 'quotaUsage' | 'status'
  >,
  now: number,
): readonly RunnerToolChip[] {
  const enabled = runner.enabledTools;
  return runner.tools
    .filter((tool) => !enabled || enabled.includes(tool.kind))
    .map((tool) => {
      const spent = (runner.quotaUsage ?? []).some(
        (usage) =>
          usage.tool === tool.kind &&
          (usage.exhausted === true || (usage.usedPercent ?? 0) >= 100) &&
          (!usage.resetsAt || Date.parse(usage.resetsAt) > now),
      );
      const state: RunnerToolChip['state'] = spent
        ? 'quota'
        : tool.authenticated
          ? 'ok'
          : 'signin';
      return { tool: tool.kind, state };
    });
}

/**
 * The first problem of a runner, or null. An offline runner's agents are those enabled ones that use a tool this
 * runner reports and that no online runner serves now (`agent.runners.names` is empty).
 */
export function runnerProblem(
  runner: RunnerListItem,
  agents: readonly AgentView[],
  queuedByAgent: Readonly<Record<string, number>>,
  now: number,
): RunnerProblem | null {
  if (runner.status === 'revoked') return null;
  if (runner.status === 'upgrade_required') return { kind: 'upgrade' };
  if (runner.status === 'offline') {
    const kinds = new Set(runner.tools.map((tool) => tool.kind));
    const stuck = agents.filter(
      (agent) =>
        agent.status === 'enabled' &&
        agent.source === 'runner' &&
        agent.tool !== null &&
        kinds.has(agent.tool) &&
        agent.runners.names.length === 0,
    );
    return {
      kind: 'offline',
      agents: stuck.map((agent) => plainAgentName(agent.name)),
      waiting: stuck.reduce(
        (sum, agent) => sum + (queuedByAgent[agent.id] ?? 0),
        0,
      ),
    };
  }
  const chips = toolChips(runner, now);
  const spent = chips.find((chip) => chip.state === 'quota');
  if (spent) {
    const times = (runner.quotaUsage ?? [])
      .filter((usage) => usage.tool === spent.tool && usage.resetsAt)
      .map((usage) => Date.parse(usage.resetsAt ?? ''))
      .filter((time) => time > now);
    return {
      kind: 'quota',
      tool: spent.tool,
      resetsAt: times.length
        ? new Date(Math.min(...times)).toISOString()
        : null,
    };
  }
  const signin = chips.find((chip) => chip.state === 'signin');
  return signin ? { kind: 'signin', tool: signin.tool } : null;
}

/** Problems first, then by name: the runner that needs a person leads the table. */
export function runnerOrder(
  problems: ReadonlyMap<string, RunnerProblem | null>,
  a: RunnerListItem,
  b: RunnerListItem,
): number {
  const rank = (runner: RunnerListItem) =>
    problems.get(runner.id) ? 0 : runner.status === 'revoked' ? 2 : 1;
  return rank(a) - rank(b) || a.name.localeCompare(b.name);
}

/**
 * The window a plan's limit runs over, as the runner reports it ("5h", "weekly", "7d"): a unit a person reads, or the
 * raw text when the runner uses a window this does not know.
 */
export function windowOf(window: string): {
  readonly unit: 'hour' | 'day' | 'week' | 'raw';
  readonly count?: number;
} {
  const text = window.trim().toLowerCase();
  const hours = /^(\d+)\s*h(our)?s?$/.exec(text);
  if (hours) return { unit: 'hour', count: Number(hours[1]) };
  if (/^(week|weekly|7\s*d(ay)?s?)$/.test(text)) return { unit: 'week' };
  if (/^(day|daily|1\s*d(ay)?|24\s*h)$/.test(text)) return { unit: 'day' };
  return { unit: 'raw' };
}

/** The reading that fills the "Hạn mức gói" cell: the tool whose plan is the most used, with its window. */
export function planUsage(
  runner: Pick<RunnerListItem, 'tools' | 'enabledTools' | 'quotaUsage'>,
  now: number,
): {
  readonly tool: string;
  readonly window: string;
  readonly percent: number;
} | null {
  const enabled = runner.enabledTools;
  let best: { tool: string; window: string; percent: number } | null = null;
  for (const usage of runner.quotaUsage ?? []) {
    if (typeof usage.usedPercent !== 'number') continue;
    if (enabled && !enabled.includes(usage.tool)) continue;
    if (usage.resetsAt && Date.parse(usage.resetsAt) <= now) continue;
    const percent = percentOf(usage.usedPercent);
    if (!best || percent > best.percent)
      best = { tool: usage.tool, window: usage.window, percent };
  }
  return best;
}

/** The application's own agents (no coding tool) that use a model service: an entry naming one of its model ids. */
export function agentsOfService(
  agents: readonly AgentView[],
  service: { readonly models: readonly { readonly value: string }[] },
): readonly string[] {
  const values = new Set(service.models.map((model) => model.value));
  return agents
    .filter(
      (agent) =>
        agent.status === 'enabled' &&
        agent.tool === null &&
        agent.modelEntries.some(
          (entry) => entry.model !== null && values.has(entry.model),
        ),
    )
    .map((agent) => plainAgentName(agent.name));
}

/** The three ranges the usage screen offers (vong-3/tinh-trang-ai v3); other presets stay valid in an old link. */
export const USAGE_RANGES: readonly RangePreset[] = ['7d', 'month', '90d'];
/** What the usage table can be viewed by. The report also groups by day, tool and type; the screen does not offer them. */
export const USAGE_VIEWS: readonly UsageGroupBy[] = [
  'person',
  'agent',
  'model',
];

/**
 * The span the figures of a range are compared with: the calendar month before for "this month", else the same number of
 * days right before the range. Pure, so a test pins it.
 */
export function previousRange(
  preset: RangePreset,
  range: { readonly from: string; readonly to: string },
): { from: string; to: string; month?: number } {
  const parse = (day: string) => new Date(`${day}T00:00:00`);
  if (preset === 'month') {
    const start = parse(range.from);
    const from = new Date(start.getFullYear(), start.getMonth() - 1, 1);
    const to = new Date(start.getFullYear(), start.getMonth(), 0);
    return { from: isoDay(from), to: isoDay(to), month: from.getMonth() + 1 };
  }
  const start = parse(range.from);
  const days =
    Math.round((parse(range.to).getTime() - start.getTime()) / 86_400_000) + 1;
  const to = new Date(start);
  to.setDate(to.getDate() - 1);
  const from = new Date(to);
  from.setDate(from.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(to) };
}

/** How many of a report's runs carry no money figure: they ran on a plan, or their model has no price yet. */
export function unpricedRuns(
  totals: Pick<UsageRow, 'runs' | 'pricedRuns'>,
): number {
  return Math.max(0, totals.runs - totals.pricedRuns);
}

/** A run's average working time; null when nothing ran, so a screen says "-" and never "0 s". */
export function averageDurationMs(
  totals: Pick<UsageRow, 'runs' | 'durationMs'>,
): number | null {
  return totals.runs > 0 ? totals.durationMs / totals.runs : null;
}

/** The keys a stacked chart names: the biggest `count`, the rest as one "other" slot. */
export interface StackKeys {
  readonly named: readonly { readonly key: string; readonly name: string }[];
  readonly hasOther: boolean;
}

/**
 * Which groups of the chart get their own colour. The ones with the most runs take the first
 * slots; every other group, and a key a day holds that no row names, goes to "other".
 */
export function stackKeys(
  rows: readonly Pick<UsageRow, 'key' | 'name' | 'runs'>[],
  count = 2,
): StackKeys {
  const used = rows
    .filter((row) => row.key !== '' && row.runs > 0)
    .sort((a, b) => b.runs - a.runs);
  const named = used.slice(0, count).map((row) => ({
    key: row.key,
    name: row.name ?? row.key,
  }));
  return { named, hasOther: used.length > count };
}

/** One day's value split into the named slots and "other", from the report's `series` of that day. */
export function stackDay(
  point: UsagePoint,
  keys: StackKeys,
  metric: ChartMetric,
): { readonly parts: readonly number[]; readonly other: number } {
  const value = (series: NonNullable<UsagePoint['series']>[number]): number =>
    metric === 'tokens'
      ? series.inputTokens + series.outputTokens
      : (costOf(series.cost)?.amount ?? 0);
  const parts = keys.named.map(() => 0);
  let other = 0;
  for (const series of point.series ?? []) {
    const at = keys.named.findIndex((item) => item.key === series.key);
    if (at >= 0) parts[at] += value(series);
    else other += value(series);
  }
  return { parts, other };
}

/** The lines of a skill's `SKILL.md` under its front matter (the `---` block), blank lines at both ends dropped. */
export function skillBodyLines(content: string): string[] {
  const text = content.replace(/\r\n/g, '\n');
  const body = text.startsWith('---\n')
    ? text.replace(/^---\n[\s\S]*?\n---\n?/, '')
    : text;
  const lines = body.split('\n');
  while (lines.length > 0 && lines[0]?.trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]?.trim() === '')
    lines.pop();
  return lines;
}

/** The first `count` lines of a skill's text and how many more there are, for the panel's preview. */
export function skillPreview(
  content: string,
  count = 7,
): { readonly lines: readonly string[]; readonly more: number } {
  const lines = skillBodyLines(content);
  return {
    lines: lines.slice(0, count),
    more: Math.max(0, lines.length - count),
  };
}
