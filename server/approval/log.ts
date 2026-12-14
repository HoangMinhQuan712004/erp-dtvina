import {
  diffFlows,
  isGraph,
  type FlowChange,
  type FlowGraph,
} from '@erp2/approval-graph';
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';
import {
  effectiveParameters,
  type ProcessParameterDefinition,
} from '../process/declaration.js';
import { levelsOfGraph } from './graph.js';
import type { FlowLevel } from './flow.js';

/**
 * The Nhật ký tab of a flow page (docs/design/luong-duyet-dag.md, 5.10; .agents/rules/approval.md, "Nhật ký"): every
 * change to the way documents of one type are approved, newest first, from three sources read by index and merged by
 * `(at, id)` with a cursor:
 *
 * - `flowVersion`: a saved version of any flow of the type (`approvalFlowVersions`), with what changed since the
 *   version before it (`diffFlows`; at most three, `more` counts the rest);
 * - `flowActive`: Cần duyệt switched on or off (the audit row of a flow update that has `fields.active`);
 * - `parameters`: a saved version of the type's parameters (`processParameterVersions`), each parameter that differs
 *   from the version before it (or from its declared default for the first).
 *
 * The server sends codes, never Vietnamese: the browser writes the sentences.
 */

export const LOG_KINDS = ['flow', 'active', 'parameters'] as const;
export type LogKind = (typeof LOG_KINDS)[number];

const PREFIX: Readonly<Record<LogKind, string>> = {
  flow: 'f:',
  active: 'a:',
  parameters: 'p:',
};
export const SHOWN_CHANGES = 3;
export const MAX_LOG_LIMIT = 100;

export interface LogQuery {
  readonly limit: number;
  readonly cursor?: string;
  readonly kinds: readonly LogKind[];
  readonly actorId?: string;
  readonly from?: Date;
  readonly to?: Date;
}

export interface LogLine {
  /** Unique and ordered with `at`: `f:<version row>`, `a:<audit row>`, `p:<parameter version row>`. */
  readonly id: string;
  readonly kind: 'flowVersion' | 'flowActive' | 'parameters';
  readonly at: string;
  readonly actor: { readonly id: string; readonly name: string } | null;
  /** The audit row that opens "Chi tiết thao tác" (Cần duyệt, parameters). */
  readonly eventId?: string;
  // flowVersion
  readonly flowId?: string;
  readonly flowTitle?: string;
  readonly archived?: boolean;
  readonly version?: number;
  readonly schema?: 1 | 2;
  readonly current?: boolean;
  /** Saved by the migration that turned the flows of a type into one diagram. */
  readonly auto?: boolean;
  readonly steps?: number;
  /** The first version of its flow: nothing before it to compare with. */
  readonly first?: boolean;
  /** The schema of the version before, when it differs (1 then 2: the flow was converted to a diagram). */
  readonly previousSchema?: 1 | 2;
  readonly changes?: readonly FlowChange[];
  readonly more?: number;
  // flowActive
  readonly active?: boolean;
  // parameters
  readonly parameterVersion?: number;
  readonly parameters?: readonly {
    readonly name: string;
    readonly from: unknown;
    readonly to: unknown;
  }[];
}

export interface LogPage {
  readonly data: readonly LogLine[];
  readonly meta: { readonly nextCursor: string | null };
}

type Row = Record<string, unknown>;
/** One true ISO instant whatever the driver returned (a Date, or a local time as text), so lines of every source sort alike. */
const iso = (value: unknown): string => {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
};
const json = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
};

/** Where a cursor `(at, id)` leaves a source: all its rows at that instant, none, or those below the raw id. */
function after(
  kind: LogKind,
  cursor: { readonly at: Date; readonly id: string } | undefined,
): { at: Date; inclusive: boolean; below?: string } | undefined {
  if (!cursor) return undefined;
  const prefix = PREFIX[kind];
  const here = cursor.id.slice(0, prefix.length);
  if (here === prefix)
    return {
      at: cursor.at,
      inclusive: true,
      below: cursor.id.slice(prefix.length),
    };
  return { at: cursor.at, inclusive: prefix < here };
}

export function encodeLogCursor(line: LogLine): string {
  return Buffer.from(JSON.stringify([line.at, line.id])).toString('base64url');
}

export function decodeLogCursor(
  cursor: string,
): { readonly at: Date; readonly id: string } | undefined {
  try {
    const [at, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    const time = new Date(String(at));
    if (typeof id !== 'string' || Number.isNaN(time.getTime()))
      return undefined;
    return { at: time, id };
  } catch {
    return undefined;
  }
}

interface Deps {
  readonly connection: DatabaseConnection;
  readonly type: DocumentType;
  readonly names: (ids: readonly string[]) => Promise<Record<string, string>>;
}

function graphOf(definition: unknown): { graph?: FlowGraph; levels: number } {
  const parsed = json(definition);
  if (isGraph(parsed))
    return {
      graph: parsed,
      levels: levelsOfGraph(parsed).length,
    };
  const raw =
    parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  return {
    levels: Array.isArray(raw.levels) ? (raw.levels as FlowLevel[]).length : 0,
  };
}

/** One page of the log of a type. */
export async function flowLog(deps: Deps, query: LogQuery): Promise<LogPage> {
  const cursor = query.cursor ? decodeLogCursor(query.cursor) : undefined;
  const want = query.limit + 1;
  const lines: LogLine[] = [];
  const flows = await deps.connection.query
    .selectFrom('approvalFlows')
    .select(['id', 'title', 'versionId', 'archivedAt', 'isDefault'])
    .where('type', '=', deps.type.key)
    .execute<Row>();
  if (query.kinds.includes('flow') && flows.length)
    lines.push(...(await versionLines(deps, query, flows, cursor, want)));
  if (query.kinds.includes('active') && flows.length)
    lines.push(...(await activeLines(deps, query, flows, cursor, want)));
  if (query.kinds.includes('parameters'))
    lines.push(...(await parameterLines(deps, query, cursor, want)));
  lines.sort(
    (a, b) =>
      b.at.localeCompare(a.at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
  const page = lines.slice(0, query.limit);
  const more = lines.length > query.limit;
  const people = await deps.names(
    page.flatMap((line) => (line.actor ? [line.actor.id] : [])),
  );
  return {
    data: page.map((line) =>
      line.actor
        ? {
            ...line,
            actor: { id: line.actor.id, name: people[line.actor.id] ?? '' },
          }
        : line,
    ),
    meta: {
      nextCursor: more && page.length ? encodeLogCursor(page.at(-1)!) : null,
    },
  };
}

async function versionLines(
  deps: Deps,
  query: LogQuery,
  flows: readonly Row[],
  cursor: { readonly at: Date; readonly id: string } | undefined,
  want: number,
): Promise<LogLine[]> {
  const byFlow = new Map(flows.map((flow) => [String(flow.id), flow]));
  const current = new Set(
    flows
      .filter(
        (flow) => flow.archivedAt === null || flow.archivedAt === undefined,
      )
      .map((flow) => String(flow.versionId)),
  );
  let select = deps.connection.query
    .selectFrom('approvalFlowVersions')
    .selectAll()
    .where('flowId', 'in', [...byFlow.keys()]);
  if (query.actorId) select = select.where('savedById', '=', query.actorId);
  if (query.from) select = select.where('savedAt', '>=', query.from);
  if (query.to) select = select.where('savedAt', '<=', query.to);
  const edge = after('flow', cursor);
  if (edge)
    select =
      edge.below === undefined
        ? select.where('savedAt', edge.inclusive ? '<=' : '<', edge.at)
        : select
            .where('savedAt', '<=', edge.at)
            .where((eb) =>
              eb.or([
                eb('savedAt', '<', edge.at),
                eb.and([
                  eb('savedAt', '=', edge.at),
                  eb('id', '<', edge.below!),
                ]),
              ]),
            );
  const rows = select;
  const found = await rows
    .orderBy('savedAt', 'desc')
    .orderBy('id', 'desc')
    .limit(want)
    .execute<Row>();
  // The version before each one, for what changed: one read per flow, bounded by the page.
  const previous = new Map<string, Row>();
  const flowIds = [...new Set(found.map((row) => String(row.flowId)))];
  for (const flowId of flowIds) {
    const mine = found.filter((row) => String(row.flowId) === flowId);
    const lowest = Math.min(...mine.map((row) => Number(row.version)));
    const highest = Math.max(...mine.map((row) => Number(row.version)));
    const earlier = await deps.connection.query
      .selectFrom('approvalFlowVersions')
      .selectAll()
      .where('flowId', '=', flowId)
      .where('version', '>=', Math.max(lowest - 1, 1))
      .where('version', '<=', highest)
      .execute<Row>();
    for (const row of earlier)
      previous.set(`${flowId}:${Number(row.version)}`, row);
  }
  return found.map((row): LogLine => {
    const flowId = String(row.flowId);
    const version = Number(row.version);
    const flow = byFlow.get(flowId);
    const now = graphOf(row.definition);
    const before = previous.get(`${flowId}:${version - 1}`);
    const was = before ? graphOf(before.definition) : undefined;
    const savedById = typeof row.savedById === 'string' ? row.savedById : null;
    const auto = savedById?.startsWith('migration:') ?? false;
    let changes: readonly FlowChange[] = [];
    if (now.graph && was?.graph) changes = diffFlows(was.graph, now.graph);
    return {
      id: `${PREFIX.flow}${String(row.id)}`,
      kind: 'flowVersion',
      at: iso(row.savedAt),
      actor: savedById && !auto ? { id: savedById, name: '' } : null,
      flowId,
      flowTitle: typeof flow?.title === 'string' ? flow.title : '',
      archived: Boolean(flow?.archivedAt),
      version,
      schema: now.graph ? 2 : 1,
      current: current.has(String(row.id)),
      ...(auto ? { auto } : {}),
      steps: now.graph
        ? now.graph.nodes.filter((node) => node.kind === 'step').length
        : now.levels,
      ...(before ? {} : { first: true }),
      ...(was && Boolean(was.graph) !== Boolean(now.graph)
        ? { previousSchema: was.graph ? (2 as const) : (1 as const) }
        : {}),
      changes: changes.slice(0, SHOWN_CHANGES),
      more: Math.max(changes.length - SHOWN_CHANGES, 0),
    };
  });
}

async function activeLines(
  deps: Deps,
  query: LogQuery,
  flows: readonly Row[],
  cursor: { readonly at: Date; readonly id: string } | undefined,
  want: number,
): Promise<LogLine[]> {
  const out: LogLine[] = [];
  // The audit rows of the type's flows, newest first, in batches: most updates save a diagram and leave Cần duyệt as it
  // was, so the rows with `fields.active` are found by reading on (a few batches at most).
  let edge = after('active', cursor);
  for (let batch = 0; batch < 5 && out.length < want; batch += 1) {
    let select = deps.connection.query
      .selectFrom('auditEvents')
      .select(['id', 'occurredAt', 'actorId', 'changes'])
      .where('objectType', '=', 'approval.flow')
      .where(
        'objectId',
        'in',
        flows.map((flow) => String(flow.id)),
      )
      .where('action', 'in', ['approval.flowUpdate', 'approval.flowCreate']);
    if (query.actorId) select = select.where('actorId', '=', query.actorId);
    if (query.from) select = select.where('occurredAt', '>=', query.from);
    if (query.to) select = select.where('occurredAt', '<=', query.to);
    if (edge)
      select =
        edge.below === undefined
          ? select.where('occurredAt', edge.inclusive ? '<=' : '<', edge.at)
          : select
              .where('occurredAt', '<=', edge.at)
              .where((eb) =>
                eb.or([
                  eb('occurredAt', '<', edge!.at),
                  eb.and([
                    eb('occurredAt', '=', edge!.at),
                    eb('id', '<', edge!.below!),
                  ]),
                ]),
              );
    const rows = await select
      .orderBy('occurredAt', 'desc')
      .orderBy('id', 'desc')
      .limit(100)
      .execute<Row>();
    for (const row of rows) {
      const changes = json(row.changes) as {
        fields?: { active?: { from?: unknown; to?: unknown } };
      } | null;
      const active = changes?.fields?.active;
      if (!active || typeof active.to !== 'boolean') continue;
      out.push({
        id: `${PREFIX.active}${String(row.id)}`,
        kind: 'flowActive',
        at: iso(row.occurredAt),
        actor:
          typeof row.actorId === 'string'
            ? { id: row.actorId, name: '' }
            : null,
        eventId: String(row.id),
        active: active.to,
      });
    }
    if (rows.length < 100) break;
    const tail = rows.at(-1)!;
    edge = {
      at: new Date(iso(tail.occurredAt)),
      inclusive: true,
      below: String(tail.id),
    };
  }
  return out.slice(0, want);
}

async function parameterLines(
  deps: Deps,
  query: LogQuery,
  cursor: { readonly at: Date; readonly id: string } | undefined,
  want: number,
): Promise<LogLine[]> {
  const declared: Readonly<Record<string, ProcessParameterDefinition>> =
    deps.type.processModel.parameters;
  if (!Object.keys(declared).length) return [];
  let select = deps.connection.query
    .selectFrom('processParameterVersions')
    .selectAll()
    .where('type', '=', deps.type.key);
  if (query.actorId) select = select.where('savedById', '=', query.actorId);
  if (query.from) select = select.where('savedAt', '>=', query.from);
  if (query.to) select = select.where('savedAt', '<=', query.to);
  const edge = after('parameters', cursor);
  if (edge)
    select =
      edge.below === undefined
        ? select.where('savedAt', edge.inclusive ? '<=' : '<', edge.at)
        : select
            .where('savedAt', '<=', edge.at)
            .where((eb) =>
              eb.or([
                eb('savedAt', '<', edge.at),
                eb.and([
                  eb('savedAt', '=', edge.at),
                  eb('id', '<', edge.below!),
                ]),
              ]),
            );
  const found = await select
    .orderBy('savedAt', 'desc')
    .orderBy('id', 'desc')
    .limit(want)
    .execute<Row>();
  if (!found.length) return [];
  const highest = Math.max(...found.map((row) => Number(row.version)));
  const lowest = Math.min(...found.map((row) => Number(row.version)));
  const around = await deps.connection.query
    .selectFrom('processParameterVersions')
    .select(['version', 'values'])
    .where('type', '=', deps.type.key)
    .where('version', '>=', Math.max(lowest - 1, 1))
    .where('version', '<=', highest)
    .execute<Row>();
  const valuesOf = new Map(
    around.map((row) => [Number(row.version), json(row.values)]),
  );
  // The audit row each version wrote (`process.parametersUpdate`, `details.version`): the key of "Chi tiết thao tác".
  const times = found.map((row) => new Date(iso(row.savedAt)).getTime());
  const events = await deps.connection.query
    .selectFrom('auditEvents')
    .select(['id', 'changes'])
    .where('objectType', '=', 'process.parameters')
    .where('objectId', '=', deps.type.key)
    .where('action', '=', 'process.parametersUpdate')
    .where('occurredAt', '>=', new Date(Math.min(...times) - 60_000))
    .where('occurredAt', '<=', new Date(Math.max(...times) + 60_000))
    .execute<Row>();
  const eventOf = new Map<number, string>();
  for (const event of events) {
    const details = (
      json(event.changes) as { details?: { version?: unknown } } | null
    )?.details;
    if (typeof details?.version === 'number')
      eventOf.set(details.version, String(event.id));
  }
  return found.map((row): LogLine => {
    const version = Number(row.version);
    const now = effectiveParameters(
      declared,
      valuesOf.get(version) as Record<string, unknown> | undefined,
    );
    const earlier = valuesOf.get(version - 1);
    const was = effectiveParameters(
      declared,
      earlier as Record<string, unknown> | undefined,
    );
    const savedById = typeof row.savedById === 'string' ? row.savedById : null;
    const event = eventOf.get(version);
    return {
      id: `${PREFIX.parameters}${String(row.id)}`,
      kind: 'parameters',
      at: iso(row.savedAt),
      actor: savedById ? { id: savedById, name: '' } : null,
      ...(event ? { eventId: event } : {}),
      parameterVersion: version,
      parameters: Object.keys(now)
        .filter((name) => now[name] !== was[name])
        .map((name) => ({ name, from: was[name], to: now[name] })),
    };
  });
}

/**
 * What changed in version `version` of a type's current flow, against `against` (the version before by default): every
 * change, for the strip of sentences of the comparison and for the AI tool, so no one loads two diagrams to read them.
 * `undefined` when the flow or a version does not exist; `comparable: false` when either is of the old shape (levels).
 */
export async function flowChanges(
  connection: DatabaseConnection,
  typeKey: string,
  version: number,
  against?: number,
): Promise<
  | {
      readonly version: number;
      readonly against: number;
      readonly comparable: boolean;
      readonly changes: readonly FlowChange[];
    }
  | undefined
> {
  const flows = await connection.query
    .selectFrom('approvalFlows')
    .select(['id'])
    .where('type', '=', typeKey)
    .where('archivedAt', 'is', null)
    .orderBy('isDefault', 'desc')
    .orderBy('sort')
    .limit(1)
    .execute<Row>();
  const flowId = flows[0] ? String(flows[0].id) : undefined;
  if (!flowId) return undefined;
  const wanted = against ?? version - 1;
  const rows = await connection.query
    .selectFrom('approvalFlowVersions')
    .select(['version', 'definition'])
    .where('flowId', '=', flowId)
    .where('version', 'in', [version, wanted])
    .execute<Row>();
  const now = rows.find((row) => Number(row.version) === version);
  const was = rows.find((row) => Number(row.version) === wanted);
  if (!now || !was) return undefined;
  const a = graphOf(was.definition).graph;
  const b = graphOf(now.definition).graph;
  return {
    version,
    against: wanted,
    comparable: Boolean(a && b),
    changes: a && b ? diffFlows(a, b) : [],
  };
}

/** When a version was in force: from its own save to the save of the next one (open while it is the latest). */
export async function versionUse(
  connection: DatabaseConnection,
  flowId: string,
  version: number,
): Promise<{
  readonly usedFrom: string | null;
  readonly usedTo: string | null;
}> {
  const rows = await connection.query
    .selectFrom('approvalFlowVersions')
    .select(['version', 'savedAt'])
    .where('flowId', '=', flowId)
    .where('version', 'in', [version, version + 1])
    .execute<Row>();
  const own = rows.find((row) => Number(row.version) === version);
  const next = rows.find((row) => Number(row.version) === version + 1);
  return {
    usedFrom: own ? iso(own.savedAt) : null,
    usedTo: next ? iso(next.savedAt) : null,
  };
}
