import type { DatabaseConnection } from '@nocobase/db';
import type { FlowGraph } from '@erp2/approval-graph';

import type { DocumentType } from '../documents/registry.js';
import { moneyFieldOf } from './money.js';
import { MEMBER_KINDS, OPEN_TASK, parseState, type RunLevel } from './state.js';

/**
 * Lượt chạy of every type (docs/design/luong-duyet-dag.md, 5.8, 6.6, 8; mock-v2 20–23): the approval runs of the whole
 * application in one list, the "Kẹt" test, the figures of the filter buttons and one run in full. Reads only; every
 * change to a run goes through `ApprovalService`. The caller says which documents the viewer may open (`viewable`), the
 * list never shows a run whose document is out of their scope.
 */

export type RunView = 'waiting' | 'stuck' | 'failed' | 'done' | 'all';

/** Why a run is stuck (6.6): (a) overdue with nothing set for it, (b) the step has nobody left, (c) waiting far longer than usual. */
export type StuckCode = 'overdue' | 'nobody' | 'locked' | 'noUnit' | 'longWait';

export interface RunsContext {
  readonly connection: DatabaseConnection;
  readonly now: Date;
  /** People by id: name, and whether the account is locked. Read once per call. */
  readonly people: () => Promise<
    ReadonlyMap<
      string,
      {
        readonly name: string;
        readonly disabled: boolean;
        /** Belongs to no active unit (not a member, head or deputy of any): the organisation knows nobody to ask. */
        readonly noUnit?: boolean;
      }
    >
  >;
  /** Of these ids of one type, the documents the viewer may open. */
  readonly viewable: (
    type: string,
    ids: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  /** Documents with a follow-up action that failed every attempt, by type (the filter "Lỗi việc làm tiếp"). */
  readonly failedRecords: () => Promise<
    readonly { readonly type: string; readonly recordIds: readonly string[] }[]
  >;
  readonly typeOf: (key: string) => DocumentType | undefined;
  /** The diagram a run took, by flow id and version; undefined when it is not one (a run of the first shape). */
  readonly graphOf: (
    flowId: string,
    version: number,
  ) => Promise<FlowGraph | undefined>;
}

export interface RunRow {
  readonly id: string;
  readonly type: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly status: string;
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly submittedAt: string;
  readonly endedAt: string | null;
  /** The steps waiting now (several when a Song song is open) with who each waits for. */
  readonly active: readonly {
    readonly index: number;
    readonly title: string;
    readonly people: readonly {
      readonly id: string;
      readonly name: string | null;
      readonly delegatedFrom: string | null;
    }[];
  }[];
  readonly waitingSince: string | null;
  /** When the first open task passed its deadline, if one did. */
  readonly overdueSince: string | null;
  readonly stuck: StuckInfo | null;
}

export interface StuckInfo {
  readonly code: StuckCode;
  readonly level: number;
  readonly title: string;
  readonly since: string | null;
}

export interface RunsPage {
  readonly items: readonly RunRow[];
  readonly nextCursor: string | null;
}

const DAY = 86_400_000;
const PAGE = 50;
/** The most running runs read to find the stuck ones: a bound, not a promise (`capped` says when it was reached). */
const STUCK_SCAN = 1000;
const STUCK_BATCH = 200;
const MIN_LONG_WAIT_MS = 3 * DAY;

interface RawRun {
  readonly id: string;
  readonly type: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly status: string;
  readonly submitterId: string;
  readonly submittedAt: Date | string;
  readonly endedAt: Date | string | null;
  readonly level: number | string | null;
  readonly active: unknown;
  readonly state?: unknown;
}

interface RawTask {
  readonly id: string;
  readonly runId: string;
  readonly level: number | string;
  readonly assigneeId: string;
  readonly delegatedFromId: string | null;
  readonly status: string;
  readonly kind: string;
  readonly dueAt: Date | string | null;
  readonly overdueHandledAt: Date | string | null;
  readonly createdAt: Date | string;
  readonly decidedAt: Date | string | null;
}

const iso = (value: Date | string): string => new Date(value).toISOString();
const ms = (value: Date | string): number => new Date(value).getTime();
const COLUMNS = [
  'id',
  'type',
  'recordId',
  'number',
  'status',
  'submitterId',
  'submittedAt',
  'endedAt',
  'level',
  'active',
] as const;

function activeIndexes(run: RawRun): number[] {
  if (run.status !== 'running') return [];
  let parsed: unknown = run.active;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      parsed = null;
    }
  }
  if (Array.isArray(parsed) && parsed.length) return parsed.map(Number);
  return run.level === null || run.level === undefined
    ? []
    : [Number(run.level)];
}

function cursorOf(run: RawRun): string {
  return Buffer.from(
    JSON.stringify({ t: iso(run.submittedAt), id: run.id }),
  ).toString('base64url');
}

function readCursor(
  value: string | undefined,
): { t: Date; id: string } | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as { t?: unknown; id?: unknown };
    if (typeof parsed.t === 'string' && typeof parsed.id === 'string') {
      const t = new Date(parsed.t);
      if (!Number.isNaN(t.getTime())) return { t, id: parsed.id };
    }
  } catch {
    // A cursor that does not read starts from the top.
  }
  return undefined;
}

/**
 * The average time a decision took, per type, from the member tasks decided in the last 30 days (the 2000 newest). The
 * test (c) of Kẹt uses it. Per type, not per step: a task row does not name the diagram step, only its index in a run.
 */
async function averageDecision(
  ctx: RunsContext,
  type: string,
): Promise<number | null> {
  const rows = await ctx.connection.query
    .selectFrom('approvalTasks')
    .select(['createdAt', 'decidedAt'])
    .where('type', '=', type)
    .where('kind', 'in', [...MEMBER_KINDS])
    .where('decidedAt', 'is not', null)
    .where('decidedAt', '>=', new Date(ctx.now.getTime() - 30 * DAY))
    .orderBy('decidedAt', 'desc')
    .limit(2000)
    .execute<{ createdAt: Date | string; decidedAt: Date | string }>();
  const spans = rows
    .map((row) => ms(row.decidedAt) - ms(row.createdAt))
    .filter((span) => span >= 0);
  return spans.length
    ? spans.reduce((sum, span) => sum + span, 0) / spans.length
    : null;
}

/** The open tasks of these runs, for the people at each waiting step. */
async function openTasks(
  ctx: RunsContext,
  runIds: readonly string[],
): Promise<Map<string, RawTask[]>> {
  const byRun = new Map<string, RawTask[]>();
  for (let at = 0; at < runIds.length; at += 200) {
    const rows = await ctx.connection.query
      .selectFrom('approvalTasks')
      .select([
        'id',
        'runId',
        'level',
        'assigneeId',
        'delegatedFromId',
        'status',
        'kind',
        'dueAt',
        'overdueHandledAt',
        'createdAt',
        'decidedAt',
      ])
      .where('runId', 'in', runIds.slice(at, at + 200))
      .where('status', 'in', [...OPEN_TASK])
      .where('kind', 'in', [...MEMBER_KINDS])
      .execute<RawTask>();
    for (const row of rows)
      byRun.set(row.runId, [...(byRun.get(row.runId) ?? []), row]);
  }
  return byRun;
}

/** Why a person cannot take a task: a locked account, or no place left in the organisation (6.6, case b). */
export const lostOf = (
  person: { readonly disabled: boolean; readonly noUnit?: boolean } | undefined,
): 'locked' | 'noUnit' | null =>
  person?.disabled ? 'locked' : person?.noUnit ? 'noUnit' : null;

/**
 * Kẹt of one running run (6.6), from the steps waiting and their open tasks: (a) a task is past its deadline and the
 * step set nothing to do about it (the sweep marks it handled and it stays open), (b) a waiting step has no open task
 * or every person on it is locked or out of every unit, (c) no deadline and the wait is over three times the type's average (at least three
 * days). The first test that holds names the step. `average` is the type's, `null` when nothing was decided lately.
 */
function stuckOf(
  run: RawRun,
  tasks: readonly RawTask[],
  titleOf: (index: number) => string,
  lost: (id: string) => 'locked' | 'noUnit' | null,
  average: number | null,
  now: Date,
): StuckInfo | null {
  for (const index of activeIndexes(run)) {
    const here = tasks.filter((task) => Number(task.level) === index);
    const since = here.length
      ? iso(
          here.reduce(
            (first, task) =>
              ms(task.createdAt) < ms(first) ? task.createdAt : first,
            here[0].createdAt,
          ),
        )
      : null;
    const base = { level: index, title: titleOf(index), since };
    if (!here.length) return { code: 'nobody', ...base };
    const gone = here.map((task) => lost(task.assigneeId));
    if (gone.every((why) => why !== null))
      return {
        code: gone.every((why) => why === 'locked') ? 'locked' : 'noUnit',
        ...base,
      };
    if (here.some((task) => task.overdueHandledAt && task.dueAt))
      return { code: 'overdue', ...base };
    if (
      here.every((task) => !task.dueAt) &&
      since &&
      now.getTime() - ms(since) >
        Math.max(MIN_LONG_WAIT_MS, 3 * (average ?? Number.POSITIVE_INFINITY))
    )
      return { code: 'longWait', ...base };
  }
  return null;
}

/** Titles of the levels of a set of runs, read from their snapshots (only the runs that are shown). */
async function levelTitles(
  ctx: RunsContext,
  runIds: readonly string[],
): Promise<Map<string, readonly RunLevel[]>> {
  const out = new Map<string, readonly RunLevel[]>();
  for (let at = 0; at < runIds.length; at += 100) {
    const rows = await ctx.connection.query
      .selectFrom('approvalRuns')
      .select(['id', 'state'])
      .where('id', 'in', runIds.slice(at, at + 100))
      .execute<{ id: string; state: unknown }>();
    for (const row of rows) out.set(row.id, parseState(row.state).levels);
  }
  return out;
}

async function shape(
  ctx: RunsContext,
  runs: readonly RawRun[],
  stuckBy: ReadonlyMap<string, StuckInfo | null>,
): Promise<RunRow[]> {
  const people = await ctx.people();
  const tasks = await openTasks(
    ctx,
    runs.filter((run) => run.status === 'running').map((run) => run.id),
  );
  const levels = await levelTitles(
    ctx,
    runs.filter((run) => run.status === 'running').map((run) => run.id),
  );
  const nameOf = (id: string) => people.get(id)?.name ?? null;
  return runs.map((run) => {
    const open = tasks.get(run.id) ?? [];
    const active = activeIndexes(run).map((index) => ({
      index,
      title: levels.get(run.id)?.[index]?.title ?? '',
      people: open
        .filter((task) => Number(task.level) === index)
        .map((task) => ({
          id: task.assigneeId,
          name: nameOf(task.assigneeId),
          delegatedFrom: task.delegatedFromId
            ? nameOf(task.delegatedFromId)
            : null,
        })),
    }));
    const overdue = open
      .filter((task) => task.dueAt && ms(task.dueAt) < ctx.now.getTime())
      .map((task) => ms(task.dueAt!));
    const waiting = open.map((task) => ms(task.createdAt));
    return {
      id: run.id,
      type: run.type,
      recordId: run.recordId,
      number: run.number,
      status: run.status,
      submitter: { id: run.submitterId, name: nameOf(run.submitterId) },
      submittedAt: iso(run.submittedAt),
      endedAt: run.endedAt ? iso(run.endedAt) : null,
      active,
      waitingSince: waiting.length
        ? new Date(Math.min(...waiting)).toISOString()
        : null,
      overdueSince: overdue.length
        ? new Date(Math.min(...overdue)).toISOString()
        : null,
      stuck: stuckBy.get(run.id) ?? null,
    };
  });
}

/** Stuck runs among the running ones, newest first: scans at most {@link STUCK_SCAN} runs. */
async function scanStuck(
  ctx: RunsContext,
  options: {
    readonly type?: string;
    readonly cursor?: { t: Date; id: string };
    readonly want: number;
    readonly allowed?: boolean;
  },
): Promise<{
  readonly runs: RawRun[];
  readonly stuck: Map<string, StuckInfo>;
  readonly more: boolean;
  readonly capped: boolean;
}> {
  const people = await ctx.people();
  const lost = (id: string) => lostOf(people.get(id));
  const averages = new Map<string, number | null>();
  const found: RawRun[] = [];
  const stuck = new Map<string, StuckInfo>();
  let cursor = options.cursor;
  let scanned = 0;
  let more = false;
  while (scanned < STUCK_SCAN) {
    let query = ctx.connection.query
      .selectFrom('approvalRuns')
      .select([...COLUMNS])
      .where('status', '=', 'running');
    if (options.type) query = query.where('type', '=', options.type);
    if (cursor) {
      const at = cursor;
      query = query.where((eb) =>
        eb.or([
          eb('submittedAt', '<', at.t),
          eb.and([eb('submittedAt', '=', at.t), eb('id', '<', at.id)]),
        ]),
      );
    }
    const batch = await query
      .orderBy('submittedAt', 'desc')
      .orderBy('id', 'desc')
      .limit(STUCK_BATCH)
      .execute<RawRun>();
    if (!batch.length) break;
    scanned += batch.length;
    const tasks = await openTasks(
      ctx,
      batch.map((run) => run.id),
    );
    // Titles are read for the runs that turn out stuck only (below); a placeholder keeps the test pure.
    for (const run of batch) {
      cursor = { t: new Date(run.submittedAt), id: run.id };
      const open = tasks.get(run.id) ?? [];
      if (!averages.has(run.type))
        averages.set(
          run.type,
          open.some((task) => !task.dueAt)
            ? await averageDecision(ctx, run.type)
            : null,
        );
      const info = stuckOf(
        run,
        open,
        () => '',
        lost,
        averages.get(run.type) ?? null,
        ctx.now,
      );
      if (!info) continue;
      const ok = options.allowed
        ? (await ctx.viewable(run.type, [run.recordId])).has(run.recordId)
        : true;
      if (!ok) continue;
      found.push(run);
      stuck.set(run.id, info);
      if (found.length >= options.want) {
        more = true;
        break;
      }
    }
    if (found.length >= options.want) break;
    if (batch.length < STUCK_BATCH) {
      cursor = undefined;
      break;
    }
  }
  // Fill in the step titles of the stuck runs only.
  const titles = await levelTitles(ctx, [...stuck.keys()]);
  for (const [id, info] of stuck)
    stuck.set(id, {
      ...info,
      title: titles.get(id)?.[info.level]?.title ?? info.title,
    });
  return {
    runs: found,
    stuck,
    more: more || (cursor !== undefined && scanned >= STUCK_SCAN),
    capped: scanned >= STUCK_SCAN,
  };
}

/** One page of runs for a view (`GET /process/runs`). */
export async function listRuns(
  ctx: RunsContext,
  input: {
    readonly view: RunView;
    readonly type?: string;
    readonly search?: string;
    /** Ids of submitters matching the search by name. */
    readonly submitterIds?: readonly string[];
    readonly cursor?: string;
    readonly limit?: number;
  },
): Promise<RunsPage> {
  const limit = Math.min(Math.max(input.limit ?? PAGE, 1), 100);
  const cursor = readCursor(input.cursor);
  if (input.view === 'stuck' && !input.search) {
    const scan = await scanStuck(ctx, {
      ...(input.type ? { type: input.type } : {}),
      ...(cursor ? { cursor } : {}),
      want: limit + 1,
      allowed: true,
    });
    const page = scan.runs.slice(0, limit);
    const last = page.at(-1);
    return {
      items: await shape(ctx, page, scan.stuck),
      nextCursor: scan.runs.length > limit && last ? cursorOf(last) : null,
    };
  }
  if (input.view === 'failed') {
    const groups = (await ctx.failedRecords()).filter(
      (group) => !input.type || group.type === input.type,
    );
    const picked: RawRun[] = [];
    for (const group of groups) {
      if (!group.recordIds.length) continue;
      const rows = await ctx.connection.query
        .selectFrom('approvalRuns')
        .select([...COLUMNS])
        .where('type', '=', group.type)
        .where('recordId', 'in', [...group.recordIds])
        .orderBy('submittedAt', 'desc')
        .limit(200)
        .execute<RawRun>();
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(row.recordId)) continue;
        seen.add(row.recordId);
        picked.push(row);
      }
    }
    picked.sort((a, b) => ms(b.submittedAt) - ms(a.submittedAt));
    const allowed = new Map<string, ReadonlySet<string>>();
    const out: RawRun[] = [];
    for (const row of picked) {
      if (!allowed.has(row.type))
        allowed.set(
          row.type,
          await ctx.viewable(
            row.type,
            picked.filter((r) => r.type === row.type).map((r) => r.recordId),
          ),
        );
      if (allowed.get(row.type)!.has(row.recordId)) out.push(row);
      if (out.length >= limit) break;
    }
    return { items: await shape(ctx, out, new Map()), nextCursor: null };
  }
  // waiting, done, all (and a search inside stuck): keyset pages in the order of sending, then the viewer's scope.
  const collected: RawRun[] = [];
  let at = cursor;
  let exhausted = false;
  for (let round = 0; round < 6 && collected.length <= limit; round += 1) {
    let query = ctx.connection.query
      .selectFrom('approvalRuns')
      .select([...COLUMNS]);
    if (input.view === 'waiting' || input.view === 'stuck')
      query = query.where('status', '=', 'running');
    else if (input.view === 'done')
      query = query.where('status', '!=', 'running');
    if (input.type) query = query.where('type', '=', input.type);
    if (input.search) {
      const text = input.search.trim();
      const patterns = [...new Set([`%${text}%`, `%${text.toUpperCase()}%`])];
      const ids = input.submitterIds ?? [];
      query = query.where((eb) =>
        eb.or([
          ...patterns.map((pattern) => eb('number', 'like', pattern)),
          ...(ids.length ? [eb('submitterId', 'in', [...ids])] : []),
        ]),
      );
    }
    if (at) {
      const from = at;
      query = query.where((eb) =>
        eb.or([
          eb('submittedAt', '<', from.t),
          eb.and([eb('submittedAt', '=', from.t), eb('id', '<', from.id)]),
        ]),
      );
    }
    const batch = await query
      .orderBy('submittedAt', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute<RawRun>();
    const byType = new Map<string, string[]>();
    for (const run of batch)
      byType.set(run.type, [...(byType.get(run.type) ?? []), run.recordId]);
    const visible = new Map<string, ReadonlySet<string>>();
    for (const [type, ids] of byType)
      visible.set(type, await ctx.viewable(type, ids));
    for (const run of batch) {
      at = { t: new Date(run.submittedAt), id: run.id };
      if (visible.get(run.type)?.has(run.recordId)) collected.push(run);
      if (collected.length > limit) break;
    }
    if (batch.length < limit + 1) {
      exhausted = true;
      break;
    }
  }
  const page = collected.slice(0, limit);
  const last = page.at(-1);
  const hasMore =
    collected.length > limit || (!exhausted && last !== undefined);
  const stuckBy = new Map<string, StuckInfo | null>();
  if (page.some((run) => run.status === 'running')) {
    const people = await ctx.people();
    const tasks = await openTasks(
      ctx,
      page.filter((run) => run.status === 'running').map((run) => run.id),
    );
    const titles = await levelTitles(
      ctx,
      page.filter((run) => run.status === 'running').map((run) => run.id),
    );
    const averages = new Map<string, number | null>();
    for (const run of page) {
      if (run.status !== 'running') continue;
      const open = tasks.get(run.id) ?? [];
      if (!averages.has(run.type))
        averages.set(
          run.type,
          open.some((task) => !task.dueAt)
            ? await averageDecision(ctx, run.type)
            : null,
        );
      stuckBy.set(
        run.id,
        stuckOf(
          run,
          open,
          (index) => titles.get(run.id)?.[index]?.title ?? '',
          (id) => lostOf(people.get(id)),
          averages.get(run.type) ?? null,
          ctx.now,
        ),
      );
    }
  }
  return {
    items: await shape(ctx, page, stuckBy),
    nextCursor: hasMore && last ? cursorOf(last) : null,
  };
}

export interface RunCounts {
  readonly waiting: number;
  readonly stuck: number;
  readonly stuckCapped: boolean;
  readonly failed: number;
  /** A reason that more than one stuck run shares (the one suggestion of the page), or null. */
  readonly hint: {
    readonly code: StuckCode;
    readonly title: string;
    readonly count: number;
    readonly of: number;
    readonly type: string;
  } | null;
}

/** The numbers of the filter buttons and the page's one suggestion (`GET /process/runs/counts`). */
export async function runCounts(ctx: RunsContext): Promise<RunCounts> {
  const waiting = await ctx.connection.query
    .selectFrom('approvalRuns')
    .select((eb) => [eb.fn.countAll().as('n')])
    .where('status', '=', 'running')
    .executeTakeFirst<{ n: number | string }>();
  const scan = await scanStuck(ctx, { want: STUCK_SCAN });
  const groups = new Map<
    string,
    { code: StuckCode; title: string; type: string; count: number }
  >();
  for (const run of scan.runs) {
    const info = scan.stuck.get(run.id)!;
    const key = `${run.type}|${info.code}|${info.title}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else
      groups.set(key, {
        code: info.code,
        title: info.title,
        type: run.type,
        count: 1,
      });
  }
  const top = [...groups.values()].sort((a, b) => b.count - a.count)[0];
  const failed = (await ctx.failedRecords()).reduce(
    (sum, group) => sum + group.recordIds.length,
    0,
  );
  return {
    waiting: Number(waiting?.n ?? 0),
    stuck: scan.runs.length,
    stuckCapped: scan.capped,
    failed,
    hint: top && top.count > 1 ? { ...top, of: scan.runs.length } : null,
  };
}

export interface RunDetail {
  readonly run: RunRow;
  readonly flow: {
    readonly id: string | null;
    readonly title: string | null;
    readonly version: number | null;
  };
  /** The diagram the run took (a run of the first shape has none), and the path the document went through it. */
  readonly graph: FlowGraph | null;
  readonly route: {
    readonly nodes: readonly string[];
    readonly choices: Readonly<Record<string, string>>;
    readonly values: Readonly<Record<string, unknown>>;
  } | null;
  readonly levels: readonly {
    readonly index: number;
    readonly node: string | null;
    readonly after: readonly number[];
    readonly title: string;
    readonly status: string;
    readonly skipReason: string | null;
    readonly returnTo: string;
    readonly returnStep: number | null;
    readonly resubmit: string;
    readonly people: readonly {
      readonly id: string;
      readonly name: string | null;
      readonly status: string;
      readonly decidedAt: string | null;
      readonly dueAt: string | null;
      readonly createdAt: string;
      readonly delegatedFrom: string | null;
    }[];
  }[];
  readonly amount: {
    readonly field: string;
    readonly title: string;
    readonly value: number | string;
  } | null;
}

/** One run in full for the drawer (`GET /process/runs/:id`); `undefined` when it does not exist or its document is out of scope. */
export async function runDetail(
  ctx: RunsContext,
  runId: string,
): Promise<RunDetail | undefined> {
  const row = await ctx.connection.query
    .selectFrom('approvalRuns')
    .select([...COLUMNS, 'state', 'flowId', 'flowVersionId'])
    .where('id', '=', runId)
    .executeTakeFirst<
      RawRun & { flowId: string | null; flowVersionId: string | null }
    >();
  if (!row) return undefined;
  if (!(await ctx.viewable(row.type, [row.recordId])).has(row.recordId))
    return undefined;
  const state = parseState(row.state);
  const people = await ctx.people();
  const tasks = (
    await ctx.connection.query
      .selectFrom('approvalTasks')
      .select([
        'id',
        'runId',
        'level',
        'pass',
        'assigneeId',
        'delegatedFromId',
        'status',
        'kind',
        'dueAt',
        'overdueHandledAt',
        'createdAt',
        'decidedAt',
      ])
      .where('runId', '=', runId)
      .where('kind', 'in', [...MEMBER_KINDS])
      .orderBy('createdAt')
      .execute<RawTask & { pass: number | string }>()
  ).filter((task) => task.status !== 'transferred');
  const lost = (id: string) => lostOf(people.get(id));
  const open = tasks.filter((task) =>
    (OPEN_TASK as readonly string[]).includes(task.status),
  );
  const average = open.some((task) => !task.dueAt)
    ? await averageDecision(ctx, row.type)
    : null;
  const stuck =
    row.status === 'running'
      ? stuckOf(
          row,
          open,
          (index) => state.levels[index]?.title ?? '',
          lost,
          average,
          ctx.now,
        )
      : null;
  const [shaped] = await shape(ctx, [row], new Map([[row.id, stuck]]));
  const type = ctx.typeOf(row.type);
  const field = type ? moneyFieldOf(type) : null;
  let amount: RunDetail['amount'] = null;
  if (type && field) {
    const doc = await ctx.connection.query
      .selectFrom(type.collection)
      .select([field])
      .where('id', '=', row.recordId)
      .executeTakeFirst<Record<string, unknown>>();
    const value = doc?.[field];
    if (typeof value === 'number' || typeof value === 'string')
      amount = {
        field,
        title: type.fields[field]?.title ?? field,
        value,
      };
  }
  const graph =
    row.flowId && state.flow?.version
      ? await ctx.graphOf(row.flowId, state.flow.version)
      : undefined;
  return {
    run: shaped,
    flow: {
      id: row.flowId,
      title: state.flow?.title ?? null,
      version: state.flow?.version ?? null,
    },
    graph: graph ?? null,
    route: state.route
      ? {
          nodes: state.route.nodes,
          choices: state.route.choices,
          values: state.route.values,
        }
      : null,
    levels: state.levels.map((level) => ({
      index: level.index,
      node: level.node ?? null,
      after: level.after ?? (level.index > 0 ? [level.index - 1] : []),
      title: level.title,
      status: level.status,
      skipReason: level.skipReason ?? null,
      returnTo: level.returnTo,
      returnStep: level.returnStep ?? null,
      resubmit: level.resubmit,
      people: tasks
        .filter(
          (task) =>
            Number(task.level) === level.index &&
            Number(task.pass) === level.pass,
        )
        .map((task) => ({
          id: task.assigneeId,
          name: people.get(task.assigneeId)?.name ?? null,
          status: task.status,
          decidedAt: task.decidedAt ? iso(task.decidedAt) : null,
          dueAt: task.dueAt ? iso(task.dueAt) : null,
          createdAt: iso(task.createdAt),
          delegatedFrom: task.delegatedFromId
            ? (people.get(task.delegatedFromId)?.name ?? null)
            : null,
        })),
    })),
    amount,
  };
}
