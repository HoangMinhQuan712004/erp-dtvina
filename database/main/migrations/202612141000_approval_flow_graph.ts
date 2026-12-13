import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Approval flows as a branching diagram (docs/design/luong-duyet-dag.md, 4b and 8).
 *
 * - `approvalFlows.archivedAt`: a flow that is no longer tried (the old cases of a type are archived once the type has
 *   one diagram that holds them all). Every reader of flows asks for `archivedAt is null`.
 * - `approvalRuns.active`: the steps waiting now, as a JSON list of indexes (`level` stays the lowest).
 * - `approvalFlowsBeforeGraph`: what each flow row said before this migration (`versionId`, `isDefault`, `active`,
 *   `sort`), so `down` can put it back.
 * - Each type's flows, in the order they were tried, become ONE diagram saved as the next version of one flow row:
 *   a Điều kiện node (by rules) with a branch for every case, "Còn lại" being the default flow; a level with a skip
 *   condition is a Điều kiện node around its step; a level with several groups is a Song song node with one step per
 *   group. The results are the same as the old planner's (tests/database/approval-flow-graph-migration.test.ts runs both
 *   over 90 days of documents).
 * - Runs already open keep the version they took: they still run by levels (schema 1) until they end.
 *
 * The conversion is written out here, never imported, since the diagram's code may change after this migration. The
 * versions it writes are marked `savedById = 'migration:approval_flow_graph'`, which is how `down` finds them.
 * There is no unique constraint of "one live flow per type": old tests and tools still insert several, and the service
 * keeps it (PUT of a type's flow).
 */
const MARK = 'migration:approval_flow_graph';
const BACKUP = 'approvalFlowsBeforeGraph';

type Row = Record<string, unknown>;

interface Condition {
  readonly field: string;
  readonly op: string;
  readonly value?: unknown;
}
interface Source {
  readonly kind: string;
  readonly [key: string]: unknown;
}
interface Group {
  readonly title?: string;
  readonly sources?: readonly Source[];
  readonly mode?: string;
  readonly quorum?: number;
  readonly whenEmpty?: string;
}
interface Level {
  readonly key?: string;
  readonly title?: string;
  readonly conditions?: readonly Condition[];
  readonly groups?: readonly Group[];
  readonly returnTo?: string;
  readonly resubmit?: string;
  readonly allowAdd?: boolean;
  readonly allowTransfer?: boolean;
  readonly remindAfterHours?: number | null;
  readonly dueAfterHours?: number | null;
  readonly onOverdue?: string;
  readonly whenEmpty?: string;
}
interface Definition {
  readonly conditions?: readonly Condition[];
  readonly levels?: readonly Level[];
}

type Node = Record<string, unknown> & { readonly id: string; readonly kind: string };

const parse = (value: unknown): Definition => {
  const parsed: unknown =
    typeof value === 'string' ? JSON.parse(value) : value;
  return parsed && typeof parsed === 'object' ? (parsed) : {};
};

const safe = (text: string): string => text.replace(/[^A-Za-z0-9_]/gu, '_');

/** One flow's levels as a chain of nodes ending at `after`; appends them to `nodes` and returns the first one's id. */
function chain(
  prefix: string,
  levels: readonly Level[],
  after: string,
  nodes: Node[],
): string {
  let next = after;
  for (let index = levels.length - 1; index >= 0; index -= 1) {
    const level = levels[index];
    const id = `${prefix}${safe(level.key ?? `l${index}`)}`;
    const groups = level.groups ?? [];
    const levelEmpty = level.whenEmpty === 'error' ? 'error' : 'skip';
    const conditional = (level.conditions ?? []).length > 0;
    // Where the body of the level hands over: what follows it, or the join of its skip condition.
    const bodyNext = conditional ? `${id}_cj` : next;
    const stepOf = (
      stepId: string,
      group: Group,
      title: string,
      to: string,
      whenEmpty: 'skip' | 'error',
    ): Node => ({
      id: stepId,
      kind: 'step',
      next: to,
      title,
      who: group.sources ?? [],
      decide: group.mode ?? 'one',
      ...(group.quorum !== undefined ? { quorum: group.quorum } : {}),
      whenEmpty,
      remindAfterHours: level.remindAfterHours ?? null,
      dueAfterHours: level.dueAfterHours ?? null,
      onOverdue: level.onOverdue ?? 'none',
      returnTo: level.returnTo ?? 'submitter',
      resubmit: level.resubmit ?? 'restart',
      allowAdd: level.allowAdd ?? false,
      allowTransfer: level.allowTransfer ?? false,
    });
    let entry: string;
    if (groups.length >= 2) {
      // Several groups at once: one step for each, and the level goes on when all passed.
      const join = `${id}_pj`;
      entry = `${id}_p`;
      const branches = groups.map((group, at) => {
        const stepId = `${id}_g${at}`;
        nodes.push(
          stepOf(
            stepId,
            group,
            group.title ?? `${level.title ?? id} ${at + 1}`,
            join,
            group.whenEmpty === 'error' ? 'error' : 'skip',
          ),
        );
        return { key: `g${at}`, active: true, next: stepId };
      });
      nodes.push({
        id: entry,
        kind: 'parallel',
        join,
        branches,
        whenAllEmpty: levelEmpty,
      });
      nodes.push({ id: join, kind: 'join', of: entry, next: bodyNext });
    } else {
      const group = groups[0] ?? {};
      entry = id;
      nodes.push(
        stepOf(
          id,
          group,
          level.title ?? id,
          bodyNext,
          group.whenEmpty === 'error' || levelEmpty === 'error'
            ? 'error'
            : 'skip',
        ),
      );
    }
    if (conditional) {
      // A level with a skip condition: the step when it holds, nothing when it does not.
      const fork = `${id}_c`;
      nodes.push({
        id: fork,
        kind: 'condition',
        join: bodyNext,
        rule: { kind: 'rules' },
        branches: [
          { key: 'yes', active: true, next: entry, when: level.conditions },
          { key: 'rest', active: true, next: bodyNext },
        ],
      });
      nodes.push({ id: bodyNext, kind: 'join', of: fork, next });
      entry = fork;
    }
    next = entry;
  }
  return next;
}

interface FlowRow {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly sort: number;
  readonly isDefault: boolean;
  readonly active: boolean;
  readonly version: number;
  readonly versionId: string;
}

/** The diagram of one type from its flows (live ones, in the order the old planner tried them). */
function graphOf(
  flows: readonly { row: FlowRow; definition: Definition }[],
): unknown {
  const live = flows.filter((flow) => flow.row.active);
  const cases = live.filter((flow) => !flow.row.isDefault);
  let rest: readonly Level[] = live.find((flow) => flow.row.isDefault)?.definition.levels ?? [];
  // A case with no condition takes every document: it is "Còn lại", and nothing after it is ever tried.
  const taken: typeof cases = [];
  for (const flow of cases) {
    if (!(flow.definition.conditions ?? []).length) {
      rest = flow.definition.levels ?? [];
      break;
    }
    taken.push(flow);
  }
  const nodes: Node[] = [];
  if (!taken.length) {
    const head = chain('s_', rest, 'end', nodes);
    return {
      schema: 2,
      nodes: [
        { id: 'start', kind: 'start', next: head },
        ...nodes,
        { id: 'end', kind: 'end' },
      ],
    };
  }
  const branches: Record<string, unknown>[] = taken.map((flow, at) => ({
    key: flow.row.id,
    label: flow.row.title,
    active: true,
    next: chain(`f${at}_`, flow.definition.levels ?? [], 'cj', nodes),
    when: flow.definition.conditions,
  }));
  branches.push({
    key: 'rest',
    active: true,
    next: chain('rest_', rest, 'cj', nodes),
  });
  nodes.push({
    id: 'cond',
    kind: 'condition',
    join: 'cj',
    rule: { kind: 'rules' },
    branches,
  });
  nodes.push({ id: 'cj', kind: 'join', of: 'cond', next: 'end' });
  return {
    schema: 2,
    nodes: [
      { id: 'start', kind: 'start', next: 'cond' },
      ...nodes,
      { id: 'end', kind: 'end' },
    ],
  };
}

const migration: MigrationDefinition = defineMigration({
  name: '202612141000_approval_flow_graph',
  async up({ builder, query }) {
    await builder.alterCollection('approvalFlows', (c) => {
      c.datetimeTz('archivedAt').nullable();
    });
    await builder.alterCollection('approvalRuns', (c) => {
      c.json('active').nullable();
    });
    await builder.createCollection(BACKUP, (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('versionId', { length: 64 }).notNull();
      c.boolean('isDefault').notNull();
      c.boolean('active').notNull();
      c.integer('sort').notNull();
      c.primary('id', { name: 'pk_approval_flows_before_graph' });
    });
    const rows = await query
      .selectFrom('approvalFlows')
      .selectAll()
      .orderBy('type')
      .orderBy('sort')
      .orderBy('id')
      .execute<Row>();
    const byType = new Map<string, FlowRow[]>();
    for (const row of rows) {
      const flow: FlowRow = {
        id: String(row.id),
        type: String(row.type),
        title: String(row.title),
        sort: Number(row.sort),
        isDefault: Boolean(row.isDefault),
        active: Boolean(row.active),
        version: Number(row.version),
        versionId: String(row.versionId),
      };
      byType.set(flow.type, [...(byType.get(flow.type) ?? []), flow]);
    }
    for (const row of rows)
      await query
        .insertInto(BACKUP)
        .values({
          id: String(row.id),
          versionId: String(row.versionId),
          isDefault: Boolean(row.isDefault),
          active: Boolean(row.active),
          sort: Number(row.sort),
        })
        .execute();
    const now = new Date();
    for (const [, flows] of byType) {
      const withDefinitions: { row: FlowRow; definition: Definition }[] = [];
      for (const row of flows) {
        const version = await query
          .selectFrom('approvalFlowVersions')
          .select(['definition'])
          .where('id', '=', row.versionId)
          .executeTakeFirst<Row>();
        withDefinitions.push({
          row,
          definition: parse(version?.definition),
        });
      }
      // The flow that keeps the diagram: the default one when there is one, else the first case.
      const holder =
        flows.find((flow) => flow.isDefault) ?? flows[0];
      const graph = graphOf(withDefinitions);
      const version = holder.version + 1;
      const versionId = `fv-graph-${holder.id}`.slice(0, 64);
      await query
        .insertInto('approvalFlowVersions')
        .values({
          id: versionId,
          flowId: holder.id,
          version,
          title: holder.title,
          definition: JSON.stringify(graph),
          savedById: MARK,
          savedAt: now,
        })
        .execute();
      await query
        .updateTable('approvalFlows')
        .set({
          version,
          versionId,
          isDefault: true,
          active: true,
          updatedAt: now,
        })
        .where('id', '=', holder.id)
        .execute();
      for (const flow of flows)
        if (flow.id !== holder.id)
          await query
            .updateTable('approvalFlows')
            .set({ archivedAt: now })
            .where('id', '=', flow.id)
            .execute();
    }
  },
  async down({ builder, query }) {
    const saved = await query
      .selectFrom('approvalFlowVersions')
      .select(['id', 'flowId'])
      .where('savedById', '=', MARK)
      .execute<Row>();
    const backups = await query
      .selectFrom(BACKUP)
      .selectAll()
      .execute<Row>();
    for (const row of backups)
      await query
        .updateTable('approvalFlows')
        .set({
          versionId: String(row.versionId),
          isDefault: Boolean(row.isDefault),
          active: Boolean(row.active),
          sort: Number(row.sort),
        })
        .where('id', '=', String(row.id))
        .execute();
    // The version number goes back with the version row.
    for (const row of saved) {
      const flow = await query
        .selectFrom('approvalFlows')
        .select(['id', 'versionId'])
        .where('id', '=', String(row.flowId))
        .executeTakeFirst<Row>();
      if (flow) {
        const current = await query
          .selectFrom('approvalFlowVersions')
          .select(['version'])
          .where('id', '=', String(flow.versionId))
          .executeTakeFirst<Row>();
        if (current)
          await query
            .updateTable('approvalFlows')
            .set({ version: Number(current.version) })
            .where('id', '=', String(flow.id))
            .execute();
      }
    }
    await query
      .deleteFrom('approvalFlowVersions')
      .where('savedById', '=', MARK)
      .execute();
    await builder.dropCollection(BACKUP);
    await builder.alterCollection('approvalRuns', (c) => {
      c.dropFields('active');
    });
    await builder.alterCollection('approvalFlows', (c) => {
      c.dropFields('archivedAt');
    });
  },
});

export default migration;
